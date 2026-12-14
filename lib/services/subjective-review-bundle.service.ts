import prisma from "@/lib/prisma";
import { MappingStatus, Prisma, SubmissionFormat } from "@prisma/client";
import { evaluateReviewability } from "@/lib/services/teacher-review.service";
import { getSubjectiveExamQuestionIds } from "@/lib/services/result-eligibility.service";

/**
 * AI-01I B2 — admin subjective review bundle.
 *
 * Read-only, admin/teacher-only. Assembles everything a teacher needs to judge
 * one subjective submission, and — critically — reports `reviewable` using the
 * SAME B1 semantics the write path enforces. The UI can therefore never offer an
 * action that `submitTeacherReview` would reject.
 *
 * Nothing here mutates state. No official marks are computed or published here.
 *
 * Deliberately NOT exposed: rawResponse, storageKey, provider/model internals,
 * token usage, cost, correct answers, and rubric content.
 */

export interface SubjectiveReviewBundle {
  submission: {
    id: string;
    examQuestionId: string;
    submissionFormat: SubmissionFormat;
    typedContent: string | null;
  };
  question: {
    text: string;
    type: string | null;
    maxMarks: number;
  };
  document: {
    id: string;
    originalFilename: string;
    mimeType: string;
    pageCount: number;
  } | null;
  currentExtractionId: string | null;
  mapping: {
    status: MappingStatus;
    reason: string | null;
    matchedBlocks: unknown;
  } | null;
  evaluation: {
    id: string;
    proposedMarks: number;
    maxMarks: number;
    confidence: number;
    promptVersion: string;
    legibility: string | null;
    legibilityReason: string | null;
    positiveFeedback: string;
    improvementSuggestions: string[];
    criteriaEvaluations: unknown;
    deductions: unknown;
    uncertainties: unknown;
    extractedAnswerSummary: string | null;
  } | null;
  review: {
    action: string;
    officialMarks: number;
    maxMarks: number;
    marksModified: boolean;
    scoreDelta: number;
    teacherNotes: string | null;
    feedbackToStudent: string | null;
    reviewedAt: Date | string | null;
  } | null;
  reviewable: boolean;
  manualReviewable: boolean;
  reviewBlockReason: string | null;
}

export class ReviewBundleError extends Error {
  constructor(message: string, readonly code: "SUBMISSION_NOT_FOUND") {
    super(message);
    this.name = "ReviewBundleError";
  }
}

function asStringArray(value: Prisma.JsonValue | null | undefined): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * Legibility lives inside the AI-01I rawResponse JSON blob. It is a soft
 * contract, so a missing or malformed value degrades to null rather than
 * throwing or leaking the rest of rawResponse.
 */
function readLegibility(rawResponse: Prisma.JsonValue | null): {
  legibility: string | null;
  legibilityReason: string | null;
} {
  if (!rawResponse || typeof rawResponse !== "object" || Array.isArray(rawResponse)) {
    return { legibility: null, legibilityReason: null };
  }
  const blob = rawResponse as Record<string, unknown>;
  return {
    legibility: typeof blob.legibility === "string" ? blob.legibility : null,
    legibilityReason: typeof blob.legibilityReason === "string" ? blob.legibilityReason : null,
  };
}

function extractQuestionText(snapshot: Prisma.JsonValue | null): string {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return "";
  const question = (snapshot as Record<string, unknown>).question;
  if (question && typeof question === "object" && !Array.isArray(question)) {
    const text = (question as Record<string, unknown>).text;
    if (typeof text === "string") return text;
  }
  return "";
}

function extractQuestionType(snapshot: Prisma.JsonValue | null): string | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const type = (snapshot as Record<string, unknown>).type;
  return typeof type === "string" ? type : null;
}

/**
 * Builds the complete admin review bundle for one SubjectiveSubmission.
 *
 * Ordering matches B1 exactly: the current document is the newest by
 * `createdAt DESC, id DESC`.
 */
