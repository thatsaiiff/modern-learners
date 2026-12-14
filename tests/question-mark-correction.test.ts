import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockPrisma = vi.hoisted(() => ({
  result: { findUnique: vi.fn(), update: vi.fn() },
  attemptAnswer: { update: vi.fn(), create: vi.fn(), findMany: vi.fn() },
  subjectiveSubmission: { findFirst: vi.fn() },
  teacherEvaluationReview: { update: vi.fn(), create: vi.fn(), findMany: vi.fn() },
  $transaction: vi.fn(),
}));

const mockLogAudit = vi.hoisted(() => vi.fn());
const mockGetAdminSession = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: mockLogAudit }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mockGetAdminSession }));

import { adjustQuestionMarks } from "@/lib/services/question-mark-correction.service";
import { PATCH } from "@/app/api/admin/results/[id]/questions/[questionId]/marks/route";

describe("Question-level mark correction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof mockPrisma) => unknown) =>
      cb(mockPrisma)
    );
  });

  it("rejects unauthenticated PATCH requests", async () => {
    mockGetAdminSession.mockResolvedValueOnce(null);
    const req = new NextRequest("http://localhost/api/admin/results/r1/questions/q1/marks", {
      method: "PATCH",
      body: JSON.stringify({ marks: 2, reason: "Partial credit" }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "r1", questionId: "q1" }) });
    expect(res.status).toBe(401);
  });

  it("validates reason length and numeric marks", async () => {
    mockGetAdminSession.mockResolvedValueOnce({ userId: "admin-1", role: "ADMIN" });
    const req = new NextRequest("http://localhost/api/admin/results/r1/questions/q1/marks", {
      method: "PATCH",
      body: JSON.stringify({ marks: 2, reason: "ok" }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "r1", questionId: "q1" }) });
    expect(res.status).toBe(422);
  });

  it("updates objective AttemptAnswer marks and recalculates result", async () => {
    mockPrisma.result.findUnique.mockResolvedValueOnce({
      id: "r1",
      attemptId: "att-1",
      rawMarks: 2,
      maximumMarks: 10,
      status: "ACTIVE",
      exam: { passingPercentage: 80, gradingRules: [] },
      attempt: {
        attemptQuestions: [
          {
            id: "aq-1",
            examQuestionId: "eq-1",
            questionId: "q-1",
            questionSnapshot: { type: "mcq", marks: 5 },
            examQuestion: { marks: 5 },
          },
          {
            id: "aq-2",
            examQuestionId: "eq-2",
            questionId: "q-2",
            questionSnapshot: { type: "mcq", marks: 5 },
            examQuestion: { marks: 5 },
          },
        ],
        attemptAnswers: [
          { id: "aa-1", questionId: "eq-1", marksAwarded: 2 },
          { id: "aa-2", questionId: "eq-2", marksAwarded: 0 },
        ],
      },
    });

    mockPrisma.attemptAnswer.findMany.mockResolvedValueOnce([
      { id: "aa-1", questionId: "eq-1", marksAwarded: 5 },
      { id: "aa-2", questionId: "eq-2", marksAwarded: 4 },
    ]);
    mockPrisma.teacherEvaluationReview.findMany.mockResolvedValueOnce([]);
    mockPrisma.result.update.mockResolvedValueOnce({
      id: "r1",
      rawMarks: 9,
      percentage: 90,
      grade: "Excellent",
      performanceLabel: "Excellent",
      passed: true,
    });

    const out = await adjustQuestionMarks({
      resultId: "r1",
      questionId: "eq-2",
      newMarks: 4,
      reason: "Key correction applied",
      actor: { userId: "admin-1", role: "ADMIN" },
    });

    expect(mockPrisma.attemptAnswer.update).toHaveBeenCalledWith({
      where: { id: "aa-2" },
      data: { marksAwarded: 4 },
    });
    expect(out.newMarks).toBe(4);
    expect(out.updatedResult.rawMarks).toBe(9);
    expect(out.updatedResult.passed).toBe(true);
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUESTION_MARK_ADJUSTED" }),
      mockPrisma
    );
  });

  it("rejects marks above question maximum", async () => {
    mockPrisma.result.findUnique.mockResolvedValueOnce({
      id: "r1",
      attemptId: "att-1",
      rawMarks: 0,
      maximumMarks: 5,
      status: "ACTIVE",
      exam: { passingPercentage: 80, gradingRules: [] },
      attempt: {
        attemptQuestions: [
          {
            id: "aq-1",
            examQuestionId: "eq-1",
            questionSnapshot: { type: "mcq", marks: 5 },
            examQuestion: { marks: 5 },
          },
        ],
        attemptAnswers: [],
      },
    });

    await expect(
      adjustQuestionMarks({
        resultId: "r1",
        questionId: "eq-1",
        newMarks: 6,
        reason: "Too high",
        actor: { userId: "admin-1", role: "ADMIN" },
      })
    ).rejects.toThrow("Marks must be between 0 and 5");
  });

  it("matches customId-keyed subjective AttemptAnswer without double-counting TeacherEvaluationReview", async () => {
    mockPrisma.result.findUnique.mockResolvedValueOnce({
      id: "r1",
      attemptId: "att-1",
      rawMarks: 22,
      maximumMarks: 10,
      status: "ACTIVE",
      exam: { passingPercentage: 80, gradingRules: [] },
      attempt: {
        attemptQuestions: [
          {
            id: "aq-mcq",
            examQuestionId: "eq-mcq",
            questionId: null,
            questionSnapshot: { type: "mcq", customId: "PHY9-001", marks: 5 },
            examQuestion: { marks: 5, questionSnapshot: { type: "mcq", customId: "PHY9-001" } },
          },
          {
            id: "aq-sub",
            examQuestionId: "eq-sub",
            questionId: null,
            questionSnapshot: { type: "short_answer", customId: "PHY9-SOUND-011", marks: 5 },
            examQuestion: { marks: 5, questionSnapshot: { type: "short_answer", customId: "PHY9-SOUND-011" } },
          },
        ],
        attemptAnswers: [
          { id: "aa-mcq", questionId: "PHY9-001", marksAwarded: 4 },
          { id: "aa-sub", questionId: "PHY9-SOUND-011", marksAwarded: 2 },
        ],
      },
    });

    mockPrisma.subjectiveSubmission.findFirst.mockResolvedValueOnce({
      id: "sub-1",
      teacherReviews: [{ id: "rev-1", officialMarks: 2 }],
      aiEvaluations: [{ id: "ai-1", proposedMarks: 2 }],
    });
    mockPrisma.attemptAnswer.findMany.mockResolvedValueOnce([
      { id: "aa-mcq", questionId: "PHY9-001", marksAwarded: 4 },
      { id: "aa-sub", questionId: "PHY9-SOUND-011", marksAwarded: 3 },
    ]);
    mockPrisma.teacherEvaluationReview.findMany.mockResolvedValueOnce([
      {
        id: "rev-1",
        action: "MODIFIED",
        officialMarks: 3,
        submission: { examQuestionId: "eq-sub" },
      },
    ]);
    mockPrisma.result.update.mockImplementationOnce(async ({ data }: any) => ({
      id: "r1",
      ...data,
    }));

    const out = await adjustQuestionMarks({
      resultId: "r1",
      questionId: "eq-sub",
      newMarks: 3,
      reason: "Verified answer copy",
      actor: { userId: "admin-1", role: "ADMIN" },
    });

    // Must be 4 (MCQ) + 3 (subjective) = 7, NEVER 4 + 3 + 3 = 10
    expect(out.updatedResult.rawMarks).toBe(7);
    expect(mockPrisma.attemptAnswer.update).toHaveBeenCalledWith({
      where: { id: "aa-sub" },
      data: { marksAwarded: 3 },
    });
  });
});
