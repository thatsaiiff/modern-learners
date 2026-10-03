import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PracticeAttemptStatus, PaperStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  startPracticeAttempt,
  getPracticeAttempt,
  savePracticeAnswer,
  submitPracticeAttempt,
  getPracticeResult,
  derivePracticeDeadline,
  remainingPracticeMs,
  PracticeAttemptError,
} from "@/lib/services/practice-attempt.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    practicePaper: { findUnique: vi.fn(), count: vi.fn() },
    practicePaperQuestion: { findMany: vi.fn(), findFirst: vi.fn() },
    // B4: immutable per-attempt snapshot. Delivery, autosave, grading and result
    // rendering all read this instead of live paper questions.
    practiceAttemptQuestion: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    practiceAttempt: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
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
    // Official delegates, asserted untouched in the isolation suite.
    result: { create: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    examAttempt: { create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    examAssignment: { create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn().mockResolvedValue(null),
}));

const STUDENT = "stu-1";
const OTHER = "stu-2";
const PAPER = "paper-1";
const ATTEMPT = "attempt-1";

/** 2-question paper: 1 MCQ (2 marks) + 1 numerical (3 marks) = 5 marks. */
const QUESTION_ROWS = [
  {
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

/**
 * B4: the immutable per-attempt snapshot rows, as produced by
 * startPracticeAttempt from QUESTION_ROWS. Ids are what answers bind to.
 */
const SNAPSHOT_ROWS = [
  { id: "paq-1", displayOrder: 1, marks: 2, questionSnapshot: QUESTION_ROWS[0].questionSnapshot },
  { id: "paq-2", displayOrder: 2, marks: 3, questionSnapshot: QUESTION_ROWS[1].questionSnapshot },
];

function attemptRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ATTEMPT,
    practicePaperId: PAPER,
    studentId: STUDENT,
    attemptNumber: 1,
    startedAt: new Date(),
    // B4: persisted, authoritative deadline. Default 30-minute paper.
    serverDeadline: new Date(new Date().getTime() + 30 * 60_000),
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
      chapter: "Forces",
      topic: null,
      subject: { name: "Physics" },
      class: { name: "Class 9" },
    },
    ...overrides,
  };
}

beforeEach(() => {
  // resetAllMocks (not clearAllMocks) so leftover mockResolvedValueOnce queues
  // cannot leak between tests and silently change behaviour.
  vi.resetAllMocks();
  vi.useRealTimers();

  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );
  vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({
    id: PAPER,
    practiceCode: "PRAC-000001",
    title: "Newton Laws Practice",
    status: PaperStatus.ACTIVE,
    visibility: "PRIVATE",
    ownerStudentId: STUDENT,
    durationMinutes: 30,
    totalQuestions: 2,
    totalMarks: 5,
  } as never);
  vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: ATTEMPT } as never);
  vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(attemptRow() as never);
  vi.mocked(prisma.practiceAttempt.update).mockResolvedValue({} as never);
  // B4: live paper questions are read only when snapshotting at attempt start.
  vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(QUESTION_ROWS as never);
  vi.mocked(prisma.practicePaperQuestion.findFirst).mockImplementation(
    ((args: { where: { orderNumber: number } }) =>
      Promise.resolve(
        QUESTION_ROWS.find((r) => r.orderNumber === args.where.orderNumber) ?? null
      )) as never
  );
  vi.mocked(prisma.practiceAttemptQuestion.create).mockResolvedValue({ id: "paq-1" } as never);
  vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue(SNAPSHOT_ROWS as never);
  // Honour displayOrder so a lookup for question 2 returns the numerical row.
  vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockImplementation(
    ((args: { where: { displayOrder: number } }) =>
      Promise.resolve(
        SNAPSHOT_ROWS.find((r) => r.displayOrder === args.where.displayOrder) ?? null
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
      Promise.resolve({ id: "result-1", ...args.data })) as never
  );
});

