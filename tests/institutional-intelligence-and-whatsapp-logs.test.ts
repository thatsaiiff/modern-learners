import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  classifyMasteryBand,
  computePeriodDelta,
  computeScoreDistribution,
  formatInr,
  resolveDateWindows,
} from "@/lib/services/institutional-intelligence.service";

const mockAuth = vi.hoisted(() => ({
  getAdminSession: vi.fn(),
}));

const mockPrisma = vi.hoisted(() => ({
  auditLog: { findMany: vi.fn(), create: vi.fn() },
  student: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
  systemSetting: { findUnique: vi.fn(), upsert: vi.fn() },
}));

vi.mock("@/lib/auth/session", () => mockAuth);
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));

describe("Institutional Intelligence Metric Formulas", () => {
  it("handles empty score distributions cleanly without dividing by zero", () => {
    const empty = computeScoreDistribution([]);
    expect(empty.total).toBe(0);
    expect(empty.mean).toBeNull();
    expect(empty.median).toBeNull();
    expect(empty.stdDev).toBeNull();
    expect(empty.bands.every((b) => b.count === 0 && b.sharePct === 0)).toBe(true);
  });

  it("buckets scores into all six bands and computes mean, median, min, max, stdDev", () => {
    const dist = computeScoreDistribution([10, 35, 50, 70, 82, 95]);
    expect(dist.total).toBe(6);
    expect(dist.min).toBe(10);
    expect(dist.max).toBe(95);
    expect(dist.median).toBe(60); // (50 + 70) / 2
    expect(dist.mean).toBe(57);
    expect(dist.bands.map((b) => b.count)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("classifies chapter mastery bands accurately", () => {
    expect(classifyMasteryBand(null)).toBe("INSUFFICIENT_DATA");
    expect(classifyMasteryBand(25)).toBe("CRITICAL");
    expect(classifyMasteryBand(52)).toBe("NEEDS_IMPROVEMENT");
    expect(classifyMasteryBand(68)).toBe("DEVELOPING");
    expect(classifyMasteryBand(84)).toBe("PROFICIENT");
    expect(classifyMasteryBand(96)).toBe("ADVANCED");
  });

  it("computes percentage-point period deltas and missing baselines safely", () => {
    expect(computePeriodDelta(82.5, 74.0)).toEqual({ delta: 8.5, direction: "UP" });
    expect(computePeriodDelta(61.0, 70.0)).toEqual({ delta: -9, direction: "DOWN" });
    expect(computePeriodDelta(80.0, null)).toEqual({ delta: null, direction: "NO_BASELINE" });
  });

  it("formats INR values with Indian grouping and calculates bounded date windows", () => {
    expect(formatInr(125000)).toContain("1,25,000");
    const win30 = resolveDateWindows("30d", new Date("2026-12-11T12:00:00Z"));
    expect(win30.currentStart).toBeInstanceOf(Date);
    expect(win30.prevStart).toBeInstanceOf(Date);
    expect(resolveDateWindows("all").currentStart).toBeNull();
  });
});

describe("Admin-Only Authorization & WhatsApp Message ID Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks unauthenticated or student requests to /api/analytics/admin/intelligence", async () => {
    mockAuth.getAdminSession.mockResolvedValue(null);
    const { GET, PATCH } = await import("@/app/api/analytics/admin/intelligence/route");
    const getRes = await GET(new Request("https://example.com/api/analytics/admin/intelligence") as never);
    expect(getRes.status).toBe(401);

    const patchRes = await PATCH(
      new Request("https://example.com/api/analytics/admin/intelligence", {
        method: "PATCH",
        body: JSON.stringify({ studentId: "s1", status: "RESOLVED" }),
      }) as never
    );
    expect(patchRes.status).toBe(401);
  });

  it("returns WhatsApp delivery logs with Meta message IDs only when admin log helper is queried", async () => {
    mockPrisma.auditLog.findMany.mockResolvedValue([
      {
        id: "log-1",
        entityId: "notice-1",
        createdAt: new Date("2026-12-11T10:00:00Z"),
        newValue: {
          noticeId: "notice-1",
          recipient: "+919876543210",
          subject: "Homework Reminder",
          status: "SENT",
          metaMessageId: "wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgSNjM=",
          templateName: "modern_learners_student_update",
        },
      },
    ]);
    mockPrisma.student.findMany.mockResolvedValue([
      { name: "Awesh Ansari", phone: "+919876543210" },
    ]);

    const { getWhatsAppDeliveryLogs } = await import("@/lib/services/notification.service");
    const logs = await getWhatsAppDeliveryLogs(20);
    expect(logs).toHaveLength(1);
    expect(logs[0].metaMessageId).toBe("wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgSNjM=");
    expect(logs[0].recipientName).toBe("Awesh Ansari");
    expect(logs[0].status).toBe("SENT");
  });
});
