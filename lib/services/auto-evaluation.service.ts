import prisma from "@/lib/prisma";
import {
  AttemptStatus,
  Prisma,
  SubmissionFormat,
  TeacherReviewAction,
  UserRole,
} from "@prisma/client";
import { subjectiveEvaluationService } from "./subjective-evaluation.service";
import {
  evaluateHandwrittenSubmissionDirect,
  HandwrittenEvaluationError,
} from "./handwritten-evaluation.service";
import { matchSubjectiveAnswer } from "./question-matching.service";
import { processVisionExtractionJob } from "./vision-extraction.service";
import { createBoundedAbortSignal } from "@/lib/ai/config";
import { evaluateAndCreateResult } from "./grading.service";
import { materialiseTypedSubmissions } from "./typed-submission.service";
import { isSubjectiveSnapshotType } from "./official-question-types";
import { logAudit } from "./audit.service";

export async function resolveAutoReviewerUserId(
  preferredUserId?: string | null
): Promise<string | null> {
  if (preferredUserId) {
    const preferred = await prisma.user.findUnique({
      where: { id: preferredUserId },
      select: { id: true, isActive: true },
    });
    if (preferred?.isActive) {
      return preferred.id;
    }
  }

  const admin = await prisma.user.findFirst({
    where: { role: UserRole.ADMIN, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (admin) return admin.id;

  const teacher = await prisma.user.findFirst({
    where: { role: UserRole.TEACHER, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return teacher?.id ?? null;
}

export async function ensureAutoReviewForSubmission(
  submissionId: string,
  preferredReviewerId?: string | null
) {
  const existing = await prisma.teacherEvaluationReview.findFirst({
    where: { submissionId },
    select: { id: true },
  });
  if (existing) {
    return existing;
  }

  const submission = await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      documents: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
      examQuestion: true,
      question: true,
      attempt: {
        include: {
          exam: { select: { createdBy: true } },
        },
      },
    },
  });

  if (!submission) {
    throw new Error(`Submission "${submissionId}" not found.`);
  }

  const authoritativeMaxMarks =
    submission.examQuestion?.marks ?? submission.question?.defaultMarks ?? 0;
  if (!authoritativeMaxMarks) {
    throw new Error("Could not determine authoritative maximum marks.");
  }

  const currentExtractionId = submission.documents[0]?.id ?? null;
  const aiEvaluation = currentExtractionId
    ? await prisma.aIEvaluation.findFirst({
        where: { submissionId, extractionId: currentExtractionId },
        orderBy: { createdAt: "desc" },
      })
    : await prisma.aIEvaluation.findFirst({
        where: { submissionId },
        orderBy: { createdAt: "desc" },
      });

  if (!aiEvaluation) {
    return null;
  }

  const reviewerId = await resolveAutoReviewerUserId(
    preferredReviewerId ?? submission.attempt?.exam?.createdBy
  );
  if (!reviewerId) {
    return null;
  }

  const clampedMarks = Math.min(
    Math.max(0, parseFloat(aiEvaluation.proposedMarks.toFixed(2))),
    authoritativeMaxMarks
  );

  const suggestions = Array.isArray(aiEvaluation.improvementSuggestions)
    ? (aiEvaluation.improvementSuggestions as unknown[])
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  const feedbackParts = [aiEvaluation.positiveFeedback, ...suggestions].filter(
    (s): s is string => typeof s === "string" && s.trim().length > 0
  );

  const review = await prisma.$transaction(async (tx) => {
    const doubleCheck = await tx.teacherEvaluationReview.findFirst({
      where: { submissionId },
      select: { id: true },
    });
    if (doubleCheck) return doubleCheck;

    const created = await tx.teacherEvaluationReview.create({
      data: {
        submissionId,
        aiEvaluationId: aiEvaluation.id,
        reviewerId,
        action: TeacherReviewAction.APPROVED,
        officialMarks: clampedMarks,
        maxMarks: authoritativeMaxMarks,
        marksModified: false,
        scoreDelta: 0,
        teacherNotes: "Auto-reviewed from OmniRoute AI evaluation.",
        feedbackToStudent: feedbackParts.join(" "),
      },
    });

    await logAudit(
      {
        actorId: reviewerId,
        actorRole: "SYSTEM",
        action: "TEACHER_REVIEW_APPROVED",
        entityType: "TeacherEvaluationReview",
        entityId: created.id,
        newValue: {
          submissionId,
          action: TeacherReviewAction.APPROVED,
          officialMarks: clampedMarks,
          aiEvaluationId: aiEvaluation.id,
          autoReviewed: true,
        },
      },
      tx
    );

    return created;
  });

  return review;
}

/**
 * Records explicit 0-mark AI & review entries for subjective questions that a student
 * left completely blank at submission time so the official-result gate can settle cleanly.
 */
export async function closeSkippedSubjectiveQuestions(attemptId: string) {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: {
        include: {
          examQuestions: { select: { id: true, marks: true, questionSnapshot: true } },
        },
      },
      attemptQuestions: {
        select: { id: true, examQuestionId: true, questionId: true, questionSnapshot: true },
      },
      attemptAnswers: { select: { questionId: true, answerText: true } },
      subjectiveSubmissions: {
        select: { id: true, examQuestionId: true },
      },
    },
  });

  if (!attempt) return 0;

  const examQMap = new Map(attempt.exam.examQuestions.map((eq) => [eq.id, eq]));
  const existingByExamQ = new Set(
    attempt.subjectiveSubmissions
      .map((s) => s.examQuestionId)
      .filter((id): id is string => Boolean(id))
  );
  const answerByKey = new Map<string, string>();
  for (const ans of attempt.attemptAnswers) {
    if (ans.questionId && ans.answerText) {
      answerByKey.set(ans.questionId, ans.answerText.trim());
    }
  }

  const reviewerId = await resolveAutoReviewerUserId(attempt.exam.createdBy);
  if (!reviewerId) return 0;

  let closedCount = 0;

  for (const aq of attempt.attemptQuestions) {
    if (existingByExamQ.has(aq.examQuestionId)) continue;

    const eq = examQMap.get(aq.examQuestionId);
    const snap = (eq?.questionSnapshot || aq.questionSnapshot) as {
      type?: unknown;
      customId?: unknown;
      marks?: unknown;
    } | null;

    if (!isSubjectiveSnapshotType(snap?.type)) continue;

    const customId = typeof snap?.customId === "string" ? snap.customId : null;
    const candidateKeys = [aq.examQuestionId, aq.questionId, customId, aq.id].filter(
      (k): k is string => typeof k === "string" && k.length > 0
    );
    const hasWrittenText = candidateKeys.some((k) => (answerByKey.get(k) ?? "").length > 0);
    if (hasWrittenText) continue;

    const maxMarks = Math.max(
      0.5,
      eq?.marks ?? (typeof snap?.marks === "number" ? snap.marks : 1)
    );

    await prisma.$transaction(async (tx) => {
      const existingSub = await tx.subjectiveSubmission.findUnique({
        where: {
          attemptId_examQuestionId: {
            attemptId,
            examQuestionId: aq.examQuestionId,
          },
        },
        select: { id: true },
      });
      if (existingSub) return;

      const sub = await tx.subjectiveSubmission.create({
        data: {
          attemptId,
          examQuestionId: aq.examQuestionId,
          submissionFormat: SubmissionFormat.TYPED_TEXT,
          typedContent: "",
          wordCount: 0,
        },
      });

      const aiEval = await tx.aIEvaluation.create({
        data: {
          submissionId: sub.id,
          proposedMarks: 0,
          maxMarks,
          confidence: 1.0,
          criteriaEvaluations: [] as unknown as Prisma.InputJsonValue,
          deductions: [] as unknown as Prisma.InputJsonValue,
          positiveFeedback: "No answer submitted by student.",
          improvementSuggestions: [
            "Attempt all written questions for complete evaluation.",
          ] as unknown as Prisma.InputJsonValue,
          extractedAnswerSummary: null,
          uncertainties: [] as unknown as Prisma.InputJsonValue,
          modelProvider: "system",
          modelName: "auto-zero-unanswered",
          promptVersion: "subjective-v1",
          tokenUsage: {} as Prisma.InputJsonValue,
        },
      });

      await tx.teacherEvaluationReview.create({
        data: {
          submissionId: sub.id,
          aiEvaluationId: aiEval.id,
          reviewerId,
          action: TeacherReviewAction.APPROVED,
          officialMarks: 0,
          maxMarks,
          marksModified: false,
          scoreDelta: 0,
          teacherNotes: "Auto-graded 0: no answer submitted.",
          feedbackToStudent: "No answer submitted by student.",
        },
      });

      closedCount += 1;
    });
  }

  return closedCount;
}

