import prisma from "@/lib/prisma";
import { Prisma, PracticeAttemptStatus } from "@prisma/client";
import { practicePaperService } from "./practice-paper.service";
import {
  assertCanViewPracticePaper,
  PracticeVisibilityError,
} from "./practice-visibility.service";
import {
  sanitizePracticeQuestionsForDelivery,
  serializeStudentAnswer,
  stripAnswerKeyDeep,
  type DeliveredPracticeQuestion,
} from "./practice-sanitizer.service";
// Only the two PURE grading primitives are imported.
//
// ⚠ COUPLING NOTE (B4 candidate): importing anything from grading.service
// transitively loads retake.service.ts, because grading.service.ts has a
// module-level `import { updateOfficialAttemptSelection } from
// "./retake.service"`. We do NOT invoke it, and
// tests/practice-isolation.test.ts asserts it is never called during the whole
// Practice lifecycle. The clean fix is to extract `evaluateQuestionAnswer` and
// `determineGrade` into a neutral module; that is out of B3 scope.
//
// We deliberately do NOT import `evaluateAndCreateResult` (it writes an official
// Result and calls updateOfficialAttemptSelection). Practice grading below is
// fully independent.
import { evaluateQuestionAnswer, determineGrade } from "./grading.service";
import { logAudit } from "./audit.service";

/**
 * B3 — Practice attempt lifecycle: start, deliver, autosave, submit, grade.
 *
 * ISOLATION CONTRACT
 * Reads/writes ONLY PracticeAttempt, PracticeAttemptAnswer, PracticeResult, and
 * (via practice-paper.service) PracticePaper / PracticePaperQuestion.
 * Never touches Result, ExamAttempt, ExamAssignment, Exam, Question,
 * QuestionPaper, Attendance, or any official metric.
 *
 * SERVER AUTHORITATIVE TIMING
 * PracticeAttempt has NO `serverDeadline` column (unlike ExamAttempt), and B3
 * must not add one. The deadline is therefore DERIVED on every operation from
 * persisted `startedAt` + `PracticePaper.durationMinutes`. A client-supplied
 * deadline is never read. The browser timer is UX only.
 */

export class PracticeAttemptError extends Error {
  constructor(
    message: string,
    readonly code:
      | "PAPER_NOT_FOUND"
      | "FORBIDDEN"
      | "ATTEMPT_NOT_FOUND"
      | "PAPER_INACTIVE"
      | "DEADLINE_PASSED"
      | "ALREADY_SUBMITTED"
      | "INVALID_QUESTION"
      | "INVALID_ANSWER"
      | "UNSUPPORTED_QUESTION_TYPE"
  ) {
    super(message);
    this.name = "PracticeAttemptError";
  }
}

/**
 * Maps a PracticeAttemptError to an HTTP status, so every Practice route maps
 * codes consistently instead of each route inventing its own mapping.
 */
export function practiceAttemptErrorStatus(error: PracticeAttemptError): number {
  switch (error.code) {
    case "FORBIDDEN":
      return 403;
    case "ATTEMPT_NOT_FOUND":
    case "PAPER_NOT_FOUND":
      return 404;
    case "ALREADY_SUBMITTED":
    case "DEADLINE_PASSED":
      return 409;
    case "PAPER_INACTIVE":
    case "INVALID_QUESTION":
    case "INVALID_ANSWER":
    case "UNSUPPORTED_QUESTION_TYPE":
      return 400;
    default:
      return 400;
  }
}

/**
 * Derives the server-authoritative deadline for an attempt.
 *
 * Pure and deterministic: same inputs always produce the same instant, which is
 * what makes the deadline enforceable on every call without storing it.
 */
export function derivePracticeDeadline(
  startedAt: Date,
  durationMinutes: number
): Date {
  return new Date(startedAt.getTime() + durationMinutes * 60_000);
}

/** Milliseconds left, floored at 0. */
export function remainingPracticeMs(deadline: Date, now: Date = new Date()): number {
  return Math.max(0, deadline.getTime() - now.getTime());
}

/**
 * B4 — resolves the authoritative deadline for an attempt.
 *
 * For any attempt created by B4 or later, `serverDeadline` was persisted at
 * start inside the same transaction as the attempt row, so it is the authority
 * and later edits to `PracticePaper.durationMinutes` cannot shift it.
 *
 * ── MIGRATION COMPATIBILITY FALLBACK (B3 attempts only) ──────────────────────
 * `serverDeadline` is nullable solely so pre-B4 rows can be backfilled. If it is
 * still null we fall back to B3's derived value, `startedAt + durationMinutes`.
 * This branch is intentionally isolated in one place so it can be deleted once
 * no B3-era attempt can exist; it must never become the normal path.
 */
export function resolvePracticeDeadline(
  attempt: { startedAt: Date; serverDeadline: Date | null },
  paper: { durationMinutes: number }
): Date {
  if (attempt.serverDeadline) return attempt.serverDeadline;
  return derivePracticeDeadline(attempt.startedAt, paper.durationMinutes);
}