describe("B3 — server-authoritative deadline", () => {
  it("derives the deadline from startedAt + durationMinutes", () => {
    const started = new Date("2026-03-01T10:00:00Z");
    const deadline = derivePracticeDeadline(started, 45);

    expect(deadline.toISOString()).toBe("2026-03-01T10:45:00.000Z");
  });

  it("is a pure function of persisted values", () => {
    const started = new Date("2026-03-01T10:00:00Z");
    expect(derivePracticeDeadline(started, 30)).toEqual(derivePracticeDeadline(started, 30));
  });

  it("floors remaining time at zero once expired", () => {
    const now = new Date("2026-03-01T12:00:00Z");
    expect(remainingPracticeMs(new Date("2026-03-01T10:30:00Z"), now)).toBe(0);
  });

  it("reports the persisted serverDeadline in the delivery payload (B4 path)", async () => {
    const started = new Date("2026-03-01T10:00:00Z");
    const deadline = new Date("2026-03-01T10:30:00Z");
    vi.setSystemTime(new Date("2026-03-01T10:10:00Z"));
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ startedAt: started, serverDeadline: deadline }) as never
    );

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.attempt.serverDeadline.toISOString()).toBe("2026-03-01T10:30:00.000Z");
    // 30 min duration, 10 min elapsed => 20 min remaining.
    expect(payload.attempt.remainingMs).toBe(20 * 60_000);
    expect(payload.attempt.hasExpired).toBe(false);
  });

  it("falls back to startedAt + durationMinutes for a pre-B4 attempt (serverDeadline null)", async () => {
    // Migration compatibility path. B4 attempts always persist serverDeadline;
    // only rows created before the column existed can be null.
    const started = new Date("2026-03-01T10:00:00Z");
    vi.setSystemTime(new Date("2026-03-01T10:10:00Z"));
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ startedAt: started, serverDeadline: null }) as never
    );

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.attempt.serverDeadline.toISOString()).toBe("2026-03-01T10:30:00.000Z");
    expect(payload.attempt.remainingMs).toBe(20 * 60_000);
  });

  it("ignores a later paper duration change once serverDeadline is persisted", async () => {
    // The whole point of B4: the paper says 5 minutes, but the attempt's frozen
    // deadline is unchanged.
    const started = new Date("2026-03-01T10:00:00Z");
    const deadline = new Date("2026-03-01T10:30:00Z");
    vi.setSystemTime(new Date("2026-03-01T10:10:00Z"));
    const row = attemptRow({ startedAt: started, serverDeadline: deadline });
    // Shorten the paper drastically after the attempt started.
    (row.practicePaper as { durationMinutes: number }).durationMinutes = 5;
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(row as never);

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.attempt.serverDeadline.toISOString()).toBe("2026-03-01T10:30:00.000Z");
    expect(payload.attempt.remainingMs).toBe(20 * 60_000);
  });

  it("uses the derived fallback when the paper duration changes on a pre-B4 attempt", async () => {
    const started = new Date("2026-03-01T10:00:00Z");
    vi.setSystemTime(new Date("2026-03-01T10:10:00Z"));
    const row = attemptRow({ startedAt: started, serverDeadline: null });
    (row.practicePaper as { durationMinutes: number }).durationMinutes = 45;
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(row as never);

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.attempt.serverDeadline.toISOString()).toBe("2026-03-01T10:45:00.000Z");
  });
});