/**
 * Evaluates ONE subjective submission with AI and (optionally) creates an automatic
 * TeacherEvaluationReview, then immediately updates the Attempt's Result in the DB.
 */
export async function evaluateAndAutoReviewSubmission(
  submissionId: string,
  options?: {
    autoReview?: boolean;
    signal?: AbortSignal;
    deadlineMs?: number;
    preferredReviewerId?: string;
    timeoutMs?: number;
    skipResultRecalc?: boolean;
  }
) {
  const autoReview = options?.autoReview !== false;
  const itemTimeoutMs = options?.timeoutMs ?? 34_000;
  const deadlineMs = options?.deadlineMs ?? Date.now() + 45_000;
  const ensureBudget = (minMs: number, stage: string) => {
    if (options?.signal?.aborted) {
      throw new Error(`Evaluation aborted before ${stage}.`);
    }
    if (Date.now() + minMs > deadlineMs) {
      throw new Error(`Insufficient request time remaining before ${stage}.`);
    }
  };

  const submission = await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      documents: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { id: true, structuredExtraction: true },
      },
      aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, extractionId: true } },
      teacherReviews: { select: { id: true }, take: 1 },
      attempt: {
        select: {
          id: true,
          exam: { select: { createdBy: true } },
        },
      },
    },
  });

  if (!submission) {
    throw new Error(`Subjective submission "${submissionId}" not found.`);
  }

  if (submission.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT) {
    const currentDoc = submission.documents[0];
    const hasEvalForCurrent =
      currentDoc &&
      submission.aiEvaluations.some((e) => e.extractionId === currentDoc.id);

    if (!hasEvalForCurrent) {
      try {
        await evaluateHandwrittenSubmissionDirect(submissionId, {
          signal: options?.signal,
          timeoutMs: itemTimeoutMs,
        });
      } catch (err) {
        if (options?.signal?.aborted) {
          throw err;
        }

        const errCode =
          err instanceof HandwrittenEvaluationError ? err.code : undefined;
        const needsExtraction =
          errCode === "MISSING_EXTRACTION" ||
          Boolean(currentDoc && !currentDoc.structuredExtraction);
        let needsMapping = needsExtraction || errCode === "MISSING_MAPPING";

        // Recover stale UNMATCHED mappings caused by earlier narrow subjective type filtering
        if (
          !needsMapping &&
          errCode === "MAPPING_NOT_MATCHED" &&
          currentDoc &&
          typeof prisma.submissionMapping?.findFirst === "function"
        ) {
          const latestMapping = await prisma.submissionMapping.findFirst({
            where: { submissionId, extractionId: currentDoc.id },
            orderBy: { createdAt: "desc" },
            select: { mappingStatus: true, mappingReason: true },
          });
          if (
            latestMapping?.mappingStatus === "UNMATCHED" &&
            (latestMapping.mappingReason || "").includes("No subjective ExamQuestion records")
          ) {
            needsMapping = true;
          }
        }

        if (!needsMapping) {
          throw err;
        }

        if (needsExtraction) {
          ensureBudget(8_000, "vision extraction");
          await processVisionExtractionJob(submissionId, {
            signal: options?.signal,
          });
        }

        ensureBudget(5_000, "question matching");
        const actorId = await resolveAutoReviewerUserId(
          submission.attempt?.exam?.createdBy
        );
        await matchSubjectiveAnswer(
          submissionId,
          { userId: actorId ?? "system", role: "SYSTEM" },
          { signal: options?.signal }
        );

        ensureBudget(8_000, "handwritten AI evaluation");
        await evaluateHandwrittenSubmissionDirect(submissionId, {
          signal: options?.signal,
          timeoutMs: itemTimeoutMs,
        });
      }
    }
  } else if (submission.aiEvaluations.length === 0) {
    if ((submission.typedContent || "").trim().length > 0) {
      await subjectiveEvaluationService.evaluateSubmissionDirect(submissionId, {
        signal: options?.signal,
        timeoutMs: itemTimeoutMs,
      });
    } else {
      const reviewerId = await resolveAutoReviewerUserId(
        submission.attempt?.exam?.createdBy
      );
      const subFull = await prisma.subjectiveSubmission.findUnique({
        where: { id: submissionId },
        include: { examQuestion: true, question: true },
      });
      const maxMarks = Math.max(
        0.5,
        subFull?.examQuestion?.marks ?? subFull?.question?.defaultMarks ?? 1
      );
      await prisma.aIEvaluation.create({
        data: {
          submissionId,
          proposedMarks: 0,
          maxMarks,
          confidence: 1.0,
          criteriaEvaluations: [] as unknown as Prisma.InputJsonValue,
          deductions: [] as unknown as Prisma.InputJsonValue,
          positiveFeedback: "No answer submitted by student.",
          improvementSuggestions: [] as unknown as Prisma.InputJsonValue,
          modelProvider: "system",
          modelName: "auto-zero-unanswered",
          promptVersion: "subjective-v1",
          tokenUsage: {} as Prisma.InputJsonValue,
        },
      });
      if (autoReview && reviewerId) {
        await ensureAutoReviewForSubmission(submissionId, reviewerId);
      }
    }
  }

  if (autoReview && submission.teacherReviews.length === 0) {
    await ensureAutoReviewForSubmission(
      submissionId,
      options?.preferredReviewerId ?? submission.attempt?.exam?.createdBy
    );
  }

  const updatedResult = options?.skipResultRecalc
    ? null
    : await evaluateAndCreateResult(submission.attemptId);
  return {
    submissionId,
    attemptId: submission.attemptId,
    result: updatedResult,
  };
}

