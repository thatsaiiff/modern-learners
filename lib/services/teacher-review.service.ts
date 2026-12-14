import prisma from "@/lib/prisma";
import { TeacherReviewAction, Prisma } from "@prisma/client";
import { logAudit } from "./audit.service";
import { evaluateAndCreateResult } from "./grading.service";

export interface SubmitTeacherReviewInput {
  submissionId: string;
  /**
   * The AI evaluation the teacher actually reviewed. Optional for backward
   * compatibility, but supplying it is preferred: it makes the reviewed
   * evaluation explicit instead of inferred. Whichever evaluation ends up bound
   * to the review is provenance-validated by resolveReviewableEvaluation.
   */
  evaluationId?: string;
  action: TeacherReviewAction;
  officialMarks: number;
  maxMarks: number;
  reason?: string;
  feedback?: string;
  rubricAdjustments?: Prisma.InputJsonValue;
}

export type ReviewableEvaluation = {
  id: string;
  submissionId: string;
  proposedMarks: number;
  extractionId: string | null;
} | null;

export interface ResolveReviewableEvaluationInput {
  submissionId: string;
  evaluationId?: string;
  currentExtractionId: string | null;
  action?: TeacherReviewAction;
}

/**
 * B1 — evaluation-version correctness.
 *
 * Resolves which AIEvaluation a teacher review may be bound to, enforcing:
 *
 *   1. the evaluation belongs to the reviewed submission, and
 *   2. if the evaluation carries a non-null extractionId, that extraction is the
 *      submission's CURRENT extraction.
 *
 * A handwritten evaluation bound to a superseded extraction is NOT reviewable,
 * because the marks were proposed from content the student has since replaced.
 *
 * Typed evaluations carry extractionId = NULL and read the same immutable
 * typedContent, so no content can go stale for them; those keep the historical
 * latest-evaluation fallback.
 *
 * "Newest AIEvaluation" is deliberately NOT the identity mechanism: recency says
 * nothing about which extraction the proposal was derived from.
 */
export async function resolveReviewableEvaluation(
  db: Prisma.TransactionClient | typeof prisma,
  input: ResolveReviewableEvaluationInput
): Promise<ReviewableEvaluation> {
  const { submissionId, evaluationId, currentExtractionId } = input;

  if (evaluationId) {
    const evaluation = (await db.aIEvaluation.findUnique({
      where: { id: evaluationId },
    })) as ReviewableEvaluation;

    if (!evaluation) {
      throw new Error("Evaluation not found.");
    }

    if (evaluation.submissionId !== submissionId) {
      throw new Error("Evaluation does not belong to this submission.");
    }

    if (evaluation.extractionId != null && evaluation.extractionId !== currentExtractionId) {
      throw new Error(
        `SUPERSEDED_EVALUATION: evaluation "${evaluation.id}" was produced from extraction "${evaluation.extractionId}", ` +
          `which is no longer the current extraction ("${currentExtractionId ?? "none"}"). It cannot be reviewed.`
      );
    }

    return evaluation;
  }

  // No evaluationId supplied. Resolve by CURRENKNESS, not recency.
  if (currentExtractionId != null) {
    return (await db.aIEvaluation.findFirst({
      where: { submissionId, extractionId: currentExtractionId },
      orderBy: { createdAt: "desc" },
    })) as ReviewableEvaluation;
  }

  // Typed submission: no extraction exists, so the historical latest-evaluation
  // fallback is preserved.
  return (await db.aIEvaluation.findFirst({
    where: { submissionId },
    orderBy: { createdAt: "desc" },
  })) as ReviewableEvaluation;
}

export interface ReviewabilityOutcome {
  /**
   * True only when submitTeacherReview would accept this evaluation.
   * `evaluation` is null for a typed submission with no AI evaluation, which is
   * still reviewable (manual entry) — matching pre-existing behaviour.
   */
  reviewable: boolean;
  evaluation: ReviewableEvaluation;
  code: string | null;
  reason: string | null;
}

/**
 * B1 — the single source of truth for "may this evaluation be reviewed?".
 *
 * This wraps resolveReviewableEvaluation together with the fail-closed rule for
 * handwritten submissions, so that the teacher-review service and the read-only
 * admin review bundle can never disagree. B2 (the UI bundle) MUST use this
 * helper rather than re-implementing the rules, otherwise the surface could
 * offer an action the review service would reject.
 *
 * The `reason` strings are the exact messages submitTeacherReview throws, so
 * routing them through here preserves B1 behaviour byte-for-byte.
 */