/** True when the attempt predates B4 and is using the derived fallback. */
export function isUsingDerivedDeadline(attempt: { serverDeadline: Date | null }): boolean {
  return attempt.serverDeadline == null;
}

/** Prisma error code for a unique-constraint violation. */
const PRISMA_UNIQUE_VIOLATION = "P2002";

/** Narrows an unknown throw to a Prisma P2002 (unique constraint) error. */
export function isUniqueConstraintError(
  error: unknown,
  target?: string[]
): boolean {
  if (typeof error !== "object" || error === null) return false;
  const err = error as { code?: unknown; meta?: { target?: unknown } };
  if (err.code !== PRISMA_UNIQUE_VIOLATION) return false;
  if (!target || !Array.isArray(err.meta?.target)) return true;
  // Prisma reports the violated columns in meta.target. Only treat the error as
  // "ours" when it is, or when Prisma did not say (older versions omit it).
  const reported = (err.meta?.target as unknown[]).map(String);
  if (reported.length === 0) return true;
  return target.every((t) => reported.includes(t));
}

export interface SavePracticeAnswerInput {
  attemptId: string;
  studentId: string;
  questionIndex: number;
  selectedOptions?: unknown;
  answerText?: string | null;
  numericAnswer?: number | null;
}

export interface QuestionPerformance {
  questionIndex: number;
  type: string | null;
  marks: number;
  marksAwarded: number;
  isCorrect: boolean;
  status: "CORRECT" | "WRONG" | "UNANSWERED";
  /** The student's own submitted answer. Never the authoritative key. */
  studentAnswer: { selectedOptions: string[]; answerText: string | null; numericAnswer: number | null };
  questionText: string;
  options: Array<{ id: string; text: string }>;
}

async function loadAttemptForStudent(attemptId: string, studentId: string) {
  const attempt = await prisma.practiceAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      practicePaperId: true,
      studentId: true,
      attemptNumber: true,
      startedAt: true,
      serverDeadline: true,
      submittedAt: true,
      durationSeconds: true,
      status: true,
      practicePaper: {
        select: {
          id: true,
          title: true,
          practiceCode: true,
          status: true,
          visibility: true,
          ownerStudentId: true,
          durationMinutes: true,
          totalQuestions: true,
          totalMarks: true,
          chapter: true,
          topic: true,
          subject: { select: { name: true } },
          class: { select: { name: true } },
        },
      },
    },
  });

  if (!attempt) {
    throw new PracticeAttemptError("Practice attempt not found.", "ATTEMPT_NOT_FOUND");
  }
  // Ownership enforced server-side, in the service, for every operation.
  if (attempt.studentId !== studentId) {
    throw new PracticeAttemptError("You do not have access to this practice attempt.", "FORBIDDEN");
  }

  return attempt;
}

/**
 * Starts a new attempt, or resumes the student's existing IN_PROGRESS attempt.
 *
 * Resuming rather than always creating keeps `attemptNumber` meaningful and
 * prevents clock-shopping by spamming "start".
 */