/**
 * Processes ONE pending subjective submission on a Result (evaluating + auto-reviewing
 * one question at a time) so callers never hit serverless timeouts.
 */
export async function processNextPendingForResult(
  resultId: string,
  options?: { studentId?: string; autoReview?: boolean }
) {
  const autoReview = options?.autoReview !== false;

  const result = await prisma.result.findUnique({
    where: { id: resultId },
    select: {
      id: true,
      attemptId: true,
      studentId: true,
      isOfficial: true,
      status: true,
      attempt: {
        select: {
          id: true,
          status: true,
          subjectiveSubmissions: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              submissionFormat: true,
              aiEvaluations: { select: { id: true }, take: 1 },
              teacherReviews: { select: { id: true }, take: 1 },
            },
          },
        },
      },
    },
  });

  if (!result || !result.attempt) {
    throw new Error("Result not found.");
  }

  if (options?.studentId && result.studentId !== options.studentId) {
    throw new Error("Unauthorized access to result.");
  }

  if (
    result.attempt.status !== AttemptStatus.SUBMITTED &&
    result.attempt.status !== AttemptStatus.AUTO_SUBMITTED
  ) {
    throw new Error("Attempt is not yet submitted.");
  }

  // Ensure any typed answers not yet materialised become SubjectiveSubmissions
  await materialiseTypedSubmissions(prisma, {
    attemptId: result.attemptId,
    studentId: result.studentId,
  });

  const submissions = await prisma.subjectiveSubmission.findMany({
    where: { attemptId: result.attemptId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      submissionFormat: true,
      aiEvaluations: { select: { id: true }, take: 1 },
      teacherReviews: { select: { id: true }, take: 1 },
    },
  });

  const pending = submissions.filter((s) =>
    autoReview
      ? s.aiEvaluations.length === 0 || s.teacherReviews.length === 0
      : s.aiEvaluations.length === 0 && s.teacherReviews.length === 0
  );

  if (pending.length === 0) {
    if (autoReview) {
      await closeSkippedSubjectiveQuestions(result.attemptId);
    }
    const updatedResult = await evaluateAndCreateResult(result.attemptId);
    return {
      completed: true,
      evaluatedSubmissionId: null,
      remainingCount: 0,
      totalSubmissions: submissions.length,
      evaluatedCount: submissions.length,
      isOfficial: updatedResult.isOfficial,
      rawMarks: updatedResult.rawMarks,
      maximumMarks: updatedResult.maximumMarks,
      percentage: updatedResult.percentage,
    };
  }

  const nextTarget = pending[0];
  const stepBudgetMs = 40_000;
  const stepOutcome = await evaluateAndAutoReviewSubmission(nextTarget.id, {
    autoReview,
    signal: createBoundedAbortSignal(stepBudgetMs),
    deadlineMs: Date.now() + stepBudgetMs,
  });

  const remainingAfter = pending.length - 1;
  let finalResult = stepOutcome.result ?? (await evaluateAndCreateResult(result.attemptId));
  if (remainingAfter === 0 && autoReview) {
    await closeSkippedSubjectiveQuestions(result.attemptId);
    finalResult = await evaluateAndCreateResult(result.attemptId);
  }

  return {
    completed: remainingAfter === 0,
    evaluatedSubmissionId: nextTarget.id,
    remainingCount: remainingAfter,
    totalSubmissions: submissions.length,
    evaluatedCount: submissions.length - remainingAfter,
    isOfficial: finalResult.isOfficial,
    rawMarks: finalResult.rawMarks,
    maximumMarks: finalResult.maximumMarks,
    percentage: finalResult.percentage,
  };
}

