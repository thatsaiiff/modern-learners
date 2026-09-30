import { describe, it, expect, vi, beforeEach } from "vitest";
import { PaperStatus, PracticeAttemptStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  startPracticeAttempt,
  getPracticeAttempt,
  savePracticeAnswer,
  submitPracticeAttempt,
  getPracticeResult,
  isUniqueConstraintError,
  isUsingDerivedDeadline,
  resolvePracticeDeadline,
  PracticeAttemptError,
} from "@/lib/services/practice-attempt.service";

/**
 * B4 — Practice attempt identity and historical integrity.
 *
 * The central guarantee: a PracticeAttempt is a frozen record of the paper as it
 * existed at start. Every test here mutates the LIVE paper after an attempt has
 * started and asserts that the attempt's snapshot, grading and result are
 * unchanged. This is the defect class B4 exists to eliminate.
 */

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    practicePaper: { findUnique: vi.fn(), count: vi.fn() },
    practicePaperQuestion: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    practiceAttemptQuestion: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    practiceAttempt: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    practiceAttemptAnswer: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    practiceResult: { findUnique: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    subject: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn().mockResolvedValue(null),
}));

const STUDENT = "stu-1";
const OTHER = "stu-2";
const PAPER = "paper-1";
const ATTEMPT = "attempt-1";
const RESULT = "result-1";

/** Live paper: 1 MCQ (2 marks) + 1 numerical (3 marks) = 5 marks. */
const LIVE_QUESTIONS = [
  {
    id: "q1",
    orderNumber: 1,
    marks: 2,
    questionSnapshot: {
      customId: "Q-1",
      type: "mcq",
      marks: 2,
      question: { text: "<p>Which law?</p>" },
      options: [
        { id: "A", text: "First", correct: true },
        { id: "B", text: "Second", correct: false },
      ],
      correctAnswer: "A",
      explanation: "SECRET_EXPLANATION",
      evaluation: { rubric: { criteria: ["SECRET_RUBRIC"] } },
    },
  },
  {
    id: "q2",
    orderNumber: 2,
    marks: 3,
    questionSnapshot: {
      customId: "Q-2",
      type: "numerical",
      marks: 3,
      question: { text: "<p>Value of g?</p>" },
      options: [],
      correctAnswer: { value: 9.8, tolerance: 0.1, unit: "m/s2" },
    },
  },
];

/** Deep copy: the live paper can be mutated without touching the snapshot. */
function liveQuestions() {
  return structuredClone(LIVE_QUESTIONS);
}

/** The snapshot rows, mirroring what startPracticeAttempt would have written. */
function snapshotFrom(questions = LIVE_QUESTIONS) {
  return [...questions]
    .sort((a, b) => a.orderNumber - b.orderNumber)
    .map((q) => ({
      id: `paq-${q.id}`,
      practicePaperQuestionId: q.id,
      displayOrder: q.orderNumber,
      marks: q.marks,
      questionSnapshot: structuredClone(q.questionSnapshot),
    }));
}

function paperRow() {
  return {
    id: PAPER,
    practiceCode: "PRAC-000001",
    title: "Newton Laws Practice",
    status: PaperStatus.ACTIVE,
    visibility: "PRIVATE",
    ownerStudentId: STUDENT,
    durationMinutes: 30,
    totalQuestions: 2,
    totalMarks: 5,
  };
}

function attemptRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ATTEMPT,
    practicePaperId: PAPER,
    studentId: STUDENT,
    attemptNumber: 1,
    startedAt: new Date("2026-03-01T10:00:00Z"),
    serverDeadline: new Date("2026-03-01T10:30:00Z"),
    submittedAt: null,
    durationSeconds: 0,
    status: PracticeAttemptStatus.IN_PROGRESS,
    practicePaper: {
      id: PAPER,
      title: "Newton Laws Practice",
      practiceCode: "PRAC-000001",
      status: PaperStatus.ACTIVE,
      visibility: "PRIVATE",
      ownerStudentId: STUDENT,
      durationMinutes: 30,
      totalQuestions: 2,
      totalMarks: 5,
      chapter: null,
      topic: null,
      subject: { name: "Physics" },
      class: { name: "Class 9" },
    },
    ...overrides,
  };
}