export async function startPracticeAttempt(
  paperId: string,
  studentId: string,
  /** Server-derived from the verified session. Used only for the CLASS check. */
  studentClassId?: string | null,
  ipAddress?: string | null
) {
  /*
   * Visibility authorization, not ownership.
   *
   * This previously required OWNERSHIP, which made a CLASS-shared paper
   * discoverable but unattemptable: a classmate could see it in the library and
   * be refused when they pressed Start.
   *
   * `assertCanViewPracticePaper` allows the owner for both visibilities, plus
   * actively-enrolled classmates when visibility is SHARED_CLASS. It still refuses
   * someone else's PRIVATE paper and every cross-class case.
   *
   * What did NOT change: the attempt is created for `studentId` — whoever started
   * it — never for the paper's owner. A classmate gets their OWN attempt and their
   * OWN PracticeResult; the owner's answers and results stay theirs.
   */
  try {
    await assertCanViewPracticePaper(paperId, { studentId, classId: studentClassId ?? null });
  } catch (err) {
    if (err instanceof PracticeVisibilityError) {
      throw new PracticeAttemptError(err.message, err.code as never);
    }
    throw err;
  }

  const paper = await prisma.practicePaper.findUnique({
    where: { id: paperId },
    select: { id: true, status: true, durationMinutes: true },
  });
  if (!paper) {
    throw new PracticeAttemptError("Practice paper not found.", "PAPER_NOT_FOUND");
  }

  if (paper.status !== "ACTIVE") {
    throw new PracticeAttemptError("This practice paper is not active.", "PAPER_INACTIVE");
  }

  const existing = await prisma.practiceAttempt.findFirst({
    where: { practicePaperId: paperId, studentId, status: PracticeAttemptStatus.IN_PROGRESS },
    orderBy: { startedAt: "desc" },
    select: { id: true, startedAt: true, attemptNumber: true },
  });

  if (existing) {
    return getPracticeAttempt(existing.id, studentId);
  }

  // Next attempt number: max+1 for this (paper, student) pair.
  const last = await prisma.practiceAttempt.findFirst({
    where: { practicePaperId: paperId, studentId },
    orderBy: { attemptNumber: "desc" },
    select: { attemptNumber: true },
  });
  const attemptNumber = (last?.attemptNumber ?? 0) + 1;

  const startedAt = new Date();
  // Frozen now, at start, so a later edit to the paper's durationMinutes cannot
  // shift this attempt's time limit.
  const serverDeadline = derivePracticeDeadline(startedAt, paper.durationMinutes);

  // B4: the attempt row and its question snapshot are created in ONE
  // transaction, so an attempt can never exist without a complete snapshot.
  let attemptId: string;
  try {
    attemptId = await prisma.$transaction(async (tx) => {
      const created = await tx.practiceAttempt.create({
        data: {
          practicePaperId: paperId,
          studentId,
          attemptNumber,
          startedAt,
          serverDeadline,
          status: PracticeAttemptStatus.IN_PROGRESS,
        },
        select: { id: true },
      });

      // Snapshot the paper's questions exactly as they are right now. Ordering is
      // deterministic (orderNumber ascending) and displayOrder mirrors orderNumber
      // so the B3 client contract (questionIndex === displayOrder) is unchanged.
      const paperQuestions = await tx.practicePaperQuestion.findMany({
        where: { practicePaperId: paperId },
        select: { id: true, orderNumber: true, marks: true, questionSnapshot: true },
        orderBy: { orderNumber: "asc" },
      });

      for (const q of paperQuestions) {
        await tx.practiceAttemptQuestion.create({
          data: {
            attemptId: created.id,
            practicePaperQuestionId: q.id,
            displayOrder: q.orderNumber,
            // FULL snapshot, including the answer key: grading must never depend
            // on live paper rows. Stripped by the sanitizer on delivery.
            questionSnapshot: q.questionSnapshot as unknown as Prisma.InputJsonValue,
            marks: q.marks,
            // B3 never persisted a separate option ordering; the snapshot's own
            // `options` array already carries the order. Left unset (JSON NULL).
            optionOrder: Prisma.JsonNull,
          },
        });
      }

      return created.id;
    });
  } catch (error) {
    // B4: the unique constraint on (practicePaperId, studentId, attemptNumber)
    // is the authority. A concurrent start that read the same max+1 loses here,
    // and we resume the winner instead of inserting a duplicate. Unrelated
    // unique violations are re-thrown untouched.
    if (isUniqueConstraintError(error, ["practicePaperId", "studentId", "attemptNumber"])) {
      const winner = await prisma.practiceAttempt.findFirst({
        where: { practicePaperId: paperId, studentId },
        orderBy: { attemptNumber: "desc" },
        select: { id: true, status: true },
      });

      if (winner) {
        // Resume semantics identical to B3: an IN_PROGRESS attempt is resumed;
        // otherwise the completed attempt is returned rather than duplicated.
        return getPracticeAttempt(winner.id, studentId);
      }

      // The conflicting row vanished between the insert and this read; surface
      // the real failure rather than silently retrying forever.
      throw error;
    }
    throw error;
  }

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_ATTEMPT_STARTED",
      entityType: "PracticeAttempt",
      entityId: attemptId,
      newValue: { practicePaperId: paperId, attemptNumber },
      ipAddress: ipAddress ?? null,
    }
  );

  return getPracticeAttempt(attemptId, studentId);
}

/**
 * Returns the student-safe delivery payload.
 *
 * B4: questions come from the attempt's immutable PracticeAttemptQuestion
 * snapshot, NEVER from live PracticePaperQuestion rows, so a later paper edit
 * cannot change what an in-progress student sees. The snapshot holds the answer
 * key, so every question still passes through the sanitizer.
 *
 * The client-facing `questionIndex` remains `displayOrder`, which keeps the B3
 * API and UI contract unchanged.
 */
export async function getPracticeAttempt(attemptId: string, studentId: string) {
  const attempt = await loadAttemptForStudent(attemptId, studentId);
  const paper = attempt.practicePaper;

  const [snapshotRows, answerRows, resultRow] = await Promise.all([
    prisma.practiceAttemptQuestion.findMany({
      where: { attemptId },
      select: { displayOrder: true, marks: true, questionSnapshot: true },
      orderBy: { displayOrder: "asc" },
    }),
    prisma.practiceAttemptAnswer.findMany({
      where: { attemptId },
      select: { questionIndex: true, selectedOptions: true, answerText: true, numericAnswer: true },
    }),
    prisma.practiceResult.findUnique({
      where: { attemptId },
      select: { id: true },
    }),
  ]);

  // displayOrder is projected onto `orderNumber` by the sanitizer so the delivered
  // questionIndex === displayOrder, exactly as B3 clients expect.
  const questions: DeliveredPracticeQuestion[] = sanitizePracticeQuestionsForDelivery(
    snapshotRows.map((r) => ({ orderNumber: r.displayOrder, marks: r.marks, questionSnapshot: r.questionSnapshot }))
  );

  const answersByIndex = new Map(answerRows.map((a) => [a.questionIndex, a]));

  // B4: persisted serverDeadline is authoritative. The derived fallback applies
  // only to pre-B4 attempts that were created before the column existed.
  const deadline = resolvePracticeDeadline(attempt, paper);
  const now = new Date();
  const remainingMs = remainingPracticeMs(deadline, now);

  return {
    attempt: {
      id: attempt.id,
      status: attempt.status,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      // Persisted for B4 attempts (authoritative); derived for pre-B4 rows.
      // Either way the client must not treat this as authoritative input — the
      // server re-resolves it on every write.
      serverDeadline: deadline,
      remainingMs,
      hasExpired: remainingMs === 0,
      durationSeconds: attempt.durationSeconds,
    },
    paper: {
      id: paper.id,
      practiceCode: paper.practiceCode,
      title: paper.title,
      chapter: paper.chapter,
      topic: paper.topic,
      durationMinutes: paper.durationMinutes,
      totalQuestions: paper.totalQuestions,
      totalMarks: paper.totalMarks,
      subjectName: paper.subject?.name ?? null,
      className: paper.class?.name ?? null,
    },
    questions,
    answers: Object.fromEntries(
      [...answersByIndex.entries()].map(([idx, ans]) => [
        String(idx),
        serializeStudentAnswer(ans),
      ])
    ),
    resultId: resultRow?.id ?? null,
  };
}