/**
 * Automatically evaluates and reviews an entire attempt's subjective submissions
 * sequentially ONE BY ONE, persisting each question to the database before moving
 * to the next, bounded safely inside serverless execution limits.
 */
export async function processAttemptAutoEvaluation(
  attemptId: string,
  options?: { autoReview?: boolean; timeBudgetMs?: number }
) {
  const autoReview = options?.autoReview !== false;
  const timeBudgetMs = options?.timeBudgetMs ?? 45_000;
  const startTime = Date.now();

  const rulesSetting = await prisma.systemSetting?.findUnique({
    where: { key: "DEFAULT_EXAM_RULES" },
  });
  const rules = (rulesSetting?.value as Record<string, unknown> | null) ?? null;
  const shouldAutoEvaluate =
    rules && "autoEvaluateSubjective" in rules
      ? rules.autoEvaluateSubjective === true
      : Boolean(process.env.OMNIROUTE_API_KEY);

  if (!shouldAutoEvaluate) {
    return { evaluatedCount: 0, failedCount: 0, skippedBySettings: true };
  }

  const submissions = await prisma.subjectiveSubmission.findMany({
    where: { attemptId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      aiEvaluations: { select: { id: true }, take: 1 },
      teacherReviews: { select: { id: true }, take: 1 },
    },
  });

  let evaluatedCount = 0;
  let failedCount = 0;
  const deadlineMs = startTime + timeBudgetMs;
  const budgetSignal = createBoundedAbortSignal(timeBudgetMs);

  for (const sub of submissions) {
    if (budgetSignal?.aborted || Date.now() + 5_000 >= deadlineMs) {
      break;
    }

    const needsEval =
      sub.aiEvaluations.length === 0 ||
      (autoReview && sub.teacherReviews.length === 0);
    if (!needsEval) continue;

    try {
      await evaluateAndAutoReviewSubmission(sub.id, {
        autoReview,
        signal: budgetSignal,
        deadlineMs,
      });
      evaluatedCount += 1;
    } catch (err) {
      failedCount += 1;
      console.error(`Auto-evaluation failed for submission ${sub.id}:`, err);
    }
  }

  if (autoReview && failedCount === 0 && Date.now() - startTime < timeBudgetMs) {
    const remainingUnreviewed = await prisma.subjectiveSubmission.count({
      where: {
        attemptId,
        teacherReviews: { none: {} },
      },
    });
    if (remainingUnreviewed === 0) {
      await closeSkippedSubjectiveQuestions(attemptId);
      await evaluateAndCreateResult(attemptId);
    }
  }

  return { evaluatedCount, failedCount, skippedBySettings: false };
}
