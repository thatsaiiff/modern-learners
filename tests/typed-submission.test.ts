import { describe, it, expect, vi, beforeEach } from "vitest";
import { SubmissionFormat } from "@prisma/client";

/**
 * Typed subjective answers — the create path, and the invariants around it.
 *
 * The central academic-integrity claim under test:
 *
 *   a student's typed answer can never become official marks without a human
 *   review, and the record that proves it is created BEFORE grading runs.
 */

// `vi.hoisted` because vi.mock is hoisted above every top-level declaration: a
// plain const would be in the temporal dead zone when the factory runs.
const mockTx = vi.hoisted(() => ({
  examAttempt: { findUnique: vi.fn() },
  attemptAnswer: { findMany: vi.fn() },
  subjectiveSubmission: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
    create: vi.fn(),
  },
  evaluationJob: { findFirst: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    ...mockTx,
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  },
}));

import {
  upsertTypedSubmission,
  materialiseTypedSubmissions,
  isTypedSubjectiveType,
} from "@/lib/services/typed-submission.service";

function subjectiveAttempt(overrides: { examQuestionId?: string; type?: string; questionId?: string | null } = {}) {
  return {
    id: "att-1",
    attemptQuestions: [
      {
        id: "aq-1",
        examQuestionId: overrides.examQuestionId ?? "eq-sub",
        questionId: overrides.questionId ?? null,
        questionSnapshot: { type: overrides.type ?? "long_answer", marks: 5 },
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTx.subjectiveSubmission.findUnique.mockResolvedValue(null);
  mockTx.subjectiveSubmission.upsert.mockResolvedValue({ id: "sub-1" });
  mockTx.attemptAnswer.findMany.mockResolvedValue([]);
});

describe("typed submission — which types get one", () => {
  it("treats long_answer and short_answer as subjective", () => {
    expect(isTypedSubjectiveType("long_answer")).toBe(true);
    expect(isTypedSubjectiveType("short_answer")).toBe(true);
  });

  it("does not treat any deterministic or unsupported type as subjective", () => {
    for (const type of ["mcq", "true_false", "multiple_correct", "numerical", "fill_in_blank", "image_based"]) {
      expect(isTypedSubjectiveType(type), type).toBe(false);
    }
    for (const type of [null, undefined, 42, {}]) {
      expect(isTypedSubjectiveType(type)).toBe(false);
    }
  });
});

describe("materialiseTypedSubmissions — creation", () => {
  it("creates a TYPED_TEXT submission from the student's typed answer", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    mockTx.attemptAnswer.findMany.mockResolvedValue([
      { questionId: "eq-sub", answerText: "Photosynthesis converts light into chemical energy." },
    ]);

    const result = await materialiseTypedSubmissions(mockTx as never, {
      attemptId: "att-1",
      studentId: "stu-1",
    });

    expect(result.submissionIds).toEqual([{ examQuestionId: "eq-sub", submissionId: "sub-1" }]);

    const args = mockTx.subjectiveSubmission.upsert.mock.calls[0][0];
    expect(args.create).toMatchObject({
      attemptId: "att-1",
      examQuestionId: "eq-sub",
      submissionFormat: SubmissionFormat.TYPED_TEXT,
    });
    expect(args.create.typedContent).toBe("Photosynthesis converts light into chemical energy.");
  });

  it("records a word count, matching the handwritten pipeline", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "one two three four" }]);

    await materialiseTypedSubmissions(mockTx as never, { attemptId: "att-1", studentId: "stu-1" });
    expect(mockTx.subjectiveSubmission.upsert.mock.calls[0][0].create.wordCount).toBe(4);
  });

  it("trims the answer so a whitespace-only submission counts as empty", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "   \n  " }]);

    const result = await materialiseTypedSubmissions(mockTx as never, {
      attemptId: "att-1",
      studentId: "stu-1",
    });

    expect(result.submissionIds).toEqual([]);
    expect(result.skipped).toEqual([{ examQuestionId: "eq-sub", reason: "NO_ANSWER" }]);
    expect(mockTx.subjectiveSubmission.upsert).not.toHaveBeenCalled();
  });

  it("skips a subjective question the student never answered", async () => {
    // An empty submission is still a subjective submission and would still block
    // officiality. Creating one for a legitimately skipped question would leave
    // the result permanently pending with nothing to review.
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    const result = await materialiseTypedSubmissions(mockTx as never, {
      attemptId: "att-1",
      studentId: "stu-1",
    });
    expect(result.submissionIds).toEqual([]);
    expect(result.skipped[0].reason).toBe("NO_ANSWER");
  });

  it("never creates a submission for a deterministic type", async () => {
    for (const type of ["mcq", "true_false", "multiple_correct", "numerical", "fill_in_blank"]) {
      vi.clearAllMocks();
      mockTx.subjectiveSubmission.findUnique.mockResolvedValue(null);
      mockTx.subjectiveSubmission.upsert.mockResolvedValue({ id: "sub-1" });
      mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt({ type }));
      mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "anything" }]);

      await materialiseTypedSubmissions(mockTx as never, { attemptId: "att-1", studentId: "stu-1" });
      expect(mockTx.subjectiveSubmission.upsert, type).not.toHaveBeenCalled();
    }
  });
});