describe("B3 — start attempt", () => {
  it("creates an IN_PROGRESS attempt for an owned, active paper", async () => {
    await startPracticeAttempt(PAPER, STUDENT);

    const data = (vi.mocked(prisma.practiceAttempt.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.practicePaperId).toBe(PAPER);
    expect(data.studentId).toBe(STUDENT);
    expect(data.status).toBe(PracticeAttemptStatus.IN_PROGRESS);
    expect(data.startedAt).toBeInstanceOf(Date);
  });

  it("assigns attempt number 1 for a first attempt", async () => {
    await startPracticeAttempt(PAPER, STUDENT);

    const data = (vi.mocked(prisma.practiceAttempt.create).mock.calls[0][0] as {
      data: { attemptNumber: number };
    }).data;

    expect(data.attemptNumber).toBe(1);
  });

  it("increments the attempt number for each new attempt", async () => {
    vi.mocked(prisma.practiceAttempt.findFirst)
      // no in-progress attempt
      .mockResolvedValueOnce(null as never)
      // latest overall attempt was #2
      .mockResolvedValueOnce({ attemptNumber: 2 } as never);

    await startPracticeAttempt(PAPER, STUDENT);

    const data = (vi.mocked(prisma.practiceAttempt.create).mock.calls[0][0] as {
      data: { attemptNumber: number };
    }).data;

    expect(data.attemptNumber).toBe(3);
  });

  it("resumes an existing in-progress attempt instead of creating another", async () => {
    vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue({
      id: "attempt-existing",
      startedAt: new Date(),
      attemptNumber: 1,
    } as never);

    const payload = await startPracticeAttempt(PAPER, STUDENT);

    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
    expect(payload.attempt.id).toBe(ATTEMPT);
  });

  it("refuses to start on another student's paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({
      id: PAPER,
      practiceCode: "PRAC-000001",
      title: "Newton Laws Practice",
      status: PaperStatus.ACTIVE,
      visibility: "PRIVATE",
      ownerStudentId: OTHER,
      durationMinutes: 30,
      totalQuestions: 2,
      totalMarks: 5,
    } as never);

    await expect(startPracticeAttempt(PAPER, STUDENT)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
  });

  it("refuses to start on an archived paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({
      id: PAPER,
      practiceCode: "PRAC-000001",
      title: "t",
      status: PaperStatus.ARCHIVED,
      visibility: "PRIVATE",
      ownerStudentId: STUDENT,
      durationMinutes: 30,
      totalQuestions: 2,
      totalMarks: 5,
    } as never);

    await expect(startPracticeAttempt(PAPER, STUDENT)).rejects.toMatchObject({
      code: "PAPER_INACTIVE",
    });
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
  });

  it("reports a missing paper as not found", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(null as never);

    await expect(startPracticeAttempt("nope", STUDENT)).rejects.toMatchObject({
      code: "PAPER_NOT_FOUND",
    });
  });
});

describe("B3 — delivery payload is student-safe", () => {
  it("never exposes the answer key, explanation or rubric", async () => {
    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);
    const serialised = JSON.stringify(payload);

    expect(serialised).not.toContain("SECRET_EXPLANATION");
    expect(serialised).not.toContain("SECRET_RUBRIC");
    expect(serialised).not.toContain("correctAnswer");
    expect(payload.questions[0]).not.toHaveProperty("answer");
    expect(payload.questions[0]).not.toHaveProperty("correctAnswer");
    expect(payload.questions[0]).not.toHaveProperty("explanation");
    expect(payload.questions[0]).not.toHaveProperty("evaluation");
  });

  it("never exposes the per-option correct flag", async () => {
    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    for (const q of payload.questions) {
      for (const opt of q.options) {
        expect(opt).not.toHaveProperty("correct");
      }
    }
    expect(JSON.stringify(payload)).not.toContain('"correct"');
  });

  it("still returns usable question content", async () => {
    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.questions).toHaveLength(2);
    expect(payload.questions[0].question.text).toBe("<p>Which law?</p>");
    expect(payload.questions[0].options.map((o) => o.id)).toEqual(["A", "B"]);
    expect(payload.questions.map((q) => q.questionIndex)).toEqual([1, 2]);
  });

  it("returns the student's own saved answers", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { questionIndex: 1, selectedOptions: ["B"], answerText: null, numericAnswer: null },
      { questionIndex: 2, selectedOptions: [], answerText: null, numericAnswer: 9.9 },
    ] as never);

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.answers["1"].selectedOptions).toEqual(["B"]);
    expect(payload.answers["2"].numericAnswer).toBe(9.9);
  });

  it("refuses delivery of another student's attempt", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ studentId: OTHER }) as never
    );

    await expect(getPracticeAttempt(ATTEMPT, STUDENT)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("reports a missing attempt as not found", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(null as never);

    await expect(getPracticeAttempt("nope", STUDENT)).rejects.toMatchObject({
      code: "ATTEMPT_NOT_FOUND",
    });
  });
});

