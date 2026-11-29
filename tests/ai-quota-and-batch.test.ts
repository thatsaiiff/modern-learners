import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  systemSetting: { findUnique: vi.fn(), upsert: vi.fn() },
  studentTutorMessage: { count: vi.fn(), aggregate: vi.fn() },
  syllabusPlan: { count: vi.fn() },
  aIEvaluation: { aggregate: vi.fn() },
}));

const mockGetAdminSession = vi.hoisted(() => vi.fn());
const mockLogAudit = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mockGetAdminSession }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: mockLogAudit }));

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
    const res = await processPendingRoute();
    expect(res.status).toBe(401);
  });
});
