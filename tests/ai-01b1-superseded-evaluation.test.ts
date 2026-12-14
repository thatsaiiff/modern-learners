import { describe, it, expect, vi, beforeEach } from "vitest";
import { TeacherReviewAction } from "@prisma/client";
import prisma from "@/lib/prisma";
import { submitTeacherReview, resolveReviewableEvaluation } from "@/lib/services/teacher-review.service";
import { evaluateAndCreateResult } from "@/lib/services/grading.service";

/**
 * AI-01I B1 — evaluation-version correctness.
 *
 * Root cause: teacher review selected the newest AIEvaluation by createdAt with
 * no provenance check, so a handwritten evaluation derived from a superseded
 * extraction could be reviewed and its marks published.
 *
 * Invariant: a review may only bind an AIEvaluation that (1) belongs to the
 * reviewed submission, and (2) if its extractionId is non-null, that extraction
 * is the submission's CURRENT extraction.
 */

const SUB = "subm-1";
const ACTOR = { userId: "teacher-1", role: "TEACHER" };
const CURRENT_DOC = "doc-new";
const STALE_DOC = "doc-old";

const currentEval = {
  id: "ae-current",
  submissionId: SUB,
  proposedMarks: 6,
  extractionId: CURRENT_DOC,
};
const staleEval = {
  id: "ae-stale",
  submissionId: SUB,
  proposedMarks: 9,
  extractionId: STALE_DOC,
};
const typedEval = {
  id: "ae-typed",
  submissionId: SUB,
  proposedMarks: 4,
  extractionId: null,
};

function submission(documents: Array<{ id: string }> = [], overrides: Record<string, unknown> = {}) {
  return {
    id: SUB,
    attemptId: "att-1",
    documents: documents.map((d) => ({ id: d.id })),
    teacherReviews: [],
    examQuestion: { marks: 10.0 },
    question: null,
    ...overrides,
  };
}

const txClient = {
  teacherEvaluationReview: {
    create: vi.fn().mockImplementation((args: any) => Promise.resolve({ id: "rev-1", ...args.data })),
    findFirst: vi.fn().mockResolvedValue(null),
  },
  auditLog: { create: vi.fn().mockResolvedValue({ id: "audit-1" }) },
  subjectiveSubmission: { findUnique: vi.fn() },
  examAttempt: { findUnique: vi.fn().mockResolvedValue({ examId: "exam-1" }) },
  result: { upsert: vi.fn().mockResolvedValue({ id: "res-1" }) },
  attemptAnswer: { update: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
  exam: { findUnique: vi.fn().mockResolvedValue({ negativeMarkingEnabled: false, negativeMarkValue: 0, gradingRules: [] }) },
};

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn() },
    aIEvaluation: { findFirst: vi.fn(), findUnique: vi.fn() },
    $transaction: vi.fn((cb: any) => cb(txClient)),
  },
}));

vi.mock("@/lib/services/grading.service", () => ({
  evaluateAndCreateResult: vi.fn().mockResolvedValue({ id: "res-1" }),
}));

function setSubmission(value: unknown) {
  vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(value as never);
}
function setFindFirst(value: unknown) {
  vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(value as never);
}
function setFindUnique(value: unknown) {
  vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(value as never);
}

function review(overrides: Record<string, unknown> = {}) {
  return submitTeacherReview(
    {
      submissionId: SUB,
      action: TeacherReviewAction.APPROVED,
      officialMarks: 6,
      maxMarks: 10,
      ...overrides,
    } as never,
    ACTOR
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  txClient.teacherEvaluationReview.findFirst.mockResolvedValue(null);
  setFindFirst(null);
  setFindUnique(null);
  setSubmission(submission([{ id: CURRENT_DOC }]));
});

