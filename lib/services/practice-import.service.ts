import prisma from "@/lib/prisma";
import { Prisma, PracticeSourceType, PracticeVisibility, PaperStatus } from "@prisma/client";
import { sanitizeQuestionHtml } from "./sanitizer.service";
import { type PracticeAutoGradedQuestionType } from "./practice-question-validation.service";
import { buildPracticeQuestionSnapshot, PracticeImportError } from "./practice-paper.service";
import { generatePracticeCode } from "./roll.service";
import { logAudit } from "./audit.service";
import { DETECTABLE_PRACTICE_TYPES, type DetectablePracticeType } from "./practice-import-detection.service";

/**
 * P2d — the CREATE half of student HTML Practice import.
 *
 * `practice-import-detection.service.ts` is deliberately pure (no Prisma, no
 * network): it turns untrusted HTML into a preview plus an honest verdict about
 * each question's type. This module turns the student's RESOLVED preview into a
 * stored paper.
 *
 * The separation matters because it is what allows the detection layer to be
 * tested exhaustively against hostile input without a database, and it makes the
 * trust boundary explicit: everything here is already student-approved data.
 *
 * ── What this module will NOT do ──────────────────────────────────────────────
 *
 *  - It never invents a type. Every question arrives with one the student (or the
 *    detector, on a certain signal) already chose; ambiguous ones must have been
 *    resolved by hand before reaching here.
 *  - It never trusts a client-supplied total. `totalMarks` is summed from the
 *    questions actually stored, so the advertised maximum can never exceed what a
 *    student can earn.
 *  - It never invents an answer key. A question whose type cannot be graded from
 *    what the student supplied is rejected with a specific reason, rather than
 *    stored as a question that is impossible to mark.
 *
 * ISOLATION: Practice models only, same contract as `practice-paper.service.ts`.
 */

/**
 * Only the types `detectPracticeQuestionsFromHtml` can emit.
 *
 * Deliberately narrower than PRACTICE_AUTO_GRADED_QUESTION_TYPES. The wider list
 * includes numerical/true_false/multiple_correct, which are valid Practice types
 * but are never produced by this import flow — and `numerical` in particular
 * needs a target answer and tolerance that are validated nowhere here, so
 * accepting it would store a question nobody can mark. Narrowing to the detector's
 * own output means the runtime check matches what TypeScript already enforces.
 */
const ALLOWED_TYPES = new Set<string>(DETECTABLE_PRACTICE_TYPES);

export interface ResolvedImportQuestion {
  text: string;
  type: DetectablePracticeType;
  marks: number;
  options?: Array<{ key: string; text: string; correct: boolean }>;
  /** Accepted alternatives for a fill_in_blank. */
  acceptedAnswers?: string[];
}

export interface CreateFromResolvedInput {
  title: string;
  durationMinutes: number;
  questions: ResolvedImportQuestion[];
  /** Authenticated owner. Server-derived from the session, never from the body. */
  studentId: string;
  /** The student's own class, from the session. */
  studentClassId: string | null;
  /** Title suggested by the detector, retained only for auditability. */
  detectedTitle?: string | null;
  ipAddress?: string | null;
}

export interface CreateFromResolvedResult {
  paper: { id: string; practiceCode: string; title: string; totalQuestions: number; totalMarks: number };
  questionsCount: number;
}

/**
 * Reject anything Practice cannot actually grade from the supplied data.
 *
 * Each rejection names the specific problem rather than a generic failure,
 * because the whole point of the preview step is that the student can fix these
 * before anything is stored.
 */
function assertAnswerable(q: ResolvedImportQuestion, position: number): void {
  // `position` is 1-based, matching the preview index the student saw.
  const where = `Question ${position}`;

  if (!ALLOWED_TYPES.has(q.type)) {
    throw new PracticeImportError(
      `${where}: "${q.type}" is not supported by this import. Supported types: ` +
        DETECTABLE_PRACTICE_TYPES.join(", ") + ".",
      "INVALID_PAPER"
    );
  }

  if (!q.text || !q.text.trim()) {
    throw new PracticeImportError(`${where}: question text is required.`, "INVALID_PAPER");
  }

  if (!Number.isInteger(q.marks) || q.marks < 1 || q.marks > 100) {
    throw new PracticeImportError(`${where}: marks must be a whole number between 1 and 100.`, "INVALID_PAPER");
  }

  const options = q.options ?? [];

  if (q.type === "mcq") {
    if (options.length < 2) {
      throw new PracticeImportError(
        `${where}: a multiple-choice question needs at least 2 options.`,
        "INVALID_PAPER"
      );
    }
    const correct = options.filter((o) => o.correct);
    if (correct.length !== 1) {
      // Exactly one: zero makes the question unmarkable, more than one is not an
      // mcq. Silently keeping the first would hand out marks for a wrong answer.
      throw new PracticeImportError(
        `${where}: a multiple-choice question needs exactly one correct option ` +
          `(found ${correct.length}). Mark one option as correct.`,
        "INVALID_PAPER"
      );
    }
  }

  if (q.type === "fill_in_blank") {
    // The blank grader is deterministic and keys entirely off acceptedAnswers.
    // Without one the question can be stored but never marked.
    const answers = (q.acceptedAnswers ?? []).map((a) => a.trim()).filter(Boolean);
    if (answers.length === 0) {
      throw new PracticeImportError(
        `${where}: a fill-in-the-blank question needs at least one accepted answer, ` +
          `otherwise it can never be marked. Add the answer(s) this blank accepts.`,
        "INVALID_PAPER"
      );
    }
  }

  // Options on a non-option type are meaningless and are dropped by
  // `buildPracticeQuestionSnapshot`; acceptedAnswers on a non-blank are too.
  // Rejecting instead keeps what the student sees in the preview identical to what
  // gets stored — a preview/edit mismatch is its own class of bug.
  // `DetectablePracticeType` is exactly the four types the detector can emit, so
  // mcq is the only one of them that may carry options.
  if (q.type !== "mcq" && options.length > 0) {
    throw new PracticeImportError(
      `${where}: "${q.type}" questions cannot have options. Remove them or change the type.`,
      "INVALID_PAPER"
    );
  }

  if (
    q.type !== "fill_in_blank" &&
    (q.acceptedAnswers ?? []).length > 0
  ) {
    throw new PracticeImportError(
      `${where}: only fill-in-the-blank questions can have accepted answers.`,
      "INVALID_PAPER"
    );
  }
}