/**
 * Structurally compatible with grading.service's (unexported) RawSnapshotData.
 *
 * Declared locally so the grading input is CONSTRUCTED from the stored snapshot
 * with validated field types, rather than cast blindly into the grader. This
 * keeps the authoritative key intact for grading while guaranteeing the grader
 * only ever sees the shapes it understands.
 */
interface GradingSnapshot {
  customId?: string;
  type?: string;
  topic?: string;
  chapter?: string;
  difficulty?: string;
  marks?: number;
  question?: { text: string; image?: { src: string; alt?: string } };
  options?: Array<{ id: string; text: string; correct?: boolean }>;
  correctAnswer?: string | boolean | number | string[] | { value?: number; tolerance?: number; unit?: string };
  explanation?: string;
}

function toGradingSnapshot(raw: unknown): GradingSnapshot {
  const snap = (raw ?? {}) as Record<string, unknown>;
  const out: GradingSnapshot = {};

  if (typeof snap.customId === "string") out.customId = snap.customId;
  if (typeof snap.type === "string") out.type = snap.type;
  if (typeof snap.topic === "string") out.topic = snap.topic;
  if (typeof snap.chapter === "string") out.chapter = snap.chapter;
  if (typeof snap.difficulty === "string") out.difficulty = snap.difficulty;
  if (typeof snap.marks === "number") out.marks = snap.marks;
  if (typeof snap.explanation === "string") out.explanation = snap.explanation;

  if (snap.question && typeof snap.question === "object" && !Array.isArray(snap.question)) {
    const q = snap.question as Record<string, unknown>;
    if (typeof q.text === "string") {
      out.question = { text: q.text };
      if (q.image && typeof q.image === "object" && !Array.isArray(q.image)) {
        const img = q.image as Record<string, unknown>;
        if (typeof img.src === "string") {
          out.question.image =
            typeof img.alt === "string" ? { src: img.src, alt: img.alt } : { src: img.src };
        }
      }
    }
  }

  if (Array.isArray(snap.options)) {
    out.options = snap.options
      .filter((o): o is Record<string, unknown> => !!o && typeof o === "object")
      .map((o) => ({
        id: String(o.id ?? ""),
        text: String(o.text ?? ""),
        correct: o.correct === true,
      }));
  }

  const ca = snap.correctAnswer;
  if (
    typeof ca === "string" ||
    typeof ca === "boolean" ||
    typeof ca === "number" ||
    Array.isArray(ca) ||
    (ca !== null && typeof ca === "object")
  ) {
    out.correctAnswer = ca as GradingSnapshot["correctAnswer"];
  }

  return out;
}

/**
 * Validates a submitted answer against the real question type.
 *
 * Rejecting mismatched shapes here matters: a client could otherwise post
 * `numericAnswer` to an MCQ (harmless) or, worse, post nothing and have a
 * `UNANSWERED` recorded as an explicit wrong answer. Only the student's own
 * answer payload is ever accepted — never marks, isCorrect, grade, or AI fields.
 */
/**
 * Maximum stored length for a typed Practice answer. Mirrors the official exam
 * autosave cap so the limit is identical across both domains.
 */
const MAX_TEXT_ANSWER_LENGTH = 10_000;

