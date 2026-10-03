import prisma from "@/lib/prisma";
import { Prisma, PracticeSourceType, PracticeVisibility, PaperStatus } from "@prisma/client";
import { parseAndValidateExamHtml, type ImportedQuestion } from "./exam-importer.service";
import { sanitizeQuestionHtml } from "./sanitizer.service";
import {
  validatePracticeQuestion,
  PRACTICE_AUTO_GRADED_QUESTION_TYPES,
  PRACTICE_DEFERRED_GRADING_TYPES,
} from "./practice-question-validation.service";
import { generatePracticeCode } from "./roll.service";
import { logAudit } from "./audit.service";

/**
 * B3 — Practice Paper service (student-authored, self-paced).
 *
 * ISOLATION CONTRACT
 * This module reads and writes ONLY the five Practice models:
 *   PracticePaper, PracticePaperQuestion, PracticeAttempt,
 *   PracticeAttemptAnswer, PracticeResult (the latter three via the attempt
 *   service, not here).
 *
 * It must never create or read: Question, QuestionPaper, Exam, ExamAssignment,
 * ExamAttempt, Result, Attendance. Nothing in this file imports retake.service,
 * grading.service's result creation, or the official result-eligibility gate.
 * `tests/practice-isolation.test.ts` enforces this by asserting the official
 * Prisma delegates are never called during the Practice lifecycle.
 */

export interface ImportPracticePaperInput {
  htmlContent: string;
  /** Authenticated owner. Server-derived from the session, never from the body. */
  studentId: string;
  /** The student's own class, from the session. */
  studentClassId: string | null;
  ipAddress?: string | null;
}

/**
 * B6.3.1 — a question that was parsed successfully but deliberately NOT added to
 * the Practice paper, with the reason stated per question.
 *
 * The import contract is "never silently": a student must be able to see exactly
 * which questions were dropped and why, not just a count.
 */
export interface ExcludedPracticeQuestion {
  /** 1-based position in the SOURCE file, so it is findable by the student. */
  questionNumber: number;
  customId: string;
  type: string;
  reason: string;
}

export class PracticeImportError extends Error {
  constructor(
    message: string,
    readonly code:
      | "INVALID_PAPER"
      | "EMPTY_PAPER"
      | "PAPER_NOT_FOUND"
      | "FORBIDDEN"
      | "UNSUPPORTED"
      // B5 metadata editing
      | "INVALID_METADATA"
      | "PAPER_ARCHIVED"
      // B5 question authoring
      | "QUESTION_NOT_FOUND"
      | "INVALID_QUESTION"
      | "INVALID_ORDER"
      // B6.3.1 — objective-only enforcement
      | "DEFERRED_QUESTION_TYPE"
      // B6.3.2 — a concurrent mutation won the race
      | "PAPER_CONFLICT"
  ) {
    super(message);
    this.name = "PracticeImportError";
  }
}

/** Safe, student-facing projection of a PracticePaper. Never includes snapshots. */
export interface PracticePaperSummary {
  id: string;
  practiceCode: string;
  title: string;
  description: string | null;
  instructions: string | null;
  chapter: string | null;
  topic: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  sourceType: PracticeSourceType;
  visibility: PracticeVisibility;
  status: PaperStatus;
  className: string | null;
  subjectName: string | null;
  createdAt: Date;
  attemptsCount: number;
  resultsCount: number;
  lastAttemptStatus: string | null;
  lastResultId: string | null;
}

const paperSummarySelect = {
  id: true,
  practiceCode: true,
  title: true,
  description: true,
  instructions: true,
  chapter: true,
  topic: true,
  totalQuestions: true,
  totalMarks: true,
  durationMinutes: true,
  sourceType: true,
  visibility: true,
  status: true,
  createdAt: true,
  class: { select: { name: true } },
  subject: { select: { name: true } },
  _count: { select: { attempts: true, results: true } },
} satisfies Prisma.PracticePaperSelect;

type PaperSummaryRow = Prisma.PracticePaperGetPayload<{ select: typeof paperSummarySelect }>;

function toSummary(
  row: PaperSummaryRow,
  extras?: { lastAttemptStatus?: string | null; lastResultId?: string | null }
): PracticePaperSummary {
  return {
    id: row.id,
    practiceCode: row.practiceCode,
    title: row.title,
    description: row.description,
    instructions: row.instructions,
    chapter: row.chapter,
    topic: row.topic,
    totalQuestions: row.totalQuestions,
    totalMarks: row.totalMarks,
    durationMinutes: row.durationMinutes,
    sourceType: row.sourceType,
    visibility: row.visibility,
    status: row.status,
    className: row.class?.name ?? null,
    subjectName: row.subject?.name ?? null,
    createdAt: row.createdAt,
    attemptsCount: row._count.attempts,
    resultsCount: row._count.results,
    lastAttemptStatus: extras?.lastAttemptStatus ?? null,
    lastResultId: extras?.lastResultId ?? null,
  };
}

/**
 * Resolves a subject WITHOUT creating one.
 *
 * `createQuestionPaper` (question-paper.service.ts) auto-creates a missing
 * Subject. Practice deliberately does not: B3 must not invent academic metadata,
 * so an unresolvable subject simply leaves `subjectId` null and the paper stays
 * usable.
 */
async function resolveSubjectId(subjectName: string | undefined): Promise<string | null> {
  if (!subjectName || subjectName.trim().length === 0) return null;
  const subject = await prisma.subject.findFirst({
    where: {
      OR: [
        { code: { equals: subjectName.trim(), mode: "insensitive" } },
        { name: { equals: subjectName.trim(), mode: "insensitive" } },
        { name: { contains: subjectName.trim(), mode: "insensitive" } },
      ],
    },
    select: { id: true },
  });
  return subject?.id ?? null;
}

/**
 * B6.2 — the only question types whose stored snapshot carries an options array.
 *
 * In lockstep with the validator's option rules (mcq => exactly one correct,
 * multiple_correct => at least one correct) and with the grader, which resolves
 * an MCQ by matching the selected option id against `options[].correct`.
 */
const OPTION_BASED_QUESTION_TYPES: readonly string[] = ["mcq", "multiple_correct"];

/**
 * Builds the canonical Practice question snapshot.
 *
 * This deliberately mirrors question-paper.service.ts:135-151, which is the
 * shape `evaluateQuestionAnswer` (grading.service.ts:94) is written against.
 *
 * The normalization below is NOT optional. The HTML importer emits a field named
 * `answer`, but the grader reads `snapshot.correctAnswer`. Without mapping
 * `answer` -> `correctAnswer`, true/false and numerical questions silently grade
 * as WRONG for every student (their expected value resolves to `undefined`/`0`).
 * MCQ and multiple_correct happen to survive via the `options[].correct`
 * fallback, which is exactly why this bug is easy to miss.
 *
 * B6.1 — HTML SANITIZATION (security invariant)
 * This is the single function every persisted `PracticePaperQuestion` row passes
 * through, so it is the only correct place to enforce "no Practice question ever
 * stores executable HTML". `question.text`, `explanation` and `options[].text`
 * are run through the canonical `sanitizeQuestionHtml` BEFORE they are written.
 *
 * Why here rather than at each call site:
 *   - The B5 authoring routes (add + update) do NOT go through the HTML importer,
 *     which is what made the raw `dangerouslySetInnerHTML` render sites
 *     (app/practice/[id]/page.tsx, app/practice/result/[id]/page.tsx,
 *     components/practice/practice-paper-editor.tsx) reachable.
 *   - The import path already sanitizes inside `parseAndValidateExamHtml`.
 *     `sanitizeQuestionHtml` is idempotent, so double-sanitizing an already-clean
 *     import is a verified no-op rather than a second, divergent rule.
 *   - Hooking the builder makes the guarantee structural: a future write path
 *     cannot forget to sanitize, because there is nowhere else to persist from.
 *
 * Answer semantics are deliberately untouched: `opt.id`, `opt.correct` and
 * `question.answer` are NOT sanitized or rewritten, so `correctAnswer` derivation
 * and grading are bit-for-bit unchanged. Validation is also untouched — it still
 * runs on the raw authored input before this function is called, so the set of
 * accepted/rejected questions is exactly as before.
 */
