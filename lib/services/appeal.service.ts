import prisma from "@/lib/prisma";
import { AppealStatus, ResultStatus, TeacherReviewAction } from "@prisma/client";
import { logAudit } from "./audit.service";
import { evaluateAndCreateResult } from "./grading.service";

export interface CreateAppealInput {
  resultId: string;
  submissionId?: string | null;
  examQuestionId?: string | null;
  questionNumber?: number | null;
  reason: string;
}

export interface ReviewAppealInput {
  approved: boolean;
  adjustedMarks?: number | null;
  reviewComment: string;
}

export async function createEvaluationAppeal(
  input: CreateAppealInput,
  studentId: string,
  ipAddress?: string | null
) {
  const reason = input.reason?.trim() ?? "";
  if (reason.length < 5) {
    throw new Error("Please write at least 5 characters explaining your appeal.");
  }

  const result = await prisma.result.findUnique({
    where: { id: input.resultId },
    include: {
      exam: { select: { id: true, title: true } },
    },
  });

  if (!result) {
    throw new Error("Result not found.");
  }
  if (result.studentId !== studentId) {
    throw new Error("Unauthorized access to result.");
  }
  if (result.status === ResultStatus.VOIDED) {
    throw new Error("Cannot raise an appeal on a voided result.");
  }

  const resolvedSubmissionId: string | null = input.submissionId || null;
  let resolvedExamQuestionId: string | null = input.examQuestionId || null;
  let previousMarks: number | null = result.rawMarks;

  if (resolvedSubmissionId) {
    const submission = await prisma.subjectiveSubmission.findUnique({
      where: { id: resolvedSubmissionId },
      include: {
        teacherReviews: { orderBy: { reviewedAt: "desc" }, take: 1 },
        aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!submission || submission.attemptId !== result.attemptId) {
      throw new Error("Submission does not belong to this result.");
    }
    resolvedExamQuestionId = submission.examQuestionId ?? resolvedExamQuestionId;
    const latestReview = submission.teacherReviews[0];
    const latestAi = submission.aiEvaluations[0];
    previousMarks = latestReview
      ? latestReview.action === TeacherReviewAction.REJECTED
        ? 0
        : latestReview.officialMarks
      : latestAi
        ? latestAi.proposedMarks
        : 0;
  }

  const existingPending = await prisma.evaluationAppeal.findFirst({
    where: {
      resultId: result.id,
      studentId,
      submissionId: resolvedSubmissionId,
      status: AppealStatus.PENDING,
    },
  });

  if (existingPending) {
    throw new Error(
      resolvedSubmissionId
        ? "You already have a pending appeal for this question."
        : "You already have a pending appeal for this result."
    );
  }

  const appeal = await prisma.evaluationAppeal.create({
    data: {
      resultId: result.id,
      attemptId: result.attemptId,
      examId: result.examId,
      studentId,
      submissionId: resolvedSubmissionId,
      examQuestionId: resolvedExamQuestionId,
      questionNumber: input.questionNumber ?? null,
      reason,
      status: AppealStatus.PENDING,
      previousMarks,
    },
  });

  await logAudit({
    actorId: studentId,
    actorRole: "STUDENT",
    action: "APPEAL_REQUESTED",
    entityType: "EvaluationAppeal",
    entityId: appeal.id,
    newValue: {
      resultId: result.id,
      examTitle: result.exam.title,
      submissionId: resolvedSubmissionId,
      questionNumber: input.questionNumber ?? null,
    },
    ipAddress,
  });

  return appeal;
}

export async function listStudentAppeals(studentId: string, resultId?: string) {
  return prisma.evaluationAppeal.findMany({
    where: {
      studentId,
      ...(resultId ? { resultId } : {}),
    },
    orderBy: { requestedAt: "desc" },
  });
}

export async function listAdminAppeals(status?: AppealStatus) {
  return prisma.evaluationAppeal.findMany({
    where: status ? { status } : undefined,
    include: {
      student: {
        select: {
          id: true,
          name: true,
          studentCode: true,
          enrollments: {
            where: { status: "ACTIVE" },
            take: 1,
            select: {
              rollNumber: true,
              class: { select: { name: true } },
            },
          },
        },
      },
      exam: {
        select: {
          id: true,
          title: true,
          subject: { select: { name: true } },
          class: { select: { name: true } },
        },
      },
      result: {
        select: {
          id: true,
          rawMarks: true,
          maximumMarks: true,
          percentage: true,
          isOfficial: true,
        },
      },
      submission: {
        select: {
          id: true,
          typedContent: true,
          examQuestion: {
            select: {
              id: true,
              marks: true,
              questionSnapshot: true,
            },
          },
          aiEvaluations: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              proposedMarks: true,
              maxMarks: true,
              positiveFeedback: true,
              improvementSuggestions: true,
            },
          },
          teacherReviews: {
            orderBy: { reviewedAt: "desc" },
            take: 1,
            select: {
              id: true,
              action: true,
              officialMarks: true,
              maxMarks: true,
              feedbackToStudent: true,
            },
          },
        },
      },
      reviewer: {
        select: { id: true, name: true },
      },
    },
    orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
  });
}

