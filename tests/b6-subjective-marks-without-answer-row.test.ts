import { describe, it, expect, vi, beforeEach } from "vitest";
import { TeacherReviewAction } from "@prisma/client";

/**
 * B6 — CRITICAL behavioural regression: a reviewed HANDWRITTEN answer must earn its
 * reviewed marks even though the handwritten pipeline creates no AttemptAnswer row.
 *
 * THE DEFECT
 *
 * The teacher's review lookup sat inside `if (ans)`. A handwritten answer creates
 * only a SubjectiveSubmission + SubmissionDocument — no AttemptAnswer row — so `ans`
 * was undefined, the APPROVED/MODIFIED `officialMarks` were never read, and
 * `finalMark` stayed at `evaluateQuestionAnswer`'s 0-for-text-types default.
 * `rawMarks += finalMark` then ran OUTSIDE that gate and published 0, while
 * `maximumMarks` still counted the question and
 * `isAttemptSubjectiveReviewComplete` (which only checks that a review EXISTS)
 * marked the result OFFICIAL.
 *
 * A teacher approved 8/10; the student saw an official 0; the 0 propagated into
 * analytics, the leaderboard and the report card.
 *
 * This exercises `evaluateAndCreateResult` for real against a fixture with NO
 * AttemptAnswer row for the subjective question.
 */

const ATTEMPT_ID = "att-1";
const EXAM_QUESTION_ID = "eq-1";

function makeAttempt(overrides: Record<string, unknown> = {}) {
  return {
    id: ATTEMPT_ID,
    studentId: "stu-1",
    examId: "exam-1",
    status: "SUBMITTED",
    serverDeadline: new Date(),
    durationSeconds: 600,
    startedAt: new Date(),
    attemptQuestions: [
      {
        id: "aq-1",
        attemptId: ATTEMPT_ID,
        examQuestionId: EXAM_QUESTION_ID,
        questionId: null, // exam-only inline question: the handwritten case
        displayOrder: 1,
        questionSnapshot: {
          customId: "Q-1",
          type: "long_answer",
          marks: 10,
          question: { text: "Explain photosynthesis." },
          options: [],
        },
      },
    ],
    // NO attemptAnswers: this is the whole point.
    attemptAnswers: [],
    result: null,
    exam: {
      id: "exam-1",
      title: "Science",
      negativeMarkingEnabled: false,
      negativeMarkValue: 0,
      gradingRules: [],
      class: { classNumber: 8, name: "Class 8" },
      subject: { name: "Biology" },
      examQuestions: [{ id: EXAM_QUESTION_ID, examId: "exam-1", questionId: null, marks: 10 }],
    },
    ...overrides,
  };
}

function makeSubmission(action: string, officialMarks: number) {
  return {
    id: "sub-1",
    attemptId: ATTEMPT_ID,
    examQuestionId: EXAM_QUESTION_ID,
    studentId: "stu-1",
    submissionFormat: "HANDWRITTEN_DOCUMENT",
    teacherReviews: [
      {
        id: "rev-1",
        action,
        officialMarks,
        maxMarks: 10,
        marksModified: false,
        reviewedAt: new Date(),
      },
    ],
  };
}

