/**
 * question-mark-correction.service.ts
 *
 * Service for adjusting marks on individual questions within an exam result.
 *
 * Design invariants:
 * - Objective question marks (MCQ, true_false, numerical, fib): stored on AttemptAnswer.marksAwarded.
 * - Subjective question marks (short_answer, long_answer): stored on TeacherEvaluationReview.officialMarks.
 * - After any adjustment, the parent Result is recalculated (rawMarks, %, grade, passed).
 * - Every change is audited via logAudit with action="QUESTION_MARK_ADJUSTED".
 * - AI marks (AIEvaluation.proposedMarks) are NEVER overwritten; they remain advisory only.
 */

import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit.service";
import { determineGrade } from "./grading.service";
import { ResultStatus, TeacherReviewAction } from "@prisma/client";

/** Subset of ExamQuestion snapshot types that are subjective (need teacher review). */
const SUBJECTIVE_TYPES = new Set(["short_answer", "long_answer"]);

export interface AdjustQuestionMarksInput {
  resultId: string;
  /** The ExamQuestion.id (or AttemptQuestion.examQuestionId) for the question to adjust. */
  questionId: string;
  newMarks: number;
  reason: string;
  actor: { userId: string; role: string };
  ipAddress?: string | null;
}

export interface AdjustQuestionMarksResult {
  resultId: string;
  questionId: string;
  oldMarks: number;
  newMarks: number;
  updatedResult: {
    rawMarks: number;
    percentage: number;
    grade: string;
    performanceLabel: string;
    passed: boolean;
  };
}

/**
 * Adjusts the marks for a single question in an exam result.
 *
 * Steps:
 * 1. Fetch the Result with its Exam (for grade rules, passing %) and AttemptAnswers.
 * 2. Find the AttemptQuestion for the given questionId.
 * 3. Validate that the new marks are within [0, maxMarks] for that question.
 * 4. Determine if the question is subjective (write TeacherEvaluationReview) or
 *    objective (write AttemptAnswer.marksAwarded directly).
 * 5. Recalculate Result.rawMarks by summing objective AttemptAnswer.marksAwarded
 *    plus subjective TeacherEvaluationReview.officialMarks.
 * 6. Update Result with new totals and write an audit record.
 */
