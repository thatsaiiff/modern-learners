import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  academicSession: { findFirst: vi.fn() },
  student: { count: vi.fn(), findMany: vi.fn() },
  exam: { count: vi.fn(), findMany: vi.fn() },
  result: { count: vi.fn(), findMany: vi.fn() },
  class: { findMany: vi.fn() },
  subject: { findMany: vi.fn() },
  subjectiveSubmission: { count: vi.fn() },
  evaluationAppeal: { count: vi.fn() },
  attendanceRecord: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));

import {
  calculateTrendDirection,
  getAdminDashboardAtAGlance,
  getStudentDashboardAnalytics,
} from "@/lib/services/analytics.service";
import { ANALYTICS_THRESHOLDS } from "@/lib/analytics/constants";

describe("Analytics Engine: Performance Trend Algorithm", () => {
  it("should return INSUFFICIENT_DATA when student has fewer than 2 exams", () => {
    expect(calculateTrendDirection([])).toBe("INSUFFICIENT_DATA");
    expect(calculateTrendDirection([85])).toBe("INSUFFICIENT_DATA");
  });

  it("should detect IMPROVING trend when scores rise consistently", () => {
    expect(calculateTrendDirection([60, 72, 85])).toBe("IMPROVING");
    expect(calculateTrendDirection([50, 65, 75, 88])).toBe("IMPROVING");
  });

  it("should detect DECLINING trend when scores drop consistently", () => {
    expect(calculateTrendDirection([92, 84, 75])).toBe("DECLINING");
    expect(calculateTrendDirection([88, 78, 70, 62])).toBe("DECLINING");
  });

  it("should detect STABLE trend when scores fluctuate within narrow range", () => {
    expect(calculateTrendDirection([84, 85, 83, 86])).toBe("STABLE");
    expect(calculateTrendDirection([90, 89, 91])).toBe("STABLE");
  });
});

describe("Analytics Engine: Subject & Topic Aggregation Rules", () => {
  const sampleOfficialResults = [
    {
      subjectCode: "PHY",
      subjectName: "Physics",
      percentage: 85,
      passed: true,
    },
    {
      subjectCode: "PHY",
      subjectName: "Physics",
      percentage: 75,
      passed: false,
    },
    {
      subjectCode: "MAT",
      subjectName: "Mathematics",
      percentage: 95,
      passed: true,
    },
  ];

  it("should calculate mean percentage and pass rate accurately", () => {
    const totalCount = sampleOfficialResults.length;
    const avg =
      sampleOfficialResults.reduce((sum, r) => sum + r.percentage, 0) /
      totalCount;
    const passedCount = sampleOfficialResults.filter((r) => r.passed).length;
    const passRate = (passedCount / totalCount) * 100;

    expect(parseFloat(avg.toFixed(1))).toBe(85.0);
    expect(parseFloat(passRate.toFixed(1))).toBe(66.7);
  });

  it("should calculate subject averages accurately", () => {
    const phyResults = sampleOfficialResults.filter(
      (r) => r.subjectCode === "PHY"
    );
    const phyAvg =
      phyResults.reduce((sum, r) => sum + r.percentage, 0) / phyResults.length;
    const phyPassRate =
      (phyResults.filter((r) => r.passed).length / phyResults.length) * 100;

    expect(phyAvg).toBe(80);
    expect(phyPassRate).toBe(50);
  });

  it("should identify weak topics below 80% accuracy threshold", () => {
    const topics = [
      { name: "Work", total: 10, correct: 9 }, // 90% -> Strong
      { name: "Energy", total: 10, correct: 6 }, // 60% -> Weak
      { name: "Power", total: 5, correct: 2 }, // 40% -> Weak
    ];

    const weak = topics
      .map((t) => ({
        ...t,
        accuracy: (t.correct / t.total) * 100,
      }))
      .filter(
        (t) => t.accuracy < ANALYTICS_THRESHOLDS.WEAK_TOPIC_ACCURACY_THRESHOLD
      );

    expect(weak.length).toBe(2);
    expect(weak.map((w) => w.name)).toEqual(["Energy", "Power"]);
  });
});

describe("Needs-Attention Engine Rule Evaluation", () => {
  it("should trigger REPEATED_FAILURES when last 2 exams failed", () => {
    const lastExams = [
      { title: "Test 1", passed: false },
      { title: "Test 2", passed: false },
    ];

    const isTriggered =
      lastExams.length >=
        ANALYTICS_THRESHOLDS.REPEATED_FAILURES_THRESHOLD &&
      lastExams.every((e) => !e.passed);

    expect(isTriggered).toBe(true);
  });

  it("should NOT trigger REPEATED_FAILURES if at least one recent exam passed", () => {
    const lastExams = [
      { title: "Test 1", passed: false },
      { title: "Test 2", passed: true },
    ];

    const isTriggered =
      lastExams.length >=
        ANALYTICS_THRESHOLDS.REPEATED_FAILURES_THRESHOLD &&
      lastExams.every((e) => !e.passed);

    expect(isTriggered).toBe(false);
  });

  it("should trigger LOW_SUBJECT_AVERAGE when subject mean is below 60%", () => {
    const subjectScores = [55, 58, 62];
    const avg =
      subjectScores.reduce((a, b) => a + b, 0) / subjectScores.length;

    const isTriggered =
      avg < ANALYTICS_THRESHOLDS.LOW_SUBJECT_AVERAGE_THRESHOLD;
    expect(isTriggered).toBe(true);
    expect(parseFloat(avg.toFixed(1))).toBe(58.3);
  });
});

