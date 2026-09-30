import { describe, it, expect, vi, beforeEach } from "vitest";
import { PaperStatus, PracticeAttemptStatus, PracticeVisibility, PracticeSourceType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { startPracticeAttempt, getPracticeAttempt, submitPracticeAttempt, getPracticeResult } from "@/lib/services/practice-attempt.service";
import {
  listPracticePapersForStudent,
  getOwnedPracticePaper,
  practicePaperService,
} from "@/lib/services/practice-paper.service";

/**
 * B4 — Practice paper editing resilience.
 *
 * B4 does NOT implement any editing UI or service. This suite proves the
 * INVARIANT that makes editing safe to build later: once an attempt exists, the
 * attempt's questions, marks, ordering and time limit are frozen in
 * PracticeAttemptQuestion, so no change to PracticePaper or
 * PracticePaperQuestion can alter a historical attempt or result.
 *
 * Every test mutates the live paper and asserts the attempt is unaffected.
 */

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    practicePaper: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn() },
    practicePaperQuestion: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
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
const PAPER = "paper-1";
const ATTEMPT = "attempt-1";
const RESULT = "result-1";

const LIVE = [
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
      correctAnswer: { value: 9.8, tolerance: 0.1 },
    },
  },
];

function live() {
  return structuredClone(LIVE);
}

function snapshot() {
  return LIVE.map((q) => ({
    id: `paq-${q.id}`,
    practicePaperQuestionId: q.id,
    displayOrder: q.orderNumber,
    marks: q.marks,
    questionSnapshot: structuredClone(q.questionSnapshot),
  }));
}

function paperRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PAPER,
    practiceCode: "PRAC-000001",
    title: "Newton Laws Practice",
    description: null,
    instructions: null,
    chapter: "Forces",
    topic: null,
    totalQuestions: 2,
    totalMarks: 5,
    durationMinutes: 30,
    sourceType: PracticeSourceType.STUDENT_UPLOAD,
    visibility: PracticeVisibility.PRIVATE,
    ownerStudentId: STUDENT,
    status: PaperStatus.ACTIVE,
    createdAt: new Date("2026-03-01T09:00:00Z"),
    class: { name: "Class 9" },
    subject: { name: "Physics" },
    _count: { attempts: 1, results: 1 },
    ...overrides,
  };
}

function attemptRow(paper: Record<string, unknown> = {}) {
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
      visibility: PracticeVisibility.PRIVATE,
      ownerStudentId: STUDENT,
      durationMinutes: 30,
      totalQuestions: 2,
      totalMarks: 5,
      chapter: "Forces",
      topic: null,
      subject: { name: "Physics" },
      class: { name: "Class 9" },
      ...paper,
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-01T10:05:00Z"));

  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );
  vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(paperRow() as never);
  vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([paperRow()] as never);
  vi.mocked(prisma.practicePaper.count).mockResolvedValue(0);
  vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(live() as never);
  vi.mocked(prisma.practiceAttemptQuestion.create).mockResolvedValue({ id: "paq-x" } as never);
  vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue(snapshot() as never);
  vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockImplementation(
    ((args: { where: { displayOrder: number } }) =>
      Promise.resolve(
        snapshot().find((r) => r.displayOrder === args.where.displayOrder) ?? null
      )) as never
  );
  vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: ATTEMPT } as never);
  vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(attemptRow() as never);
  vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttemptAnswer.create).mockResolvedValue({ id: "ans-1" } as never);
  vi.mocked(prisma.practiceAttemptAnswer.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttemptAnswer.updateMany).mockResolvedValue({ count: 1 } as never);
  vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceResult.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceResult.create).mockImplementation(
    ((args: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: RESULT, ...args.data })) as never
  );
  vi.mocked(prisma.subject.findFirst).mockResolvedValue(null as never);
});

describe("B4 — paper metadata edits are safe", () => {
  it("a renamed title does not change the attempt's questions", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ title: "TOTALLY RENAMED" }) as never
    );

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    // The delivered paper title reflects the live metadata (expected), but the
    // delivered QUESTIONS are the frozen snapshot.
    expect(payload.paper.title).toBe("TOTALLY RENAMED");
    expect(payload.questions).toHaveLength(2);
    expect(payload.questions[0].question.text).toBe("<p>Which law?</p>");
  });

  it("a changed duration does not move an in-flight attempt's deadline", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ durationMinutes: 5 }) as never
    );

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.attempt.serverDeadline.toISOString()).toBe("2026-03-01T10:30:00.000Z");
    expect(payload.attempt.remainingMs).toBe(25 * 60_000);
  });

  it("archiving the paper does not corrupt an existing attempt snapshot", async () => {
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ status: PaperStatus.ARCHIVED }) as never
    );

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(result.maximumMarks).toBe(5);
  });
});

describe("B4 — question-level edits are isolated from history", () => {
  it("rewriting live question text does not change the delivered snapshot", async () => {
    const rows = live();
    (rows[0].questionSnapshot.question as { text: string }).text = "<p>EDITED LIVE</p>";
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(rows as never);

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.questions[0].question.text).toBe("<p>Which law?</p>");
    expect(JSON.stringify(payload)).not.toContain("EDITED LIVE");
  });

  it("adding options live does not appear in the snapshot delivery", async () => {
    const rows = live();
    (
      rows[0].questionSnapshot.options as Array<{ id: string; text: string; correct: boolean }>
    ).push({ id: "C", text: "Injected", correct: true });
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(rows as never);

    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.questions[0].options.map((o) => o.id)).toEqual(["A", "B"]);
  });

  it("removing a live question leaves historical grading intact", async () => {
    const rows = live();
    rows.splice(0, 1);
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(rows as never);

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    // Both snapshot questions still counted: 2 + 3 = 5.
    expect(result.maximumMarks).toBe(5);
  });

  it("reordering live questions does not change grading", async () => {
    const rows = live();
    rows[0].orderNumber = 2;
    rows[1].orderNumber = 1;
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(rows as never);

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

    // The MCQ answer "A" is still graded against the MCQ, not the numerical row
    // that the live paper now lists first.
    expect(result.correctCount).toBe(1);
  });
});