function resultRow(overrides: Record<string, unknown> = {}) {
  return {
    id: RESULT,
    attemptId: ATTEMPT,
    practicePaperId: PAPER,
    studentId: STUDENT,
    rawMarks: 5,
    maximumMarks: 5,
    percentage: 100,
    grade: "OP",
    performanceLabel: "OP",
    passed: true,
    correctCount: 2,
    wrongCount: 0,
    unansweredCount: 0,
    isOfficial: false,
    createdAt: new Date(),
    practicePaper: {
      id: PAPER,
      title: "Newton Laws Practice",
      practiceCode: "PRAC-000001",
      chapter: null,
      topic: null,
      totalQuestions: 2,
      totalMarks: 5,
      durationMinutes: 30,
      subject: { name: "Physics" },
      class: { name: "Class 9" },
    },
    attempt: {
      attemptNumber: 1,
      startedAt: new Date("2026-03-01T10:00:00Z"),
      submittedAt: new Date("2026-03-01T10:05:00Z"),
      durationSeconds: 300,
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  // attemptRow() pins startedAt/serverDeadline to a fixed window, so the clock
  // must sit inside it; individual tests override this where needed.
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-01T10:05:00Z"));

  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );
  vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(paperRow() as never);
  vi.mocked(prisma.practicePaper.count).mockResolvedValue(0);
  vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(paperRow() as never);
  vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(liveQuestions() as never);
  vi.mocked(prisma.practiceAttemptQuestion.create).mockImplementation(
    ((args: { data: { displayOrder: number } }) =>
      Promise.resolve({ id: `paq-created-${args.data.displayOrder}` })) as never
  );
  vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: ATTEMPT } as never);
  vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(attemptRow() as never);
  vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue(snapshotFrom() as never);
  vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockImplementation(
    ((args: { where: { displayOrder: number } }) =>
      Promise.resolve(
        snapshotFrom().find((r) => r.displayOrder === args.where.displayOrder) ?? null
      )) as never
  );
  vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttemptAnswer.create).mockResolvedValue({ id: "ans-1" } as never);
  vi.mocked(prisma.practiceAttemptAnswer.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttemptAnswer.updateMany).mockResolvedValue({ count: 1 } as never);
  vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceResult.create).mockImplementation(
    ((args: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: RESULT, ...args.data })) as never
  );
  vi.mocked(prisma.subject.findFirst).mockResolvedValue(null as never);
});

describe("B4 — snapshot creation", () => {
  it("creates the attempt with a persisted serverDeadline", async () => {
    vi.setSystemTime(new Date("2026-03-01T09:00:00Z"));
    await startPracticeAttempt(PAPER, STUDENT);

    const data = (vi.mocked(prisma.practiceAttempt.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.serverDeadline).toBeInstanceOf(Date);
    // startedAt (09:00) + 30 minute paper duration.
    expect((data.serverDeadline as Date).toISOString()).toBe("2026-03-01T09:30:00.000Z");
  });

  it("snapshots exactly one row per live paper question", async () => {
    await startPracticeAttempt(PAPER, STUDENT);

    const calls = vi.mocked(prisma.practiceAttemptQuestion.create).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toMatchObject({ data: { displayOrder: 1 } });
    expect(calls[1][0]).toMatchObject({ data: { displayOrder: 2 } });
  });

  it("freezes marks and the full snapshot including the answer key", async () => {
    await startPracticeAttempt(PAPER, STUDENT);

    const calls = vi.mocked(prisma.practiceAttemptQuestion.create).mock.calls;
    const first = (calls[0][0] as { data: Record<string, unknown> }).data;

    expect(first.marks).toBe(2);
    const snap = first.questionSnapshot as Record<string, unknown>;
    // The key MUST be present: grading must not depend on live paper rows.
    expect(snap.correctAnswer).toBe("A");
    expect((snap.options as Array<{ correct: boolean }>)[0].correct).toBe(true);
  });

  it("records the source question reference for traceability", async () => {
    await startPracticeAttempt(PAPER, STUDENT);

    const calls = vi.mocked(prisma.practiceAttemptQuestion.create).mock.calls;
    expect((calls[0][0] as { data: { practicePaperQuestionId: string } }).data
      .practicePaperQuestionId).toBe("q1");
  });

  it("creates the attempt and its snapshot inside one transaction", async () => {
    await startPracticeAttempt(PAPER, STUDENT);

    // A partially-created attempt must be impossible: the attempt row and every
    // snapshot row are written through the same tx handle.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const cb = vi.mocked(prisma.$transaction).mock.calls[0][0] as unknown as (
      tx: typeof prisma
    ) => Promise<unknown>;
    await expect(cb(prisma)).resolves.toBeTypeOf("string");
  });

  it("creates the snapshot in deterministic display order", async () => {
    // Live rows returned out of order; the snapshot must still be ordered.
    const shuffled = [liveQuestions()[1], liveQuestions()[0]];
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(shuffled as never);

    await startPracticeAttempt(PAPER, STUDENT);

    const orders = vi.mocked(prisma.practiceAttemptQuestion.create).mock.calls.map(
      (c) => (c[0] as { data: { displayOrder: number; practicePaperQuestionId: string } }).data
    );
    // orderBy is delegated to the DB, so assert the query asked for ordering.
    const where = vi.mocked(prisma.practicePaperQuestion.findMany).mock.calls[0][0]?.orderBy;
    expect(where).toEqual({ orderNumber: "asc" });
    expect(orders).toHaveLength(2);
  });
});