describe("B3 — autosave", () => {
  it("persists a single-choice option", async () => {
    const result = await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });

    expect(result.questionIndex).toBe(1);
    const data = (vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.questionIndex).toBe(1);
    expect(data.selectedOptions).toEqual(["A"]);
  });

  it("updates the existing row instead of duplicating on a second save", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue({ id: "ans-existing" } as never);

    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });
    // Second autosave for the same question.
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["B"],
    });

    expect(prisma.practiceAttemptAnswer.create).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptAnswer.update).toHaveBeenCalledTimes(2);
    const data = (vi.mocked(prisma.practiceAttemptAnswer.update).mock.calls[1][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.selectedOptions).toEqual(["B"]);
  });

  it("never accepts client-supplied marks or correctness", async () => {
    // A hostile client smuggles grading fields into the autosave body.
    const hostile = {
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
      marksAwarded: 999,
      isCorrect: true,
      grade: "OP",
      percentage: 100,
      passed: true,
      aiEvaluation: { verdict: "genius" },
    };

    await savePracticeAnswer(hostile);

    const data = (vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.marksAwarded).toBeUndefined();
    expect(data.isCorrect).toBeUndefined();
    expect(data.grade).toBeUndefined();
    expect(data.aiEvaluation).toBeUndefined();
  });

  it("rejects a questionIndex that does not belong to this attempt", async () => {
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue(null as never);

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 99,
        selectedOptions: ["A"],
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });

    expect(prisma.practiceAttemptAnswer.create).not.toHaveBeenCalled();
  });

  it("scopes the question lookup to THIS attempt's snapshot, so no other attempt or paper can be addressed", async () => {
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });

    // B4: resolution is against the attempt's own immutable snapshot, keyed by
    // (attemptId, displayOrder). This is strictly stronger than B3's
    // (paperId, orderNumber): a client cannot reach another attempt's questions
    // even within the same paper.
    const where = vi.mocked(prisma.practiceAttemptQuestion.findFirst).mock.calls[0][0]?.where;
    expect(where).toEqual({ attemptId: ATTEMPT, displayOrder: 1 });

    // Autosave must never consult live paper questions.
    expect(prisma.practicePaperQuestion.findFirst).not.toHaveBeenCalled();
  });

  it("rejects more than one option for a single-choice MCQ", async () => {
    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 1,
        selectedOptions: ["A", "B"],
      })
    ).rejects.toMatchObject({ code: "INVALID_ANSWER" });
  });

  it("rejects a non-finite numeric answer", async () => {
    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 2,
        numericAnswer: NaN,
      })
    ).rejects.toMatchObject({ code: "INVALID_ANSWER" });
  });

  it("refuses to save after the deadline", async () => {
    const started = new Date("2026-03-01T10:00:00Z");
    vi.setSystemTime(new Date("2026-03-01T11:00:00Z"));
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ startedAt: started, serverDeadline: new Date("2026-03-01T10:30:00Z") }) as never
    );

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 1,
        selectedOptions: ["A"],
      })
    ).rejects.toMatchObject({ code: "DEADLINE_PASSED" });

    expect(prisma.practiceAttemptAnswer.create).not.toHaveBeenCalled();
  });

  it("accepts a save just before the deadline", async () => {
    const started = new Date("2026-03-01T10:00:00Z");
    // 29:59 into a 30 minute paper.
    vi.setSystemTime(new Date("2026-03-01T10:29:59Z"));
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ startedAt: started, serverDeadline: new Date("2026-03-01T10:30:00Z") }) as never
    );

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 1,
        selectedOptions: ["A"],
      })
    ).resolves.toBeTruthy();
  });

  it("refuses to save on a submitted attempt", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ status: PracticeAttemptStatus.SUBMITTED }) as never
    );

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 1,
        selectedOptions: ["A"],
      })
    ).rejects.toMatchObject({ code: "ALREADY_SUBMITTED" });
  });

  it("refuses to save on another student's attempt", async () => {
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

  it("ACCEPTS a typed long_answer and persists the text", async () => {
    // CHANGED, INVERTED: long_answer used to be refused with
    // UNSUPPORTED_QUESTION_TYPE. Practice now supports typed answers, so this is
    // the positive path. The snapshot authority is unchanged and still proven
    // here — the type below is read from the ATTEMPT SNAPSHOT, not the live paper.
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue({
      id: "paq-long",
      marks: 5,
      questionSnapshot: { type: "long_answer", marks: 5, question: { text: "Explain" } },
    } as never);

    const result = await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 3,
      answerText: "My essay",
    });

    expect(result).toMatchObject({ questionIndex: 3 });

    // The text is what actually reaches the database.
    // savePracticeAnswer is read-then-write (documented at the service: a true
    // upsert is not used), so with no existing row the answer is CREATED.
    const created = vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0] as {
      data: { answerText?: string | null };
    };
    expect(created.data.answerText).toBe("My essay");
  });

  it("still rejects a genuinely unsupported question type", async () => {
    // image_based is the one type Practice still refuses. The refusal contract is
    // unchanged; only the set of refused types shrank.
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue({
      id: "paq-img",
      marks: 5,
      questionSnapshot: { type: "image_based", marks: 5, question: { text: "Label this" } },
    } as never);

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 4,
        answerText: "A diagram label",
      })
    ).rejects.toMatchObject({ code: "UNSUPPORTED_QUESTION_TYPE" });
  });

  it("stores a typed answer as null when it is only whitespace", async () => {
    // A whitespace-only answer must count as UNANSWERED, not as submitted-but-empty.
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue({
      id: "paq-blank",
      marks: 1,
      questionSnapshot: { type: "fill_in_blank", marks: 1, question: { text: "Capital is ___" }, correctAnswer: "Delhi" },
    } as never);

    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 5,
      answerText: "   \n  ",
    });

    const created = vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0] as {
      data: { answerText?: string | null };
    };
    expect(created.data.answerText).toBeNull();
  });

  it("refuses a typed answer longer than the stored maximum", async () => {
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue({
      id: "paq-long2",
      marks: 5,
      questionSnapshot: { type: "long_answer", marks: 5, question: { text: "Explain" } },
    } as never);

    await expect(
      savePracticeAnswer({
        attemptId: ATTEMPT,
        studentId: STUDENT,
        questionIndex: 6,
        answerText: "x".repeat(10_001),
      })
    ).rejects.toMatchObject({ code: "INVALID_ANSWER" });
  });
});