export function buildPracticeQuestionSnapshot(
  question: ImportedQuestion,
  index: number,
  fallbackTopic: string | null,
  fallbackChapter: string | null
): Record<string, unknown> {
  // B6.2 — only the two option-based types may carry options.
  //
  // The PATCH path MERGES a patch onto the existing authored question, so a
  // client that omits `options` when switching mcq -> numerical would otherwise
  // leave the old MCQ options in the stored snapshot, where they are meaningless
  // and are still rendered by the runner. Gating here rather than trusting the
  // client makes "the snapshot matches the selected type" a structural property.
  //
  // This cannot change grading: `correctAnswer` is derived from `options` only
  // for the two option-based types (below), and for every other type from
  // `question.answer`, so dropping options is inert for them.
  const optionInput = OPTION_BASED_QUESTION_TYPES.includes(question.type)
    ? (question.options ?? [])
    : [];

  const options = optionInput.map((opt) => ({
    id: opt.id,
    // B6.1: option text is author-supplied rich text, sanitized before persist.
    // `id` and `correct` are left exactly as-is — they carry answer semantics.
    text: sanitizeQuestionHtml(opt.text),
    // Retained deliberately: this is the authoritative key used for grading.
    correct: Boolean(opt.correct),
  }));

  let correctAnswer: unknown;
  if (question.type === "mcq") {
    correctAnswer = options.find((o) => o.correct)?.id;
  } else if (question.type === "multiple_correct") {
    correctAnswer = options.filter((o) => o.correct).map((o) => o.id);
  } else {
    correctAnswer = question.answer ?? null;
  }

  return {
    customId: question.id || `Q-${index}`,
    type: question.type,
    topic: question.topic ?? fallbackTopic,
    chapter: question.chapter ?? fallbackChapter,
    difficulty: question.difficulty ?? "medium",
    marks: question.marks ?? 1,
    question: {
      // B6.1: sanitized before persist (see the B6.1 note above).
      text: sanitizeQuestionHtml(question.question?.text),
      ...(question.question?.image ? { image: question.question.image } : {}),
    },
    options,
    correctAnswer,
    // B6.1: sanitized before persist. `answer`/`correctAnswer` above is NOT, so
    // grading semantics are unchanged.
    explanation: question.explanation
      ? sanitizeQuestionHtml(question.explanation)
      : question.explanation ?? null,
    // Preserved to honour the Practice schema's documented intent (rubric for
    // later AI evaluation). Stripped at delivery by practice-sanitizer.
    evaluation: question.evaluation ?? null,
  };
}

/**
 * Imports a student's HTML practice paper.
 *
 * Validation, sanitization and error semantics are inherited verbatim from
 * `parseAndValidateExamHtml` so Practice and official import agree on what a
 * valid paper is. No second HTML parser or sanitizer is introduced.
 */
export async function importPracticePaperFromHtml(
  input: ImportPracticePaperInput
): Promise<{
  paper: PracticePaperSummary;
  questionsCount: number;
  warnings: string[];
  excluded: ExcludedPracticeQuestion[];
}> {
  if (!input.studentId) {
    throw new PracticeImportError("Authentication required.", "FORBIDDEN");
  }

  const preview = parseAndValidateExamHtml(input.htmlContent);

  if (!preview.isValid || !preview.sanitizedPayload) {
    throw new PracticeImportError(
      preview.errors.length > 0
        ? `Practice paper is not valid: ${preview.errors.join(" ")}`
        : "Practice paper is not valid.",
      "INVALID_PAPER"
    );
  }

  const parsedQuestions = preview.sanitizedPayload.questions;
  if (parsedQuestions.length === 0) {
    throw new PracticeImportError("Practice paper must contain at least one question.", "EMPTY_PAPER");
  }

  // B6.3.1 — Practice is objective-only. A parsed-but-ungradeable question is
  // EXCLUDED here rather than stored, because a stored one would inflate
  // `maximumMarks` while being impossible to answer. It is reported per
  // question, never dropped silently.
  //
  // Note this runs AFTER `parseAndValidateExamHtml`, so the official importer is
  // untouched and still accepts all 7 types; only the Practice boundary filters.
  const questions: ImportedQuestion[] = [];
  const excluded: ExcludedPracticeQuestion[] = [];

  parsedQuestions.forEach((q, index) => {
    const position = index + 1;
    if (DEFERRED_PRACTICE_TYPES.has(q.type)) {
      excluded.push({
        questionNumber: position,
        customId: q.id || `Q-${position}`,
        type: q.type,
        reason:
          `"${q.type}" cannot be auto-graded by Practice yet, so it was not added to this paper. ` +
          `Practice supports ${PRACTICE_AUTO_GRADED_QUESTION_TYPES.join(", ")}.`,
      });
      return;
    }
    questions.push(q);
  });

  if (questions.length === 0) {
    throw new PracticeImportError(
      `This paper contains ${parsedQuestions.length} question(s), but none are types Practice can grade ` +
        `(Practice supports ${PRACTICE_AUTO_GRADED_QUESTION_TYPES.join(", ")}). ` +
        `Excluded: ${excluded.map((e) => `#${e.questionNumber} (${e.type})`).join(", ")}.`,
      "EMPTY_PAPER"
    );
  }

  const { exam: examMeta } = preview.sanitizedPayload;

  // Metadata is taken from the importer only; nothing is invented.
  const subjectId = await resolveSubjectId(examMeta.subject);
  const declaredTotalMarks = examMeta.totalMarks ?? preview.examSummary?.calculatedMarks ?? 0;
  // B6.3.1: a file-declared total necessarily included the excluded questions,
  // so it is only trustworthy when nothing was dropped. Otherwise the paper must
  // advertise the marks of the questions it actually contains.
  const totalMarks =
    excluded.length === 0
      ? declaredTotalMarks
      : questions.reduce((sum, q) => sum + (q.marks ?? 1), 0);
  const durationMinutes = examMeta.durationMinutes ?? preview.examSummary?.durationMinutes ?? 60;

  const paper = await prisma.$transaction(async (tx) => {
    const practiceCode = await generatePracticeCode(tx);

    const created = await tx.practicePaper.create({
      data: {
        practiceCode,
        title: examMeta.title,
        description: examMeta.description ?? null,
        instructions: examMeta.instructions ?? null,
        // The student's own academic context, not the class declared in the file.
        classId: input.studentClassId,
        subjectId,
        chapter: examMeta.chapter ?? null,
        topic: null,
        totalQuestions: questions.length,
        totalMarks,
        durationMinutes,
        sourceType: PracticeSourceType.STUDENT_UPLOAD,
        sourceMeta: {
          importedAt: new Date().toISOString(),
          formatVersion: "1.0",
          declaredClass: examMeta.class,
          declaredSubject: examMeta.subject,
          passingPercentage: examMeta.passingPercentage ?? null,
          negativeMarking: examMeta.negativeMarking ?? null,
          randomization: examMeta.randomization ?? null,
          typeCounts: preview.statistics.typeCounts,
          // B6.3.1: what was actually stored, so the import is auditable later.
          excludedQuestions: excluded.map((e) => ({
            questionNumber: e.questionNumber,
            customId: e.customId,
            type: e.type,
          })),
        } satisfies Prisma.InputJsonValue,
        // A student upload is always PRIVATE in B3. SHARED_CLASS / PUBLIC_ACADEMY
        // are explicitly deferred.
        visibility: PracticeVisibility.PRIVATE,
        ownerStudentId: input.studentId,
        status: PaperStatus.ACTIVE,
      },
      select: paperSummarySelect,
    });

    for (let i = 0; i < questions.length; i++) {
      const snapshot = buildPracticeQuestionSnapshot(
        questions[i],
        i + 1,
        questions[i].topic ?? null,
        examMeta.chapter ?? null
      );

      await tx.practicePaperQuestion.create({
        data: {
          practicePaperId: created.id,
          questionSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          marks: questions[i].marks ?? 1,
          // 1-based, matching the official question-paper convention and the
          // questionIndex students submit for answers.
          orderNumber: i + 1,
        },
      });
    }

    return created;
  });

  await logAudit(
    {
      actorId: input.studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_PAPER_IMPORTED",
      entityType: "PracticePaper",
      entityId: paper.id,
      newValue: {
        practiceCode: paper.practiceCode,
        title: paper.title,
        questionsCount: questions.length,
        totalMarks,
        // B6.3.1: the exclusion report is part of the audit trail.
        excludedQuestions: excluded.map((e) => ({
          questionNumber: e.questionNumber,
          customId: e.customId,
          type: e.type,
        })),
      },
      ipAddress: input.ipAddress ?? null,
    }
  );

  return {
    paper: toSummary(paper),
    questionsCount: questions.length,
    // B6.3.1: an explicit, per-question warning line for every exclusion, in
    // addition to the structured `excluded` report.
    warnings: [
      ...preview.warnings,
      ...excluded.map(
        (e) =>
          `Question #${e.questionNumber} (${e.customId}, ${e.type}) was not imported. ${e.reason}`
      ),
    ],
    excluded,
  };
}