describe("B4 — denormalized counters are display-only", () => {
  it("counter drift does not affect grading", async () => {
    // Paper claims wildly wrong totals.
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(
      attemptRow({ totalQuestions: 99, totalMarks: 999 }) as never
    );

    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);

    // maximumMarks comes from the snapshot, never from PracticePaper.totalMarks.
    expect(result.maximumMarks).toBe(5);
    expect(result.rawMarks).toBe(0);
  });

  it("counters are still returned for display", async () => {
    const payload = await getPracticeAttempt(ATTEMPT, STUDENT);

    expect(payload.paper.totalQuestions).toBe(2);
    expect(payload.paper.totalMarks).toBe(5);
  });
});

describe("B4 — ownership and visibility invariants unchanged", () => {
  it("still refuses another student's paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ ownerStudentId: "stu-other" }) as never
    );

    await expect(getOwnedPracticePaper(PAPER, STUDENT)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("still refuses an archived paper for a NEW attempt", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ status: PaperStatus.ARCHIVED }) as never
    );

    await expect(startPracticeAttempt(PAPER, STUDENT)).rejects.toMatchObject({
      code: "PAPER_INACTIVE",
    });
  });

  it("student upload stays PRIVATE and owned", async () => {
    vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([paperRow()] as never);
    vi.mocked(prisma.practiceAttempt.findMany).mockResolvedValue([] as never);

    const [summary] = await listPracticePapersForStudent(STUDENT);

    expect(summary.visibility).toBe(PracticeVisibility.PRIVATE);
    expect(summary.sourceType).toBe(PracticeSourceType.STUDENT_UPLOAD);
    // Listing is still scoped to the owner in the query itself.
    expect(vi.mocked(prisma.practicePaper.findMany).mock.calls[0][0]?.where).toEqual({
      ownerStudentId: STUDENT,
    });
  });
});

describe("B5 — editing scope boundary", () => {
  /**
   * UPDATED IN B5 COMMIT 2.
   *
   * This previously asserted the service had no paper-mutation entry point at
   * all. It listed exact names that never matched the ones B5 would introduce, so
   * after metadata editing landed it passed while being outright misleading — a
   * vacuous guard, the same weakness the B5 audit found in the official test
   * suite. It now states what is true: METADATA editing exists, and the rest of
   * the authoring surface still does not.
   */
  it("exposes metadata editing and archiving", () => {
    const names = Object.keys(practicePaperService);
    expect(names).toContain("updatePracticePaperMetadata");
    expect(names).toContain("archivePracticePaper");
  });

  it("B5 C3 adds question authoring, reorder and duplication", () => {
    // C2 asserted these did not exist. C3 deliberately adds them, so the guard
    // is inverted to a positive assertion that documents the new surface.
    const names = Object.keys(practicePaperService);
    for (const expected of [
      "addQuestionToPracticePaper",
      "updateQuestionInPracticePaper",
      "removeQuestionFromPracticePaper",
      "reorderPracticePaperQuestions",
      "duplicatePracticePaper",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("still exposes NO sharing, admin-authoring, or AI surface", () => {
    // Regex-based rather than an exact-name list. The C2 version of this guard
    // listed exact names, which would miss `setAudience` or `mutateQuestion` —
    // the same weakness the B5 audit flagged. Matching a pattern actually
    // constrains the shape of the surface.
    for (const name of Object.keys(practicePaperService)) {
      const lower = name.toLowerCase();
      expect(lower).not.toMatch(/shar|visib|publish|audien/); // sharing / visibility
      expect(lower).not.toMatch(/teacher|admin|moderat/); // admin authoring
      expect(lower).not.toMatch(/ai$|^ai|tutor|generat|quota/); // AI
      expect(lower).not.toMatch(/subjective|longanswer|grading/); // subjective grading
      expect(lower).not.toMatch(/analytic|leaderboard|attendance/); // analytics
      expect(lower).not.toMatch(/version/); // versioning
    }
  });

  it("authoring never mutates the immutable attempt snapshot", () => {
    // The architectural invariant, enforced structurally rather than by name:
    // no authoring code path may read, write or delete PracticeAttemptQuestion.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { readFileSync } = require("fs") as typeof import("fs");
    const src = readFileSync("lib/services/practice-paper.service.ts", "utf8");
    const authoring = src.slice(src.indexOf("B5 — Question authoring"));
    // Comments are stripped: the section documents at length WHY the snapshot is
    // never touched, so a raw substring check would match its own explanation.
    const code = authoring
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

    expect(code).toContain("practicePaperQuestion");
    expect(code).not.toContain("practiceAttemptQuestion");
    expect(code).not.toContain("PracticeAttemptQuestion");
  });

  it("no sharing/visibility mutation is reachable", () => {
    for (const name of Object.keys(practicePaperService)) {
      expect(name.toLowerCase()).not.toMatch(/shar|visib|publish/);
    }
  });

  it("no AI or generation surface is reachable", () => {
    for (const name of Object.keys(practicePaperService)) {
      expect(name.toLowerCase()).not.toMatch(/ai$|^ai|tutor|generat|quota/);
    }
  });
});