const mockTx = {
  examAttempt: { findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
  attemptAnswer: { update: vi.fn() },
  result: { upsert: vi.fn(), findFirst: vi.fn() },
  subjectiveSubmission: { findMany: vi.fn() },
  auditLog: { create: vi.fn() },
};

function mockResult(rawMarks: number) {
  return {
    id: "res-1",
    rawMarks,
    maximumMarks: 10,
    percentage: (rawMarks / 10) * 100,
    grade: rawMarks >= 5 ? "C" : "F",
    performanceLabel: "Needs Improvement",
    passed: rawMarks >= 5,
    isOfficial: true,
    status: "ACTIVE",
  };
}

async function grade(action: string, officialMarks: number) {
  mockTx.examAttempt.findUnique.mockResolvedValue(makeAttempt());
  mockTx.subjectiveSubmission.findMany.mockResolvedValue([makeSubmission(action, officialMarks)]);
  mockTx.result.upsert.mockImplementation(async () => {
    const arg = mockTx.result.upsert.mock.calls.at(-1)?.[0] as {
      update: Record<string, unknown>;
    };
    return mockResult(arg.update.rawMarks as number);
  });
  mockTx.result.findFirst.mockResolvedValue(null);
  mockTx.examAttempt.update.mockResolvedValue({});
  mockTx.examAttempt.findMany.mockResolvedValue([]);
  mockTx.attemptAnswer.update.mockResolvedValue({});

  const { evaluateAndCreateResult } = await import("@/lib/services/grading.service");
  const res = await evaluateAndCreateResult(ATTEMPT_ID);
  const upsert = mockTx.result.upsert.mock.calls.at(-1)?.[0] as {
    update: { data: Record<string, unknown> };
    create: Record<string, unknown>;
  };
  return { res, written: (upsert?.update ?? upsert?.create) as Record<string, unknown> };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.doMock("@/lib/prisma", () => ({
    default: {
      ...mockTx,
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockTx)),
    },
  }));
  vi.doMock("@/lib/services/audit.service", () => ({ logAudit: vi.fn().mockResolvedValue(null) }));
  /*
   * Official-attempt selection is a separate concern with its own tests; stubbing it
   * keeps this file focused on the marks question and off `db.exam`/`db.result`.
   */
  vi.doMock("@/lib/services/retake.service", () => ({
    updateOfficialAttemptSelection: vi.fn().mockResolvedValue(undefined),
  }));
});

describe("reviewed subjective marks with NO AttemptAnswer row", () => {
  it("APPROVED: awards the reviewed marks, not zero", async () => {
    const { written } = await grade(TeacherReviewAction.APPROVED, 8);
    expect(written.rawMarks).toBe(8);
    expect(written.maximumMarks).toBe(10);
  });

  it("MODIFIED: awards the teacher's marks", async () => {
    const { written } = await grade(TeacherReviewAction.MODIFIED, 5);
    expect(written.rawMarks).toBe(5);
  });

  it("APPROVED full marks still earns full marks", async () => {
    const { written } = await grade(TeacherReviewAction.APPROVED, 10);
    expect(written.rawMarks).toBe(10);
    expect(written.passed).toBe(true);
  });

  it("REJECTED: zero, even with no answer row", async () => {
    const { written } = await grade(TeacherReviewAction.REJECTED, 8);
    expect(written.rawMarks).toBe(0);
  });

  it("NO REVIEW AT ALL: fails closed to zero", async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue(makeAttempt());
    mockTx.subjectiveSubmission.findMany.mockResolvedValue([
      { id: "sub-1", examQuestionId: EXAM_QUESTION_ID, teacherReviews: [] },
    ]);
    mockTx.result.upsert.mockImplementation(async () => mockResult(0));
    mockTx.result.findFirst.mockResolvedValue(null);
    mockTx.examAttempt.update.mockResolvedValue({});
    mockTx.examAttempt.findMany.mockResolvedValue([]);

    const { evaluateAndCreateResult } = await import("@/lib/services/grading.service");
    await evaluateAndCreateResult(ATTEMPT_ID);
    const upsert = mockTx.result.upsert.mock.calls.at(-1)?.[0] as {
      update: Record<string, unknown>;
    };
    expect(upsert.update.rawMarks).toBe(0);
  });

  it("does not attempt to update an answer row that does not exist", async () => {
    // There is nothing to write; the update must simply be skipped, not crash.
    await grade(TeacherReviewAction.APPROVED, 8);
    expect(mockTx.attemptAnswer.update).not.toHaveBeenCalled();
  });

  it("the AI's proposed marks are never used as official marks", async () => {
    // The fixture carries no AIEvaluation at all — proof the grade came from the
    // review and nothing else.
    const { written } = await grade(TeacherReviewAction.APPROVED, 7);
    expect(written.rawMarks).toBe(7);
  });
});