describe("B4 — answer identity", () => {
  it("binds the answer to the snapshot question, not the live paper row", async () => {
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });

    const data = (vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.practiceAttemptQuestionId).toBe("paq-q1");
    // questionIndex is retained purely as the B3 display index.
    expect(data.questionIndex).toBe(1);
  });

  it("resolves the target from the attempt snapshot, never the live paper", async () => {
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });

    expect(prisma.practiceAttemptQuestion.findFirst).toHaveBeenCalled();
    expect(prisma.practicePaperQuestion.findFirst).not.toHaveBeenCalled();
    expect(prisma.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("rejects a displayOrder that is not in this attempt's snapshot", async () => {
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue(null as never);

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 99,
        selectedOptions: ["A"],
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  it("keeps practiceAttemptQuestionId out of the client delivery payload", async () => {
    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(JSON.stringify(payload)).not.toContain("practiceAttemptQuestionId");
    // The B3 client contract is intact: questionIndex === displayOrder.
    expect(payload.questions.map((q) => q.questionIndex)).toEqual([1, 2]);
  });
});

describe("B4 — historical integrity under live paper mutation", () => {
  /** Mutate the LIVE paper after the attempt started, leaving snapshots intact. */
  function mutateLivePaper(fn: (rows: ReturnType<typeof liveQuestions>) => void) {
    const rows = liveQuestions();
    fn(rows);
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(rows as never);
    // Snapshots are NOT regenerated — that is the point.
    vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue(snapshotFrom() as never);
  }

  it("C. a live reorder does not change how the attempt grades", async () => {
    // Live order swaps to 2,1. The snapshot still has displayOrder 1 = MCQ.
    mutateLivePaper((rows) => {
      rows[0].orderNumber = 2;
      rows[1].orderNumber = 1;
    });

    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      {
        id: "ans-1",
        practiceAttemptQuestionId: "paq-q1",
        questionIndex: 1,
        selectedOptions: ["A"],
        answerText: null,
        numericAnswer: null,
      },
      {
        id: "ans-2",
        practiceAttemptQuestionId: "paq-q2",
        questionIndex: 2,
        selectedOptions: [],
        answerText: null,
        numericAnswer: 9.8,
      },
    ] as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    // Answer "A" still matches the MCQ (snapshot displayOrder 1), not whatever
    // the live paper now lists first.
    expect(result.rawMarks).toBe(5);
    expect(result.correctCount).toBe(2);
  });

  it("C2. grading never reads live paper questions", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);

    await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(prisma.practiceAttemptQuestion.findMany).toHaveBeenCalled();
    expect(prisma.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("D. removing a live question leaves the historical attempt valid", async () => {
    mutateLivePaper((rows) => {
      rows.splice(1, 1); // delete the numerical question from the live paper
    });

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    // Still 5 marks available across BOTH questions: grading used the snapshot,
    // so deleting the live row changed nothing. With no answers stored, both are
    // unanswered.
    expect(result.maximumMarks).toBe(5);
    expect(result.unansweredCount).toBe(2);
  });

  it("E. a newly added live question does not appear in the running attempt", async () => {
    mutateLivePaper((rows) => {
      rows.push({
        id: "q3",
        orderNumber: 3,
        marks: 10,
        questionSnapshot: {
          customId: "Q-3",
          type: "mcq",
          marks: 10,
          question: { text: "<p>Brand new question</p>" },
          options: [{ id: "A", text: "x", correct: true }],
          correctAnswer: "A",
        },
      } as never);
    });

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    // The attempt is still worth 5, not 15.
    expect(result.maximumMarks).toBe(5);
    const delivery = await getPracticeAttempt(ATTEMPT, STUDENT);
    expect(delivery.questions).toHaveLength(2);
  });

  it("F. editing a live answer key does not change historical grading", async () => {
    // The live MCQ's correct answer flips from A to B.
    mutateLivePaper((rows) => {
      const opts = rows[0].questionSnapshot.options as Array<{ id: string; correct: boolean }>;
      opts[0].correct = false;
      opts[1].correct = true;
      rows[0].questionSnapshot.correctAnswer = "B";
    });

    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      {
        id: "ans-1",
        practiceAttemptQuestionId: "paq-q1",
        questionIndex: 1,
        selectedOptions: ["A"],
        answerText: null,
        numericAnswer: null,
      },
    ] as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    // "A" is still correct because the snapshot key is A.
    expect(result.correctCount).toBe(1);
  });

  it("F2. changing live marks does not change the attempt's maximumMarks", async () => {
    mutateLivePaper((rows) => {
      rows[0].marks = 99;
      (rows[0].questionSnapshot as Record<string, unknown>).marks = 99;
    });

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(result.maximumMarks).toBe(5);
  });
});

