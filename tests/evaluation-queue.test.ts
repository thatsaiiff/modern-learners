import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  subjectiveSubmission: {
    findMany: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));

import { getPendingEvaluationQueue } from "@/lib/services/evaluation-queue.service";

describe("Evaluation Queue Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps pending subjective submissions with AI proposal metadata", async () => {
    mockPrisma.subjectiveSubmission.findMany.mockResolvedValueOnce([
      {
        id: "sub-1",
        createdAt: new Date("2026-11-28T10:00:00Z"),
        attempt: {
          student: { id: "s1", name: "Aarav", studentCode: "ML-01" },
          result: { id: "res-1" },
        },
        examQuestion: {
          orderNumber: 2,
          questionSnapshot: {
            type: "long_answer",
            questionText: "<p>Explain Newton's second law.</p>",
            marks: 5,
          },
          exam: { id: "ex-1", title: "Physics Unit Test" },
        },
        aiEvaluations: [{ proposedMarks: 4, positiveFeedback: "Good derivation." }],
      },
    ]);

    const items = await getPendingEvaluationQueue();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      submissionId: "sub-1",
      resultId: "res-1",
      studentName: "Aarav",
      examTitle: "Physics Unit Test",
      questionIndex: 2,
      maxMarks: 5,
      hasAIProposal: true,
      aiProposedMarks: 4,
      aiFeedback: "Good derivation.",
    });
  });
});
