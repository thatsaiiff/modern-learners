import { Prisma, ResultStatus } from "@prisma/client";
import {
  isSubjectiveSnapshotType,
  SUBJECTIVE_QUESTION_TYPES,
} from "./official-question-types";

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

/**
 * Snapshot question types that require review before marks become official.
 *
 * `long_answer` was the historical gate type and remains authoritative.
 *
 * `short_answer` was ADDED because a typed short answer is AI-graded on exactly
 * the same terms as a long one, and before this change it fell through the gate:
 * grading.service scored it through the objective branch, `evaluateQuestionAnswer`
 * returned UNANSWERED for it (it handles no text type), and no review was ever
 * required. A question a student wrote an answer for could therefore be published
 * as an official zero with no evaluation and no review. Adding it makes the gate
 * strictly MORE conservative: a reviewed subjective answer is required before
 * officiality, never fewer.
 *
 * Persisted Results are not rewritten by this change — `isOfficial` is only
 * recomputed on a submit or a review — so existing published results are
 * untouched, and the new requirement applies from the next submit onwards.
 */
/*
 * The list and the predicate now live in official-question-types.ts, which is the
 * single definition of "subjective" for official exams. This module re-exports the
 * predicate so existing importers of this file keep working, but it no longer
 * DECLARES the membership — that duplication is what allowed the eligibility gate
 * and the typed-submission creator to drift apart.
 *
 * The legacy singular `SUBJECTIVE_SNAPSHOT_TYPE` ("long_answer") export has been
 * removed: it was a fourth definition of the same idea and reading it invited the
 * belief that long_answer alone is gated.
 */
export { isSubjectiveSnapshotType, SUBJECTIVE_QUESTION_TYPES as SUBJECTIVE_SNAPSHOT_TYPES };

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
  /**
   * The exam's own questions, when the caller already has them.
   *
   * REQUIRED for a correct gate. Official grading resolves a question's snapshot
   * as `examQuestion.questionSnapshot || attemptQuestion.questionSnapshot`
   * (grading.service.ts), so a gate that reads only the attempt snapshot can see
   * an empty or absent `type` for a question that grading treats as `long_answer`.
   * In that case the subjective set came back empty, the gate returned TRUE, and
   * a result containing zero-marked, unreviewed subjective answers was published
   * as official. Callers must pass the exam questions so both sides resolve the
   * same document.
   */
  examQuestions?: Array<{
    id: string;
    questionSnapshot: unknown;
  }>;
  // examQuestionId is nullable on SubjectiveSubmission; a submission without one
  // can never satisfy a subjective question and is therefore simply never matched.
  subjectiveSubmissions: Array<{
    examQuestionId: string | null;
    teacherReviews?: unknown[] | null;
  }>;
}

/** Reads the top-level `type` off a snapshot without throwing on a non-object. */
function readSnapshotType(snapshot: unknown): string | undefined {
  const type = (snapshot as { type?: unknown } | null | undefined)?.type;
  return typeof type === "string" ? type : undefined;
}

/**
 * Returns the set of examQuestionIds on this attempt that require teacher review.
 *
 * The set is the UNION of two independent signals, because official grading can
 * treat a question as subjective by either one:
 *
 *   1. Snapshot type. Resolved with the SAME precedence grading uses —
 *      `examQuestion.questionSnapshot || attemptQuestion.questionSnapshot` — so
 *      the gate and the grader can never read different documents.
 *
 *   2. The existence of a SubjectiveSubmission. Grading decides `isSubjective`
 *      from exactly this (grading.service.ts: `!!subjectiveSubmissions.find(...)`),
 *      so a question carrying a submission is graded as subjective regardless of
 *      what its snapshot says — and therefore always needs a review.
 *
 * Both signals fail closed. Taking the union means the gate can only ever demand
 * a review more often than grading needs one, never less often, which is the
 * safe direction for an official-mark invariant.
 */
export function getSubjectiveExamQuestionIds(input: SubjectiveReviewGateInput): Set<string> {
  const examQuestionSnapshots = new Map(
    (input.examQuestions ?? []).map((eq) => [eq.id, eq.questionSnapshot])
  );

  const ids = new Set<string>();

  for (const aq of input.attemptQuestions) {
    // Mirror grading.service.ts exactly: the exam question's snapshot wins, and
    // the attempt's snapshot is only the fallback.
    const resolved =
      examQuestionSnapshots.get(aq.examQuestionId) ?? aq.questionSnapshot;

    if (isSubjectiveSnapshotType(readSnapshotType(resolved))) {
      ids.add(aq.examQuestionId);
    }
  }

  // Signal 2: grading marks any question with a SubjectiveSubmission as
  // subjective, so it must clear the same review gate.
  for (const submission of input.subjectiveSubmissions) {
    if (submission.examQuestionId) {
      ids.add(submission.examQuestionId);
    }
  }

  return ids;
}

/**
 * TRUE only when every question this attempt will be graded as subjective has a
 * SubjectiveSubmission carrying at least one TeacherEvaluationReview.
 *
 * Core official-result invariant: AI-proposed subjective marks MUST NOT become
 * official until a teacher has reviewed them. Any review row counts, including
 * REJECTED, which is the pre-existing grading semantics (a rejected answer is
 * reviewed and scores zero, it is not excluded from the denominator).
 *
 * An attempt with no subjective questions is always complete. A `long_answer`
 * with no SubjectiveSubmission at all is never complete, because no review can
 * exist.
 *
 * Callers MUST pass `examQuestions`; see the field's doc comment for why.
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