export async function getSubjectiveReviewBundle(
  submissionId: string
): Promise<SubjectiveReviewBundle> {
  const submission = await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      documents: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
      examQuestion: true,
      question: true,
      teacherReviews: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  if (!submission) {
    throw new ReviewBundleError(`Submission "${submissionId}" not found.`, "SUBMISSION_NOT_FOUND");
  }

  const currentDocument = submission.documents[0] ?? null;
  const currentExtractionId = currentDocument?.id ?? null;

  // B1 parity: the same helper the write path uses. No duplicated rules.
  const reviewability = await evaluateReviewability(prisma, {
    submissionId,
    currentExtractionId,
  });

  // Fetch the full evaluation row for whatever B1 deemed the current one.
  // Only its id is used, so the UI displays exactly what would be reviewed.
  let evaluation: SubjectiveReviewBundle["evaluation"] = null;
  if (reviewability.evaluation) {
    const full = await prisma.aIEvaluation.findUnique({
      where: { id: reviewability.evaluation.id },
    });
    if (full) {
      const { legibility, legibilityReason } = readLegibility(full.rawResponse);
      evaluation = {
        id: full.id,
        proposedMarks: full.proposedMarks,
        maxMarks: full.maxMarks,
        confidence: full.confidence,
        promptVersion: full.promptVersion,
        legibility,
        legibilityReason,
        positiveFeedback: full.positiveFeedback,
        improvementSuggestions: asStringArray(full.improvementSuggestions),
        criteriaEvaluations: full.criteriaEvaluations as unknown,
        deductions: full.deductions as unknown,
        uncertainties: full.uncertainties as unknown,
        extractedAnswerSummary: full.extractedAnswerSummary,
      };
    }
  }

  const mapping =
    currentExtractionId != null
      ? await prisma.submissionMapping.findUnique({
          where: {
            submissionId_extractionId: { submissionId, extractionId: currentExtractionId },
          },
          select: { mappingStatus: true, mappingReason: true, matchedBlocks: true },
        })
      : null;

  const review = submission.teacherReviews[0] ?? null;

  const maxMarks = submission.examQuestion?.marks ?? submission.question?.defaultMarks ?? 0;
  const snapshot = submission.examQuestion?.questionSnapshot ?? null;
  const isHandwritten = submission.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT;

  // Precedence is deliberate, most-terminal first.
  let reviewable: boolean;
  let reviewBlockReason: string | null;
  if (submission.examQuestionId == null) {
    // Fail closed: without a question link there is nothing to review against.
    reviewable = false;
    reviewBlockReason = "SUBMISSION_UNLINKED: submission is not linked to an exam question.";
  } else if (review != null) {
    // A completed review always wins: the question is no longer awaiting a
    // decision, regardless of whether its evaluation is still current.
    reviewable = false;
    reviewBlockReason = "Submission already reviewed.";
  } else if (!reviewability.reviewable) {
    reviewable = false;
    reviewBlockReason = reviewability.reason;
  } else if (isHandwritten && mapping?.mappingStatus !== MappingStatus.MATCHED) {
    // B2 read-side gate, additive to B1. A teacher must not be asked to judge a
    // stale or unmatched OCR representation: the marks shown, the criteria
    // quoted and the extracted text would not reliably be the student's answer.
    // Regrading (Step D) is what repairs this, not a manual review.
    reviewable = false;
    reviewBlockReason = mapping
      ? `MAPPING_NOT_MATCHED: the current extraction's mapping is ${mapping.mappingStatus}, so the AI evaluation may not reflect the student's answer. Regrade this answer before reviewing it.`
      : "MAPPING_MISSING: the current extraction has no mapping, so the AI evaluation may not reflect the student's answer. Regrade this answer before reviewing it.";
  } else {
    reviewable = true;
    reviewBlockReason = null;
  }

  // Teachers can manually award MODIFIED marks or REJECT whenever linked & unreviewed
  const manualReviewable = submission.examQuestionId != null && review == null;

  return {
    submission: {
      id: submission.id,
      examQuestionId: submission.examQuestionId ?? "",
      submissionFormat: submission.submissionFormat,
      typedContent: submission.typedContent,
    },
    question: {
      text: extractQuestionText(snapshot),
      type: extractQuestionType(snapshot),
      maxMarks,
    },
    document: currentDocument
      ? {
          id: currentDocument.id,
          originalFilename: currentDocument.originalFilename,
          mimeType: currentDocument.mimeType,
          pageCount: currentDocument.pageCount,
        }
      : null,
    currentExtractionId,
    mapping: mapping
      ? {
          status: mapping.mappingStatus,
          reason: mapping.mappingReason,
          matchedBlocks: mapping.matchedBlocks as unknown,
        }
      : null,
    evaluation,
    review: review
      ? {
          action: review.action,
          officialMarks: review.officialMarks,
          maxMarks: review.maxMarks,
          marksModified: review.marksModified,
          scoreDelta: review.scoreDelta,
          teacherNotes: review.teacherNotes,
          feedbackToStudent: review.feedbackToStudent,
          reviewedAt: review.reviewedAt,
        }
      : null,
    reviewable,
    manualReviewable,
    reviewBlockReason,
  };
}