/**
 * Lists the authenticated student's own practice papers.
 *
 * Scoped by `ownerStudentId` in the query itself, so another student's PRIVATE
 * paper can never be returned even if an id were guessed upstream.
 */
export async function listPracticePapersForStudent(
  studentId: string
): Promise<PracticePaperSummary[]> {
  const papers = await prisma.practicePaper.findMany({
    where: { ownerStudentId: studentId },
    select: paperSummarySelect,
    orderBy: { createdAt: "desc" },
  });

  if (papers.length === 0) return [];

  // Latest attempt status / result per paper, for resume affordances.
  const attempts = await prisma.practiceAttempt.findMany({
    where: { studentId, practicePaperId: { in: papers.map((p) => p.id) } },
    orderBy: { startedAt: "desc" },
    select: {
      practicePaperId: true,
      status: true,
      result: { select: { id: true } },
    },
  });

  const latestByPaper = new Map<string, (typeof attempts)[number]>();
  for (const attempt of attempts) {
    if (!latestByPaper.has(attempt.practicePaperId)) {
      latestByPaper.set(attempt.practicePaperId, attempt);
    }
  }

  return papers.map((paper) => {
    const latest = latestByPaper.get(paper.id);
    return toSummary(paper, {
      lastAttemptStatus: latest?.status ?? null,
      lastResultId: latest?.result?.id ?? null,
    });
  });
}

/** Fetches a paper the student owns, or throws. Used by the attempt service. */
export async function getOwnedPracticePaper(
  paperId: string,
  studentId: string
): Promise<{
  id: string;
  practiceCode: string;
  title: string;
  status: PaperStatus;
  visibility: PracticeVisibility;
  ownerStudentId: string | null;
  durationMinutes: number;
  totalQuestions: number;
  totalMarks: number;
}> {
  const paper = await prisma.practicePaper.findUnique({
    where: { id: paperId },
    select: {
      id: true,
      practiceCode: true,
      title: true,
      status: true,
      visibility: true,
      ownerStudentId: true,
      durationMinutes: true,
      totalQuestions: true,
      totalMarks: true,
    },
  });

  if (!paper) {
    throw new PracticeImportError("Practice paper not found.", "PAPER_NOT_FOUND");
  }

  // Ownership is enforced here, in the service — not in the route — so no caller
  // can skip it.
  if (paper.ownerStudentId !== studentId) {
    throw new PracticeImportError("You do not have access to this practice paper.", "FORBIDDEN");
  }

  return paper;
}

export interface UpdatePracticePaperMetadataInput {
  paperId: string;
  /** Authenticated owner. Server-derived from the session, never from the body. */
  studentId: string;
  /**
   * Every field is optional and only supplied fields are written. `undefined`
   * means "leave unchanged"; `null` explicitly clears an optional field. That
   * distinction is what makes this a safe partial update.
   */
  title?: string;
  description?: string | null;
  instructions?: string | null;
  chapter?: string | null;
  topic?: string | null;
  durationMinutes?: number;
  ipAddress?: string | null;
}

/**
 * Upper bound on a paper's time limit.
 *
 * The importer has no bound (it accepts any positive integer). Editing is a new
 * path, so it gets a generous sanity ceiling rather than mirroring an unbounded
 * gap. 600 minutes = 10 hours, far beyond any realistic practice session.
 */
const MAX_DURATION_MINUTES = 600;

/** Trims to a string, or null when blank/absent. Mirrors the create path. */
function normalizeOptionalText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * B5 — updates editable paper metadata for the owning student.
 *
 * SCOPE, DELIBERATELY NARROW
 * Only presentation/timing fields are editable. NOT editable here, by design:
 *   - `totalQuestions` / `totalMarks` — derived from the questions; recomputing
 *     them belongs to the question-CRUD commit, not a metadata edit.
 *   - `visibility` / `sourceType` / `ownerStudentId` / `classId` / `subjectId` —
 *     identity and sharing are separate concerns; sharing is deferred.
 *   - `PracticePaperQuestion` rows — untouched, so an edit cannot silently
 *     invalidate a paper that is mid-attempt.
 *
 * WHY EXISTING ATTEMPTS ARE SAFE (B4):
 * `PracticeAttempt.serverDeadline` is a column on the attempt, persisted at start
 * (`practice-attempt.service.ts`). Changing the paper's durationMinutes therefore
 * CANNOT retroactively move a running or finished attempt's deadline, and
 * `PracticeAttemptQuestion` holds the frozen question copy used for grading and
 * result rendering. This function writes only PracticePaper columns, so it is
 * structurally incapable of touching either. Asserted by tests.
 */
