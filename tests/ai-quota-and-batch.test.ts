import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

import { SubmissionFormat } from "@prisma/client";
import { AiGatewayRateLimitError } from "@/lib/ai/errors";

const mockPrisma = vi.hoisted(() => ({
  systemSetting: { findUnique: vi.fn(), upsert: vi.fn() },
  studentTutorMessage: { count: vi.fn(), aggregate: vi.fn() },
  syllabusPlan: { count: vi.fn() },
  aIEvaluation: { aggregate: vi.fn() },
  subjectiveSubmission: { findMany: vi.fn() },
}));

const mockGetAdminSession = vi.hoisted(() => vi.fn());
const mockLogAudit = vi.hoisted(() => vi.fn());
const mockGetPendingQueue = vi.hoisted(() => vi.fn());
const mockEvaluateAndAutoReview = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mockGetAdminSession }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: mockLogAudit }));
vi.mock("@/lib/services/evaluation-queue.service", () => ({
  getPendingEvaluationQueue: mockGetPendingQueue,
}));
vi.mock("@/lib/services/auto-evaluation.service", () => ({
  evaluateAndAutoReviewSubmission: mockEvaluateAndAutoReview,
}));

import { DEFAULT_AI_QUOTA_CONFIG, getAdminAiUsageAnalytics, getStudentQuotaStatus } from "@/lib/services/ai-quota.service";
import { POST as processPendingRoute } from "@/app/api/admin/evaluations/process-pending/route";