export interface ResultReviewTarget {
  /** 1-based position matching ResultDetailsData.questions[].index. */
  index: number;
  submissionId: string;
  reviewed: boolean;
  action: string | null;
}

/**
 * Small admin-only listing of the subjective review targets on one result.
 *
 * Deliberately separate from ResultDetailsData, which is also served to
 * students by GET /api/results/[id] — submission ids and review state must never
 * reach a student-authorized response.
 *
 * `index` is aligned to the `displayOrder: "asc"` question order used by
 * getResultDetails so the admin view can zip the two without exposing ids.
 *
 * Subjectivity is resolved by the SHARED `getSubjectiveExamQuestionIds` gate
 * predicate, never by a local re-check, so this queue and the official-result
 * gate can never disagree about which questions need review.
 */
export async function getResultReviewTargets(resultId: string): Promise<ResultReviewTarget[]> {
  const result = await prisma.result.findUnique({
    where: { id: resultId },
    select: {
      examId: true,
      attempt: {
        select: {
          attemptQuestions: {
            orderBy: { displayOrder: "asc" },
            select: { examQuestionId: true, questionSnapshot: true },
          },
          subjectiveSubmissions: {
            select: {
              id: true,
              examQuestionId: true,
              teacherReviews: { orderBy: { createdAt: "desc" }, take: 1, select: { action: true } },
            },
          },
        },
      },
    },
  });

  const attempt = result?.attempt;
  if (!attempt || !result) return [];

  // Subjectivity is resolved by the SHARED predicate, not a local re-check of the
  // attempt snapshot, so this queue agrees with the official-result gate. Reading
  // `aq.questionSnapshot` directly here previously let a long_answer whose exam
  // snapshot carries the type disappear from the admin queue entirely, leaving a
  // permanently non-official result with nothing to review in the UI.
  const examQuestions = await loadExamQuestionSnapshots([result.examId]);
  const subjectiveIds = getSubjectiveExamQuestionIds({
    attemptQuestions: attempt.attemptQuestions,
    examQuestions,
    subjectiveSubmissions: attempt.subjectiveSubmissions,
  });

  const submissionByExamQuestionId = new Map(
    attempt.subjectiveSubmissions
      .filter((s) => s.examQuestionId)
      .map((s) => [s.examQuestionId as string, s])
  );

  const targets: ResultReviewTarget[] = [];
  attempt.attemptQuestions.forEach((aq, idx) => {
    if (!subjectiveIds.has(aq.examQuestionId)) return;
    const submission = submissionByExamQuestionId.get(aq.examQuestionId);
    if (!submission) return;
    targets.push({
      index: idx + 1,
      submissionId: submission.id,
      reviewed: submission.teacherReviews.length > 0,
      action: submission.teacherReviews[0]?.action ?? null,
    });
  });

  return targets;
}

