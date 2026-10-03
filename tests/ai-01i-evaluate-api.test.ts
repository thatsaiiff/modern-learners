import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { MappingStatus, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth/session";
import {
  evaluateHandwrittenSubmissionDirect,
  HandwrittenEvaluationError,
  HandwrittenEvaluationErrorCode,
} from "@/lib/services/handwritten-evaluation.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn(), update: vi.fn() },
    submissionMapping: { findUnique: vi.fn(), upsert: vi.fn() },
    submissionDocument: { update: vi.fn() },
    evaluationJob: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
    aIEvaluation: { create: vi.fn(), findFirst: vi.fn() },
    attemptAnswer: { update: vi.fn() },
    result: { update: vi.fn(), upsert: vi.fn() },
    teacherEvaluationReview: { create: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
  getStudentSession: vi.fn(),
}));

// The Step E service is stubbed so these tests prove the ROUTE is a thin
// adapter. Step E's own behaviour is covered by tests/ai-01i-handwritten-evaluation.test.ts.
vi.mock("@/lib/services/subjective-evaluation.service", () => ({
  subjectiveEvaluationService: { evaluateSubmissionDirect: vi.fn() },
}));

vi.mock("@/lib/services/handwritten-evaluation.service", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/services/handwritten-evaluation.service")
  >("@/lib/services/handwritten-evaluation.service");
  return { ...actual, evaluateHandwrittenSubmissionDirect: vi.fn() };
});

import { subjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";

import { POST as evaluateRoute } from "@/app/api/admin/submissions/[submissionId]/evaluate/route";

const SUB = "sub-1";

function params(id = SUB) {
  return { params: Promise.resolve({ submissionId: id }) };
}

function req(body?: unknown) {
  return new NextRequest("http://localhost/api/admin/submissions/x/evaluate", {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function adminSession() {
  return { userId: "admin-1", role: "ADMIN", name: "Admin" } as never;
}

const AE_ROW = {
  id: "ae-1",
  submissionId: SUB,
  jobId: "job-1",
  extractionId: "doc-1",
  mappingId: "map-1",
  proposedMarks: 5,
  maxMarks: 7,
  confidence: 0.9,
  promptVersion: "handwritten-v1",
  criteriaEvaluations: [],
  deductions: [],
  positiveFeedback: "ok",
  improvementSuggestions: [],
  uncertainties: [],
  rawResponse: { storageKey: "stu-1/att-1/secret.pdf" },
};

/** Step E returns the persisted AIEvaluation together with its EvaluationJob. */
const JOB_ROW = {
  id: "job-1",
  submissionId: SUB,
  extractionId: "doc-1",
  status: "COMPLETED",
  retryCount: 0,
  errorMessage: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminSession).mockResolvedValue(adminSession());
  vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue({
    id: SUB,
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
  } as never);
  vi.mocked(evaluateHandwrittenSubmissionDirect).mockResolvedValue({
    evaluation: AE_ROW,
    job: JOB_ROW,
  } as never);
});

describe("AI-01I Step F — authentication and authorization", () => {
  it("F1: rejects an unauthenticated request with 401 and never calls the service", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);

    const res = await evaluateRoute(req(), params());

    expect(res.status).toBe(401);
    expect(evaluateHandwrittenSubmissionDirect).not.toHaveBeenCalled();
  });

  it("F2: rejects a student session, which is not an admin session", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(null as never);

    const res = await evaluateRoute(req(), params());

    expect(res.status).toBe(401);
    expect(evaluateHandwrittenSubmissionDirect).not.toHaveBeenCalled();
  });

  it("F3: an authorized admin triggers the Step E service", async () => {
    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenCalledTimes(1);
    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenCalledWith(SUB);
  });
});

