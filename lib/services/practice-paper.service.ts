import prisma from "@/lib/prisma";
import { Prisma, PracticeSourceType, PracticeVisibility, PaperStatus } from "@prisma/client";
import { parseAndValidateExamHtml, type ImportedQuestion } from "./exam-importer.service";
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
 */
export function buildPracticeQuestionSnapshot(
  question: ImportedQuestion,
  index: number,
  fallbackTopic: string | null,
  fallbackChapter: string | null
): Record<string, unknown> {
  const options = (question.options ?? []).map((opt) => ({
    id: opt.id,
    text: opt.text,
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
      text: question.question?.text ?? "",
      ...(question.question?.image ? { image: question.question.image } : {}),
    },
    options,
    correctAnswer,
    explanation: question.explanation ?? null,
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
): Promise<{ paper: PracticePaperSummary; questionsCount: number; warnings: string[] }> {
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

  const questions = preview.sanitizedPayload.questions;
  if (questions.length === 0) {
    throw new PracticeImportError("Practice paper must contain at least one question.", "EMPTY_PAPER");
  }

  const { exam: examMeta } = preview.sanitizedPayload;

  // Metadata is taken from the importer only; nothing is invented.
  const subjectId = await resolveSubjectId(examMeta.subject);
  const totalMarks = examMeta.totalMarks ?? preview.examSummary?.calculatedMarks ?? 0;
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
      },
      ipAddress: input.ipAddress ?? null,
    }
  );

  return {
    paper: toSummary(paper),
    questionsCount: questions.length,
    warnings: preview.warnings,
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
};

export default practicePaperService;