describe("AI-01I B1 — superseded evaluation rejection", () => {
  it("1: a handwritten submission with a current extraction but no current AIEvaluation is not reviewable", async () => {
    // The only evaluation that exists belongs to a superseded extraction, so the
    // currentness filter finds nothing. Review must fail closed: no
    // TeacherEvaluationReview, no result recalculation, and crucially no
    // approval that would publish zero marks.
    setFindFirst(null);

    await expect(review()).rejects.toThrow(/NO_REVIEWABLE_EVALUATION/);

    // Resolution was still scoped to the current extraction, not "newest overall".
    expect(vi.mocked(prisma.aIEvaluation.findFirst).mock.calls[0][0]).toMatchObject({
      where: { submissionId: SUB, extractionId: CURRENT_DOC },
    });
    expect(txClient.teacherEvaluationReview.create).not.toHaveBeenCalled();
    expect(txClient.auditLog.create).not.toHaveBeenCalled();
    expect(evaluateAndCreateResult).not.toHaveBeenCalled();
  });

  it("1b: a typed submission with no evaluation is still reviewable (pre-existing behaviour)", async () => {
    // Typed submissions have no extraction, so the historical behaviour of
    // allowing a manual review without an AI evaluation is preserved.
    setSubmission(submission([]));
    setFindFirst(null);

    const result = await review({ action: TeacherReviewAction.MODIFIED, officialMarks: 7 });

    expect(result.officialMarks).toBe(7);
    expect(evaluateAndCreateResult).toHaveBeenCalledTimes(1);
  });

  it("2: an explicitly supplied stale evaluationId is rejected", async () => {
    setFindUnique(staleEval);

    await expect(review({ evaluationId: "ae-stale" })).rejects.toThrow(/SUPERSEDED_EVALUATION/);

    expect(txClient.teacherEvaluationReview.create).not.toHaveBeenCalled();
    expect(evaluateAndCreateResult).not.toHaveBeenCalled();
  });

  it("3: the stale error identifies both the old and the current extraction", async () => {
    setFindUnique(staleEval);

    await expect(review({ evaluationId: "ae-stale" })).rejects.toThrow(
      new RegExp(`${STALE_DOC}.*${CURRENT_DOC}`)
    );
  });

  it("7: an evaluationId belonging to another submission is rejected", async () => {
    setFindUnique({ ...currentEval, submissionId: "some-other-submission" });

    await expect(review({ evaluationId: "ae-current" })).rejects.toThrow(
      /does not belong to this submission/
    );
    expect(txClient.teacherEvaluationReview.create).not.toHaveBeenCalled();
  });

  it("an unknown evaluationId is rejected", async () => {
    setFindUnique(null);
    await expect(review({ evaluationId: "ae-does-not-exist" })).rejects.toThrow(/Evaluation not found/);
  });
});

describe("AI-01I B1 — resolution by currentness, not recency", () => {
  it("4: an explicit current evaluationId succeeds and is bound to the review", async () => {
    setFindUnique(currentEval);

    const result = await review({ evaluationId: "ae-current" });

    expect(result.aiEvaluationId).toBe("ae-current");
    expect(result.officialMarks).toBe(6);
    expect(evaluateAndCreateResult).toHaveBeenCalledTimes(1);
  });

  it("5: with no evaluationId, the CURRENT evaluation is chosen even though a newer stale one exists", async () => {
    // The resolver must query by (submissionId, currentExtractionId) — never by recency.
    setFindFirst(currentEval);

    const result = await review();

    expect(result.aiEvaluationId).toBe("ae-current");
    expect(vi.mocked(prisma.aIEvaluation.findFirst).mock.calls[0][0]).toMatchObject({
      where: { submissionId: SUB, extractionId: CURRENT_DOC },
    });
  });

  it("16: mixed stale/current evaluations resolve the current one", async () => {
    setFindFirst(currentEval);

    const result = await review();

    // The stale evaluation (higher proposedMarks) must never be selected.
    expect(result.aiEvaluationId).not.toBe("ae-stale");
    expect(result.officialMarks).toBe(6);
  });

  it("6: a typed evaluation (extractionId null) still resolves successfully", async () => {
    setSubmission(submission([]));
    setFindFirst(typedEval);

    const result = await review();

    expect(result.aiEvaluationId).toBe("ae-typed");
    // Typed path preserves the historical latest-evaluation lookup.
    expect(vi.mocked(prisma.aIEvaluation.findFirst).mock.calls[0][0]).toMatchObject({
      where: { submissionId: SUB },
      orderBy: { createdAt: "desc" },
    });
  });

  it("an explicit typed evaluationId is accepted even when no document exists", async () => {
    setSubmission(submission([]));
    setFindUnique(typedEval);

    const result = await review({ evaluationId: "ae-typed" });
    expect(result.aiEvaluationId).toBe("ae-typed");
  });
});

