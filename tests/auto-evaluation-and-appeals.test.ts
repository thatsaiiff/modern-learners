import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { AppealStatus, ResultStatus, SubmissionFormat, TeacherReviewAction } from "@prisma/client";

const mockState = vi.hoisted(() => ({
  submissions: [
    {
      id: "sub-1",
      attemptId: "att-1",
      typedContent: "Heat flows from hot body to cold body.",
      documents: [],
      aiEvaluations: [],
      question: null,
      examQuestion: {
        marks: 2,
        questionSnapshot: {
          type: "short_answer",
          question: { text: "Define heat transfer." },
          explanation: "Heat flows from higher temperature to lower temperature.",
        },
      },
      attempt: {
        exam: {
          subject: { name: "Physics" },
          chapter: { name: "Heat" },
        },
      },
      evaluationJobs: [],
    },
    {
      id: "sub-2",
      attemptId: "att-1",
      typedContent: "Ash is a poor conductor of heat.",
      documents: [],
      aiEvaluations: [],
      question: null,
      examQuestion: {
        marks: 2,
        questionSnapshot: {
          type: "short_answer",
          question: { text: "Why can people walk over burning coal?" },
          explanation: "Ash is a poor conductor of heat.",
        },
      },
      attempt: {
        exam: {
          subject: { name: "Physics" },
          chapter: { name: "Heat" },
        },
      },
      evaluationJobs: [],
    },
  ] as any[],
  appeals: [] as any[],
  createdReviews: [] as any[],
  updatedReviews: [] as any[],
  auditLogs: [] as any[],
  evaluateAndCreateResultCalledWith: [] as string[],
}));

const mockGateway = vi.hoisted(() => ({
  generateText: vi.fn(),
  generateStructured: vi.fn(),
}));

vi.mock("@/lib/prisma", () => {
  const prismaMock = {
    subjectiveSubmission: {
      findMany: vi.fn(async () => mockState.submissions),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id === "sub-owned") {
          return {
            id: "sub-owned",
            attemptId: "att-1",
            examQuestionId: "eq-1",
            teacherReviews: [{ action: TeacherReviewAction.APPROVED, officialMarks: 1 }],
            aiEvaluations: [{ proposedMarks: 1 }],
          };
        }
        return mockState.submissions.find((s) => s.id === where?.id) ?? null;
      }),
    },
    evaluationJob: {
      create: vi.fn(async ({ data }: any) => ({ id: `job-${data.submissionId}`, ...data })),
      findUnique: vi.fn(async ({ where }: any) => {
        const subId = String(where.id).replace("job-", "");
        const sub = mockState.submissions.find((s) => s.id === subId);
        return {
          id: where.id,
          submissionId: subId,
          status: "QUEUED",
          targetModel: "auto/fast",
          promptVersion: "subjective-v1",
          submission: sub,
        };
      }),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    aIEvaluation: {
      create: vi.fn(async ({ data }: any) => ({ id: `eval-${data.submissionId}`, ...data })),
    },
    result: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id === "res-1") {
          return {
            id: "res-1",
            attemptId: "att-1",
            examId: "exam-1",
            studentId: "stu-1",
            rawMarks: 25,
            status: ResultStatus.ACTIVE,
            exam: { id: "exam-1", title: "Heat Test" },
          };
        }
        return null;
      }),
    },
    evaluationAppeal: {
      findFirst: vi.fn(async ({ where }: any) =>
        mockState.appeals.find(
          (a) =>
            a.resultId === where.resultId &&
            a.studentId === where.studentId &&
            a.submissionId === where.submissionId &&
            a.status === where.status
        ) ?? null
      ),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: `appeal-${mockState.appeals.length + 1}`, ...data };
        mockState.appeals.push(created);
        return created;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id === "appeal-pending") {
          return {
            id: "appeal-pending",
            resultId: "res-1",
            attemptId: "att-1",
            submissionId: "sub-1",
            status: AppealStatus.PENDING,
            previousMarks: 1,
            submission: {
              id: "sub-1",
              examQuestion: { marks: 2 },
              question: null,
              aiEvaluations: [{ id: "eval-1", proposedMarks: 1 }],
              teacherReviews: [{ id: "rev-1", officialMarks: 1 }],
            },
          };
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    teacherEvaluationReview: {
      update: vi.fn(async ({ where, data }: any) => {
        const updated = { id: where.id, ...data };
        mockState.updatedReviews.push(updated);
        return updated;
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: "rev-created", ...data };
        mockState.createdReviews.push(created);
        return created;
      }),
    },
    auditLog: {
      create: vi.fn(async ({ data }: any) => {
        mockState.auditLogs.push(data);
        return { id: "audit-1", ...data };
      }),
    },
    $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
  };
  return { default: prismaMock, prisma: prismaMock };
});