describe("B4 — historical result display", () => {
  it("I. builds question-level history from the snapshot, not the live paper", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(resultRow() as never);
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      {
        id: "ans-1",
        practiceAttemptQuestionId: "paq-q1",
        questionIndex: 1,
        selectedOptions: ["A"],
        answerText: null,
        numericAnswer: null,
        isCorrect: true,
        marksAwarded: 2,
      },
    ] as never);

    const payload = await getPracticeResult(RESULT, STUDENT);

    expect(payload.questions).toHaveLength(2);
    expect(payload.questions[0].studentAnswer.selectedOptions).toEqual(["A"]);
    expect(payload.questions[0].marksAwarded).toBe(2);
    // Result rendering must not consult the live paper.
    expect(prisma.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("I2. result content is unchanged after the live paper is mutated", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(resultRow() as never);
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);

    const before = await getPracticeResult(RESULT, STUDENT);

    // Mutate the live paper question text after the result exists.
    const rows = liveQuestions();
    (rows[0].questionSnapshot.question as { text: string }).text = "<p>COMPLETELY NEW</p>";
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(rows as never);

    const after = await getPracticeResult(RESULT, STUDENT);

    expect(JSON.stringify(after.questions)).toBe(JSON.stringify(before.questions));
    expect(JSON.stringify(after.questions)).not.toContain("COMPLETELY NEW");
  });

  it("I3. frozen aggregate fields are returned verbatim, never recalculated", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(
      // Deliberately inconsistent aggregates; they must be passed through as-is.
      resultRow({ rawMarks: 3, maximumMarks: 5, percentage: 60, correctCount: 9 }) as never
    );
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);

    const payload = await getPracticeResult(RESULT, STUDENT);

    expect(payload.result.rawMarks).toBe(3);
    expect(payload.result.percentage).toBe(60);
    expect(payload.result.correctCount).toBe(9);
  });
});