describe("AI-01I B1 — APPROVED / MODIFIED / REJECTED semantics preserved", () => {
  it("8: APPROVED keeps the AI proposed marks", async () => {
    setFindFirst(currentEval);

    // officialMarks is bounds-checked before the APPROVED branch (pre-existing
    // behaviour) but is then ignored in favour of the AI proposal.
    const result = await review({
      action: TeacherReviewAction.APPROVED,
      officialMarks: currentEval.proposedMarks,
    });

    expect(result.officialMarks).toBe(currentEval.proposedMarks);
    expect(result.marksModified).toBe(false);
  });

  it("8b: APPROVED ignores a teacher-supplied marks value within bounds", async () => {
    setFindFirst(currentEval);

    const result = await review({ action: TeacherReviewAction.APPROVED, officialMarks: 2 });

    expect(result.officialMarks).toBe(currentEval.proposedMarks);
  });

  it("9: MODIFIED keeps the teacher marks", async () => {
    setFindFirst(currentEval);

    const result = await review({
      action: TeacherReviewAction.MODIFIED,
      officialMarks: 3,
    });

    expect(result.officialMarks).toBe(3);
    expect(result.marksModified).toBe(true);
  });

  it("10: REJECTED keeps zero marks and requires a reason", async () => {
    setFindFirst(currentEval);

    const result = await review({
      action: TeacherReviewAction.REJECTED,
      officialMarks: 10,
      reason: "unreadable scan",
    });

    expect(result.officialMarks).toBe(0);
    expect(result.scoreDelta).toBe(0);

    await expect(
      review({ action: TeacherReviewAction.REJECTED, officialMarks: 10 })
    ).rejects.toThrow(/rejection reason is required/);
  });

  it("11: marks bounds remain enforced", async () => {
    setFindFirst(currentEval);

    await expect(review({ action: TeacherReviewAction.MODIFIED, officialMarks: 11 })).rejects.toThrow(
      /Must be between 0 and 10/
    );
    await expect(review({ action: TeacherReviewAction.MODIFIED, officialMarks: -1 })).rejects.toThrow(
      /Must be between 0 and 10/
    );
  });

  it("12: the duplicate-review guard remains intact", async () => {
    setFindFirst(currentEval);
    txClient.teacherEvaluationReview.findFirst.mockResolvedValue({ id: "rev-existing" });

    await expect(review()).rejects.toThrow("Submission already reviewed.");
    expect(txClient.teacherEvaluationReview.create).not.toHaveBeenCalled();
    expect(evaluateAndCreateResult).not.toHaveBeenCalled();
  });

  it("13: evaluateAndCreateResult executes exactly once on a successful review", async () => {
    setFindFirst(currentEval);

    await review();

    expect(evaluateAndCreateResult).toHaveBeenCalledTimes(1);
  });
});

describe("AI-01I B1 — audit provenance and document ordering", () => {
  it("14: the audit payload records aiEvaluationId, extractionId and currentExtractionId", async () => {
    setFindFirst(currentEval);

    await review();

    const auditArgs = txClient.auditLog.create.mock.calls[0][0];
    expect(auditArgs.data.newValue).toMatchObject({
      aiEvaluationId: "ae-current",
      extractionId: CURRENT_DOC,
      currentExtractionId: CURRENT_DOC,
    });
  });

  it("14b: the audit payload records a null currentExtractionId for typed submissions", async () => {
    setSubmission(submission([]));
    setFindFirst(typedEval);

    await review();

    const auditArgs = txClient.auditLog.create.mock.calls[0][0];
    expect(auditArgs.data.newValue).toMatchObject({
      aiEvaluationId: "ae-typed",
      extractionId: null,
      currentExtractionId: null,
    });
  });

  it("15: document ordering is createdAt DESC with an id tiebreaker", async () => {
    setFindFirst(currentEval);

    await review();

    const include = vi.mocked(prisma.subjectiveSubmission.findUnique).mock.calls[0][0]
      .include as { documents: { orderBy: unknown } };
    expect(include.documents.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
  });

  it("16: handwritten submission without AI evaluation still permits manual MODIFIED marks and REJECTED", async () => {
    setFindFirst(null);

    const modified = await review({
      action: TeacherReviewAction.MODIFIED,
      officialMarks: 6.5,
      reason: "Handwritten answer graded manually by teacher",
    });
    expect(modified.officialMarks).toBe(6.5);
    expect(modified.action).toBe(TeacherReviewAction.MODIFIED);
    expect(evaluateAndCreateResult).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    txClient.teacherEvaluationReview.findFirst.mockResolvedValue(null);
    setFindFirst(null);
    setFindUnique(null);
    setSubmission(submission([{ id: CURRENT_DOC }]));

    const rejected = await review({
      action: TeacherReviewAction.REJECTED,
      officialMarks: 0,
      reason: "Blank upload submitted by student",
    });
    expect(rejected.officialMarks).toBe(0);
    expect(rejected.action).toBe(TeacherReviewAction.REJECTED);
  });
});

describe("AI-01I B1 — resolver unit contract", () => {
  it("resolves by currentness and rejects a stale named evaluation", async () => {
    setFindUnique(staleEval);

    await expect(
      resolveReviewableEvaluation(prisma, {
        submissionId: SUB,
        evaluationId: "ae-stale",
        currentExtractionId: CURRENT_DOC,
      })
    ).rejects.toThrow(/SUPERSEDED_EVALUATION/);
  });

  it("a null currentExtractionId with a non-null evaluation extraction is superseded", async () => {
    setFindUnique(currentEval);

    await expect(
      resolveReviewableEvaluation(prisma, {
        submissionId: SUB,
        evaluationId: "ae-current",
        currentExtractionId: null,
      })
    ).rejects.toThrow(/SUPERSEDED_EVALUATION/);
  });

  it("returns null when no evaluation exists for the current extraction", async () => {
    setFindFirst(null);

    const result = await resolveReviewableEvaluation(prisma, {
      submissionId: SUB,
      currentExtractionId: CURRENT_DOC,
    });

    expect(result).toBeNull();
  });
});
