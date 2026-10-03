import { describe, it, expect, vi, beforeEach } from "vitest";
import { MappingStatus, SubmissionFormat, TeacherReviewAction } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  getSubjectiveReviewBundle,
  getResultReviewTargets,
  getPendingSubjectiveReviewCounts,
  ReviewBundleError,
} from "@/lib/services/subjective-review-bundle.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn(), findMany: vi.fn() },
    submissionMapping: { findUnique: vi.fn() },
    aIEvaluation: { findUnique: vi.fn(), findFirst: vi.fn() },
    result: { findUnique: vi.fn() },
    examAttempt: { findMany: vi.fn() },
    // Batched lookup of the exam's own question snapshots. The subjective-review
    // gate resolves `type` with the same precedence official grading uses
    // (exam question first, attempt snapshot as fallback), so both review-queue
    // helpers must load these. Empty by default, which exercises the fallback.
    examQuestion: { findMany: vi.fn() },
  },
}));

/**
 * AI-01I B2 — admin subjective review bundle.
 *
 * The central guarantee: `reviewable` is produced by the SAME B1 helper the
 * write path uses, so the surface can never offer an action that
 * submitTeacherReview would reject.
 */

const SUB = "sub-1";
const CURRENT_DOC = "doc-new";
const STALE_DOC = "doc-old";

const currentEval = {
  id: "ae-current",
  submissionId: SUB,
  proposedMarks: 6,
  maxMarks: 10,
  confidence: 0.88,
  promptVersion: "handwritten-v1",
  extractionId: CURRENT_DOC,
  mappingId: "map-1",
  legibility: "CLEAR",
  legibilityReason: "All blocks legible.",
  positiveFeedback: "Strong reasoning.",
  improvementSuggestions: ["Add a worked example."],
  criteriaEvaluations: [
    {
      criterionId: "c1",
      title: "States the law",
      maxMarks: 6,
      awardedMarks: 6,
      evidenceQuote: "equal and opposite",
      reasoning: "Correct.",
    },
  ],
  deductions: [{ category: "OTHER", pointsDeducted: 0.5, explanation: "Incomplete" }],
  uncertainties: ["Worked example omitted."],
  extractedAnswerSummary: "States the third law.",
};

const typedEval = {
  ...currentEval,
  id: "ae-typed",
  promptVersion: "subjective-v1",
  extractionId: null,
  mappingId: null,
  legibility: null,
  legibilityReason: null,
};

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: SUB,
    examQuestionId: "eq-1",
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    typedContent: null,
    examQuestion: {
      id: "eq-1",
      marks: 10,
      questionSnapshot: {
        type: "long_answer",
        question: { text: "Explain Newton's third law." },
        explanation: "reference",
      },
    },
    question: { defaultMarks: 5 },
    documents: [
      {
        id: CURRENT_DOC,
        originalFilename: "answer.pdf",
        mimeType: "application/pdf",
        pageCount: 2,
        storageKey: "stu-1/att-1/secret.pdf",
      },
    ],
    teacherReviews: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(submission() as never);
  // Default: the exam contributes no snapshots, so the gate falls back to the
  // attempt snapshots every test in this file already supplies.
  vi.mocked(prisma.examQuestion.findMany).mockResolvedValue([] as never);
});

