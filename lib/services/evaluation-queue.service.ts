/**
 * evaluation-queue.service.ts
 *
 * Cross-exam pending subjective review workspace.
 * Returns all SubjectiveSubmissions that do not yet have a completed TeacherEvaluationReview,
 * grouped with their exam and student context so the teacher can work through them in one place.
 */

import { prisma } from "@/lib/prisma";

export interface EvaluationQueueItem {
  submissionId: string;
  resultId: string | null;
  studentId: string;
  studentName: string;
  studentCode: string;
  examId: string;
  examTitle: string;
  questionIndex: number;
  questionType: string;
  questionText: string;
  maxMarks: number;
  submittedAt: Date | null;
  hasAIProposal: boolean;
  aiProposedMarks: number | null;
  aiFeedback: string | null;
  submissionFormat?: string;
  hasStructuredExtraction?: boolean;
}

/**
 * Returns all SubjectiveSubmissions where:
 * - There is no TeacherEvaluationReview, OR
 * - The only review has action=REJECTED (which means it still needs teacher attention).
 *
 * Ordered by submission date ascending (oldest first).
 */
export async function getPendingEvaluationQueue(): Promise<EvaluationQueueItem[]> {
  const submissions = await prisma.subjectiveSubmission.findMany({
    where: {
      attempt: {
        status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] },
      },
      teacherReviews: {
        none: {
          action: { in: ["APPROVED", "MODIFIED"] },
        },
      },
    },
    include: {
      attempt: {
        include: {
          student: { select: { id: true, name: true, studentCode: true } },
          result: { select: { id: true } },
        },
      },
      examQuestion: {
        include: {
          exam: { select: { id: true, title: true } },
        },
      },
      aiEvaluations: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { proposedMarks: true, positiveFeedback: true },
      },
      documents: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { structuredExtraction: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return submissions.map((sub) => {
    const snap = sub.examQuestion?.questionSnapshot as Record<string, unknown> | null;
    const aiEval = sub.aiEvaluations[0] ?? null;
    const latestDoc = (sub as { documents?: Array<{ structuredExtraction: unknown }> }).documents?.[0];

    const questionObj = snap?.question as { text?: unknown } | undefined;
    const extractedQuestionText =
      (typeof questionObj?.text === "string" && questionObj.text) ||
      (typeof snap?.questionText === "string" && snap.questionText) ||
      "";

    return {
      submissionId: sub.id,
      resultId: sub.attempt?.result?.id ?? null,
      studentId: sub.attempt?.student?.id ?? "",
      studentName: sub.attempt?.student?.name ?? "Unknown",
      studentCode: sub.attempt?.student?.studentCode ?? "",
      examId: sub.examQuestion?.exam?.id ?? "",
      examTitle: sub.examQuestion?.exam?.title ?? "Unknown Exam",
      questionIndex: sub.examQuestion?.orderNumber ?? 0,
      questionType: (snap?.type as string | undefined) ?? "long_answer",
      questionText: extractedQuestionText,
      maxMarks: typeof snap?.marks === "number" ? snap.marks : 1,
      submittedAt: sub.createdAt,
      hasAIProposal: !!aiEval,
      aiProposedMarks: typeof aiEval?.proposedMarks === "number" ? aiEval.proposedMarks : null,
      aiFeedback: (aiEval as { positiveFeedback?: string } | null)?.positiveFeedback ?? null,
      submissionFormat: (sub as { submissionFormat?: string }).submissionFormat,
      hasStructuredExtraction: Boolean(latestDoc?.structuredExtraction),
    };
  });
}
