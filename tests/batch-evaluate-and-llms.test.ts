import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { SubmissionFormat } from "@prisma/client";

const mockGetAdminSession = vi.fn();
const mockFindUnique = vi.fn();
const mockEvaluateDirect = vi.fn();
const mockEvaluateHandwritten = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: (...args: unknown[]) => mockGetAdminSession(...args),
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    result: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  },
}));

vi.mock("@/lib/services/subjective-evaluation.service", () => ({
  subjectiveEvaluationService: {
    evaluateSubmissionDirect: (...args: unknown[]) => mockEvaluateDirect(...args),
  },
}));

vi.mock("@/lib/services/handwritten-evaluation.service", () => ({
  evaluateHandwrittenSubmissionDirect: (...args: unknown[]) => mockEvaluateHandwritten(...args),
}));

import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { POST as evaluatePending } from "@/app/api/admin/results/[id]/evaluate-pending/route";

describe("AI optimization & batch evaluation endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("serves /llms.txt with text/plain content and core invariants", async () => {
    const res = await getLlmsTxt();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    const body = await res.text();
    expect(body).toContain("Modern Learners");
    expect(body).toContain("TeacherEvaluationReview");
    expect(body).toContain("/api/admin/results/[id]/evaluate-pending");
  });

  it("rejects unauthenticated requests to evaluate-pending with 401", async () => {
    mockGetAdminSession.mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/admin/results/r1/evaluate-pending", {
      method: "POST",
    });
    const res = await evaluatePending(req, { params: Promise.resolve({ id: "r1" }) });
    expect(res.status).toBe(401);
  });

  it("evaluates only unreviewed and unevaluated subjective submissions", async () => {
    mockGetAdminSession.mockResolvedValue({ userId: "admin-1", role: "ADMIN" });
    mockFindUnique.mockResolvedValue({
      id: "r1",
      attempt: {
        subjectiveSubmissions: [
          {
            id: "sub-typed-pending",
            submissionFormat: SubmissionFormat.TYPED_TEXT,
            aiEvaluations: [],
            teacherReviews: [],
          },
          {
            id: "sub-already-evaluated",
            submissionFormat: SubmissionFormat.TYPED_TEXT,
            aiEvaluations: [{ id: "eval-1" }],
            teacherReviews: [],
          },
          {
            id: "sub-handwritten-pending",
            submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
            aiEvaluations: [],
            teacherReviews: [],
          },
        ],
      },
    });
    mockEvaluateDirect.mockResolvedValue({ id: "eval-new-1" });
    mockEvaluateHandwritten.mockResolvedValue({ id: "eval-new-2" });

    const req = new NextRequest("http://localhost:3000/api/admin/results/r1/evaluate-pending", {
      method: "POST",
    });
    const res = await evaluatePending(req, { params: Promise.resolve({ id: "r1" }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      totalSubmissions: 3,
      evaluatedCount: 2,
      skippedCount: 1,
      failedCount: 0,
    });
    expect(mockEvaluateDirect).toHaveBeenCalledWith("sub-typed-pending");
    expect(mockEvaluateHandwritten).toHaveBeenCalledWith("sub-handwritten-pending");
  });
});