describe("AI-01I B2 — bundle loading", () => {
  it("1: loads a valid typed submission bundle", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      submission({
        submissionFormat: SubmissionFormat.TYPED_TEXT,
        typedContent: "Typed answer body",
        documents: [],
        examQuestion: {
          id: "eq-1",
          marks: 5,
          questionSnapshot: { type: "long_answer", question: { text: "Explain." } },
        },
      }) as never
    );
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(typedEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(typedEval as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.submission.typedContent).toBe("Typed answer body");
    expect(bundle.question.maxMarks).toBe(5);
    expect(bundle.currentExtractionId).toBeNull();
    expect(bundle.evaluation?.promptVersion).toBe("subjective-v1");
    expect(bundle.reviewable).toBe(true);
  });

  it("2: loads a valid handwritten submission bundle", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
      mappingStatus: MappingStatus.MATCHED,
      mappingReason: "deterministic",
      matchedBlocks: { version: "matched-blocks-v1", blocks: [] },
    } as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.document).toEqual({
      id: CURRENT_DOC,
      originalFilename: "answer.pdf",
      mimeType: "application/pdf",
      pageCount: 2,
    });
    expect(bundle.currentExtractionId).toBe(CURRENT_DOC);
    expect(bundle.mapping?.status).toBe(MappingStatus.MATCHED);
    expect(bundle.evaluation?.id).toBe("ae-current");
    expect(bundle.reviewable).toBe(true);
  });

  it("5: missing submission is rejected", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(null as never);

    await expect(getSubjectiveReviewBundle("nope")).rejects.toThrow(ReviewBundleError);
  });

  it("10: never exposes rawResponse, storageKey or provider internals", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue({
      ...currentEval,
      rawResponse: { legibility: "CLEAR", secretInternal: "do-not-leak" },
      tokenUsage: { totalTokens: 999 },
      estimatedCostUsd: 0.42,
      modelProvider: "omniroute",
      modelName: "internal-model-x",
      promptHash: "hash",
    } as never);

    const bundle = await getSubjectiveReviewBundle(SUB);
    const serialised = JSON.stringify(bundle);

    expect(serialised).not.toContain("do-not-leak");
    expect(serialised).not.toContain("tokenUsage");
    expect(serialised).not.toContain("estimatedCostUsd");
    expect(serialised).not.toContain("modelProvider");
    expect(serialised).not.toContain("promptHash");
    expect(serialised).not.toContain("storageKey");
    expect(serialised).not.toContain("secret.pdf");
  });

  it("10b: a malformed rawResponse degrades to null legibility instead of leaking", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue({
      ...currentEval,
      rawResponse: "not-an-object",
    } as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.evaluation?.legibility).toBeNull();
    expect(JSON.stringify(bundle)).not.toContain("not-an-object");
  });

  it("11: a reviewed submission returns review data and is not reviewable", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      submission({
        teacherReviews: [
          {
            action: TeacherReviewAction.MODIFIED,
            officialMarks: 5,
            maxMarks: 10,
            marksModified: true,
            scoreDelta: -1,
            teacherNotes: "Trimmed for verbosity",
            feedbackToStudent: "Tighter reasoning needed.",
            reviewedAt: new Date("2026-01-02T00:00:00Z"),
          },
        ],
      }) as never
    );

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.review).toMatchObject({
      action: TeacherReviewAction.MODIFIED,
      officialMarks: 5,
      marksModified: true,
    });
    expect(bundle.reviewable).toBe(false);
    expect(bundle.reviewBlockReason).toBe("Submission already reviewed.");
  });
});

describe("AI-01I B2 — B1 currentness parity", () => {
  it("6: the current handwritten evaluation is reviewable", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
      mappingStatus: MappingStatus.MATCHED,
      mappingReason: "deterministic",
      matchedBlocks: { version: "matched-blocks-v1", blocks: [] },
    } as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    // Resolution must be scoped to the current extraction, not "newest".
    expect(vi.mocked(prisma.aIEvaluation.findFirst).mock.calls[0][0]).toMatchObject({
      where: { submissionId: SUB, extractionId: CURRENT_DOC },
    });
    expect(bundle.reviewable).toBe(true);
  });

  it("7: a stale evaluation is never surfaced as reviewable", async () => {
    // B1's resolver finds nothing for the current extraction, so a stale row
    // cannot be displayed or bound.
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(null as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.evaluation).toBeNull();
    expect(bundle.reviewable).toBe(false);
    expect(bundle.reviewBlockReason).toContain("NO_REVIEWABLE_EVALUATION");
    expect(bundle.reviewBlockReason).toContain(CURRENT_DOC);
  });

  it("8: a current extraction with no AI evaluation fails closed", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(null as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.reviewable).toBe(false);
    expect(bundle.evaluation).toBeNull();
  });

  it("9: a stale mapping is not reported as the current mapping", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    // The mapping is always looked up for the current extraction only.
    expect(vi.mocked(prisma.submissionMapping.findUnique).mock.calls[0][0]).toMatchObject({
      where: { submissionId_extractionId: { submissionId: SUB, extractionId: CURRENT_DOC } },
    });
    expect(bundle.mapping).toBeNull();
  });

  it("12: typed submissions keep the manual-review fallback", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      submission({ documents: [], submissionFormat: SubmissionFormat.TYPED_TEXT }) as never
    );
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(null as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.currentExtractionId).toBeNull();
    expect(bundle.reviewable).toBe(true);
    expect(vi.mocked(prisma.aIEvaluation.findFirst).mock.calls[0][0]).toMatchObject({
      where: { submissionId: SUB },
    });
  });
});