export async function updatePracticePaperMetadata(
  input: UpdatePracticePaperMetadataInput
): Promise<PracticePaperSummary> {
  // Reuses the shared ownership choke point: throws PAPER_NOT_FOUND / FORBIDDEN.
  const existing = await getOwnedPracticePaper(input.paperId, input.studentId);

  if (existing.status === PaperStatus.ARCHIVED) {
    throw new PracticeImportError(
      "This practice paper is archived and can no longer be edited.",
      "PAPER_ARCHIVED"
    );
  }

  const data: Prisma.PracticePaperUpdateInput = {};

  // Title is the only field where blank is an error rather than a clear.
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title.length === 0) {
      throw new PracticeImportError("Title cannot be empty.", "INVALID_METADATA");
    }
    if (title.length > 200) {
      throw new PracticeImportError("Title must be 200 characters or fewer.", "INVALID_METADATA");
    }
    data.title = title;
  }

  const description = normalizeOptionalText(input.description);
  if (description !== undefined) {
    if (description !== null && description.length > 2000) {
      throw new PracticeImportError(
        "Description must be 2000 characters or fewer.",
        "INVALID_METADATA"
      );
    }
    data.description = description;
  }

  const instructions = normalizeOptionalText(input.instructions);
  if (instructions !== undefined) {
    if (instructions !== null && instructions.length > 4000) {
      throw new PracticeImportError(
        "Instructions must be 4000 characters or fewer.",
        "INVALID_METADATA"
      );
    }
    data.instructions = instructions;
  }

  const chapter = normalizeOptionalText(input.chapter);
  if (chapter !== undefined) {
    if (chapter !== null && chapter.length > 200) {
      throw new PracticeImportError("Chapter must be 200 characters or fewer.", "INVALID_METADATA");
    }
    data.chapter = chapter;
  }

  const topic = normalizeOptionalText(input.topic);
  if (topic !== undefined) {
    if (topic !== null && topic.length > 200) {
      throw new PracticeImportError("Topic must be 200 characters or fewer.", "INVALID_METADATA");
    }
    data.topic = topic;
  }

  if (input.durationMinutes !== undefined) {
    const duration = input.durationMinutes;
    if (!Number.isInteger(duration) || duration <= 0) {
      throw new PracticeImportError(
        "Duration must be a whole number of minutes greater than 0.",
        "INVALID_METADATA"
      );
    }
    if (duration > MAX_DURATION_MINUTES) {
      throw new PracticeImportError(
        `Duration must be ${MAX_DURATION_MINUTES} minutes or fewer.`,
        "INVALID_METADATA"
      );
    }
    data.durationMinutes = duration;
  }

  // Nothing supplied: return current state rather than issuing a no-op write.
  if (Object.keys(data).length === 0) {
    const current = await prisma.practicePaper.findUnique({
      where: { id: input.paperId },
      select: paperSummarySelect,
    });
    if (!current) {
      throw new PracticeImportError("Practice paper not found.", "PAPER_NOT_FOUND");
    }
    return toSummary(current);
  }

  // Single-row update: PracticePaper columns only. Prisma issues this as one
  // atomic statement, so no explicit transaction is required — the guidance to
  // use one applies to multi-write operations, and archiving below is also a
  // single write. The attempt/snapshot tables are not touched at all.
  const updated = await prisma.practicePaper.update({
    where: { id: input.paperId },
    data,
    select: paperSummarySelect,
  });

  await logAudit(
    {
      actorId: input.studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_PAPER_METADATA_UPDATED",
      entityType: "PracticePaper",
      entityId: input.paperId,
      // Record WHICH fields changed, not their full new values, so the audit
      // trail does not duplicate paper content.
      newValue: { fields: Object.keys(data) },
      ipAddress: input.ipAddress ?? null,
    }
  );

  return toSummary(updated);
}

/**
 * B5 — archives (never hard-deletes) a practice paper.
 *
 * Archive rather than delete so that:
 *   - `PracticePaperQuestion` rows survive, and therefore every
 *     `PracticeAttemptQuestion` snapshot keeps its `practicePaperQuestionId`
 *     reference resolvable.
 *   - `PracticeAttempt` and `PracticeResult` history stays intact and readable.
 *
 * Deliberately does NOT abort in-flight attempts: stranding a student
 * mid-attempt with no way to submit would be worse than letting them finish
 * against their own frozen snapshot. The paper simply cannot be started again —
 * `startPracticeAttempt` already rejects a non-ACTIVE paper.
 *
 * Idempotent: archiving an already-archived paper returns its current state.
 */
export async function archivePracticePaper(
  paperId: string,
  studentId: string,
  ipAddress?: string | null
): Promise<PracticePaperSummary> {
  const existing = await getOwnedPracticePaper(paperId, studentId);

  if (existing.status === PaperStatus.ARCHIVED) {
    const current = await prisma.practicePaper.findUnique({
      where: { id: paperId },
      select: paperSummarySelect,
    });
    if (!current) {
      throw new PracticeImportError("Practice paper not found.", "PAPER_NOT_FOUND");
    }
    return toSummary(current);
  }

  const archived = await prisma.practicePaper.update({
    where: { id: paperId },
    data: { status: PaperStatus.ARCHIVED },
    select: paperSummarySelect,
  });

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_PAPER_ARCHIVED",
      entityType: "PracticePaper",
      entityId: paperId,
      newValue: { practiceCode: archived.practiceCode },
      ipAddress: ipAddress ?? null,
    }
  );

  return toSummary(archived);
}

// ===========================================================================
// B5 — Question authoring (add / update / remove / reorder) and duplication.
//
// LAYERING
//   PracticePaperQuestion = the mutable LIVE paper.
//   PracticeAttemptQuestion = the immutable historical snapshot (written once at
//   attempt start by practice-attempt.service).
//
// Nothing in this section reads, writes, or deletes a PracticeAttemptQuestion.
// A live edit therefore cannot change how any existing attempt is graded or
// displayed: those paths read only their own frozen snapshots.
//
// VALIDATION
// All question rules live in practice-question-validation.service (B5 C1). This
// section duplicates none of them; it only calls the validator and normalizes a
// valid question into the stored snapshot via buildPracticeQuestionSnapshot.
//
//   IMPORTANT SHAPE NOTE (verified, not assumed):
//   The validator checks the AUTHORED shape (with `answer`), which is the shape
//   the client submits and the shape `ImportedQuestion` uses. The stored snapshot
//   uses `correctAnswer` instead — `buildPracticeQuestionSnapshot` derives it.
//   Re-validating a stored snapshot would therefore produce FALSE failures
//   (a stored true_false has no `answer`, a stored numerical has no `answer`).
//   So: validate the authored question, then normalize. Never the reverse.
// ===========================================================================

/**
 * Projects a stored snapshot back to the authored shape so a PATCH can be merged
 * and the COMPLETE resulting question validated.
 *
 * Lossless because `buildPracticeQuestionSnapshot` is deterministic:
 * `correctAnswer` is derived from `answer` + options, and for the two types the
 * validator inspects `answer` directly (true_false, numerical) it IS the
 * `correctAnswer`. For mcq / multiple_correct the validator only inspects
 * `options[].correct`, which is preserved verbatim.
 */
function snapshotToAuthoredQuestion(
  snapshot: Prisma.JsonValue,
  fallbackMarks: number,
  fallbackOrder: number
): Record<string, unknown> {
  const snap = (snapshot ?? {}) as Record<string, unknown>;
  return {
    id: typeof snap.customId === "string" ? snap.customId : `Q-${fallbackOrder}`,
    type: snap.type,
    topic: snap.topic,
    chapter: snap.chapter,
    difficulty: snap.difficulty,
    marks: typeof snap.marks === "number" ? snap.marks : fallbackMarks,
    question: snap.question,
    options: Array.isArray(snap.options) ? snap.options : undefined,
    answer: snap.correctAnswer,
    explanation: snap.explanation,
    evaluation: snap.evaluation,
  };
}