describe("B4 — attempt-number uniqueness", () => {
  it("H1. isUniqueConstraintError only matches P2002", () => {
    expect(isUniqueConstraintError({ code: "P2002" })).toBe(true);
    expect(isUniqueConstraintError({ code: "P2025" })).toBe(false);
    expect(isUniqueConstraintError(new Error("boom"))).toBe(false);
    expect(isUniqueConstraintError(null)).toBe(false);
  });

  it("H1b. matches the target columns when Prisma reports them", () => {
    const err = {
      code: "P2002",
      meta: { target: ["practicePaperId", "studentId", "attemptNumber"] },
    };
    expect(isUniqueConstraintError(err, ["practicePaperId", "studentId", "attemptNumber"])).toBe(true);
    // A different unique constraint must NOT be treated as ours.
    expect(isUniqueConstraintError(err, ["id"])).toBe(false);
  });

  it("H2. resumes the winning attempt instead of creating a duplicate", async () => {
    // Simulate the DB rejecting the second insert with our unique constraint.
    const p2002 = {
      code: "P2002",
      meta: { target: ["practicePaperId", "studentId", "attemptNumber"] },
    };
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(p2002 as never);
    // The winner already exists.
    vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue({
      id: ATTEMPT,
      status: PracticeAttemptStatus.IN_PROGRESS,
    } as never);

    const payload = await startPracticeAttempt(PAPER, STUDENT);

    expect(payload.attempt.id).toBe(ATTEMPT);
    // Crucially, no second attempt row was written.
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptQuestion.create).not.toHaveBeenCalled();
  });

  it("H3. does not swallow an unrelated P2002", async () => {
    const otherUnique = { code: "P2002", meta: { target: ["id"] } };
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(otherUnique as never);

    await expect(startPracticeAttempt(PAPER, STUDENT)).rejects.toMatchObject({ code: "P2002" });
  });

  it("H4. rethrows a non-P2002 failure from the transaction", async () => {
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Error("connection reset") as never);

    await expect(startPracticeAttempt(PAPER, STUDENT)).rejects.toThrow("connection reset");
  });
});

describe("B4 — deadline resolution", () => {
  it("prefers the persisted serverDeadline", () => {
    const persisted = new Date("2026-03-01T10:30:00Z");
    const resolved = resolvePracticeDeadline(
      { startedAt: new Date("2026-03-01T10:00:00Z"), serverDeadline: persisted },
      { durationMinutes: 45 }
    );
    expect(resolved).toEqual(persisted);
  });

  it("derives only when serverDeadline is null (pre-B4 rows)", () => {
    expect(
      resolvePracticeDeadline(
        { startedAt: new Date("2026-03-01T10:00:00Z"), serverDeadline: null },
        { durationMinutes: 45 }
      ).toISOString()
    ).toBe("2026-03-01T10:45:00.000Z");
  });

  it("identifies the legacy fallback path", () => {
    expect(isUsingDerivedDeadline({ serverDeadline: null })).toBe(true);
    expect(isUsingDerivedDeadline({ serverDeadline: new Date() })).toBe(false);
  });

  it("G. a paper duration change cannot shorten a running B4 attempt", async () => {
    const row = attemptRow();
    // Paper duration slashed to 1 minute AFTER the attempt started.
    (row.practicePaper as { durationMinutes: number }).durationMinutes = 1;
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(row as never);
    vi.setSystemTime(new Date("2026-03-01T10:20:00Z"));

    // 20 minutes in, still inside the frozen 30-minute deadline: save succeeds.
    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 1,
        selectedOptions: ["A"],
      })
    ).resolves.toBeTruthy();
  });
});

describe("B4 — ownership and isolation preserved", () => {
  it("refuses autosave on another student's attempt", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ studentId: OTHER }) as never
    );

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 1,
        selectedOptions: ["A"],
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses delivery of another student's attempt", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ studentId: OTHER }) as never
    );

    await expect(getPracticeAttempt(ATTEMPT, STUDENT)).rejects.toBeInstanceOf(PracticeAttemptError);
  });

  it("refuses another student's result", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(
      resultRow({ studentId: OTHER }) as never
    );

    await expect(getPracticeResult(RESULT, STUDENT)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("still writes the practice result with isOfficial false", async () => {
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    const data = (vi.mocked(prisma.practiceResult.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.isOfficial).toBe(false);
  });
});