/**
 * Loads `{ id, questionSnapshot }` for every question of every given exam, in one
 * batched query, so the subjective-review predicate can resolve snapshot types
 * with the same precedence official grading uses.
 */
async function loadExamQuestionSnapshots(
  examIds: Array<string | null | undefined>
): Promise<Array<{ id: string; questionSnapshot: unknown }>> {
  const unique = [...new Set(examIds.filter((id): id is string => typeof id === "string" && id.length > 0))];
  if (unique.length === 0) return [];

  const rows = await prisma.examQuestion.findMany({
    where: { examId: { in: unique } },
    select: { id: true, questionSnapshot: true },
  });
  return rows;
}

/**
 * B2 — exact count of pending subjective reviews per attempt, for a page of
 * results. Two batched queries for the whole page; never N+1.
 *
 * Canonical semantics (mirrors the grading gate in P): a subjective question is
 * PENDING until its SubjectiveSubmission carries at least one
 * TeacherEvaluationReview. Any action counts, including REJECTED — a rejected
 * answer has been reviewed and is complete. A long_answer with no submission at
 * all is also pending, because it can never become official. Objective-only
 * attempts always count 0.
 */
export async function getPendingSubjectiveReviewCounts(
  attemptIds: string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (attemptIds.length === 0) return counts;

  const [attempts, submissions] = await Promise.all([
    prisma.examAttempt.findMany({
      where: { id: { in: attemptIds } },
      select: {
        id: true,
        examId: true,
        attemptQuestions: { select: { examQuestionId: true, questionSnapshot: true } },
      },
    }),
    prisma.subjectiveSubmission.findMany({
      where: { attemptId: { in: attemptIds } },
      select: {
        attemptId: true,
        examQuestionId: true,
        teacherReviews: { select: { id: true }, take: 1 },
      },
    }),
  ]);

  const reviewedByAttempt = new Map<string, Set<string>>();
const submissionsByAttempt = new Map<string, Array<{ examQuestionId: string | null }>>();
  for (const submission of submissions) {
    if (!submission.examQuestionId) continue;
    const list = submissionsByAttempt.get(submission.attemptId) ?? [];
    list.push({ examQuestionId: submission.examQuestionId });
    submissionsByAttempt.set(submission.attemptId, list);
    if (submission.teacherReviews.length === 0) continue;
    const set = reviewedByAttempt.get(submission.attemptId) ?? new Set<string>();
    set.add(submission.examQuestionId);
    reviewedByAttempt.set(submission.attemptId, set);
  }

  // Same shared predicate as the official-result gate, and the same exam-snapshot
  // resolution, so a question cannot be pending-for-grading yet absent from this
  // queue. The attempt's own submissions are passed through because the gate's
  // subjective set is the union of "declared long_answer" and "carries a
  // submission" — the latter is what grading itself uses. Batched: one extra
  // query for the whole page, never N+1.
  const examIds = attempts.map((a) => a.examId);
  const examQuestions = await loadExamQuestionSnapshots(examIds);

  for (const attempt of attempts) {
    const reviewed = reviewedByAttempt.get(attempt.id) ?? new Set<string>();
    const subjectiveIds = getSubjectiveExamQuestionIds({
      attemptQuestions: attempt.attemptQuestions,
      examQuestions,
      subjectiveSubmissions: submissionsByAttempt.get(attempt.id) ?? [],
    });
    let pending = 0;
    for (const id of subjectiveIds) {
      if (!reviewed.has(id)) pending += 1;
    }
    counts.set(attempt.id, pending);
  }

  return counts;
}

export const subjectiveReviewBundleService = {
  getSubjectiveReviewBundle,
  getResultReviewTargets,
  getPendingSubjectiveReviewCounts,
};

export default subjectiveReviewBundleService;
