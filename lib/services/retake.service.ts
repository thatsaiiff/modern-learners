import prisma from "@/lib/prisma";
import { Prisma, RetakeStatus, MultiAttemptRule, AssignmentStatus, ResultStatus } from "@prisma/client";
import { logAudit } from "./audit.service";
import { isAttemptSubjectiveReviewComplete } from "./result-eligibility.service";

export interface RequestRetakeInput {
  examId: string;
  reason: string;
}

export interface ReviewRetakeInput {
  approved: boolean;
  reviewComment?: string;
  additionalAttempts?: number;
}

/**
 * Deterministically calculates and marks the official result for analytics based on Exam.multiAttemptRule
 */
export async function updateOfficialAttemptSelection(
  studentId: string,
  examId: string,
  tx?: Prisma.TransactionClient
) {
  const db = tx || prisma;

  const [exam, results] = await Promise.all([
    db.exam.findUnique({
      where: { id: examId },
      // The subjective-review gate resolves each question's snapshot with the
      // same precedence official grading uses (exam question first, attempt
      // snapshot as fallback), so the exam's own questions must be loaded here.
      // Without them a long_answer question whose attempt snapshot omits `type`
      // would fall out of the gate's subjective set and let an unreviewed result
      // be selected as official.
      select: {
        id: true,
        multiAttemptRule: true,
        examQuestions: { select: { id: true, questionSnapshot: true } },
      },
    }),
    db.result.findMany({
      where: { studentId, examId },
      include: {
        attempt: {
          include: {
            attemptQuestions: {
              select: { examQuestionId: true, questionSnapshot: true },
            },
            subjectiveSubmissions: {
              select: {
                examQuestionId: true,
                teacherReviews: { select: { id: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  if (!exam || results.length === 0) {
    return;
  }

  // Filter only active results for official consideration
  const activeResults = results.filter((r) => r.status !== ResultStatus.VOIDED);

  if (activeResults.length === 0) {
    // All results are voided; set isOfficial = false on all
    for (const r of results) {
      if (r.isOfficial) {
        await db.result.update({
          where: { id: r.id },
          data: { isOfficial: false },
        });
      }
    }
    return;
  }

  // Official-result invariant: an attempt whose subjective answers are not yet
  // teacher-reviewed must never be selected as the official result. Without this
  // filter a single-attempt exam would select its only result and mark a result
  // containing zero-marked, unreviewed AI-proposed subjective answers official.
  // Once every candidate is review-complete this reduces to activeResults, so
  // objective-only exams and fully reviewed multi-attempt exams are unaffected.
  const eligibleResults = activeResults.filter((r) =>
    isAttemptSubjectiveReviewComplete({
      attemptQuestions: r.attempt?.attemptQuestions ?? [],
      examQuestions: exam.examQuestions,
      subjectiveSubmissions: r.attempt?.subjectiveSubmissions ?? [],
    })
  );

  if (eligibleResults.length === 0) {
    // Every active result is still awaiting subjective review; none is official.
    for (const r of results) {
      if (r.isOfficial) {
        await db.result.update({
          where: { id: r.id },
          data: { isOfficial: false },
        });
      }
    }
    return;
  }

  let officialResultId = eligibleResults[0].id;

  if (eligibleResults.length > 1) {
    const rule = exam.multiAttemptRule || MultiAttemptRule.BEST;

    if (rule === MultiAttemptRule.FIRST) {
      // Earliest created active attempt
      officialResultId = eligibleResults[0].id;
    } else if (rule === MultiAttemptRule.LATEST) {
      // Most recent active attempt
      officialResultId = eligibleResults[eligibleResults.length - 1].id;
    } else if (rule === MultiAttemptRule.BEST) {
      // Highest percentage among active (tie-break on latest)
      let bestScore = -1;
      for (const r of eligibleResults) {
        if (r.percentage >= bestScore) {
          bestScore = r.percentage;
          officialResultId = r.id;
        }
      }
    } else if (rule === MultiAttemptRule.TEACHER_SELECTED) {
      const explicitlyOfficial = eligibleResults.find((r) => r.isOfficial);
      officialResultId = explicitlyOfficial ? explicitlyOfficial.id : eligibleResults[eligibleResults.length - 1].id;
    }
  }

  // Update all results for this student and exam
  for (const r of results) {
    const shouldBeOfficial = r.status !== ResultStatus.VOIDED && r.id === officialResultId;
    if (r.isOfficial !== shouldBeOfficial) {
      await db.result.update({
        where: { id: r.id },
        data: { isOfficial: shouldBeOfficial },
      });
    }
  }
}

/**
 * Student requests a retake for a completed exam
 */
export async function requestRetake(
  input: RequestRetakeInput,
  studentId: string,
  ipAddress?: string | null
) {
  const { examId, reason } = input;

  if (!reason || reason.trim().length === 0) {
    throw new Error("A reason must be provided for requesting a retake.");
  }

  // Verify student has completed at least one attempt
  const assignment = await prisma.examAssignment.findUnique({
    where: {
      examId_studentId: {
        examId,
        studentId,
      },
    },
    include: {
      attempts: true,
      exam: true,
    },
  });

  if (!assignment || assignment.attempts.length === 0) {
    throw new Error("You can only request a retake after completing your first exam attempt.");
  }

  // Check for existing pending request
  const existingPending = await prisma.retakeRequest.findFirst({
    where: {
      examId,
      studentId,
      status: RetakeStatus.PENDING,
    },
  });

  if (existingPending) {
    throw new Error("You already have a pending retake request for this examination.");
  }

  const latestAttempt = assignment.attempts[assignment.attempts.length - 1];

  const retake = await prisma.retakeRequest.create({
    data: {
      examId,
      studentId,
      attemptId: latestAttempt?.id || null,
      reason: reason.trim(),
      status: RetakeStatus.PENDING,
    },
  });

  await logAudit({
    actorId: studentId,
    actorRole: "STUDENT",
    action: "RETAKE_REQUESTED",
    entityType: "RetakeRequest",
    entityId: retake.id,
    newValue: {
      examTitle: assignment.exam.title,
      reason,
    },
    ipAddress,
  });

  return retake;
}

/**
 * Admin reviews and approves/rejects a retake request
 */
export async function reviewRetakeRequest(
  requestId: string,
  input: ReviewRetakeInput,
  adminId: string,
  ipAddress?: string | null
) {
  const { approved, reviewComment, additionalAttempts = 1 } = input;

  const request = await prisma.retakeRequest.findUnique({
    where: { id: requestId },
    include: {
      student: true,
      exam: true,
    },
  });

  if (!request) {
    throw new Error("Retake request not found.");
  }

  if (request.status !== RetakeStatus.PENDING) {
    throw new Error(`This request has already been ${request.status.toLowerCase()}.`);
  }

  return await prisma.$transaction(async (tx) => {
    const updatedRequest = await tx.retakeRequest.update({
      where: { id: requestId },
      data: {
        status: approved ? RetakeStatus.APPROVED : RetakeStatus.REJECTED,
        reviewedBy: adminId,
        reviewedAt: new Date(),
        reviewComment: reviewComment?.trim() || null,
      },
    });

    if (approved) {
      // Find assignment and increment allowedAttempts
      const assignment = await tx.examAssignment.findUnique({
        where: {
          examId_studentId: {
            examId: request.examId,
            studentId: request.studentId,
          },
        },
      });

      if (assignment) {
        await tx.examAssignment.update({
          where: { id: assignment.id },
          data: {
            allowedAttempts: assignment.allowedAttempts + Math.max(1, additionalAttempts),
            status: AssignmentStatus.ASSIGNED,
          },
        });
      }
    }

    await logAudit(
      {
        actorId: adminId,
        actorRole: "ADMIN",
        action: approved ? "RETAKE_APPROVED" : "RETAKE_REJECTED",
        entityType: "RetakeRequest",
        entityId: request.id,
        newValue: {
          approved,
          studentName: request.student.name,
          examTitle: request.exam.title,
          additionalAttempts: approved ? additionalAttempts : 0,
        },
        ipAddress,
      },
      tx
    );

    return updatedRequest;
  });
}

/**
 * Get all retake requests for Admin
 */
export async function getRetakeRequests(query?: {
  status?: RetakeStatus;
  examId?: string;
  classNumber?: number;
}) {
  return prisma.retakeRequest.findMany({
    where: {
      ...(query?.status ? { status: query.status } : {}),
      ...(query?.examId ? { examId: query.examId } : {}),
      ...(query?.classNumber ? { exam: { class: { classNumber: query.classNumber } } } : {}),
    },
    include: {
      student: {
        include: {
          enrollments: {
            where: { status: "ACTIVE" },
            include: { class: true },
          },
        },
      },
      exam: {
        include: { class: true, subject: true },
      },
      reviewer: {
        select: { name: true, role: true },
      },
    },
    orderBy: { requestedAt: "desc" },
  });
}