vi.mock("@/lib/services/grading.service", () => ({
  evaluateAndCreateResult: vi.fn(async (attemptId: string) => {
    mockState.evaluateAndCreateResultCalledWith.push(attemptId);
    return { id: "res-1", attemptId, isOfficial: true };
  }),
}));

import { SubjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import { createEvaluationAppeal, reviewEvaluationAppeal } from "@/lib/services/appeal.service";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("One-by-One AI Evaluation & Appeals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.appeals = [];
    mockState.createdReviews = [];
    mockState.updatedReviews = [];
    mockState.auditLogs = [];
    mockState.evaluateAndCreateResultCalledWith = [];
  });

  it("evaluates multiple subjective submissions strictly ONE BY ONE (separate AI call per question)", async () => {
    mockGateway.generateStructured.mockResolvedValue({
      data: {
        proposedMarks: 2,
        maxMarks: 2,
        confidence: 0.95,
        criteriaEvaluations: [],
        deductions: [],
        positiveFeedback: "Accurate answer.",
        improvementSuggestions: [],
        extractedAnswerSummary: null,
        uncertainties: [],
      },
      rawText: "{}",
      metadata: {
        provider: "omniroute",
        model: "auto/fast",
        durationMs: 300,
        timestamp: new Date(),
      },
    });

    const service = new SubjectiveEvaluationService(mockGateway as any);
    const outcome = await service.evaluateTypedBatchDirect(["sub-1", "sub-2"]);

    expect(outcome.evaluatedIds).toEqual(["sub-1", "sub-2"]);
    expect(outcome.errors).toEqual([]);
    // Must invoke gateway twice (once per question), never bundling both in 1 prompt
    expect(mockGateway.generateStructured).toHaveBeenCalledTimes(2);
  });

  it("allows student to raise an appeal and blocks duplicate pending appeals", async () => {
    const appeal = await createEvaluationAppeal(
      {
        resultId: "res-1",
        submissionId: "sub-owned",
        questionNumber: 16,
        reason: "I explicitly mentioned ash is a poor conductor of heat.",
      },
      "stu-1"
    );

    expect(appeal.status).toBe(AppealStatus.PENDING);
    expect(appeal.previousMarks).toBe(1);

    await expect(
      createEvaluationAppeal(
        {
          resultId: "res-1",
          submissionId: "sub-owned",
          questionNumber: 16,
          reason: "Please recheck again.",
        },
        "stu-1"
      )
    ).rejects.toThrow("You already have a pending appeal for this question.");
  });

  it("rejects appeal creation if result belongs to a different student", async () => {
    await expect(
      createEvaluationAppeal(
        {
          resultId: "res-1",
          reason: "Not my result",
        },
        "other-student"
      )
    ).rejects.toThrow("Unauthorized access to result.");
  });

  it("updates TeacherEvaluationReview and recalculates Result when Saif Sir approves an appeal", async () => {
    const updated = await reviewEvaluationAppeal(
      "appeal-pending",
      {
        approved: true,
        adjustedMarks: 2,
        reviewComment: "Both key points are present; full 2 marks awarded.",
      },
      "admin-saif"
    );

    expect(updated.status).toBe(AppealStatus.APPROVED);
    expect(updated.adjustedMarks).toBe(2);
    expect(mockState.updatedReviews).toHaveLength(1);
    expect(mockState.updatedReviews[0].officialMarks).toBe(2);
    expect(mockState.updatedReviews[0].action).toBe(TeacherReviewAction.MODIFIED);
    expect(mockState.evaluateAndCreateResultCalledWith).toContain("att-1");
  });

  it("schedules Next.js after() background auto-evaluation on student submission", () => {
    const submitSrc = readFileSync(
      join(process.cwd(), "app/api/student/attempts/[id]/submit/route.ts"),
      "utf8"
    );
    expect(submitSrc).toContain("after(");
    expect(submitSrc).toContain("processAttemptAutoEvaluation");
  });
});