describe("typed submission — question type is server-authoritative", () => {
  /**
   * The client must not be able to turn a graded objective question into an
   * unreviewed subjective one, or an unreviewed subjective answer into a graded
   * objective one. Type comes only from the frozen attempt snapshot.
   */
  it("ignores any type the client might claim, reading only the snapshot", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(
      // Snapshot says mcq. No client input is even read by this code path.
      subjectiveAttempt({ type: "mcq" })
    );
    mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "text" }]);

    await materialiseTypedSubmissions(mockTx as never, { attemptId: "att-1", studentId: "stu-1" });
    expect(mockTx.subjectiveSubmission.upsert).not.toHaveBeenCalled();
  });

  it("handles a fill_in_blank answer as an objective answer, not a submission", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt({ type: "fill_in_blank" }));
    mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "Delhi" }]);

    const result = await materialiseTypedSubmissions(mockTx as never, {
      attemptId: "att-1",
      studentId: "stu-1",
    });
    expect(result.submissionIds).toEqual([]);
    expect(mockTx.subjectiveSubmission.upsert).not.toHaveBeenCalled();
  });
});

describe("typed submission — idempotency and provenance safety", () => {
  it("updates rather than duplicating on re-submission", async () => {
    mockTx.subjectiveSubmission.findUnique.mockResolvedValue({
      id: "sub-existing",
      submissionFormat: SubmissionFormat.TYPED_TEXT,
    });
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "second draft" }]);

    await materialiseTypedSubmissions(mockTx as never, { attemptId: "att-1", studentId: "stu-1" });

    const args = mockTx.subjectiveSubmission.upsert.mock.calls[0][0];
    expect(args.update.typedContent).toBe("second draft");
    // Never a second row for the same question.
    expect(args.create).not.toBeUndefined();
    expect(mockTx.subjectiveSubmission.upsert).toHaveBeenCalledTimes(1);
  });

  it("REFUSES to overwrite an existing handwritten submission", async () => {
    // The student's uploaded pages and their extraction are immutable audit
    // records. Replacing them with typed text would strand that provenance.
    mockTx.subjectiveSubmission.findUnique.mockResolvedValue({
      id: "sub-hw",
      submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    });

    await expect(
      upsertTypedSubmission(mockTx as never, {
        attemptId: "att-1",
        examQuestionId: "eq-sub",
        typedContent: "typed instead",
        actorId: "stu-1",
      })
    ).rejects.toThrow(/handwritten/i);

    expect(mockTx.subjectiveSubmission.upsert).not.toHaveBeenCalled();
  });

  it("never writes the student's answer text into the audit log", async () => {
    // The audit log is readable by admins and is not the review surface entitled
    // to a student's own words. It records that a submission changed, never what
    // it says.
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    mockTx.attemptAnswer.findMany.mockResolvedValue([
      { questionId: "eq-sub", answerText: "a very distinctive student answer" },
    ]);

    await materialiseTypedSubmissions(mockTx as never, { attemptId: "att-1", studentId: "stu-1" });

    const audit = mockTx.auditLog.create.mock.calls[0][0].data;
    expect(JSON.stringify(audit)).not.toContain("a very distinctive student answer");
    expect(audit.newValue).toMatchObject({ examQuestionId: "eq-sub", wordCount: 5 });
  });

  it("creates no EvaluationJob — job creation belongs to the worker", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(subjectiveAttempt());
    mockTx.attemptAnswer.findMany.mockResolvedValue([{ questionId: "eq-sub", answerText: "text" }]);

    await materialiseTypedSubmissions(mockTx as never, { attemptId: "att-1", studentId: "stu-1" });
    expect(mockTx.evaluationJob.create).not.toHaveBeenCalled();
  });
});

