import { Prisma, ResultStatus } from "@prisma/client";

/**
 * Standard Prisma WHERE clause matching only active, official results eligible for aggregate metrics.
 *
 * Scope: the OFFICIAL `Result` model only. It excludes voided/excluded official
 * attempts (status = VOIDED, isOfficial = false).
 *
 * NOTE: this clause does NOT exclude Practice results, and is not the mechanism
 * by which they are kept out of official metrics. `PracticeResult` is a
 * separate table with no foreign key, relation, or shared base model with
 * `Result`, and this WHERE input is typed `Prisma.ResultWhereInput`, so it is
 * structurally incapable of reaching a Practice row. Practice isolation is
 * enforced by that physical separation plus the fact that no query joins the two
 * domains. Do not rely on `isOfficial` as a Practice safety net.
 */
export const ELIGIBLE_METRIC_RESULT_WHERE: Prisma.ResultWhereInput = {
  isOfficial: true,
  status: ResultStatus.ACTIVE,
};

/**
 * Returns a composite Prisma WHERE clause ensuring all aggregate queries enforce standard metric eligibility.
 */
export function getEligibleResultWhereClause(
  additionalWhere?: Prisma.ResultWhereInput
): Prisma.ResultWhereInput {
  return {
    ...additionalWhere,
    isOfficial: true,
    status: ResultStatus.ACTIVE,
  };
}

/**
 * In-memory predicate to check whether a result object is eligible for performance metrics.
 */
export function isResultEligibleForMetrics(result: {
  isOfficial: boolean;
  status?: ResultStatus | string | null;
}): boolean {
  return result.isOfficial === true && (result.status === ResultStatus.ACTIVE || !result.status);
}

/** The snapshot question type that requires teacher review before marks become official. */
export const SUBJECTIVE_SNAPSHOT_TYPE = "long_answer";

/**
 * The minimal attempt data required to decide subjective-review completeness.
 * Deliberately structural so this module stays free of any Prisma runtime import
 * and remains trivially unit-testable.
 */
export interface SubjectiveReviewGateInput {
  attemptQuestions: Array<{
    examQuestionId: string;
    questionSnapshot: unknown;
  }>;
  // examQuestionId is nullable on SubjectiveSubmission; a submission without one
  // can never satisfy a subjective question and is therefore simply never matched.
  subjectiveSubmissions: Array<{
    examQuestionId: string | null;
    teacherReviews?: unknown[] | null;
  }>;
}

/**
 * Returns the set of examQuestionIds on this attempt that require teacher review.
 * Uses the same strict top-level `type` check as the official grading pipeline.
 */
export function getSubjectiveExamQuestionIds(input: SubjectiveReviewGateInput): Set<string> {
  return new Set(
    input.attemptQuestions
      .filter((aq) => {
        const snapshot = aq.questionSnapshot as { type?: string } | null | undefined;
        return snapshot?.type === SUBJECTIVE_SNAPSHOT_TYPE;
      })
      .map((aq) => aq.examQuestionId)
  );
}

/**
 * TRUE only when every subjective (long_answer) question on the attempt has a
 * SubjectiveSubmission carrying at least one TeacherEvaluationReview.
 *
 * Core official-result invariant: AI-proposed subjective marks MUST NOT become
 * official until a teacher has reviewed them. Any review row counts, including
 * REJECTED, which is the pre-existing grading semantics (a rejected answer is
 * reviewed and scores zero, it is not excluded from the denominator).
 *
 * An attempt with no subjective questions is always complete. A long_answer with
 * no SubjectiveSubmission at all is never complete, because no review can exist.
 */
export function isAttemptSubjectiveReviewComplete(input: SubjectiveReviewGateInput): boolean {
  const subjectiveIds = getSubjectiveExamQuestionIds(input);
  if (subjectiveIds.size === 0) return true;

  for (const examQuestionId of subjectiveIds) {
    const submission = input.subjectiveSubmissions.find(
      (item) => item.examQuestionId === examQuestionId
    );
    if (!submission || !submission.teacherReviews || submission.teacherReviews.length === 0) {
      return false;
    }
  }

  return true;
}