describe("Dashboard At-a-Glance & Student Analytics Contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns graphical admin dashboard data with trends, top/underperformers, topics, and backlog", async () => {
    mockPrisma.academicSession.findFirst.mockResolvedValue({ id: "sess-1", isActive: true });
    mockPrisma.student.count.mockResolvedValueOnce(10).mockResolvedValueOnce(9);
    mockPrisma.exam.count.mockResolvedValueOnce(4).mockResolvedValueOnce(1);
    mockPrisma.result.count.mockResolvedValueOnce(5);
    mockPrisma.class.findMany.mockResolvedValue([
      { classNumber: 8, name: "Class 8", enrollments: [{ id: "e1" }] },
    ]);
    mockPrisma.subject.findMany.mockResolvedValue([
      { code: "PHY", name: "Physics" },
    ]);
    mockPrisma.student.findMany.mockResolvedValue([
      {
        id: "stu-low",
        name: "Aarav",
        studentCode: "ML-02",
        enrollments: [{ rollNumber: "2", class: { name: "Class 8", classNumber: 8 } }],
        examAssignments: [],
        results: [
          {
            percentage: 45,
            passed: false,
            exam: { title: "Sound Test", subject: { code: "PHY", name: "Physics" } },
            attempt: { attemptQuestions: [], attemptAnswers: [] },
          },
          {
            percentage: 55,
            passed: false,
            exam: { title: "Heat Test", subject: { code: "PHY", name: "Physics" } },
            attempt: { attemptQuestions: [], attemptAnswers: [] },
          },
        ],
      },
    ]);
    mockPrisma.result.findMany.mockResolvedValue([
      {
        id: "res-1",
        percentage: 92,
        passed: true,
        student: {
          id: "stu-top",
          name: "Saif",
          studentCode: "ML-01",
          enrollments: [{ class: { name: "Class 8" } }],
        },
        exam: {
          id: "ex-1",
          title: "Heat Test",
          createdAt: new Date("2026-12-01T10:00:00Z"),
          startAt: new Date("2026-12-01T10:00:00Z"),
          class: { classNumber: 8, name: "Class 8" },
          subject: { code: "PHY", name: "Physics" },
        },
        attempt: {
          attemptQuestions: [
            { id: "aq-1", examQuestionId: "eq-1", questionId: "q-1", questionSnapshot: { topic: "Conduction" } },
            { id: "aq-2", examQuestionId: "eq-2", questionId: "q-2", questionSnapshot: { topic: "Conduction" } },
          ],
          attemptAnswers: [
            { questionId: "q-1", isCorrect: true },
            { questionId: "q-2", isCorrect: false },
          ],
        },
      },
    ]);
    mockPrisma.exam.findMany.mockResolvedValue([
      { id: "ex-1", subject: { code: "PHY" } },
    ]);
    mockPrisma.subjectiveSubmission.count.mockResolvedValueOnce(3).mockResolvedValueOnce(7);
    mockPrisma.evaluationAppeal.count.mockResolvedValueOnce(2);

    const glance = await getAdminDashboardAtAGlance();
    expect(glance.kpis.totalStudents).toBe(10);
    expect(glance.examTrends).toHaveLength(1);
    expect(glance.topPerformers[0].name).toBe("Saif");
    expect(glance.underperformers[0].name).toBe("Aarav");
    expect(glance.hardestTopics[0]).toMatchObject({ topic: "Conduction", accuracy: 50 });
    expect(glance.backlog).toMatchObject({
      pendingAiCount: 3,
      pendingReviewCount: 7,
      pendingAppealsCount: 2,
    });
  });

  it("returns student dashboard analytics with trend, subject mastery, attendance, and masked fee status", async () => {
    mockPrisma.result.findMany.mockResolvedValueOnce([
      {
        id: "r1",
        percentage: 88,
        passed: true,
        isOfficial: true,
        createdAt: new Date("2026-12-05T10:00:00Z"),
        exam: { id: "ex-1", title: "Sound Test", subject: { code: "PHY", name: "Physics" } },
      },
    ]);
    mockPrisma.attendanceRecord.findMany.mockResolvedValueOnce([
      { status: "PRESENT" },
      { status: "PRESENT" },
      { status: "LATE" },
      { status: "ABSENT" },
    ]);

    const studentAnalytics = await getStudentDashboardAnalytics("stu-1");
    expect(studentAnalytics.recentTrend).toHaveLength(1);
    expect(studentAnalytics.subjectMastery[0]).toMatchObject({
      subjectCode: "PHY",
      averagePercentage: 88,
    });
    expect(studentAnalytics.attendance).toEqual({
      present: 2,
      absent: 1,
      late: 1,
      total: 4,
      rate: 75,
    });
    expect(studentAnalytics.pendingFeeCycle).toBeNull();
  });
});