export async function createPracticePaperFromResolved(
  input: CreateFromResolvedInput
): Promise<CreateFromResolvedResult> {
  if (!input.studentId) {
    throw new PracticeImportError("Authentication required.", "FORBIDDEN");
  }

  if (input.questions.length === 0) {
    throw new PracticeImportError("A paper needs at least one question.", "EMPTY_PAPER");
  }

  // Validate everything BEFORE opening the transaction, so a bad question cannot
  // leave a half-created paper behind.
  // forEach passes a 0-based index, which is off by one for the label the
  // student sees in the preview. Convert explicitly.
  input.questions.forEach((q, i) => assertAnswerable(q, i + 1));

  // The advertised maximum is derived from what is stored, never from a total the
  // client sent. This is what stops a paper advertising 100 marks while holding
  // 3 one-mark questions.
  const totalMarks = input.questions.reduce((sum, q) => sum + q.marks, 0);
  const durationMinutes = Math.min(Math.max(input.durationMinutes || 60, 1), 300);

  const paper = await prisma.$transaction(async (tx) => {
    const practiceCode = await generatePracticeCode(tx);

    const created = await tx.practicePaper.create({
      data: {
        practiceCode,
        title: input.title.trim().slice(0, 200),
        classId: input.studentClassId,
        totalQuestions: input.questions.length,
        totalMarks,
        durationMinutes,
        sourceType: PracticeSourceType.STUDENT_UPLOAD,
        sourceMeta: {
          importedAt: new Date().toISOString(),
          formatVersion: "2.0",
          // How the types were arrived at, for audit. `typeCounts` is recomputed
          // from the resolved questions rather than copied from the preview, so it
          // describes what was actually stored.
          detectedTitle: input.detectedTitle ?? null,
          resolvedTypes: input.questions.map((q) => q.type),
          typeCounts: input.questions.reduce<Record<string, number>>((acc, q) => {
            acc[q.type] = (acc[q.type] ?? 0) + 1;
            return acc;
          }, {}),
        } satisfies Prisma.InputJsonValue,
        // A student upload is always PRIVATE in B3. SHARED_CLASS is reached only
        // through an explicit, separately-authorised visibility change.
        visibility: PracticeVisibility.PRIVATE,
        ownerStudentId: input.studentId,
        status: PaperStatus.ACTIVE,
      },
      select: {
        id: true,
        practiceCode: true,
        title: true,
        totalQuestions: true,
        totalMarks: true,
      },
    });

    for (let i = 0; i < input.questions.length; i++) {
      const q = input.questions[i];
      const options = (q.options ?? []).map((o, oi) => ({
        id: o.key || String.fromCharCode(65 + oi),
        text: o.text,
        correct: Boolean(o.correct),
      }));

      // Reuse the one snapshot builder so a previewed question and a stored
      // question cannot drift apart in shape.
      const snapshot = buildPracticeQuestionSnapshot(
        {
          id: `Q-${i + 1}`,
          type: q.type as PracticeAutoGradedQuestionType,
          marks: q.marks,
          question: { text: sanitizeQuestionHtml(q.text) },
          options,
          answer:
            q.type === "fill_in_blank"
              ? (q.acceptedAnswers ?? []).map((a) => a.trim()).filter(Boolean)
              : null,
        } as never,
        i + 1,
        null,
        null
      );

      await tx.practicePaperQuestion.create({
        data: {
          practicePaperId: created.id,
          questionSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          marks: q.marks,
          // 1-based, matching the official convention and the questionIndex
          // students submit answers against.
          orderNumber: i + 1,
        },
      });
    }

    return created;
  });

  await logAudit({
    actorId: input.studentId,
    actorRole: "STUDENT",
    action: "PRACTICE_PAPER_IMPORTED",
    entityType: "PracticePaper",
    entityId: paper.id,
    newValue: {
      practiceCode: paper.practiceCode,
      questionsCount: paper.totalQuestions,
      totalMarks: paper.totalMarks,
      // Recorded so the import is auditable later.
      importVersion: "2.0-detected",
    },
    ipAddress: input.ipAddress ?? null,
  });

  return {
    paper,
    questionsCount: paper.totalQuestions,
  };
}

export { DETECTABLE_PRACTICE_TYPES };