describe("AI-01I Step F — submission validation", () => {
  it("F4: a nonexistent submission fails safely with 404", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(null as never);

    const res = await evaluateRoute(req(), params("missing"));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.code).toBe("SUBMISSION_NOT_FOUND");
    expect(evaluateHandwrittenSubmissionDirect).not.toHaveBeenCalled();
  });

  /**
   * F5, inverted deliberately.
   *
   * This test used to assert that a TYPED_TEXT submission is rejected with 400
   * NOT_HANDWRITTEN — which was correct while typed answers had no create path,
   * because the typed evaluation engine was unreachable from any student action.
   *
   * Now that attempt submission creates a TYPED_TEXT submission, rejecting it
   * would make the typed evaluation engine permanently dead code. The route
   * dispatches on the PERSISTED submission format and must route a typed
   * submission to the typed engine — and above all must never send a typed
   * answer into the handwritten resolver, which would try to read documents that
   * do not exist.
   */
  it("F5: a typed submission is routed to the TYPED engine, never the handwritten one", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue({
      id: SUB,
      submissionFormat: SubmissionFormat.TYPED_TEXT,
    } as never);
    vi.mocked(subjectiveEvaluationService.evaluateSubmissionDirect).mockResolvedValue({
      id: "ae-typed",
      submissionId: SUB,
      jobId: "job-typed",
      proposedMarks: 4,
      maxMarks: 5,
      confidence: 0.8,
      promptVersion: "subjective-v1",
      extractionId: null,
      mappingId: null,
    } as never);
    vi.mocked(prisma.evaluationJob.findFirst).mockResolvedValue({
      id: "job-typed",
      status: "COMPLETED",
      promptVersion: "subjective-v1",
    } as never);

    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(subjectiveEvaluationService.evaluateSubmissionDirect).toHaveBeenCalledWith(SUB);
    // The critical assertion: a typed answer never enters the handwritten path.
    expect(evaluateHandwrittenSubmissionDirect).not.toHaveBeenCalled();
    expect(body.evaluation.proposedMarks).toBe(4);
    // A typed answer has no extraction and no mapping, by definition.
    expect(body.evaluation.extractionId).toBeNull();
    expect(body.evaluation.mappingId).toBeNull();
  });

  it("F5b: a submission with no answer source is rejected", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue({
      id: SUB,
      submissionFormat: SubmissionFormat.HYBRID,
    } as never);

    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe("NOT_EVALUABLE");
    expect(subjectiveEvaluationService.evaluateSubmissionDirect).not.toHaveBeenCalled();
    expect(evaluateHandwrittenSubmissionDirect).not.toHaveBeenCalled();
  });

  it("F5c: a typed response never exposes provider internals or raw model output", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue({
      id: SUB,
      submissionFormat: SubmissionFormat.TYPED_TEXT,
    } as never);
    vi.mocked(subjectiveEvaluationService.evaluateSubmissionDirect).mockResolvedValue({
      id: "ae-typed",
      submissionId: SUB,
      jobId: null,
      proposedMarks: 3,
      maxMarks: 5,
      confidence: 0.7,
      promptVersion: "subjective-v1",
      rawResponse: { secret: "chain of thought" },
      modelName: "anthropic/claude",
      tokenUsage: { totalTokens: 999 },
    } as never);
    vi.mocked(prisma.evaluationJob.findFirst).mockResolvedValue(null as never);

    const res = await evaluateRoute(req(), params());
    const text = JSON.stringify(await res.json());

    expect(text).not.toContain("chain of thought");
    expect(text).not.toContain("rawResponse");
    expect(text).not.toContain("anthropic/claude");
    expect(text).not.toContain("totalTokens");
  });

  it("F6: a blank submission id fails safely with 404 and no service call", async () => {
    const res = await evaluateRoute(req(), params("   "));

    expect(res.status).toBe(404);
    expect(prisma.subjectiveSubmission.findUnique).not.toHaveBeenCalled();
    expect(evaluateHandwrittenSubmissionDirect).not.toHaveBeenCalled();
  });
});

describe("AI-01I Step F — request input trust model", () => {
  it("F7: a client-supplied studentId cannot influence authorization", async () => {
    const res = await evaluateRoute(req({ studentId: "stu-victim" }), params());

    expect(res.status).toBe(200);
    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenCalledWith(SUB);
  });

  it("F8: a client-supplied extractionId cannot override the current extraction", async () => {
    await evaluateRoute(req({ extractionId: "doc-attacker" }), params());

    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenCalledWith(SUB);
    const arg = vi.mocked(evaluateHandwrittenSubmissionDirect).mock.calls[0];
    expect(JSON.stringify(arg)).not.toContain("doc-attacker");
  });

  it("F9: a client-supplied mappingId cannot override the current mapping", async () => {
    await evaluateRoute(req({ mappingId: "map-attacker" }), params());

    expect(JSON.stringify(vi.mocked(evaluateHandwrittenSubmissionDirect).mock.calls[0])).not.toContain("map-attacker");
  });

  it("F10: client-supplied answerText cannot override the resolver output", async () => {
    await evaluateRoute(req({ answerText: "I wrote the perfect answer" }), params());

    expect(JSON.stringify(vi.mocked(evaluateHandwrittenSubmissionDirect).mock.calls[0])).not.toContain("perfect answer");
  });

  it("F11: client-supplied marks cannot influence the evaluation", async () => {
    await evaluateRoute(req({ marks: 7, officialMarks: 7, proposedMarks: 7 }), params());

    const arg = vi.mocked(evaluateHandwrittenSubmissionDirect).mock.calls[0];
    expect(arg.length).toBe(1);
    expect(arg[0]).toBe(SUB);
  });

  it("F12: client-supplied promptVersion cannot influence the evaluation", async () => {
    const res = await evaluateRoute(req({ promptVersion: "attacker-prompt" }), params());
    const body = await res.json();

    expect(JSON.stringify(vi.mocked(evaluateHandwrittenSubmissionDirect).mock.calls[0])).not.toContain("attacker-prompt");
    // The server decides the version.
    expect(body.evaluation.promptVersion).toBe("handwritten-v1");
  });

  it("F13: client-supplied variant cannot switch away from handwritten-v1", async () => {
    const res = await evaluateRoute(req({ variant: "typed" }), params());
    const body = await res.json();

    expect(JSON.stringify(vi.mocked(evaluateHandwrittenSubmissionDirect).mock.calls[0])).not.toContain("typed");
    expect(body.evaluation.promptVersion).toBe("handwritten-v1");
  });

  it("F7b-F13b: the endpoint requires no body and tolerates an empty one", async () => {
    const res = await evaluateRoute(req(), params());
    expect(res.status).toBe(200);
  });
});