describe("B3 — submit and grading", () => {
  it("grades a fully correct attempt", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { questionIndex: 1, selectedOptions: ["A"], answerText: null, numericAnswer: null },
      { questionIndex: 2, selectedOptions: [], answerText: null, numericAnswer: 9.8 },
    ] as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(result.rawMarks).toBe(5);
    expect(result.maximumMarks).toBe(5);
    expect(result.percentage).toBe(100);
    expect(result.correctCount).toBe(2);
    expect(result.wrongCount).toBe(0);
    expect(result.unansweredCount).toBe(0);
    expect(result.passed).toBe(true);
    expect(result.grade).toBe("OP");
  });

  it("grades a wrong attempt", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { questionIndex: 1, selectedOptions: ["B"], answerText: null, numericAnswer: null },
      { questionIndex: 2, selectedOptions: [], answerText: null, numericAnswer: 1 },
    ] as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(result.rawMarks).toBe(0);
    expect(result.percentage).toBe(0);
    expect(result.correctCount).toBe(0);
    expect(result.wrongCount).toBe(2);
    expect(result.passed).toBe(false);
    expect(result.grade).toBe("Fail");
  });

  it("counts unanswered questions and honours numerical tolerance", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { questionIndex: 1, selectedOptions: ["A"], answerText: null, numericAnswer: null },
      // 9.85 is within 0.1 of 9.8 => correct
      { questionIndex: 2, selectedOptions: [], answerText: null, numericAnswer: 9.85 },
    ] as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(result.correctCount).toBe(2);
    expect(result.rawMarks).toBe(5);
  });

  it("counts a missing answer row as unanswered, not wrong", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { questionIndex: 1, selectedOptions: ["A"], answerText: null, numericAnswer: null },
      // Q2 has no stored answer at all.
    ] as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(result.correctCount).toBe(1);
    expect(result.unansweredCount).toBe(1);
    expect(result.wrongCount).toBe(0);
    expect(result.rawMarks).toBe(2);
    expect(result.maximumMarks).toBe(5);
    expect(result.percentage).toBe(40);
  });

  it("always sets isOfficial false on the practice result", async () => {
    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    const data = (vi.mocked(prisma.practiceResult.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.isOfficial).toBe(false);
    expect(result.isOfficial).toBe(false);
  });

  it("marks the attempt SUBMITTED and records the duration", async () => {
    const started = new Date("2026-03-01T10:00:00Z");
    vi.setSystemTime(new Date("2026-03-01T10:05:00Z"));
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ startedAt: started }) as never
    );

    await submitPracticeAttempt(ATTEMPT, STUDENT);

    const data = (vi.mocked(prisma.practiceAttempt.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.status).toBe(PracticeAttemptStatus.SUBMITTED);
    expect(data.durationSeconds).toBe(300);
  });

  it("still finalizes an attempt submitted after the deadline", async () => {
    const started = new Date("2026-03-01T10:00:00Z");
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ startedAt: started }) as never
    );

    // A deadline must gate ANSWERS, never prevent finalization.
    await expect(submitPracticeAttempt(ATTEMPT, STUDENT)).resolves.toBeTruthy();
    expect(prisma.practiceResult.create).toHaveBeenCalledTimes(1);
  });

  it("refuses to submit another student's attempt", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ studentId: OTHER }) as never
    );

    await expect(submitPracticeAttempt(ATTEMPT, STUDENT)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
  });

  it("persists per-question correctness for the result view", async () => {
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { questionIndex: 1, selectedOptions: ["A"], answerText: null, numericAnswer: null },
      { questionIndex: 2, selectedOptions: [], answerText: null, numericAnswer: 0 },
    ] as never);

    await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(prisma.practiceAttemptAnswer.updateMany).toHaveBeenCalledTimes(2);
  });
});