function validateAnswerShape(
  type: string,
  input: { selectedOptions?: unknown; answerText?: string | null; numericAnswer?: number | null }
): { selectedOptions: string[]; answerText: string | null; numericAnswer: number | null } {
  const selectedOptions = Array.isArray(input.selectedOptions)
    ? input.selectedOptions.filter((v): v is string => typeof v === "string")
    : [];

  if (type === "mcq" || type === "true_false") {
    if (selectedOptions.length > 1) {
      throw new PracticeAttemptError(
        `A ${type} question accepts exactly one selected option.`,
        "INVALID_ANSWER"
      );
    }
    return { selectedOptions, answerText: null, numericAnswer: null };
  }

  if (type === "multiple_correct") {
    return {
      selectedOptions: [...new Set(selectedOptions)],
      answerText: null,
      numericAnswer: null,
    };
  }

  if (type === "numerical") {
    const value = input.numericAnswer;
    if (value === undefined || value === null) {
      return { selectedOptions: [], answerText: null, numericAnswer: null };
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new PracticeAttemptError("Numerical answer must be a finite number.", "INVALID_ANSWER");
    }
    return { selectedOptions: [], answerText: null, numericAnswer: value };
  }

  /*
   * Typed text answers.
   *
   * `answerText` existed on PracticeAttemptAnswer and was accepted at the HTTP
   * boundary, but every branch above hard-forced it to null, so it was dead: a
   * typed Practice answer could be sent and silently discarded. These two branches
   * are what make it live.
   *
   * FILL_IN_BLANK is deterministic and is graded by the SHARED grader
   * (grading.service -> gradeFillInBlank), so Practice and official mark a blank
   * by exactly the same normalisation rules. One implementation, one set of rules.
   *
   * LONG_ANSWER / SHORT_ANSWER are accepted and persisted verbatim. Practice runs
   * no AI evaluator, so nothing here produces marks from them: the answer is
   * stored for the student to read back, and the grader returns UNANSWERED for
   * them (grading.service has no text-essay branch). That is deliberate — it
   * keeps Practice entirely clear of the official AI-evaluation-and-review
   * surface, so a Practice paper can never acquire a marks path that bypasses
   * `isAttemptSubjectiveReviewComplete`.
   *
   * Selecting options on a text question, or typing on a selection question, is
   * silently ignored rather than rejected: the payload is cleared to the shape
   * this type actually uses, so a stale field from a previous question type can
   * never leak into grading.
   */
  if (type === "fill_in_blank" || type === "long_answer" || type === "short_answer") {
    const raw = input.answerText;
    const text = typeof raw === "string" ? raw : null;

    // Bound the stored text. 10,000 matches the official autosave contract so a
    // student moving between official and Practice sees the same limit.
    if (text !== null && text.length > MAX_TEXT_ANSWER_LENGTH) {
      throw new PracticeAttemptError(
        `Answer is too long (maximum ${MAX_TEXT_ANSWER_LENGTH} characters).`,
        "INVALID_ANSWER"
      );
    }

    // A whitespace-only answer is stored as null so it counts as UNANSWERED
    // rather than as a submitted-but-empty answer.
    const trimmed = text === null ? null : text.trim();
    return {
      selectedOptions: [],
      answerText: trimmed === null || trimmed.length === 0 ? null : trimmed,
      numericAnswer: null,
    };
  }

  throw new PracticeAttemptError(
    `Question type "${type}" is not supported for automatic Practice grading.`,
    "UNSUPPORTED_QUESTION_TYPE"
  );
}

/**
 * Autosaves one answer.
 *
 * B4: the target question is resolved from the attempt's immutable
 * PracticeAttemptQuestion snapshot via (attemptId, displayOrder), and the answer
 * stores `practiceAttemptQuestionId` as its authoritative identity. Answers are
 * therefore no longer resolved against live PracticePaperQuestion rows, so a
 * later paper edit cannot misattribute a stored answer.
 *
 * RESIDUAL CONCURRENCY LIMITATION (documented, not fixed here):
 * `questionIndex` still has no unique constraint, and B4 deliberately keeps it
 * only as a display field. The lookup below is therefore read-then-write rather
 * than a true `upsert`. Two genuinely concurrent POSTs for the same
 * (attempt, displayOrder) can still create two rows. The database cannot prevent
 * this because the stable key is `practiceAttemptQuestionId`, which is nullable
 * for backfill and does not carry a unique constraint of its own. This is
 * acceptable for sequential autosave (the only pattern the runner produces, and
 * it is debounced) but must be revisited if concurrent multi-tab answering is
 * ever supported. Do not describe the application layer as race-free.
 */