describe("Phase AI-01K Quota & Cost Accounting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("computes remaining student daily AI quota accurately", async () => {
    mockPrisma.systemSetting.findUnique.mockResolvedValueOnce({
      key: "AI_PRACTICE_QUOTA_CONFIG",
      value: { quotasEnabled: true, dailyTutorLimit: 20, dailySyllabusUploadsLimit: 5, monthlyBudgetUsd: 30 },
    });
    mockPrisma.studentTutorMessage.count.mockResolvedValueOnce(7);
    mockPrisma.syllabusPlan.count.mockResolvedValueOnce(2);

    const quota = await getStudentQuotaStatus("stu-1");
    expect(quota.usedToday).toBe(7);
    expect(quota.remainingToday).toBe(13);
    expect(quota.syllabusUsedToday).toBe(2);
  });

  it("aggregates AI evaluation and tutor costs cleanly", async () => {
    mockPrisma.systemSetting.findUnique.mockResolvedValueOnce({
      key: "AI_PRACTICE_QUOTA_CONFIG",
      value: DEFAULT_AI_QUOTA_CONFIG,
    });
    mockPrisma.aIEvaluation.aggregate
      .mockResolvedValueOnce({ _count: { id: 10 }, _sum: { estimatedCostUsd: 0.42 } })
      .mockResolvedValueOnce({ _sum: { estimatedCostUsd: 0.42 } });
    mockPrisma.studentTutorMessage.aggregate
      .mockResolvedValueOnce({ _count: { id: 15 }, _sum: { totalTokens: 6200, estimatedCostUsd: 0.18 } })
      .mockResolvedValueOnce({ _sum: { estimatedCostUsd: 0.18 } });
    mockPrisma.syllabusPlan.count.mockResolvedValueOnce(4);

    const analytics = await getAdminAiUsageAnalytics();
    expect(analytics.totalEvaluationCalls).toBe(10);
    expect(analytics.totalTutorMessages).toBe(15);
    expect(analytics.totalTutorTokens).toBe(6200);
    expect(analytics.currentMonthSpendUsd).toBe(0.6);
  });

  it("requires admin authentication for batch evaluation worker endpoint", async () => {
    mockGetAdminSession.mockResolvedValueOnce(null);
    const req = new NextRequest("http://localhost:3000/api/admin/evaluations/process-pending", {
      method: "POST",
    });
    const res = await processPendingRoute(req);
    expect(res.status).toBe(401);
  });

  it("prioritizes ready typed items ahead of unextracted handwritten items and honors skipSubmissionIds", async () => {
    mockGetAdminSession.mockResolvedValueOnce({ userId: "admin-1", role: "ADMIN" });
    mockGetPendingQueue.mockResolvedValueOnce([
      { submissionId: "hw-unextracted", hasAIProposal: false },
      { submissionId: "typed-skipped", hasAIProposal: false },
      { submissionId: "typed-ready", hasAIProposal: false },
    ]);
    mockPrisma.subjectiveSubmission.findMany.mockResolvedValueOnce([
      {
        id: "hw-unextracted",
        submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
        documents: [{ structuredExtraction: null }],
        evaluationJobs: [],
      },
      {
        id: "typed-ready",
        submissionFormat: SubmissionFormat.TYPED_TEXT,
        documents: [],
        evaluationJobs: [],
      },
    ]);
    mockEvaluateAndAutoReview.mockResolvedValueOnce({
      submissionId: "typed-ready",
      attemptId: "att-1",
      result: { id: "res-1" },
    });

    const req = new NextRequest("http://localhost:3000/api/admin/evaluations/process-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        limit: 1,
        autoReview: true,
        skipSubmissionIds: ["typed-skipped"],
      }),
    });
    const res = await processPendingRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      attemptedCount: 1,
      evaluatedCount: 1,
      failedCount: 0,
      evaluatedSubmissionIds: ["typed-ready"],
      eligibleRemainingCount: 1,
    });
    expect(mockEvaluateAndAutoReview).toHaveBeenCalledTimes(1);
    expect(mockEvaluateAndAutoReview).toHaveBeenCalledWith(
      "typed-ready",
      expect.objectContaining({
        autoReview: true,
        signal: expect.any(AbortSignal),
        deadlineMs: expect.any(Number),
      })
    );
  });

  it("processes only the targeted submission when targetSubmissionId is provided", async () => {
    mockGetAdminSession.mockResolvedValueOnce({ userId: "admin-1", role: "ADMIN" });
    mockGetPendingQueue.mockResolvedValueOnce([
      { submissionId: "sub-first", hasAIProposal: false },
      { submissionId: "sub-second", hasAIProposal: false },
    ]);
    mockEvaluateAndAutoReview.mockResolvedValueOnce({
      submissionId: "sub-second",
      attemptId: "att-2",
      result: { id: "res-2" },
    });

    const req = new NextRequest("http://localhost:3000/api/admin/evaluations/process-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetSubmissionId: "sub-second",
        autoReview: true,
      }),
    });
    const res = await processPendingRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      attemptedCount: 1,
      evaluatedCount: 1,
      processedCount: 1,
      failedCount: 0,
      evaluatedSubmissionIds: ["sub-second"],
    });
    expect(mockEvaluateAndAutoReview).toHaveBeenCalledTimes(1);
    expect(mockEvaluateAndAutoReview).toHaveBeenCalledWith(
      "sub-second",
      expect.objectContaining({
        autoReview: true,
        timeoutMs: 34_000,
      })
    );
  });

  it("surfaces HTTP 429 and AI_RATE_LIMITED when OmniRoute/Gemini hits rate limit", async () => {
    mockGetAdminSession.mockResolvedValueOnce({ userId: "admin-1", role: "ADMIN" });
    mockGetPendingQueue.mockResolvedValueOnce([
      { submissionId: "sub-rate", hasAIProposal: false },
    ]);
    mockEvaluateAndAutoReview.mockRejectedValueOnce(
      new AiGatewayRateLimitError("RESOURCE_EXHAUSTED: rate limit exceeded")
    );

    const req = new NextRequest("http://localhost:3000/api/admin/evaluations/process-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetSubmissionId: "sub-rate", autoReview: true }),
    });
    const res = await processPendingRoute(req);
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe("AI_RATE_LIMITED");
    expect(json.data.rateLimited).toBe(true);
  });
});