/** Authored fields an update may change. `id` and marks-adjacent identity are handled separately. */
const AUTHORED_PATCH_FIELDS = [
  "type",
  "topic",
  "chapter",
  "difficulty",
  "marks",
  "question",
  "options",
  "answer",
  "explanation",
  "evaluation",
] as const;

/** Validates an authored question, throwing the first error as a typed service error. */
function assertAuthoredQuestionIsValid(authored: unknown, label: string): void {
  const result = validatePracticeQuestion(authored, 1);
  if (!result.isValid) {
    const first = result.errors[0];
    throw new PracticeImportError(
      `${label}: ${first.message}`,
      "INVALID_QUESTION"
    );
  }
}

const DEFERRED_PRACTICE_TYPES: ReadonlySet<string> = new Set<string>(
  PRACTICE_DEFERRED_GRADING_TYPES
);

/**
 * B6.3.1 — the Practice boundary is OBJECTIVE-ONLY.
 *
 * The shared validator deliberately only WARNS about a deferred type
 * (`DEFERRED_GRADING_TYPE`), because the official importer must still accept
 * them. But a Practice paper is graded entirely by
 * `evaluateQuestionAnswer`, which returns UNANSWERED for a type it does not
 * know: the question would inflate `maximumMarks` while being impossible to
 * answer, which can put `passed` (>= 80%) permanently out of reach.
 *
 * So the enforcement lives HERE, at the Practice boundary, and the validator's
 * warning is left exactly as it is. Nothing about official exam behaviour
 * changes.
 */
function assertObjectiveQuestionType(authored: unknown, label: string): void {
  const type =
    typeof authored === "object" && authored !== null
      ? (authored as Record<string, unknown>).type
      : undefined;

  if (typeof type === "string" && DEFERRED_PRACTICE_TYPES.has(type)) {
    throw new PracticeImportError(
      `${label}: question type "${type}" cannot be graded by Practice yet, so it cannot be authored here. ` +
        `Practice supports ${PRACTICE_AUTO_GRADED_QUESTION_TYPES.join(", ")}. ` +
        `Remove this question, or import a paper instead — Practice import reports and skips such questions.`,
      "DEFERRED_QUESTION_TYPE"
    );
  }
}

/**
 * Recomputes the denormalized display counters from the live question rows.
 *
 * `totalQuestions` / `totalMarks` are display caches only — grading recomputes
 * from the snapshot at submit time — but leaving them stale would mislead the
 * paper list, so they are kept in sync inside the same transaction as the
 * mutation that changed them.
 */
async function recomputePaperCounters(
  tx: Prisma.TransactionClient,
  paperId: string
): Promise<void> {
  const rows = await tx.practicePaperQuestion.findMany({
    where: { practicePaperId: paperId },
    select: { marks: true },
  });
  const totalMarks = rows.reduce((sum, r) => sum + (r.marks ?? 0), 0);

  await tx.practicePaper.update({
    where: { id: paperId },
    data: { totalQuestions: rows.length, totalMarks },
  });
}

/** Loads a question row scoped to a paper, so an id from another paper cannot match. */
async function loadQuestionInPaper(
  paperId: string,
  questionId: string,
  tx?: Prisma.TransactionClient
) {
  const db = tx || prisma;
  const question = await db.practicePaperQuestion.findUnique({
    where: { id: questionId },
    select: {
      id: true,
      practicePaperId: true,
      questionSnapshot: true,
      marks: true,
      orderNumber: true,
    },
  });
  // Scoping to the paper is the authorization boundary: a question belonging to
  // a different paper must look identical to one that does not exist.
  if (!question || question.practicePaperId !== paperId) {
    throw new PracticeImportError("Practice question not found.", "QUESTION_NOT_FOUND");
  }
  return question;
}

/** Ownership + ACTIVE guard shared by every mutation. */
/**
 * B6.3.2 — the mutable-paper guard, reading through the TRANSACTION client.
 *
 * This replaces the previous out-of-transaction guard entirely. Running it
 * outside the transaction is what produced the C2 TOCTOU window: a paper could
 * be archived (or the caller stopped being its owner) between the guard and the
 * write, and the write still landed. Re-checking inside the transaction closes
 * that window, because the guard and the write now share one snapshot. Every
 * authoring mutation goes through this, so the guard cannot be forgotten.
 *
 * Error semantics are deliberately identical to the previous
 * guard -> getOwnedPracticePaper chain: PAPER_NOT_FOUND when the row is absent,
 * FORBIDDEN when the caller is not the owner, PAPER_ARCHIVED when the paper is
 * terminal. Nothing about the authorization boundary changes — only WHEN it is
 * evaluated.
 */
async function assertMutablePracticePaperInTx(
  tx: Prisma.TransactionClient,
  paperId: string,
  studentId: string
) {
  const paper = await tx.practicePaper.findUnique({
    where: { id: paperId },
    select: { id: true, status: true, ownerStudentId: true },
  });

  if (!paper) {
    throw new PracticeImportError("Practice paper not found.", "PAPER_NOT_FOUND");
  }
  if (paper.ownerStudentId !== studentId) {
    throw new PracticeImportError("You do not have access to this practice paper.", "FORBIDDEN");
  }
  if (paper.status === PaperStatus.ARCHIVED) {
    throw new PracticeImportError(
      "This practice paper is archived and can no longer be modified.",
      "PAPER_ARCHIVED"
    );
  }
  return paper;
}

/**
 * B6.3.2 — translates the Prisma errors that represent a genuine state conflict
 * into a typed 409 instead of letting them surface as a 500.
 *
 *   P2025 — the row vanished between the in-transaction read and the write
 *            (a concurrent delete, or a stale id in a reorder permutation).
 *   P2002 — a unique violation, i.e. the collision-safe two-phase renumber lost
 *            a race against a concurrent mutation.
 *
 * Both mean "someone else changed this paper first", which is exactly what a 409
 * is for. Anything else is re-thrown untouched, so a genuine bug is never
 * disguised as a conflict.
 */
function asConflictError(error: unknown): unknown {
  if (!(error instanceof Error) || !("code" in error)) return error;
  const code = (error as { code?: unknown }).code;
  if (code === "P2025" || code === "P2002") {
    return new PracticeImportError(
      "This practice paper was changed by another request. Reload the paper and try again.",
      "PAPER_CONFLICT"
    );
  }
  return error;
}

/**
 * B6.3.2 — the reorder permutation contract, extracted as a pure predicate so it
 * can be read (and tested) independently of the transaction it now runs in.
 *
 * The rules are UNCHANGED from B5 C3 — compared as SETS so duplicates and
 * omissions are both caught, and so a foreign id can never silently displace a
 * real one. Only the surrounding transaction moved.
 */
function assertValidPermutation(currentIds: string[], submitted: string[]): void {
  const asSet = new Set(submitted);

  if (asSet.size !== submitted.length) {
    throw new PracticeImportError("questionIds must not contain duplicates.", "INVALID_ORDER");
  }
  if (submitted.length !== currentIds.length) {
    throw new PracticeImportError(
      `questionIds must list all ${currentIds.length} questions of this paper.`,
      "INVALID_ORDER"
    );
  }
  const foreign = submitted.filter((id) => !currentIds.includes(id));
  if (foreign.length > 0) {
    throw new PracticeImportError(
      `questionIds contains id(s) not belonging to this practice paper: ${foreign.join(", ")}.`,
      "INVALID_ORDER"
    );
  }
}