export async function savePracticeAnswer(input: SavePracticeAnswerInput) {
  const attempt = await loadAttemptForStudent(input.attemptId, input.studentId);
  const paper = attempt.practicePaper;

  if (attempt.status !== PracticeAttemptStatus.IN_PROGRESS) {
    throw new PracticeAttemptError(
      "This attempt has already been finalized.",
      "ALREADY_SUBMITTED"
    );
  }

  // Resolved from persisted data on every write; a client deadline is ignored.
  // B4: attempt.serverDeadline is authoritative, so editing the paper's
  // durationMinutes cannot extend or shorten an attempt that is already running.
  const deadline = resolvePracticeDeadline(attempt, paper);
  if (new Date() > deadline) {
    throw new PracticeAttemptError(
      "Time limit has expired. This attempt can no longer accept answers.",
      "DEADLINE_PASSED"
    );
  }

  // B4: the target is resolved from the attempt's own immutable snapshot, scoped
  // by attemptId. questionIndex is client-supplied, so it is bounds-checked
  // against the snapshot; it can never address another attempt or another paper.
  const question = await prisma.practiceAttemptQuestion.findFirst({
    where: { attemptId: input.attemptId, displayOrder: input.questionIndex },
    select: { id: true, marks: true, questionSnapshot: true },
  });

  if (!question) {
    throw new PracticeAttemptError(
      `Question ${input.questionIndex} does not belong to this practice attempt.`,
      "INVALID_QUESTION"
    );
  }

  const type =
    typeof (question.questionSnapshot as Record<string, unknown>)?.type === "string"
      ? String((question.questionSnapshot as Record<string, unknown>).type)
      : "";

  const answer = validateAnswerShape(type, input);

  const existing = await prisma.practiceAttemptAnswer.findFirst({
    where: { attemptId: input.attemptId, questionIndex: input.questionIndex },
    select: { id: true },
  });


  if (existing) {
    await prisma.practiceAttemptAnswer.update({
      where: { id: existing.id },
      data: {
        practiceAttemptQuestionId: question.id,
        selectedOptions: answer.selectedOptions as unknown as Prisma.InputJsonValue,
        answerText: answer.answerText,
        numericAnswer: answer.numericAnswer,
        answeredAt: new Date(),
        // Correctness/marks are recomputed at submit; never client-supplied.
      },
    });
  } else {
    await prisma.practiceAttemptAnswer.create({
      data: {
        attemptId: input.attemptId,
        // B4: authoritative question identity. questionIndex is retained purely
        // as the B3-compatible display index and mirrors displayOrder.
        practiceAttemptQuestionId: question.id,
        questionIndex: input.questionIndex,
        selectedOptions: answer.selectedOptions as unknown as Prisma.InputJsonValue,
        answerText: answer.answerText,
        numericAnswer: answer.numericAnswer,
        // isCorrect / marksAwarded intentionally left at their defaults here.
      },
    });
  }

  return { questionIndex: input.questionIndex, savedAt: new Date() };
}

/**
 * Submits and grades an attempt, then creates exactly one PracticeResult.
 *
 * IDEMPOTENT: re-submitting an already-submitted attempt returns the existing
 * result rather than creating a second one. `PracticeResult.attemptId` is
 * @unique, and the pre-check makes the common path a clean no-op.
 */
