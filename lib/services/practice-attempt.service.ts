import prisma from "@/lib/prisma";
import { Prisma, PracticeAttemptStatus } from "@prisma/client";
import {
  getOwnedPracticePaper,
  practicePaperService,
} from "./practice-paper.service";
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
  ipAddress?: string | null
) {
  // Throws PAPER_NOT_FOUND / FORBIDDEN if the student does not own this paper.
  const paper = await getOwnedPracticePaper(paperId, studentId);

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

  const attempt = await prisma.practiceAttempt.create({
    data: {
      practicePaperId: paperId,
      studentId,
      attemptNumber,
      startedAt,
      status: PracticeAttemptStatus.IN_PROGRESS,
    },
    select: { id: true },
  });

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_ATTEMPT_STARTED",
      entityType: "PracticeAttempt",
      entityId: attempt.id,
      newValue: { practicePaperId: paperId, attemptNumber },
      ipAddress: ipAddress ?? null,
    }
  );

  return getPracticeAttempt(attempt.id, studentId);
}

/**
 * Returns the student-safe delivery payload.
 *
 * Every question passes through the sanitizer, so no answer key, correct flag,
 * explanation, or rubric can leave the server through this route.
 */
export async function getPracticeAttempt(attemptId: string, studentId: string) {
  const attempt = await loadAttemptForStudent(attemptId, studentId);
  const paper = attempt.practicePaper;

  const [questionRows, answerRows, resultRow] = await Promise.all([
    prisma.practicePaperQuestion.findMany({
      where: { practicePaperId: paper.id },
      select: { orderNumber: true, marks: true, questionSnapshot: true },
      orderBy: { orderNumber: "asc" },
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

  const questions: DeliveredPracticeQuestion[] = sanitizePracticeQuestionsForDelivery(questionRows);

  const answersByIndex = new Map(answerRows.map((a) => [a.questionIndex, a]));

  const deadline = derivePracticeDeadline(attempt.startedAt, paper.durationMinutes);
  const now = new Date();
  const remainingMs = remainingPracticeMs(deadline, now);

  return {
    attempt: {
      id: attempt.id,
      status: attempt.status,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      // Server-derived. The client must not treat this as authoritative input;
      // the server re-derives it on every write.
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

  throw new PracticeAttemptError(
    `Question type "${type}" is not supported for automatic Practice grading in B3.`,
    "UNSUPPORTED_QUESTION_TYPE"
  );
}

/**
 * Autosaves one answer.
 *
 * SCHEMA LIMITATION (B4 must address before Practice paper EDITING exists):
 * `PracticeAttemptAnswer` has no `@@unique([attemptId, questionIndex])` and
 * answers are keyed by a POSITIONAL index rather than a stable question id. We
 * therefore cannot use a Prisma `upsert` (no unique input to target) and instead
 * do read-then-write, matching the official `saveAttemptAnswer` approach
 * (exam-attempt.service.ts:378-408). For sequential autosave this is correct; a
 * truly concurrent double-POST could still insert twice, which the missing
 * unique constraint cannot prevent at the application layer.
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

  // Re-derived from persisted data on every write. A client deadline is ignored.
  const deadline = derivePracticeDeadline(attempt.startedAt, paper.durationMinutes);
  if (new Date() > deadline) {
    throw new PracticeAttemptError(
      "Time limit has expired. This attempt can no longer accept answers.",
      "DEADLINE_PASSED"
    );
  }

  // questionIndex is client-supplied, so it is bounds-checked against the real
  // paper contents. It can never address another paper's questions.
  const question = await prisma.practicePaperQuestion.findFirst({
    where: { practicePaperId: paper.id, orderNumber: input.questionIndex },
    select: { id: true, marks: true, questionSnapshot: true },
  });

  if (!question) {
    throw new PracticeAttemptError(
      `Question ${input.questionIndex} does not belong to this practice paper.`,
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
  const deadline = derivePracticeDeadline(attempt.startedAt, paper.durationMinutes);
  const submittedAt = new Date();
  const wasExpired = submittedAt > deadline;

  const [questionRows, answerRows] = await Promise.all([
    prisma.practicePaperQuestion.findMany({
      where: { practicePaperId: paper.id },
      select: { orderNumber: true, marks: true, questionSnapshot: true },
      orderBy: { orderNumber: "asc" },
    }),
    prisma.practiceAttemptAnswer.findMany({
      where: { attemptId },
      select: {
        questionIndex: true,
        selectedOptions: true,
        answerText: true,
        numericAnswer: true,
      },
    }),
  ]);

  const answersByIndex = new Map(answerRows.map((a) => [a.questionIndex, a]));

  let rawMarks = 0;
  let maximumMarks = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  const performance: QuestionPerformance[] = [];

  for (const row of questionRows) {
    const snapshot = (row.questionSnapshot ?? {}) as Record<string, unknown>;
    const type = typeof snapshot.type === "string" ? snapshot.type : "";
    const maxMarks = typeof snapshot.marks === "number" ? snapshot.marks : row.marks;
    maximumMarks += maxMarks;

    const studentRow = answersByIndex.get(row.orderNumber);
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
      questionIndex: row.orderNumber,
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

    // Persist per-question outcome so the result view is stable.
    if (studentRow) {
      await prisma.practiceAttemptAnswer.updateMany({
        where: { attemptId, questionIndex: row.orderNumber },
        data: { isCorrect: evaluation.isCorrect, marksAwarded: evaluation.marksAwarded },
      });
    }
  }

  const percentage = maximumMarks > 0 ? (rawMarks / maximumMarks) * 100 : 0;
  const { grade, performanceLabel } = determineGrade(percentage, []);
  const passed = percentage >= 80;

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

  const [questionRows, answerRows] = await Promise.all([
    prisma.practicePaperQuestion.findMany({
      where: { practicePaperId: result.practicePaperId },
      select: { orderNumber: true, marks: true, questionSnapshot: true },
      orderBy: { orderNumber: "asc" },
    }),
    prisma.practiceAttemptAnswer.findMany({
      where: { attemptId: result.attemptId },
      select: {
        questionIndex: true,
        selectedOptions: true,
        answerText: true,
        numericAnswer: true,
        isCorrect: true,
        marksAwarded: true,
      },
    }),
  ]);

  const answersByIndex = new Map(answerRows.map((a) => [a.questionIndex, a]));
  const delivered = sanitizePracticeQuestionsForDelivery(questionRows);

  const questions = delivered.map((q) => {
    const stored = answersByIndex.get(q.questionIndex);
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