export async function evaluateReviewability(
  db: Prisma.TransactionClient | typeof prisma,
  input: ResolveReviewableEvaluationInput
): Promise<ReviewabilityOutcome> {
  let evaluation: ReviewableEvaluation;

  try {
    evaluation = await resolveReviewableEvaluation(db, input);
  } catch (err) {
    return {
      reviewable: false,
      evaluation: null,
      code: "UNRESOLVABLE",
      reason: (err as Error)?.message || "Evaluation could not be resolved.",
    };
  }

  // A submission with a current extraction is a handwritten submission, whose
  // AI-approved marks must come from an evaluation of THAT extraction.
  // However, a teacher may still manually award explicit marks (MODIFIED) or
  // reject the submission (REJECTED) even if AI evaluation failed/missing.
  if (input.currentExtractionId != null && evaluation == null) {
    if (
      input.action === TeacherReviewAction.MODIFIED ||
      input.action === TeacherReviewAction.REJECTED
    ) {
      return { reviewable: true, evaluation: null, code: null, reason: null };
    }
    return {
      reviewable: false,
      evaluation: null,
      code: "NO_REVIEWABLE_EVALUATION",
      reason:
        `NO_REVIEWABLE_EVALUATION: no AI evaluation exists for the current extraction "${input.currentExtractionId}". ` +
        `The submission must be evaluated before it can be reviewed.`,
    };
  }

  return { reviewable: true, evaluation, code: null, reason: null };
}

export async function submitTeacherReview(
  input: SubmitTeacherReviewInput,
  actor: { userId: string; role: string },
  ipAddress?: string | null
) {
  const { submissionId, evaluationId, action, officialMarks, reason, feedback, rubricAdjustments } = input;

  const submission = await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      // The current extraction. The id tiebreaker makes "newest" deterministic
      // when two documents share a timestamp resolution.
      documents: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
      teacherReviews: true,
      attempt: {
        include: {
           exam: { include: { examQuestions: true } }
        }
      },
      examQuestion: true,
      question: true,
    },
  });

  if (!submission) throw new Error("Submission not found.");

  // Canonical max marks resolution
  const authoritativeMaxMarks = submission.examQuestion?.marks ?? submission.question?.defaultMarks ?? 0;
  if (!authoritativeMaxMarks) throw new Error("Could not determine authoritative maximum marks.");
    
  if (action !== TeacherReviewAction.REJECTED) {
      if (officialMarks < 0 || officialMarks > authoritativeMaxMarks) {
          throw new Error(`Invalid marks: Must be between 0 and ${authoritativeMaxMarks}.`);
      }
  }

  if (action === TeacherReviewAction.REJECTED && (!reason || reason.trim().length < 3)) {
    throw new Error("A rejection reason is required.");
  }

  if (submission.teacherReviews.length > 0) throw new Error("Submission already reviewed.");

  const currentExtractionId = submission.documents[0]?.id ?? null;

  // B1 — single source of truth for reviewability. See evaluateReviewability.
  const reviewability = await evaluateReviewability(prisma, {
    submissionId,
    evaluationId,
    currentExtractionId,
    action,
  });

  if (!reviewability.reviewable) {
    throw new Error(reviewability.reason || "Evaluation is not reviewable.");
  }

  const aiEvaluation = reviewability.evaluation;

  const resolvedExtractionId = aiEvaluation?.extractionId ?? null;
  
  // SEMANTICS:
  // APPROVE: Official = AI proposed.
  // MODIFY: Official = Teacher provided.
  // REJECT: Official evaluated by grading service differently (subjective marks excluded).
  let finalMarks = officialMarks;
  
  if (action === TeacherReviewAction.APPROVED) {
      finalMarks = aiEvaluation?.proposedMarks ?? 0;
  } else if (action === TeacherReviewAction.REJECTED) {
      finalMarks = 0; // The actual marks will not be used in Result calculation because subjectivity is excluded on rejection.
  }

  const marksModified =
    action === TeacherReviewAction.MODIFIED ||
    (aiEvaluation != null && finalMarks !== aiEvaluation.proposedMarks);

  return await prisma.$transaction(async (tx) => {
    // Re-check for concurrent reviews inside the transaction
    const existingReview = await tx.teacherEvaluationReview.findFirst({
        where: { submissionId }
    });
    if (existingReview) throw new Error("Submission already reviewed.");

    const review = await tx.teacherEvaluationReview.create({
      data: {
        submissionId,
        aiEvaluationId: aiEvaluation?.id,
        reviewerId: actor.userId,
        action,
        officialMarks: finalMarks,
        maxMarks: authoritativeMaxMarks,
        marksModified,
        scoreDelta: action === TeacherReviewAction.REJECTED ? 0 : finalMarks - (aiEvaluation?.proposedMarks || 0),
        rubricAdjustments,
        teacherNotes: reason,
        feedbackToStudent: feedback,
      },
    });


    await logAudit(
      {
        actorId: actor.userId,
        actorRole: actor.role,
        action: `TEACHER_REVIEW_${action}`,
        entityType: "TeacherEvaluationReview",
        entityId: review.id,
        newValue: {
          submissionId,
          action,
          officialMarks: finalMarks,
          // B1 provenance: records exactly which evaluation/extraction the
          // teacher reviewed, and which extraction was current at review time.
          aiEvaluationId: aiEvaluation?.id ?? null,
          extractionId: resolvedExtractionId,
          currentExtractionId,
        },
        ipAddress,
      },
      tx
    );

    // After review, update evaluation and result
    await evaluateAndCreateResult(submission.attemptId, tx);

    return review;
  });
}