export async function submitPracticeAttempt(
  attemptId: string,
  studentId: string,
  ipAddress?: string | null
) {
  const attempt = await loadAttemptForStudent(attemptId, studentId);
  const paper = attempt.practicePaper;

  // Idempotency first: an already-graded attempt returns its existing result.
  const existingResult = await prisma.practiceResult.findUnique({
    where: { attemptId },
  });

  if (existingResult && attempt.status === PracticeAttemptStatus.SUBMITTED) {
    return { resultId: existingResult.id, alreadySubmitted: true, result: existingResult };
  }

  // Submissions are still accepted after the deadline — they must be, otherwise
  // an expired attempt could never be finalized. Deadlines gate ANSWERS, not
  // finalization.
  const deadline = resolvePracticeDeadline(attempt, paper);
  const submittedAt = new Date();
  const wasExpired = submittedAt > deadline;

  // B4 — CRITICAL: grading reads the attempt's own immutable snapshot, never the
  // live PracticePaperQuestion rows. A later paper edit (reorder, removal, text
  // or answer change, marks change) therefore CANNOT alter how an already-started
  // attempt is graded. This is the whole point of the snapshot model.
  const [snapshotRows, answerRows] = await Promise.all([
    prisma.practiceAttemptQuestion.findMany({
      where: { attemptId },
      select: { id: true, displayOrder: true, marks: true, questionSnapshot: true },
      orderBy: { displayOrder: "asc" },
    }),
    prisma.practiceAttemptAnswer.findMany({
      where: { attemptId },
      select: {
        id: true,
        practiceAttemptQuestionId: true,
        questionIndex: true,
        selectedOptions: true,
        answerText: true,
        numericAnswer: true,
      },
    }),
  ]);

  // Join on the authoritative B4 key. questionIndex is a fallback ONLY for
  // pre-B4 answers whose practiceAttemptQuestionId was left NULL (the migration
  // intentionally does not invent mappings for answers it cannot resolve).
  const answersByQuestionId = new Map(
    answerRows
      .filter((a) => a.practiceAttemptQuestionId)
      .map((a) => [a.practiceAttemptQuestionId as string, a])
  );
  const legacyAnswersByIndex = new Map(
    answerRows
      .filter((a) => !a.practiceAttemptQuestionId)
      .map((a) => [a.questionIndex, a])
  );

  let rawMarks = 0;
  let maximumMarks = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  const performance: QuestionPerformance[] = [];

  for (const row of snapshotRows) {
    const snapshot = (row.questionSnapshot ?? {}) as Record<string, unknown>;
    const type = typeof snapshot.type === "string" ? snapshot.type : "";
    // The snapshot's own marks is the frozen authority; the row column is the
    // backstop for a snapshot that predates normalisation.
    const maxMarks = typeof snapshot.marks === "number" ? snapshot.marks : row.marks;
    maximumMarks += maxMarks;

    const studentRow =
      answersByQuestionId.get(row.id) ?? legacyAnswersByIndex.get(row.displayOrder);
    const studentAnswer = serializeStudentAnswer(studentRow ?? null);

    // Authoritative grading inputs come from the DB snapshot and the stored
    // answer only. Nothing from the request body reaches this calculation.
    const gradingSnapshot = toGradingSnapshot(snapshot);
    const evaluation = evaluateQuestionAnswer(
      gradingSnapshot,
      {
        selectedOptions: studentAnswer.selectedOptions,
        answerText: studentAnswer.answerText ?? undefined,
        numericAnswer: studentAnswer.numericAnswer,
      },
      false,
      0
    );

    rawMarks += evaluation.marksAwarded;

    if (evaluation.status === "CORRECT") correctCount += 1;
    else if (evaluation.status === "WRONG") wrongCount += 1;
    else unansweredCount += 1;

    const options = Array.isArray(snapshot.options)
      ? (snapshot.options as Array<Record<string, unknown>>)
          .filter((o) => o && typeof o === "object")
          .map((o) => ({ id: String(o.id ?? ""), text: String(o.text ?? "") }))
      : [];

    performance.push({
      questionIndex: row.displayOrder,
      type: type || null,
      marks: maxMarks,
      marksAwarded: evaluation.marksAwarded,
      isCorrect: evaluation.isCorrect,
      status: evaluation.status,
      studentAnswer,
      questionText:
        typeof (snapshot.question as Record<string, unknown> | undefined)?.text === "string"
          ? String((snapshot.question as Record<string, unknown>).text)
          : "",
      options,
    });

    // Persist per-question outcome so the result view is stable. Scoped by the
    // authoritative B4 key when present, falling back to the display index for
    // legacy rows.
    if (studentRow) {
      await prisma.practiceAttemptAnswer.updateMany({
        where: studentRow.practiceAttemptQuestionId
          ? { id: studentRow.id ?? undefined, practiceAttemptQuestionId: studentRow.practiceAttemptQuestionId }
          : { attemptId, questionIndex: row.displayOrder },
        data: { isCorrect: evaluation.isCorrect, marksAwarded: evaluation.marksAwarded },
      });
    }
  }

  const percentage = maximumMarks > 0 ? (rawMarks / maximumMarks) * 100 : 0;
  const { grade, performanceLabel } = determineGrade(percentage, []);
  const passed = percentage >= 80;

  // Build structured diagnostic feedback from question outcomes for the practice result view.
  const topicBuckets = new Map<string, { total: number; correct: number }>();
  snapshotRows.forEach((row, idx) => {
    const snap = row.questionSnapshot as Record<string, unknown> | null;
    const topic = (typeof snap?.topic === "string" && snap.topic.trim()) || paper.topic || "General";
    const bucket = topicBuckets.get(topic) ?? { total: 0, correct: 0 };
    bucket.total += 1;
    if (performance[idx]?.isCorrect) bucket.correct += 1;
    topicBuckets.set(topic, bucket);
  });

  const strengths: string[] = [];
  const focusAreas: string[] = [];
  for (const [topic, stats] of topicBuckets.entries()) {
    const acc = Math.round((stats.correct / Math.max(1, stats.total)) * 100);
    if (acc >= 80) {
      strengths.push(`${topic} (${acc}% accuracy)`);
    } else {
      focusAreas.push(`${topic} (${stats.correct}/${stats.total} correct — ${acc}%)`);
    }
  }

  const aiTutorFeedback = {
    summary:
      percentage >= 90
        ? `Strong mastery on ${paper.title}. Keep reinforcing speed and edge-case accuracy.`
        : percentage >= 80
        ? `Solid performance on ${paper.title}. Review the ${wrongCount + unansweredCount} missed or skipped question(s) to push past 90%.`
        : `Good practice run on ${paper.title}. Focus on rebuilding fundamentals in your weaker topics before retrying.`,
    strengths,
    focusAreas,
    studyTips:
      focusAreas.length > 0
        ? [
            `Re-read explanations for missed questions in ${focusAreas[0].split(" (")[0]}.`,
            unansweredCount > 0
              ? `Try attempting all ${unansweredCount} skipped question(s) without time pressure.`
              : "Review each wrong option to understand the underlying misconception.",
          ]
        : [
            "Challenge yourself with a higher-difficulty practice paper next.",
            "Try timed mode to sharpen recall speed.",
          ],
  };

  const durationSeconds = Math.max(
    0,
    Math.round((submittedAt.getTime() - attempt.startedAt.getTime()) / 1000)
  );

  const result = await prisma.$transaction(async (tx) => {
    // Re-check inside the transaction so two concurrent submits cannot both win.
    const raced = await tx.practiceResult.findUnique({ where: { attemptId } });
    if (raced) return raced;

    await tx.practiceAttempt.update({
      where: { id: attemptId },
      data: {
        status: PracticeAttemptStatus.SUBMITTED,
        submittedAt,
        durationSeconds,
      },
    });

    return tx.practiceResult.create({
      data: {
        attemptId,
        studentId,
        practicePaperId: paper.id,
        rawMarks,
        maximumMarks,
        percentage,
        grade,
        performanceLabel,
        passed,
        correctCount,
        wrongCount,
        unansweredCount,
        aiTutorFeedback,
        // Server-controlled and structurally isolated: PracticeResult is a
        // separate table from the official Result, and this column is never read
        // by any official metric query.
        isOfficial: false,
      },
    });
  });

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_ATTEMPT_SUBMITTED",
      entityType: "PracticeAttempt",
      entityId: attemptId,
      newValue: {
        resultId: result.id,
        rawMarks,
        maximumMarks,
        percentage,
        wasExpired,
      },
      ipAddress: ipAddress ?? null,
    }
  );

  return { resultId: result.id, alreadySubmitted: false, result };
}