describe("AI-01I Step F — response behaviour", () => {
  it("F16: returns the server-generated evaluation state", async () => {
    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(body.evaluation).toEqual({
      submissionId: SUB,
      evaluationId: "ae-1",
      jobId: "job-1",
      status: "COMPLETED",
      proposedMarks: 5,
      maxMarks: 7,
      confidence: 0.9,
      promptVersion: "handwritten-v1",
      extractionId: "doc-1",
      mappingId: "map-1",
    });
  });

  it("F22: never exposes a private document storage key", async () => {
    const res = await evaluateRoute(req(), params());
    const raw = JSON.stringify(await res.json());

    expect(raw).not.toContain("stu-1/att-1/secret.pdf");
    expect(raw).not.toContain("storageKey");
    expect(raw).not.toContain(".storage");
  });

  it("F16b: returns only the projected fields, not the whole evaluation row", async () => {
    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(body.evaluation).not.toHaveProperty("rawResponse");
    expect(body.evaluation).not.toHaveProperty("criteriaEvaluations");
    expect(body.evaluation).not.toHaveProperty("modelProvider");
  });
});

describe("AI-01I H2 — status is derived from persisted state", () => {
  it("H2: reports the persisted EvaluationJob status, not a literal", async () => {
    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(body.evaluation.status).toBe(JOB_ROW.status);
  });

  it("H2: a persisted FAILED status is reported as FAILED, never as COMPLETED", async () => {
    vi.mocked(evaluateHandwrittenSubmissionDirect).mockResolvedValue({
      evaluation: AE_ROW,
      job: { ...JOB_ROW, status: "FAILED", errorMessage: "gateway timeout" },
    } as never);

    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(body.evaluation.status).toBe("FAILED");
    expect(body.evaluation.status).not.toBe("COMPLETED");
  });

  it("H2: a persisted PROCESSING status is not upgraded to COMPLETED", async () => {
    for (const status of ["QUEUED", "PROCESSING", "FAILED_VALIDATION"]) {
      vi.mocked(evaluateHandwrittenSubmissionDirect).mockResolvedValue({
        evaluation: AE_ROW,
        job: { ...JOB_ROW, status },
      } as never);

      const body = await (await evaluateRoute(req(), params())).json();
      expect(body.evaluation.status, `status ${status}`).toBe(status);
      expect(body.evaluation.status).not.toBe("COMPLETED");
    }
  });

  it("H2: the route contains no hardcoded COMPLETED literal", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync(
      "app/api/admin/submissions/[submissionId]/evaluate/route.ts",
      "utf8"
    );
    // The only COMPLETED occurrence permitted is inside a comment.
    const code = src
      .split("\n")
      .filter((l) => !l.trim().startsWith("*") && !l.trim().startsWith("//"))
      .join("\n");
    expect(code).not.toContain('"COMPLETED"');
  });

  it("H2: all other response fields are unchanged", async () => {
    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(body.evaluation).toEqual({
      submissionId: SUB,
      evaluationId: "ae-1",
      jobId: "job-1",
      status: "COMPLETED",
      proposedMarks: 5,
      maxMarks: 7,
      confidence: 0.9,
      promptVersion: "handwritten-v1",
      extractionId: "doc-1",
      mappingId: "map-1",
    });
    // Exactly the ten documented fields, no more.
    expect(Object.keys(body.evaluation)).toHaveLength(10);
  });
});