describe("B3 — submit idempotency", () => {
  it("returns the existing result instead of creating a second one", async () => {
    const existing = { id: "result-existing", rawMarks: 5, isOfficial: false };
    vi.mocked(prisma.practiceResult.findUnique)
      .mockResolvedValueOnce(existing as never) // pre-check
      .mockResolvedValueOnce(existing as never); // in-transaction re-check
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ status: PracticeAttemptStatus.SUBMITTED }) as never
    );

    const outcome = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(outcome.alreadySubmitted).toBe(true);
    expect(outcome.resultId).toBe("result-existing");
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
  });

  it("does not create a duplicate when a concurrent submit wins the race", async () => {
    // Pre-check misses, but the in-transaction re-check finds a result.
    const raced = { id: "result-raced", rawMarks: 4 };
    vi.mocked(prisma.practiceResult.findUnique)
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce(raced as never);

    const outcome = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(outcome.resultId).toBe("result-raced");
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
  });

  it("keys the created result on attemptId, backed by the unique constraint", async () => {
    // PracticeResult.attemptId is @unique, so even a true double-insert cannot
    // produce two results for one attempt.
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    const calls = vi.mocked(prisma.practiceResult.create).mock.calls;
    expect(calls).toHaveLength(1);
    const data = (calls[0][0] as { data: { attemptId: string } }).data;
    expect(data.attemptId).toBe(ATTEMPT);
  });
});

describe("B3 — result retrieval", () => {
  const resultRow = {
    id: "result-1",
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
      chapter: "Forces",
      topic: null,
      totalQuestions: 2,
      totalMarks: 5,
      durationMinutes: 30,
      subject: { name: "Physics" },
      class: { name: "Class 9" },
    },
    attempt: {
      attemptNumber: 1,
      startedAt: new Date(),
      submittedAt: new Date(),
      durationSeconds: 120,
    },
  };

  it("returns the student's own result with question-level detail", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(resultRow as never);
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      {
        questionIndex: 1,
        selectedOptions: ["A"],
        answerText: null,
        numericAnswer: null,
        isCorrect: true,
        marksAwarded: 2,
      },
    ] as never);

    const payload = await getPracticeResult("result-1", STUDENT);

    expect(payload.result.rawMarks).toBe(5);
    expect(payload.questions).toHaveLength(2);
    expect(payload.questions[0].studentAnswer.selectedOptions).toEqual(["A"]);
    expect(payload.questions[0].marksAwarded).toBe(2);
  });

  it("never exposes the answer key or rubric", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(resultRow as never);
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);

    const payload = await getPracticeResult("result-1", STUDENT);
    const serialised = JSON.stringify(payload);

    expect(serialised).not.toContain("SECRET_EXPLANATION");
    expect(serialised).not.toContain("SECRET_RUBRIC");
    expect(serialised).not.toContain("correctAnswer");
    expect(serialised).not.toContain('"correct":true');
  });

  it("refuses another student's result", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue({
      ...resultRow,
      studentId: OTHER,
    } as never);

    await expect(getPracticeResult("result-1", STUDENT)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("reports a missing result as not found", async () => {
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);

    await expect(getPracticeResult("nope", STUDENT)).rejects.toBeInstanceOf(PracticeAttemptError);
  });
});

// ---------------------------------------------------------------------------
// B6.3.3 (C7) — one answer per (attempt, attempt question)
// ---------------------------------------------------------------------------