/**
 * Returns a student-owned PracticeResult with conservative question-level detail.
 *
 * The answer key is intentionally NOT returned. The student already saw their own
 * answer; showing the authoritative key is a later feature, not a B3 requirement.
 */
export async function getPracticeResult(resultId: string, studentId: string) {
  const result = await prisma.practiceResult.findUnique({
    where: { id: resultId },
    select: {
      id: true,
      attemptId: true,
      practicePaperId: true,
      studentId: true,
      rawMarks: true,
      maximumMarks: true,
      percentage: true,
      grade: true,
      performanceLabel: true,
      passed: true,
      correctCount: true,
      wrongCount: true,
      unansweredCount: true,
      aiTutorFeedback: true,
      isOfficial: true,
      createdAt: true,
      practicePaper: {
        select: {
          id: true,
          title: true,
          practiceCode: true,
          chapter: true,
          topic: true,
          totalQuestions: true,
          totalMarks: true,
          durationMinutes: true,
          subject: { select: { name: true } },
          class: { select: { name: true } },
        },
      },
      attempt: {
        select: { attemptNumber: true, startedAt: true, submittedAt: true, durationSeconds: true },
      },
    },
  });

  if (!result) {
    throw new PracticeAttemptError("Practice result not found.", "ATTEMPT_NOT_FOUND");
  }

  // Ownership check on the result's own studentId — no extra round trip.
  if (result.studentId !== studentId) {
    throw new PracticeAttemptError("You do not have access to this practice result.", "FORBIDDEN");
  }

  // B4 — CRITICAL: question-level history is reconstructed from the attempt's
  // immutable snapshot, never from live PracticePaperQuestion. A later paper edit
  // must not change what a historical result displays.
  const [snapshotRows, answerRows] = await Promise.all([
    prisma.practiceAttemptQuestion.findMany({
      where: { attemptId: result.attemptId },
      select: { id: true, displayOrder: true, marks: true, questionSnapshot: true },
      orderBy: { displayOrder: "asc" },
    }),
    prisma.practiceAttemptAnswer.findMany({
      where: { attemptId: result.attemptId },
      select: {
        id: true,
        practiceAttemptQuestionId: true,
        questionIndex: true,
        selectedOptions: true,
        answerText: true,
        numericAnswer: true,
        isCorrect: true,
        marksAwarded: true,
      },
    }),
  ]);

  const answersByQuestionId = new Map(
    answerRows
      .filter((a) => a.practiceAttemptQuestionId)
      .map((a) => [a.practiceAttemptQuestionId as string, a])
  );
  const legacyAnswersByIndex = new Map(
    answerRows
      .filter((a) => !a.practiceAttemptQuestionId)
      .map((a) => [a.questionIndex, a])
  );
  const delivered = sanitizePracticeQuestionsForDelivery(
    snapshotRows.map((r) => ({
      orderNumber: r.displayOrder,
      marks: r.marks,
      questionSnapshot: r.questionSnapshot,
    }))
  );

  const questions = delivered.map((q, i) => {
    const stored =
      answersByQuestionId.get(snapshotRows[i].id) ?? legacyAnswersByIndex.get(q.questionIndex);
    return stripAnswerKeyDeep({
      questionIndex: q.questionIndex,
      type: q.type,
      questionText: q.question.text,
      options: q.options,
      marks: q.marks,
      marksAwarded: stored?.marksAwarded ?? 0,
      isCorrect: stored?.isCorrect ?? null,
      studentAnswer: serializeStudentAnswer(stored ?? null),
    });
  });

  return {
    result: {
      id: result.id,
      attemptId: result.attemptId,
      rawMarks: result.rawMarks,
      maximumMarks: result.maximumMarks,
      percentage: result.percentage,
      grade: result.grade,
      performanceLabel: result.performanceLabel,
      passed: result.passed,
      correctCount: result.correctCount,
      wrongCount: result.wrongCount,
      unansweredCount: result.unansweredCount,
      aiTutorFeedback: result.aiTutorFeedback,
      // Surfaced so the UI can be explicit that this is never official.
      isOfficial: result.isOfficial,
      createdAt: result.createdAt,
    },
    paper: result.practicePaper,
    attempt: result.attempt,
    questions,
  };
}

export const practiceAttemptService = {
  startPracticeAttempt,
  getPracticeAttempt,
  savePracticeAnswer,
  submitPracticeAttempt,
  getPracticeResult,
  derivePracticeDeadline,
  remainingPracticeMs,
};

export { practicePaperService };
export default practiceAttemptService;