describe("AI-01I B2 — mapping gate", () => {
  it("blocks a handwritten answer whose current mapping is AMBIGUOUS", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
      mappingStatus: MappingStatus.AMBIGUOUS,
      mappingReason: "two candidates",
      matchedBlocks: null,
    } as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    // The evaluation is still visible for context, but no action may be offered.
    expect(bundle.evaluation?.id).toBe("ae-current");
    expect(bundle.reviewable).toBe(false);
    expect(bundle.reviewBlockReason).toContain("MAPPING_NOT_MATCHED");
    expect(bundle.reviewBlockReason).toContain("AMBIGUOUS");
  });

  it("blocks a handwritten answer whose current mapping is UNMATCHED", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
      mappingStatus: MappingStatus.UNMATCHED,
      mappingReason: "no candidates",
      matchedBlocks: null,
    } as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.reviewable).toBe(false);
    expect(bundle.reviewBlockReason).toContain("UNMATCHED");
  });

  it("blocks a handwritten answer with no mapping row at all", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.reviewable).toBe(false);
    expect(bundle.reviewBlockReason).toContain("MAPPING_MISSING");
  });

  it("does not apply the mapping gate to typed submissions", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      submission({
        documents: [],
        submissionFormat: SubmissionFormat.TYPED_TEXT,
        typedContent: "Typed body",
      }) as never
    );
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(typedEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(typedEval as never);

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.mapping).toBeNull();
    expect(bundle.reviewable).toBe(true);
    expect(vi.mocked(prisma.submissionMapping.findUnique)).not.toHaveBeenCalled();
  });

  it("fails closed when the submission is not linked to a question", async () => {
    vi.mocked(prisma.aIEvaluation.findFirst).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.aIEvaluation.findUnique).mockResolvedValue(currentEval as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
      mappingStatus: MappingStatus.MATCHED,
      mappingReason: "deterministic",
      matchedBlocks: null,
    } as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      submission({ examQuestionId: null, examQuestion: null }) as never
    );

    const bundle = await getSubjectiveReviewBundle(SUB);

    expect(bundle.reviewable).toBe(false);
    expect(bundle.reviewBlockReason).toContain("SUBMISSION_UNLINKED");
  });
});

describe("AI-01I B2 — admin-only review targets", () => {
  it("maps subjective questions to submission ids, aligned to question index", async () => {
    vi.mocked(prisma.result.findUnique).mockResolvedValue({
      attempt: {
        attemptQuestions: [
          { examQuestionId: "eq-obj", questionSnapshot: { type: "mcq" } },
          { examQuestionId: "eq-sub1", questionSnapshot: { type: "long_answer" } },
          { examQuestionId: "eq-sub2", questionSnapshot: { type: "long_answer" } },
        ],
        subjectiveSubmissions: [
          { id: "sub-1", examQuestionId: "eq-sub1", teacherReviews: [{ action: "APPROVED" }] },
          { id: "sub-2", examQuestionId: "eq-sub2", teacherReviews: [] },
        ],
      },
    } as never);

    const targets = await getResultReviewTargets("res-1");

    expect(targets).toEqual([
      { index: 2, submissionId: "sub-1", reviewed: true, action: "APPROVED" },
      { index: 3, submissionId: "sub-2", reviewed: false, action: null },
    ]);
  });

  it("returns no targets for an objective-only attempt", async () => {
    vi.mocked(prisma.result.findUnique).mockResolvedValue({
      attempt: {
        attemptQuestions: [{ examQuestionId: "eq-obj", questionSnapshot: { type: "mcq" } }],
        subjectiveSubmissions: [],
      },
    } as never);

    expect(await getResultReviewTargets("res-1")).toEqual([]);
  });

  /**
   * Regression: this queue used to re-check `aq.questionSnapshot` locally instead
   * of using the shared gate predicate. A `long_answer` whose type lived only on
   * the EXAM snapshot then vanished from the admin queue entirely, while the
   * official-result gate refused to publish the result — leaving a permanently
   * non-official result with nothing actionable in the review UI.
   */
  it("finds a long_answer declared only on the exam snapshot", async () => {
    vi.mocked(prisma.result.findUnique).mockResolvedValue({
      examId: "exam-1",
      attempt: {
        // The attempt snapshot carries NO top-level type.
        attemptQuestions: [{ examQuestionId: "eq-sub1", questionSnapshot: { marks: 5 } }],
        subjectiveSubmissions: [
          { id: "sub-1", examQuestionId: "eq-sub1", teacherReviews: [] },
        ],
      },
    } as never);
    vi.mocked(prisma.examQuestion.findMany).mockResolvedValue([
      { id: "eq-sub1", questionSnapshot: { type: "long_answer" } },
    ] as never);

    expect(await getResultReviewTargets("res-1")).toEqual([
      { index: 1, submissionId: "sub-1", reviewed: false, action: null },
    ]);
  });

  it("still counts a submission-only question as pending review", async () => {
    // Second half of the gate's union: grading marks any question carrying a
    // SubjectiveSubmission as subjective, so the queue must surface it even when
    // no snapshot declares long_answer.
    vi.mocked(prisma.result.findUnique).mockResolvedValue({
      examId: "exam-1",
      attempt: {
        attemptQuestions: [{ examQuestionId: "eq-sub1", questionSnapshot: { type: "short_answer" } }],
        subjectiveSubmissions: [
          { id: "sub-1", examQuestionId: "eq-sub1", teacherReviews: [] },
        ],
      },
    } as never);
    vi.mocked(prisma.examQuestion.findMany).mockResolvedValue([
      { id: "eq-sub1", questionSnapshot: { type: "short_answer" } },
    ] as never);

    expect(await getResultReviewTargets("res-1")).toEqual([
      { index: 1, submissionId: "sub-1", reviewed: false, action: null },
    ]);
  });
});