export async function adjustQuestionMarks(
  input: AdjustQuestionMarksInput
): Promise<AdjustQuestionMarksResult> {
  const { resultId, questionId, newMarks, reason, actor, ipAddress } = input;

  // ── 1. Load result with everything we need ──────────────────────────────
  const result = await prisma.result.findUnique({
    where: { id: resultId },
    include: {
      attempt: {
        include: {
          attemptAnswers: true,
          attemptQuestions: {
            include: { examQuestion: { include: { question: true } } },
          },
        },
      },
      exam: {
        include: { gradingRules: { orderBy: { displayOrder: "asc" } } },
      },
    },
  });

  if (!result) {
    throw new Error("Result not found.");
  }

  if (result.status === ResultStatus.VOIDED) {
    throw new Error("Cannot adjust marks on a voided result.");
  }

  // ── 2. Find the AttemptQuestion and its current AttemptAnswer ───────────
  const aq = result.attempt.attemptQuestions.find(
    (q) => q.examQuestionId === questionId || q.id === questionId
  );

  if (!aq) {
    throw new Error(`Question ${questionId} is not part of this exam attempt.`);
  }

  const snapshot = aq.questionSnapshot as Record<string, unknown> | null;
  const questionType = (snapshot?.type as string | undefined)?.toLowerCase() ?? "";
  const maxMarks = typeof snapshot?.marks === "number" ? snapshot.marks : aq.examQuestion?.marks ?? 1;
  const isSubjective = SUBJECTIVE_TYPES.has(questionType);

  // ── 3. Validate new marks ───────────────────────────────────────────────
  if (newMarks < 0 || newMarks > maxMarks) {
    throw new Error(
      `Marks must be between 0 and ${maxMarks} for this question (got ${newMarks}).`
    );
  }

  const roundedNewMarks = parseFloat(newMarks.toFixed(2));

  // ── 4. Find the matching AttemptAnswer ──────────────────────────────────
  const aa = result.attempt.attemptAnswers.find(
    (a) => a.questionId === aq.examQuestionId || a.questionId === aq.questionId || a.questionId === aq.id
  );

  const oldMarks = aa?.marksAwarded ?? 0;

  return await prisma.$transaction(async (tx) => {
    if (isSubjective) {
      // For subjective: find the SubjectiveSubmission then create or update TeacherEvaluationReview.
      const submission = await tx.subjectiveSubmission.findFirst({
        where: {
          examQuestionId: aq.examQuestionId,
          attemptId: result.attemptId,
        },
        include: {
          teacherReviews: { orderBy: { reviewedAt: "desc" }, take: 1 },
          aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      });

      if (!submission) {
        throw new Error(
          `No subjective submission found for question ${questionId}. The student may not have submitted an answer.`
        );
      }

      const existingReview = submission.teacherReviews[0];
      const latestAiEval = submission.aiEvaluations[0];
      const scoreDelta = latestAiEval
        ? parseFloat((roundedNewMarks - latestAiEval.proposedMarks).toFixed(2))
        : 0;

      if (existingReview) {
        await tx.teacherEvaluationReview.update({
          where: { id: existingReview.id },
          data: {
            reviewerId: actor.userId,
            action: TeacherReviewAction.MODIFIED,
            officialMarks: roundedNewMarks,
            maxMarks,
            marksModified: true,
            scoreDelta,
            teacherNotes: reason,
            reviewedAt: new Date(),
          },
        });
      } else {
        await tx.teacherEvaluationReview.create({
          data: {
            submissionId: submission.id,
            aiEvaluationId: latestAiEval?.id ?? null,
            reviewerId: actor.userId,
            action: TeacherReviewAction.MODIFIED,
            officialMarks: roundedNewMarks,
            maxMarks,
            marksModified: true,
            scoreDelta,
            teacherNotes: reason,
          },
        });
      }

      if (aa) {
        await tx.attemptAnswer.update({
          where: { id: aa.id },
          data: { marksAwarded: roundedNewMarks },
        });
      }
    } else {
      // For objective: update AttemptAnswer.marksAwarded directly.
      if (!aa) {
        throw new Error(
          `No student answer record found for objective question ${questionId}.`
        );
      }
      await tx.attemptAnswer.update({
        where: { id: aa.id },
        data: { marksAwarded: roundedNewMarks },
      });
    }

    // ── 5. Recompute rawMarks by summing all answers ──────────────────────
    const allAnswers = await tx.attemptAnswer.findMany({
      where: { attemptId: result.attemptId },
    });

    const allReviews = await tx.teacherEvaluationReview.findMany({
      where: {
        submission: { attemptId: result.attemptId },
      },
      include: { submission: true },
      orderBy: { reviewedAt: "desc" },
    });

    const reviewMarksByExamQuestion = new Map<string, number>();
    for (const r of allReviews) {
      const eqId = r.submission.examQuestionId;
      if (eqId && !reviewMarksByExamQuestion.has(eqId)) {
        reviewMarksByExamQuestion.set(
          eqId,
          r.action === TeacherReviewAction.REJECTED ? 0 : r.officialMarks
        );
      }
    }

    const subjectiveExamQuestionIds = new Set(
      result.attempt.attemptQuestions
        .filter((q) => {
          const snap = q.questionSnapshot as Record<string, unknown> | null;
          return SUBJECTIVE_TYPES.has((snap?.type as string | undefined)?.toLowerCase() ?? "");
        })
        .map((q) => q.examQuestionId)
    );

    let newRawMarks = 0;
    const countedSubjective = new Set<string>();

    for (const ans of allAnswers) {
      const qId = ans.questionId ?? "";
      // Map AttemptAnswer.questionId back to examQuestionId if possible
      const matchingAq = result.attempt.attemptQuestions.find(
        (q) => q.examQuestionId === qId || q.questionId === qId || q.id === qId
      );
      const eqId = matchingAq?.examQuestionId ?? qId;

      if (subjectiveExamQuestionIds.has(eqId)) {
        if (!countedSubjective.has(eqId)) {
          countedSubjective.add(eqId);
          newRawMarks += reviewMarksByExamQuestion.get(eqId) ?? 0;
        }
      } else {
        newRawMarks += ans.marksAwarded;
      }
    }

    // Include any reviewed subjective questions that didn't have an AttemptAnswer row
    for (const [eqId, marks] of reviewMarksByExamQuestion.entries()) {
      if (subjectiveExamQuestionIds.has(eqId) && !countedSubjective.has(eqId)) {
        countedSubjective.add(eqId);
        newRawMarks += marks;
      }
    }

    const finalRawMarks = Math.max(0, parseFloat(newRawMarks.toFixed(2)));
    const percentage = parseFloat(
      ((finalRawMarks / Math.max(1, result.maximumMarks)) * 100).toFixed(2)
    );
    const { grade, performanceLabel } = determineGrade(percentage, result.exam.gradingRules);
    const passed = percentage >= (result.exam.passingPercentage || 80.0);

    // ── 6. Update Result ─────────────────────────────────────────────────
    const updatedResult = await tx.result.update({
      where: { id: resultId },
      data: { rawMarks: finalRawMarks, percentage, grade, performanceLabel, passed },
    });

    // ── Audit ─────────────────────────────────────────────────────────────
    await logAudit(
      {
        actorId: actor.userId,
        actorRole: actor.role,
        action: "QUESTION_MARK_ADJUSTED",
        entityType: "AttemptAnswer",
        entityId: aa?.id ?? aq.examQuestionId,
        oldValue: {
          questionId: aq.examQuestionId,
          questionType,
          marksAwarded: oldMarks,
          resultRawMarks: result.rawMarks,
        },
        newValue: {
          questionId: aq.examQuestionId,
          questionType,
          marksAwarded: roundedNewMarks,
          resultRawMarks: finalRawMarks,
          reason,
        },
        ipAddress,
      },
      tx
    );

    return {
      resultId,
      questionId: aq.examQuestionId,
      oldMarks,
      newMarks: roundedNewMarks,
      updatedResult: {
        rawMarks: updatedResult.rawMarks,
        percentage: updatedResult.percentage,
        grade: updatedResult.grade,
        performanceLabel: updatedResult.performanceLabel,
        passed: updatedResult.passed,
      },
    };
  });
}