describe("typed submission — official-result gate integration", () => {
  /**
   * The ordering guarantee. `materialiseTypedSubmissions` must be callable
   * before `evaluateAndCreateResult`, and the gate must then see a subjective
   * submission with no review and refuse officiality.
   */
  it("a typed submission with no review leaves the result non-official", async () => {
    const { isAttemptSubjectiveReviewComplete } = await import(
      "@/lib/services/result-eligibility.service"
    );

    const input = {
      attemptQuestions: [
        { examQuestionId: "eq-sub", questionSnapshot: { type: "long_answer" } },
        { examQuestionId: "eq-mcq", questionSnapshot: { type: "mcq" } },
      ],
      examQuestions: [
        { id: "eq-sub", questionSnapshot: { type: "long_answer" } },
        { id: "eq-mcq", questionSnapshot: { type: "mcq" } },
      ],
      // Present but UNREVIEWED — exactly what submit creates.
      subjectiveSubmissions: [{ examQuestionId: "eq-sub", teacherReviews: [] }],
    };

    expect(isAttemptSubjectiveReviewComplete(input)).toBe(false);
  });

  it("the same submission becomes complete only once reviewed", async () => {
    const { isAttemptSubjectiveReviewComplete } = await import(
      "@/lib/services/result-eligibility.service"
    );

    const base = {
      attemptQuestions: [{ examQuestionId: "eq-sub", questionSnapshot: { type: "long_answer" } }],
      examQuestions: [{ id: "eq-sub", questionSnapshot: { type: "long_answer" } }],
    };

    expect(
      isAttemptSubjectiveReviewComplete({
        ...base,
        subjectiveSubmissions: [{ examQuestionId: "eq-sub", teacherReviews: [{ id: "tr-1" }] }],
      })
    ).toBe(true);
  });

  it("a typed SHORT_ANSWER now also requires review", async () => {
    // Before this change a short answer fell through the gate entirely and could
    // be published as an official zero with no evaluation and no review.
    const { isAttemptSubjectiveReviewComplete } = await import(
      "@/lib/services/result-eligibility.service"
    );

    const base = {
      attemptQuestions: [{ examQuestionId: "eq-short", questionSnapshot: { type: "short_answer" } }],
      examQuestions: [{ id: "eq-short", questionSnapshot: { type: "short_answer" } }],
    };

    expect(
      isAttemptSubjectiveReviewComplete({
        ...base,
        subjectiveSubmissions: [{ examQuestionId: "eq-short", teacherReviews: [] }],
      })
    ).toBe(false);
  });

  it("an objective-only attempt is still complete and publishable", async () => {
    const { isAttemptSubjectiveReviewComplete } = await import(
      "@/lib/services/result-eligibility.service"
    );

    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [
          { examQuestionId: "eq-mcq", questionSnapshot: { type: "mcq" } },
          { examQuestionId: "eq-fib", questionSnapshot: { type: "fill_in_blank" } },
        ],
        examQuestions: [
          { id: "eq-mcq", questionSnapshot: { type: "mcq" } },
          { id: "eq-fib", questionSnapshot: { type: "fill_in_blank" } },
        ],
        subjectiveSubmissions: [],
      })
    ).toBe(true);
  });

  it("captures short_answer typed text keyed by customId or AttemptQuestion id when questionId is null", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue({
      id: "att-custom-1",
      attemptQuestions: [
        {
          id: "aq-inline-1",
          examQuestionId: "eq-bio-14",
          questionId: null,
          questionSnapshot: { type: "short_answer", customId: "BIO8-END-014", marks: 1 },
        },
        {
          id: "aq-inline-2",
          examQuestionId: "eq-bio-22",
          questionId: null,
          questionSnapshot: { type: "short_answer", customId: "BIO8-END-022", marks: 1 },
        },
      ],
    });
    mockTx.attemptAnswer.findMany.mockResolvedValue([
      { questionId: "BIO8-END-014", answerText: "Growth hormone" },
      { questionId: "aq-inline-2", answerText: "Q is the target cell" },
    ]);

    const result = await materialiseTypedSubmissions(mockTx as never, {
      attemptId: "att-custom-1",
      studentId: "stu-1",
    });

    expect(result.submissionIds).toHaveLength(2);
    expect(result.skipped).toHaveLength(0);
    expect(mockTx.subjectiveSubmission.upsert).toHaveBeenCalledTimes(2);
    expect(mockTx.subjectiveSubmission.upsert.mock.calls[0][0].create.typedContent).toBe(
      "Growth hormone"
    );
    expect(mockTx.subjectiveSubmission.upsert.mock.calls[1][0].create.typedContent).toBe(
      "Q is the target cell"
    );
  });
});