/**
 * B5 C3 — owner-scoped read for the authoring UI.
 *
 * A SERVICE read, not a new GET route: the metadata route and the question
 * routes were deliberately not expanded, but the editor still has to display the
 * current questions. A server component calls this directly, which also avoids a
 * client fetch waterfall on first paint.
 *
 * Returns the AUTHORED view (with the answer key) because the caller is the
 * owner and the editor cannot function otherwise — you cannot edit a question you
 * cannot fully see. This is deliberately NOT the attempt-delivery projection:
 * `getPracticeAttempt` remains sanitized and unchanged, and that separation is
 * asserted by the delivery tests.
 */
export interface AuthoredPracticeQuestionView {
  id: string;
  orderNumber: number;
  marks: number;
  authored: Record<string, unknown>;
}

/**
 * B6.2 — the ordered, OWNER-facing authored view of a paper's live questions.
 *
 * SECURITY (fixed 2026-10-03): this function used to be exported with no
 * ownership check at all, on the reasoning that "every caller has already
 * authorised the student". That reasoning was true only by CALL ORDERING: the
 * three authoring routes each call a mutation service first, and that mutation
 * asserts ownership inside its transaction, so the throw prevented this read.
 *
 * Call ordering is not a security control. Any future route, script, or admin
 * surface that reached this function before an authorising call would have
 * returned a student's COMPLETE ANSWER KEY to whoever asked.
 *
 * The check now lives INSIDE the function, so the guarantee is structural:
 * there is no exported path to an authored view that does not prove ownership
 * first. `getAuthoredQuestionViewsUnchecked` is module-private and reachable only
 * from code that has already established ownership in this module.
 *
 * It still exists as one function so the authoring mutations return exactly the
 * list the server page renders, which is what lets the editor reconcile its local
 * state from a mutation response instead of guessing (B2), and guarantees the two
 * can never drift apart in shape.
 */
async function getAuthoredQuestionViewsUnchecked(
  paperId: string
): Promise<AuthoredPracticeQuestionView[]> {
  const rows = await prisma.practicePaperQuestion.findMany({
    where: { practicePaperId: paperId },
    select: { id: true, orderNumber: true, marks: true, questionSnapshot: true },
    orderBy: { orderNumber: "asc" },
  });

  return rows.map((r) => ({
    id: r.id,
    orderNumber: r.orderNumber,
    marks: r.marks,
    authored: snapshotToAuthoredQuestion(r.questionSnapshot, r.marks, r.orderNumber),
  }));
}

/**
 * The ONLY exported route to an authored question view.
 *
 * `studentId` is server-derived from the verified session at every call site and is
 * never taken from a request body. Ownership is asserted here, before the read, so
 * a caller cannot obtain an answer key by supplying another student's paper id.
 *
 * Throws PAPER_NOT_FOUND / FORBIDDEN via getOwnedPracticePaper.
 */
export async function getAuthoredQuestionViews(
  paperId: string,
  studentId: string
): Promise<AuthoredPracticeQuestionView[]> {
  await getOwnedPracticePaper(paperId, studentId);
  return getAuthoredQuestionViewsUnchecked(paperId);
}

export async function listPracticeQuestionsForAuthoring(
  paperId: string,
  studentId: string
): Promise<{ paper: { id: string; title: string; practiceCode: string; status: PaperStatus }; questions: AuthoredPracticeQuestionView[] }> {
  // Ownership enforced here, exactly as for every mutation.
  const paper = await getOwnedPracticePaper(paperId, studentId);

  return {
    paper: { id: paper.id, title: paper.title, practiceCode: paper.practiceCode, status: paper.status },
    questions: await getAuthoredQuestionViewsUnchecked(paperId),
  };
}

export interface AddPracticeQuestionInput {
  paperId: string;
  /** Authenticated owner. Server-derived from the session, never from the body. */
  studentId: string;
  /** Complete authored question (the shape the validator checks). */
  question: unknown;
  ipAddress?: string | null;
}

/**
 * B5 — appends a validated question to the end of a student's own paper.
 *
 * Objective types only in practice terms: the validator permits all 7 importable
 * types, and the three deferred-grading types produce a WARNING rather than an
 * error (matching the importer). Those questions persist but cannot be answered
 * until Practice supports them, which is surfaced by the DEFERRED_GRADING_TYPE
 * warning rather than silently accepted.
 */
export async function addQuestionToPracticePaper(
  input: AddPracticeQuestionInput
): Promise<{ id: string; orderNumber: number; marks: number; questionSnapshot: Prisma.JsonValue }> {
  const authored = input.question as Record<string, unknown>;
  // B6.3.1: objective-only BEFORE validation, so a deferred type is refused with
  // its own precise reason rather than a downstream shape error.
  assertObjectiveQuestionType(authored, "Invalid question");
  assertAuthoredQuestionIsValid(authored, "Invalid question");

  const validation = validatePracticeQuestion(authored, 1);

  const marks = typeof authored.marks === "number" ? authored.marks : 1;

  // B6.3.2: the guard AND the max+1 order read now share the transaction with
  // the write. Previously the read happened outside, so two concurrent adds
  // could compute the same nextOrder and one lost with a raw P2002 -> 500.
  const created = await prisma
    .$transaction(async (tx) => {
      await assertMutablePracticePaperInTx(tx, input.paperId, input.studentId);

      const existing = await tx.practicePaperQuestion.findMany({
        where: { practicePaperId: input.paperId },
        select: { orderNumber: true },
        orderBy: { orderNumber: "desc" },
        take: 1,
      });
      const nextOrder = (existing[0]?.orderNumber ?? 0) + 1;

      const snapshot = buildPracticeQuestionSnapshot(
        authored as unknown as ImportedQuestion,
        nextOrder,
        (authored.topic as string | undefined) ?? null,
        (authored.chapter as string | undefined) ?? null
      );

      // Creating the question and fixing the counters must both land, or the
      // paper would advertise a question count it does not have.
      const row = await tx.practicePaperQuestion.create({
        data: {
          practicePaperId: input.paperId,
          questionSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          marks,
          orderNumber: nextOrder,
        },
        select: { id: true, orderNumber: true, marks: true, questionSnapshot: true },
      });
      await recomputePaperCounters(tx, input.paperId);
      return row;
    })
    .catch((error: unknown) => {
      throw asConflictError(error);
    });

  await logAudit(
    {
      actorId: input.studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_QUESTION_ADDED",
      entityType: "PracticePaperQuestion",
      entityId: created.id,
      newValue: {
        practicePaperId: input.paperId,
        orderNumber: created.orderNumber,
        marks: created.marks,
        deferredGrading: validation.warnings.some((w) => w.code === "DEFERRED_GRADING_TYPE"),
      },
      ipAddress: input.ipAddress ?? null,
    }
  );

  return created;
}

export interface UpdatePracticeQuestionInput {
  paperId: string;
  questionId: string;
  /** Authenticated owner. Server-derived from the session, never from the body. */
  studentId: string;
  /** Partial authored patch; the COMPLETE merged question is what gets validated. */
  patch: unknown;
  ipAddress?: string | null;
}