export async function reviewEvaluationAppeal(
  appealId: string,
  input: ReviewAppealInput,
  adminId: string,
  ipAddress?: string | null
) {
  const reviewComment = input.reviewComment?.trim() ?? "";
  if (reviewComment.length < 3) {
    throw new Error("Please enter a review comment (at least 3 characters).");
  }

  const appeal = await prisma.evaluationAppeal.findUnique({
    where: { id: appealId },
    include: {
      submission: {
        include: {
          examQuestion: true,
          question: true,
          aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1 },
          teacherReviews: { orderBy: { reviewedAt: "desc" }, take: 1 },
        },
      },
    },
  });

  if (!appeal) {
    throw new Error("Appeal not found.");
  }

  if (appeal.status !== AppealStatus.PENDING) {
    throw new Error(`This appeal has already been ${appeal.status.toLowerCase()}.`);
  }

  return prisma.$transaction(async (tx) => {
    let finalAdjustedMarks: number | null = null;

    if (input.approved && appeal.submission && typeof input.adjustedMarks === "number") {
      const maxMarks =
        appeal.submission.examQuestion?.marks ??
        appeal.submission.question?.defaultMarks ??
        1;
      if (input.adjustedMarks < 0 || input.adjustedMarks > maxMarks) {
        throw new Error(`Adjusted marks must be between 0 and ${maxMarks}.`);
      }

      const roundedMarks = parseFloat(input.adjustedMarks.toFixed(2));
      finalAdjustedMarks = roundedMarks;

      const existingReview = appeal.submission.teacherReviews[0];
      const latestAi = appeal.submission.aiEvaluations[0];
      const scoreDelta = latestAi
        ? parseFloat((roundedMarks - latestAi.proposedMarks).toFixed(2))
        : 0;

      if (existingReview) {
        await tx.teacherEvaluationReview.update({
          where: { id: existingReview.id },
          data: {
            reviewerId: adminId,
            action: TeacherReviewAction.MODIFIED,
            officialMarks: roundedMarks,
            maxMarks,
            marksModified: true,
            scoreDelta,
            teacherNotes: `Appeal approved: ${reviewComment}`,
            feedbackToStudent: reviewComment,
            reviewedAt: new Date(),
          },
        });
      } else {
        await tx.teacherEvaluationReview.create({
          data: {
            submissionId: appeal.submission.id,
            aiEvaluationId: latestAi?.id ?? null,
            reviewerId: adminId,
            action: TeacherReviewAction.MODIFIED,
            officialMarks: roundedMarks,
            maxMarks,
            marksModified: true,
            scoreDelta,
            teacherNotes: `Appeal approved: ${reviewComment}`,
            feedbackToStudent: reviewComment,
          },
        });
      }

      await evaluateAndCreateResult(appeal.attemptId, tx);
    }

    const updatedAppeal = await tx.evaluationAppeal.update({
      where: { id: appealId },
      data: {
        status: input.approved ? AppealStatus.APPROVED : AppealStatus.REJECTED,
        adjustedMarks: finalAdjustedMarks,
        reviewComment,
        reviewedBy: adminId,
        reviewedAt: new Date(),
      },
    });

    await logAudit(
      {
        actorId: adminId,
        actorRole: "ADMIN",
        action: input.approved ? "APPEAL_APPROVED" : "APPEAL_REJECTED",
        entityType: "EvaluationAppeal",
        entityId: appealId,
        newValue: {
          resultId: appeal.resultId,
          submissionId: appeal.submissionId,
          previousMarks: appeal.previousMarks,
          adjustedMarks: finalAdjustedMarks,
          reviewComment,
        },
        ipAddress,
      },
      tx
    );

    return updatedAppeal;
  });
}