/**
 * C7: the autosave path was a read-then-write with no database constraint behind
 * it, so two concurrent POSTs for the same question could create two answers.
 * Grading then built its answer Map from an UNORDERED read, so which duplicate
 * won was non-deterministic and the per-question result detail could disagree
 * with the stored aggregate.
 *
 * The migration adds UNIQUE (attemptId, practiceAttemptQuestionId). What lives in
 * the application — and is pinned here — is that the service ALWAYS writes that
 * key, so the constraint can actually bite, and that questionIndex remains a
 * display index rather than becoming the identity.
 */
const C7_MIGRATION = "prisma/migrations/20260930100000_add_practice_answer_uniqueness/migration.sql";

describe("B6.3.3 (C7) — answer identity and uniqueness", () => {
  it("the schema declares the C7 unique key on (attemptId, practiceAttemptQuestionId)", () => {
    const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");
    const model = schema.slice(
      schema.indexOf("model PracticeAttemptAnswer {"),
      schema.indexOf("model PracticeResult {")
    );
    expect(model).toContain("@@unique([attemptId, practiceAttemptQuestionId])");
    // questionIndex is deliberately NOT unique: it is the delivery/display
    // index, not the historical identity.
    expect(model).not.toContain("@@unique([attemptId, questionIndex])");
  });

  it("the migration creates exactly that UNIQUE index", () => {
    const migration = readFileSync(join(process.cwd(), C7_MIGRATION), "utf8");
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "PracticeAttemptAnswer_attemptId_practiceAttemptQuestionId_key"'
    );
    // No second uniqueness constraint on the display index.
    expect(migration).not.toMatch(/UNIQUE INDEX[^;]*questionIndex/);
  });

  it("the migration backfills BEFORE constraining, and is non-destructive", () => {
    const migration = readFileSync(join(process.cwd(), C7_MIGRATION), "utf8");
    const updateAt = migration.indexOf('UPDATE "PracticeAttemptAnswer"');
    const indexAt = migration.indexOf("CREATE UNIQUE INDEX");
    expect(updateAt).toBeGreaterThanOrEqual(0);
    expect(indexAt).toBeGreaterThan(updateAt);
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bDROP\b/i);
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);
  });

  it("the backfill is scoped to the same attempt (no cross-attempt match)", () => {
    const migration = readFileSync(join(process.cwd(), C7_MIGRATION), "utf8");
    expect(migration).toContain('paq."attemptId" = aa."attemptId"');
    expect(migration).toContain('paq."displayOrder" = aa."questionIndex"');
    expect(migration).toContain('aa."practiceAttemptQuestionId" IS NULL');
  });

  it("every autosave CREATE writes practiceAttemptQuestionId, so the constraint applies", async () => {
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });

    const calls = vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls;
    expect(calls).toHaveLength(1);
    const data = calls[0][0].data as Record<string, unknown>;
    expect(data.practiceAttemptQuestionId).toBe("paq-1");
    expect(data.attemptId).toBe(ATTEMPT);
  });

  it("every autosave UPDATE also writes practiceAttemptQuestionId", async () => {
    // The upsert takes its update branch when an answer already exists for the
    // question, which is what a second autosave does in production.
    vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue({ id: "ans-existing" } as never);

    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["B"],
    });

    const calls = vi.mocked(prisma.practiceAttemptAnswer.update).mock.calls;
    expect(calls).toHaveLength(1);
    const data = calls[0][0].data as Record<string, unknown>;
    expect(data.practiceAttemptQuestionId).toBe("paq-1");
    expect(data.attemptId).toBeUndefined(); // identity comes from the row, not the body
  });

  it("questionIndex is still written, preserving the display-index contract", async () => {
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 2,
      selectedOptions: ["B"],
    });
    const data = vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0].data as Record<string, unknown>;
    expect(data.questionIndex).toBe(2);
  });

  it("the two write branches both carry the constraint key, so neither can bypass it", async () => {
    // Create branch.
    vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue(null as never);
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });
    const created = vi.mocked(prisma.practiceAttemptAnswer.create).mock.calls[0][0].data as Record<
      string,
      unknown
    >;

    // Update branch.
    vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue({ id: "ans-existing" } as never);
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["B"],
    });
    const updated = vi.mocked(prisma.practiceAttemptAnswer.update).mock.calls[0][0].data as Record<
      string,
      unknown
    >;

    // Both resolve to the SAME attempt-question, which is exactly the pair the
    // new unique constraint protects.
    expect(created.practiceAttemptQuestionId).toBe("paq-1");
    expect(updated.practiceAttemptQuestionId).toBe("paq-1");
  });
});
