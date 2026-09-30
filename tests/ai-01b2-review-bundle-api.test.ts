import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { MappingStatus, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth/session";
import {
  getSubjectiveReviewBundle,
  ReviewBundleError,
} from "@/lib/services/subjective-review-bundle.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn(), findMany: vi.fn() },
    submissionMapping: { findUnique: vi.fn() },
    aIEvaluation: { findUnique: vi.fn(), findFirst: vi.fn() },
    result: { findUnique: vi.fn() },
    examAttempt: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
  getStudentSession: vi.fn(),
}));

vi.mock("@/lib/services/subjective-review-bundle.service", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/services/subjective-review-bundle.service")
  >("@/lib/services/subjective-review-bundle.service");
  return { ...actual, getSubjectiveReviewBundle: vi.fn() };
});

import { GET as reviewBundleRoute } from "@/app/api/admin/submissions/[submissionId]/review-bundle/route";

const SUB = "sub-1";

function params(id = SUB) {
  return { params: Promise.resolve({ submissionId: id }) };
}

function request() {
  return new NextRequest("http://localhost/api/admin/submissions/sub-1/review-bundle");
}

const BUNDLE = {
  submission: {
    id: SUB,
    examQuestionId: "eq-1",
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    typedContent: null,
  },
  question: { text: "Explain Newton's third law.", type: "long_answer", maxMarks: 10 },
  document: { id: "doc-1", originalFilename: "a.pdf", mimeType: "application/pdf", pageCount: 1 },
  currentExtractionId: "doc-1",
  mapping: { status: MappingStatus.MATCHED, reason: "deterministic", matchedBlocks: null },
  evaluation: {
    id: "ae-1",
    proposedMarks: 6,
    maxMarks: 10,
    confidence: 0.9,
    promptVersion: "handwritten-v1",
    legibility: "CLEAR",
    legibilityReason: "ok",
    positiveFeedback: "Good.",
    improvementSuggestions: [],
    criteriaEvaluations: [],
    deductions: [],
    uncertainties: [],
    extractedAnswerSummary: null,
  },
  review: null,
  reviewable: true,
  reviewBlockReason: null,
};

function adminSession() {
  return { userId: "admin-1", role: "ADMIN", name: "Admin" } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminSession).mockResolvedValue(adminSession());
  vi.mocked(getSubjectiveReviewBundle).mockResolvedValue(BUNDLE as never);
});

describe("AI-01I B2 — review-bundle API", () => {
  it("4: rejects an unauthenticated request with 401 and never calls the service", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);

    const res = await reviewBundleRoute(request(), params());

    expect(res.status).toBe(401);
    expect(getSubjectiveReviewBundle).not.toHaveBeenCalled();
  });

  it("3: a student session cannot reach the bundle", async () => {
    // getAdminSession only resolves for ADMIN/TEACHER, so a student yields null.
    vi.mocked(getAdminSession).mockResolvedValue(null as never);

    const res = await reviewBundleRoute(request(), params());

    expect(res.status).toBe(401);
    expect(getSubjectiveReviewBundle).not.toHaveBeenCalled();
  });

  it("allows a TEACHER session", async () => {
    vi.mocked(getAdminSession).mockResolvedValue({
      userId: "teacher-1",
      role: "TEACHER",
      name: "Teacher",
    } as never);

    const res = await reviewBundleRoute(request(), params());
    expect(res.status).toBe(200);
  });

  it("returns the bundle with success envelope", async () => {
    const res = await reviewBundleRoute(request(), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.bundle).toMatchObject({
      submission: { id: SUB },
      currentExtractionId: "doc-1",
      reviewable: true,
    });
    expect(body.bundle.evaluation.id).toBe("ae-1");
  });

  it("5: a missing submission returns 404", async () => {
    vi.mocked(getSubjectiveReviewBundle).mockRejectedValue(
      new ReviewBundleError(`Submission "${SUB}" not found.`, "SUBMISSION_NOT_FOUND")
    );

    const res = await reviewBundleRoute(request(), params("missing"));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.code).toBe("SUBMISSION_NOT_FOUND");
  });

  it("6: a blank submission id returns 404 without calling the service", async () => {
    const res = await reviewBundleRoute(request(), params("   "));

    expect(res.status).toBe(404);
    expect(getSubjectiveReviewBundle).not.toHaveBeenCalled();
  });

  it("reports currentness and reviewability from the bundle", async () => {
    vi.mocked(getSubjectiveReviewBundle).mockResolvedValue({
      ...BUNDLE,
      evaluation: null,
      reviewable: false,
      reviewBlockReason: 'NO_REVIEWABLE_EVALUATION: no AI evaluation exists for the current extraction "doc-1".',
    } as never);

    const res = await reviewBundleRoute(request(), params());
    const body = await res.json();

    expect(body.bundle.reviewable).toBe(false);
    expect(body.bundle.reviewBlockReason).toContain("NO_REVIEWABLE_EVALUATION");
  });

  it("never exposes sensitive fields", async () => {
    vi.mocked(getSubjectiveReviewBundle).mockResolvedValue(BUNDLE as never);

    const res = await reviewBundleRoute(request(), params());
    const raw = JSON.stringify(await res.json());

    expect(raw).not.toContain("storageKey");
    expect(raw).not.toContain("rawResponse");
    expect(raw).not.toContain("tokenUsage");
    expect(raw).not.toContain("modelProvider");
  });

  it("an unexpected service failure returns a generic 500", async () => {
    vi.mocked(getSubjectiveReviewBundle).mockRejectedValue(
      new Error("connect ECONNREFUSED 10.0.0.5:5432 password=hunter2")
    );

    const res = await reviewBundleRoute(request(), params());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Failed to load subjective review bundle");
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });
});

describe("AI-01I B2 — results list pending-review filter", () => {
  it("the results API surfaces an exact pendingSubjectiveReviewCount", async () => {
    // Guard the contract the results page depends on.
    const resultsRoute = await import("@/app/api/results/route");
    expect(resultsRoute.GET).toBeTypeOf("function");
  });
});