/**
 * B5 — updates a question in a student's own paper.
 *
 * The patch is merged onto the existing authored question and the MERGED result
 * is validated, so a partial update can never leave an invalid question behind
 * (for example editing only `options` to remove the correct answer).
 *
 * `orderNumber` is deliberately NOT updatable here — reordering is a separate,
 * permutation-validated operation. `customId` is likewise preserved so a stored
 * snapshot's identity does not silently change.
 *
 * Historical attempts are unaffected: they read their own
 * PracticeAttemptQuestion snapshots, never this row.
 */
export async function updateQuestionInPracticePaper(
  input: UpdatePracticeQuestionInput
): Promise<{ id: string; orderNumber: number; marks: number; questionSnapshot: Prisma.JsonValue }> {
  // B6.3.2: guard + read + merge + write share ONE transaction, so an edit can
  // no longer land on a paper that was archived (or a question that was deleted)
  // after the guard passed, and two concurrent edits cannot interleave a
  // read-modify-write.
  //
  // `patch` is hoisted out purely so the audit trail can report which fields the
  // caller asked to change; the merge itself happens inside the transaction.
  const patch = (input.patch ?? {}) as Record<string, unknown>;

  const updated = await prisma
    .$transaction(async (tx) => {
      await assertMutablePracticePaperInTx(tx, input.paperId, input.studentId);

      const existing = await loadQuestionInPaper(input.paperId, input.questionId, tx);

      const current = snapshotToAuthoredQuestion(
        existing.questionSnapshot,
        existing.marks,
        existing.orderNumber
      );

      const merged: Record<string, unknown> = { ...current };
      for (const field of AUTHORED_PATCH_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(patch, field)) {
          merged[field] = patch[field];
        }
      }

      // B6.3.1: a PATCH may not switch a question to a deferred type either — the
      // check runs on the COMPLETE merged question, not just the patch.
      assertObjectiveQuestionType(merged, "Invalid question");

      // Validate the COMPLETE resulting question, not just the patch.
      assertAuthoredQuestionIsValid(merged, "Invalid question");

      const marks = typeof merged.marks === "number" ? merged.marks : existing.marks;
      const snapshot = buildPracticeQuestionSnapshot(
        merged as unknown as ImportedQuestion,
        existing.orderNumber,
        (merged.topic as string | undefined) ?? null,
        (merged.chapter as string | undefined) ?? null
      );

      const row = await tx.practicePaperQuestion.update({
        where: { id: existing.id },
        data: {
          questionSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          marks,
          // orderNumber intentionally untouched.
        },
        select: { id: true, orderNumber: true, marks: true, questionSnapshot: true },
      });
      await recomputePaperCounters(tx, input.paperId);
      return row;
    })
    .catch((error: unknown) => {
      throw asConflictError(error);
    });

  await logAudit(
    {
      actorId: input.studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_QUESTION_UPDATED",
      entityType: "PracticePaperQuestion",
      entityId: updated.id,
      newValue: {
        practicePaperId: input.paperId,
        changedFields: Object.keys(patch).filter((f) =>
          (AUTHORED_PATCH_FIELDS as readonly string[]).includes(f)
        ),
      },
      ipAddress: input.ipAddress ?? null,
    }
  );

  return updated;
}

/**
 * B5 — removes a question from a student's own paper.
 *
 * Removing a live row is safe for history: `PracticeAttemptQuestion
 * .practicePaperQuestionId` is `onDelete: SetNull`, so every existing snapshot
 * survives with a null source reference and remains fully self-describing (it
 * carries its own frozen snapshot). No snapshot is read, written, or deleted here.
 *
 * Removing the LAST question is refused: a paper with no questions cannot be
 * attempted meaningfully, and startPracticeAttempt would otherwise create an
 * attempt with an empty snapshot set.
 */
export async function removeQuestionFromPracticePaper(
  paperId: string,
  questionId: string,
  studentId: string,
  ipAddress?: string | null
): Promise<{ remainingQuestions: number }> {
  // B6.3.2 (C1): the "keep at least one question" invariant is now enforced
  // INSIDE the transaction, together with the delete and the renumbering.
  //
  // Previously the count was read outside, so two concurrent DELETEs against a
  // two-question paper both observed `length === 2`, both passed the guard, and
  // both deleted — leaving the paper with ZERO questions. Re-reading inside the
  // transaction means the second remover sees the first one's committed delete
  // and is refused.
  const removed = await prisma
    .$transaction(async (tx) => {
      await assertMutablePracticePaperInTx(tx, paperId, studentId);

      const existing = await loadQuestionInPaper(paperId, questionId, tx);

      const all = await tx.practicePaperQuestion.findMany({
        where: { practicePaperId: paperId },
        select: { id: true, orderNumber: true },
        orderBy: { orderNumber: "asc" },
      });

      if (all.length <= 1) {
        throw new PracticeImportError(
          "A practice paper must keep at least one question. Remove the paper instead.",
          "INVALID_ORDER"
        );
      }

      const remaining = all.filter((q) => q.id !== existing.id);

      await tx.practicePaperQuestion.delete({ where: { id: existing.id } });

      // Close the gap left by the removal so the order stays contiguous 1..N-1,
      // which the unique constraint and the positional contract both rely on.
      // Same collision-safe two-phase renumber as reorder.
      const maxOrder = all.reduce((max, q) => Math.max(max, q.orderNumber), 0);
      const tempBase = maxOrder + 1_000_000;
      for (let i = 0; i < remaining.length; i++) {
        await tx.practicePaperQuestion.update({
          where: { id: remaining[i].id },
          data: { orderNumber: tempBase + i },
        });
      }
      for (let i = 0; i < remaining.length; i++) {
        await tx.practicePaperQuestion.update({
          where: { id: remaining[i].id },
          data: { orderNumber: i + 1 },
        });
      }

      await recomputePaperCounters(tx, paperId);
      return { questionId: existing.id, remainingQuestions: remaining.length };
    })
    .catch((error: unknown) => {
      throw asConflictError(error);
    });

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_QUESTION_REMOVED",
      entityType: "PracticePaperQuestion",
      entityId: removed.questionId,
      newValue: { practicePaperId: paperId, remainingQuestions: removed.remainingQuestions },
      ipAddress: ipAddress ?? null,
    }
  );

  return { remainingQuestions: removed.remainingQuestions };
}


/**
 * B5 — reorders questions within a student's own paper.
 *
 * TWO PHASE, COLLISION-SAFE, ONE TRANSACTION.
 * `@@unique([practicePaperId, orderNumber])` means a naive swap (1->2 while 2
 * still holds 2) violates the constraint mid-transaction. So every row is first
 * moved into a temporary range above the current maximum — a range no live row
 * can occupy, and internally distinct — and only then written to its final
 * contiguous 1..N value. Question IDs are preserved throughout.
 *
 * The submitted list must be an EXACT permutation of the current question set:
 * duplicates, omissions, and foreign ids are all rejected before any write.
 *
 * No PracticeAttemptQuestion row is touched, so a reorder cannot alter grading of
 * an attempt that is already running against the previous order.
 */