describe("AI-01I B2 — pending review count", () => {
  function mockCounts(
    questions: Array<{ examQuestionId: string; questionSnapshot: unknown }>,
    submissions: Array<{ attemptId: string; examQuestionId: string | null; reviewed: boolean }>
  ) {
    vi.mocked(prisma.examAttempt.findMany).mockResolvedValue([
      // `examId` is required: the pending count resolves snapshot types from the
      // exam's own questions first, exactly as official grading does, so it needs
      // to know which exam each attempt belongs to.
      { id: "att-1", examId: "exam-1", attemptQuestions: questions },
    ] as never);
    vi.mocked(prisma.subjectiveSubmission.findMany).mockResolvedValue(
      submissions.map((s) => ({
        attemptId: s.attemptId,
        examQuestionId: s.examQuestionId,
        teacherReviews: s.reviewed ? [{ id: "tr-1" }] : [],
      })) as never
    );
  }

  it("counts pending subjective questions, not results", async () => {
    mockCounts(
      [
        { examQuestionId: "eq-obj", questionSnapshot: { type: "mcq" } },
        { examQuestionId: "eq-a", questionSnapshot: { type: "long_answer" } },
        { examQuestionId: "eq-b", questionSnapshot: { type: "long_answer" } },
      ],
      [
        { attemptId: "att-1", examQuestionId: "eq-a", reviewed: true },
        { attemptId: "att-1", examQuestionId: "eq-b", reviewed: false },
      ]
    );

    const counts = await getPendingSubjectiveReviewCounts(["att-1"]);

    expect(counts.get("att-1")).toBe(1);
  });

  it("treats a REJECTED review as complete", async () => {
    mockCounts(
      [{ examQuestionId: "eq-a", questionSnapshot: { type: "long_answer" } }],
      [{ attemptId: "att-1", examQuestionId: "eq-a", reviewed: true }]
    );

    expect((await getPendingSubjectiveReviewCounts(["att-1"])).get("att-1")).toBe(0);
  });

  it("counts a long_answer with no submission as pending", async () => {
    mockCounts([{ examQuestionId: "eq-a", questionSnapshot: { type: "long_answer" } }], []);

    expect((await getPendingSubjectiveReviewCounts(["att-1"])).get("att-1")).toBe(1);
  });

  it("counts a long_answer declared only on the exam snapshot as pending", async () => {
    // Regression: this counter re-checked the attempt snapshot locally, so a
    // question graded subjective via the exam snapshot showed 0 pending reviews
    // in the admin queue while the result stayed permanently non-official.
    mockCounts([{ examQuestionId: "eq-a", questionSnapshot: { marks: 5 } }], []);
    vi.mocked(prisma.examQuestion.findMany).mockResolvedValue([
      { id: "eq-a", questionSnapshot: { type: "long_answer" } },
    ] as never);

    expect((await getPendingSubjectiveReviewCounts(["att-1"])).get("att-1")).toBe(1);
  });

  it("counts an unreviewed submission as pending even when no snapshot says long_answer", async () => {
    // Grading treats any question carrying a SubjectiveSubmission as subjective,
    // so the pending count must include it.
    mockCounts(
      [{ examQuestionId: "eq-a", questionSnapshot: { type: "short_answer" } }],
      [{ attemptId: "att-1", examQuestionId: "eq-a", reviewed: false }]
    );

    expect((await getPendingSubjectiveReviewCounts(["att-1"])).get("att-1")).toBe(1);
  });

  it("returns 0 for an objective-only attempt", async () => {
    mockCounts([{ examQuestionId: "eq-obj", questionSnapshot: { type: "mcq" } }], []);

    expect((await getPendingSubjectiveReviewCounts(["att-1"])).get("att-1")).toBe(0);
  });

  it("does not query when there are no attempt ids", async () => {
    const counts = await getPendingSubjectiveReviewCounts([]);

    expect(counts.size).toBe(0);
    expect(prisma.examAttempt.findMany).not.toHaveBeenCalled();
  });
});