describe("AI-01I Step F — error semantics", () => {
  it("F14: an eligibility failure surfaces as 400 with the service code", async () => {
    vi.mocked(evaluateHandwrittenSubmissionDirect).mockRejectedValue(
      new HandwrittenEvaluationError("Mapping is AMBIGUOUS, not MATCHED.", "RESOLUTION_REJECTED")
    );

    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.code).toBe("RESOLUTION_REJECTED");
  });

  it("F15: an ILLEGIBLE answer surfaces as 400 via the Step E error contract", async () => {
    // Step E normalises the Step D resolver error, so the route only ever sees a
    // HandwrittenEvaluationError carrying the preserved semantic code.
    vi.mocked(evaluateHandwrittenSubmissionDirect).mockRejectedValue(
      new HandwrittenEvaluationError("resolved to an ILLEGIBLE handwritten answer", "ILLEGIBLE_ANSWER")
    );

    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe("ILLEGIBLE_ANSWER");
    expect(body.success).toBe(false);
  });

  it("F15b: a mapping that is not MATCHED surfaces as 400", async () => {
    vi.mocked(evaluateHandwrittenSubmissionDirect).mockRejectedValue(
      new HandwrittenEvaluationError('Mapping "map-1" is AMBIGUOUS, not MATCHED.', "MAPPING_NOT_MATCHED")
    );

    const res = await evaluateRoute(req(), params());
    expect(res.status).toBe(400);
  });

  it("H1: the route handles preserved Step D codes without importing Step D", async () => {
    // Every resolution-stage code Step E can emit must map to a client-safe status.
    const expectations: Array<[HandwrittenEvaluationErrorCode, number]> = [
      ["ILLEGIBLE_ANSWER", 400],
      ["MAPPING_NOT_MATCHED", 400],
      ["MISSING_MAPPING", 400],
      ["MALFORMED_SER", 400],
      ["SER_DOCUMENT_ID_MISMATCH", 400],
      ["NOT_HANDWRITTEN", 400],
      ["NO_MATCHED_BLOCKS", 400],
      ["STALE_MAPPING", 409],
      ["STALE_EXTRACTION", 409],
      ["SUBMISSION_NOT_FOUND", 404],
    ];

    for (const [code, expected] of expectations) {
      vi.mocked(evaluateHandwrittenSubmissionDirect).mockRejectedValue(
        new HandwrittenEvaluationError(`failed: ${code}`, code)
      );
      const res = await evaluateRoute(req(), params());
      expect(res.status, `code ${code}`).toBe(expected);
      expect((await res.json()).code).toBe(code);
    }
  });

  it("H1b: the route source contains no Step D error import", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync(
      "app/api/admin/submissions/[submissionId]/evaluate/route.ts",
      "utf8"
    );
    expect(src).not.toContain("HandwrittenAnswerError");
    expect(src).not.toContain("handwritten-answer.service");
  });

  it("a stale extraction or mapping surfaces as 409", async () => {
    for (const code of ["STALE_EXTRACTION", "STALE_MAPPING"] as const) {
      vi.mocked(evaluateHandwrittenSubmissionDirect).mockRejectedValue(
        new HandwrittenEvaluationError("stale", code)
      );
      const res = await evaluateRoute(req(), params());
      expect(res.status).toBe(409);
    }
  });

  it("an unexpected failure returns a generic 500 with no internal detail", async () => {
    vi.mocked(evaluateHandwrittenSubmissionDirect).mockRejectedValue(
      new Error("connect ECONNREFUSED 10.0.0.5:5432 password=hunter2")
    );

    const res = await evaluateRoute(req(), params());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Failed to evaluate submission");
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(JSON.stringify(body)).not.toContain("ECONNREFUSED");
    expect(body).not.toHaveProperty("stack");
  });
});

describe("AI-01I Step F — idempotency and side effects", () => {
  it("F17: repeated evaluation relies on Step E and does not duplicate in the route", async () => {
    // The route holds no evaluation state; two calls simply delegate twice and
    // the Step E service plus the Step B partial unique index deduplicate.
    await evaluateRoute(req(), params());
    await evaluateRoute(req(), params());

    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenCalledTimes(2);
    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenNthCalledWith(1, SUB);
    expect(evaluateHandwrittenSubmissionDirect).toHaveBeenNthCalledWith(2, SUB);
    // No route-level evaluation table is touched.
    expect(prisma.aIEvaluation.create).not.toHaveBeenCalled();
  });

  it("F18/F19/F20/F21: the route writes no marks, result, review or mapping", async () => {
    await evaluateRoute(req(), params());

    expect(prisma.aIEvaluation.create).not.toHaveBeenCalled();
    expect(prisma.result.update).not.toHaveBeenCalled();
    expect(prisma.result.upsert).not.toHaveBeenCalled();
    expect(prisma.attemptAnswer.update).not.toHaveBeenCalled();
    expect(prisma.teacherEvaluationReview.create).not.toHaveBeenCalled();
    expect(prisma.submissionMapping.upsert).not.toHaveBeenCalled();
    expect(prisma.submissionDocument.update).not.toHaveBeenCalled();
  });
});