export async function reorderPracticePaperQuestions(
  paperId: string,
  studentId: string,
  orderedQuestionIds: string[],
  ipAddress?: string | null
): Promise<{ order: Array<{ id: string; orderNumber: number }> }> {
  if (!Array.isArray(orderedQuestionIds)) {
    throw new PracticeImportError("questionIds must be an array.", "INVALID_ORDER");
  }

  // B6.3.2: the guard, the current-id read, the permutation validation and the
  // two-phase renumber all share ONE transaction. Previously the permutation was
  // validated against an id set read outside the transaction, so a concurrent
  // add/remove could invalidate a permutation that then still got applied.
  const order = await prisma
    .$transaction(async (tx) => {
      await assertMutablePracticePaperInTx(tx, paperId, studentId);

      const current = await tx.practicePaperQuestion.findMany({
        where: { practicePaperId: paperId },
        select: { id: true, orderNumber: true },
        orderBy: { orderNumber: "asc" },
      });

      assertValidPermutation(
        current.map((q) => q.id),
        orderedQuestionIds
      );

      const maxOrder = current.reduce((max, q) => Math.max(max, q.orderNumber), 0);
      // Above every live value and internally collision-free.
      const tempBase = maxOrder + 1_000_000;

      for (let i = 0; i < orderedQuestionIds.length; i++) {
        await tx.practicePaperQuestion.update({
          where: { id: orderedQuestionIds[i] },
          data: { orderNumber: tempBase + i },
        });
      }
      for (let i = 0; i < orderedQuestionIds.length; i++) {
        await tx.practicePaperQuestion.update({
          where: { id: orderedQuestionIds[i] },
          data: { orderNumber: i + 1 },
        });
      }

      return orderedQuestionIds.map((id, i) => ({ id, orderNumber: i + 1 }));
    })
    .catch((error: unknown) => {
      throw asConflictError(error);
    });

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_QUESTIONS_REORDERED",
      entityType: "PracticePaper",
      entityId: paperId,
      newValue: { questionCount: order.length, order },
      ipAddress: ipAddress ?? null,
    }
  );

  return { order };
}

/**
 * B5 — duplicates a student's own paper into a new, fully independent paper.
 *
 * INDEPENDENCE IS THE POINT. The copy gets a new PracticePaper id, a fresh
 * collision-safe practiceCode, and brand-new PracticePaperQuestion rows. The
 * source rows are shared by nothing, so editing or removing a question in either
 * paper can never affect the other.
 *
 * Nothing else is copied: no PracticeAttempt, no PracticeAttemptQuestion
 * snapshot, no PracticeAttemptAnswer, no PracticeResult. The duplicate starts
 * with zero history, which is the only correct behaviour — inheriting snapshots
 * would imply the new paper had already been attempted.
 *
 * Duplicating an ARCHIVED paper is refused. The duplicate is created ACTIVE, so
 * allowing it would make archiving reversible through a side door, contradicting
 * the terminal-archive invariant.
 */
export async function duplicatePracticePaper(
  paperId: string,
  studentId: string,
  ipAddress?: string | null
): Promise<PracticePaperSummary> {
  // B6.3.2: the guard, the source read and the copy all share ONE transaction,
  // so a duplicate can no longer be taken from a paper that was archived (or
  // edited) between the guard and the read.
  const copy = await prisma
    .$transaction(async (tx) => {
      await assertMutablePracticePaperInTx(tx, paperId, studentId);

      const source = await tx.practicePaper.findUnique({
        where: { id: paperId },
        include: {
          questions: { orderBy: { orderNumber: "asc" } },
        },
      });

      if (!source) {
        throw new PracticeImportError("Practice paper not found.", "PAPER_NOT_FOUND");
      }

      const practiceCode = await generatePracticeCode(tx);

    const newPaper = await tx.practicePaper.create({
      data: {
        practiceCode,
        title: `${source.title} (Copy)`,
        description: source.description,
        instructions: source.instructions,
        classId: source.classId,
        subjectId: source.subjectId,
        chapter: source.chapter,
        topic: source.topic,
        totalQuestions: source.questions.length,
        totalMarks: source.questions.reduce((sum, q) => sum + (q.marks ?? 0), 0),
        durationMinutes: source.durationMinutes,
        sourceType: PracticeSourceType.DUPLICATED,
        sourceMeta: {
          sourcePaperId: source.id,
          sourcePaperCode: source.practiceCode,
          duplicatedAt: new Date().toISOString(),
        } satisfies Prisma.InputJsonValue,
        // A copy is private to the same owner, and starts ACTIVE.
        visibility: PracticeVisibility.PRIVATE,
        ownerStudentId: source.ownerStudentId,
        status: PaperStatus.ACTIVE,
      },
      select: paperSummarySelect,
    });

    for (const question of source.questions) {
      await tx.practicePaperQuestion.create({
        data: {
          practicePaperId: newPaper.id,
          // Deep JSONB copy: new row, new id, no shared mutable state.
          questionSnapshot: question.questionSnapshot as unknown as Prisma.InputJsonValue,
          marks: question.marks,
          orderNumber: question.orderNumber,
        },
      });
    }

    return newPaper;
  })
    .catch((error: unknown) => {
      throw asConflictError(error);
    });

  await logAudit(
    {
      actorId: studentId,
      actorRole: "STUDENT",
      action: "PRACTICE_PAPER_DUPLICATED",
      entityType: "PracticePaper",
      entityId: copy.id,
      newValue: { sourcePaperId: paperId, practiceCode: copy.practiceCode },
      ipAddress: ipAddress ?? null,
    }
  );

  return toSummary(copy);
}

/** Full practice history for one student, newest first. Practice tables only. */
export async function getPracticeHistoryForStudent(studentId: string) {
  const results = await prisma.practiceResult.findMany({
    where: { studentId },
    select: {
      id: true,
      attemptId: true,
      practicePaperId: true,
      rawMarks: true,
      maximumMarks: true,
      percentage: true,
      grade: true,
      performanceLabel: true,
      passed: true,
      correctCount: true,
      wrongCount: true,
      unansweredCount: true,
      createdAt: true,
      practicePaper: {
        select: {
          title: true,
          practiceCode: true,
          subject: { select: { name: true } },
          class: { select: { name: true } },
        },
      },
      attempt: { select: { attemptNumber: true, submittedAt: true, durationSeconds: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return results.map((r) => ({
    resultId: r.id,
    attemptId: r.attemptId,
    attemptNumber: r.attempt.attemptNumber,
    paperId: r.practicePaperId,
    paperTitle: r.practicePaper.title,
    practiceCode: r.practicePaper.practiceCode,
    subjectName: r.practicePaper.subject?.name ?? null,
    className: r.practicePaper.class?.name ?? null,
    rawMarks: r.rawMarks,
    maximumMarks: r.maximumMarks,
    percentage: r.percentage,
    grade: r.grade,
    performanceLabel: r.performanceLabel,
    passed: r.passed,
    correctCount: r.correctCount,
    wrongCount: r.wrongCount,
    unansweredCount: r.unansweredCount,
    durationSeconds: r.attempt.durationSeconds,
    submittedAt: r.attempt.submittedAt,
    createdAt: r.createdAt,
  }));
}

export const practicePaperService = {
  importPracticePaperFromHtml,
  listPracticePapersForStudent,
  getOwnedPracticePaper,
  getPracticeHistoryForStudent,
  buildPracticeQuestionSnapshot,
  updatePracticePaperMetadata,
  archivePracticePaper,
  listPracticeQuestionsForAuthoring,
  addQuestionToPracticePaper,
  updateQuestionInPracticePaper,
  removeQuestionFromPracticePaper,
  reorderPracticePaperQuestions,
  duplicatePracticePaper,
};

export default practicePaperService;
