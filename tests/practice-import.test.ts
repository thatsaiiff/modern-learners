import { describe, it, expect, vi, beforeEach } from "vitest";
import { PracticeSourceType, PracticeVisibility, PaperStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { generatePracticeCode } from "@/lib/services/roll.service";
import {
  importPracticePaperFromHtml,
  listPracticePapersForStudent,
  getOwnedPracticePaper,
  buildPracticeQuestionSnapshot,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    practicePaper: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
    },
    practicePaperQuestion: { create: vi.fn() },
    practiceAttempt: { findMany: vi.fn() },
    practiceResult: { findMany: vi.fn() },
    subject: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
    // Official delegates — present so the isolation test can assert they are
    // never invoked during the Practice lifecycle.
    question: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    questionPaper: { create: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
    questionOption: { create: vi.fn() },
    exam: { create: vi.fn() },
    examAssignment: { create: vi.fn() },
    examAttempt: { create: vi.fn() },
    result: { create: vi.fn() },
  },
}));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn().mockResolvedValue(null),
}));

const STUDENT = "stu-1";
const STUDENT_CLASS = "class-9";

/**
 * A valid paper in the exact format the official importer expects.
 *
 * `examOverrides` patches the `exam` metadata block. `payloadOverrides` patches
 * the TOP-LEVEL payload (e.g. `questions`), which is a different level and was
 * the source of a confusing test failure during B6.3.1.
 */
function validHtml(
  examOverrides: Record<string, unknown> = {},
  payloadOverrides: Record<string, unknown> = {}
): string {
  const payload = {
    formatVersion: "1.0",
    exam: {
      title: "Newton Laws Practice",
      class: 9,
      subject: "Physics",
      chapter: "Forces",
      description: "Self-paced revision",
      instructions: "Answer all questions.",
      durationMinutes: 20,
      totalMarks: 5,
      ...examOverrides,
    },
    questions: [
      {
        id: "Q-1",
        type: "mcq",
        difficulty: "easy",
        marks: 2,
        question: { text: "<p>Which law?</p>" },
        options: [
          { id: "A", text: "First", correct: true },
          { id: "B", text: "Second", correct: false },
        ],
        answer: undefined,
        explanation: "Because forces are equal and opposite.",
      },
      {
        id: "Q-2",
        type: "numerical",
        difficulty: "medium",
        marks: 3,
        question: { text: "<p>Value of g?</p>" },
        answer: { value: 9.8, tolerance: 0.1, unit: "m/s2" },
        evaluation: { mode: "rubric", rubric: { criteria: ["states value"] } },
      },
    ],
  };

  return `<!DOCTYPE html><html><head>
<meta name="modern-learners-format" content="1.0">
</head><body>
<script type="application/json" id="modern-learners-exam">${JSON.stringify({
    ...payload,
    ...payloadOverrides,
  })}</script>
</body></html>`;
}

/** The two default objective questions inside `validHtml()`, as objects. */
function baseQuestions(): Record<string, unknown>[] {
  return [
    {
      id: "Q-1",
      type: "mcq",
      difficulty: "easy",
      marks: 2,
      question: { text: "<p>Which law?</p>" },
      options: [
        { id: "A", text: "First", correct: true },
        { id: "B", text: "Second", correct: false },
      ],
      answer: undefined,
      explanation: "Because forces are equal and opposite.",
    },
    {
      id: "Q-2",
      type: "numerical",
      difficulty: "medium",
      marks: 3,
      question: { text: "<p>Value of g?</p>" },
      answer: { value: 9.8, tolerance: 0.1, unit: "m/s2" },
      evaluation: { mode: "rubric", rubric: { criteria: ["states value"] } },
    },
  ];
}

const createdPaper = {
  id: "paper-1",
  practiceCode: "PRAC-000001",
  title: "Newton Laws Practice",
  description: "Self-paced revision",
  instructions: "Answer all questions.",
  chapter: "Forces",
  topic: null,
  totalQuestions: 2,
  totalMarks: 5,
  durationMinutes: 20,
  sourceType: PracticeSourceType.STUDENT_UPLOAD,
  visibility: PracticeVisibility.PRIVATE,
  status: PaperStatus.ACTIVE,
  createdAt: new Date("2026-02-01T00:00:00Z"),
  class: { name: "Class 9" },
  subject: { name: "Physics" },
  _count: { attempts: 0, results: 0 },
};

beforeEach(() => {
  vi.clearAllMocks();

  // Transaction client passthrough so create calls are observable.
  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );
  vi.mocked(prisma.practicePaper.create).mockResolvedValue(createdPaper as never);
  vi.mocked(prisma.practicePaper.count).mockResolvedValue(0);
  vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practicePaperQuestion.create).mockResolvedValue({ id: "pq-1" } as never);
  vi.mocked(prisma.subject.findFirst).mockResolvedValue({ id: "subj-1" } as never);
  vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttempt.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceResult.findMany).mockResolvedValue([] as never);
});

describe("B3 — practice import: valid paper", () => {
  it("creates a PracticePaper owned by the authenticated student", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    expect(result.paper.practiceCode).toBe("PRAC-000001");
    expect(result.questionsCount).toBe(2);

    const createArg = vi.mocked(prisma.practicePaper.create).mock.calls[0][0];
    const data = (createArg as { data: Record<string, unknown> }).data;

    // Ownership comes from the session, never the request body.
    expect(data.ownerStudentId).toBe(STUDENT);
    expect(data.sourceType).toBe(PracticeSourceType.STUDENT_UPLOAD);
    expect(data.visibility).toBe(PracticeVisibility.PRIVATE);
    expect(data.status).toBe(PaperStatus.ACTIVE);
    expect(data.classId).toBe(STUDENT_CLASS);
    expect(data.subjectId).toBe("subj-1");
  });

  it("persists derived totals, duration and metadata", async () => {
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    const data = (vi.mocked(prisma.practicePaper.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.totalQuestions).toBe(2);
    expect(data.totalMarks).toBe(5);
    expect(data.durationMinutes).toBe(20);
    expect(data.chapter).toBe("Forces");
    expect(data.title).toBe("Newton Laws Practice");
    expect(data.description).toBe("Self-paced revision");
    expect(data.instructions).toBe("Answer all questions.");

    const sourceMeta = data.sourceMeta as Record<string, unknown>;
    expect(sourceMeta.declaredClass).toBe(9);
    expect(sourceMeta.declaredSubject).toBe("Physics");
  });

  it("persists every question with 1-based orderNumber", async () => {
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    const calls = vi.mocked(prisma.practicePaperQuestion.create).mock.calls;
    expect(calls).toHaveLength(2);
    expect((calls[0][0] as { data: { orderNumber: number } }).data.orderNumber).toBe(1);
    expect((calls[1][0] as { data: { orderNumber: number } }).data.orderNumber).toBe(2);
  });

  it("normalizes the answer key into correctAnswer for the grader", async () => {
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    const calls = vi.mocked(prisma.practicePaperQuestion.create).mock.calls;
    const q1 = (calls[0][0] as { data: { questionSnapshot: Record<string, unknown> } }).data
      .questionSnapshot;
    const q2 = (calls[1][0] as { data: { questionSnapshot: Record<string, unknown> } }).data
      .questionSnapshot;

    // MCQ -> the correct option id.
    expect(q1.correctAnswer).toBe("A");
    // Numerical -> the answer value object. Without this mapping the grader
    // would resolve the expected value to 0 and mark every student wrong.
    expect(q2.correctAnswer).toEqual({ value: 9.8, tolerance: 0.1, unit: "m/s2" });
  });

  it("stores the answer key in the snapshot for authoritative grading", async () => {
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    const q1 = (
      vi.mocked(prisma.practicePaperQuestion.create).mock.calls[0][0] as {
        data: { questionSnapshot: Record<string, unknown> };
      }
    ).data.questionSnapshot;

    // The key IS persisted — that is why delivery sanitization is mandatory.
    expect((q1.options as Array<{ correct: boolean }>)[0].correct).toBe(true);
    expect(q1.explanation).toBe("Because forces are equal and opposite.");
  });

  it("never creates official Question, QuestionPaper, Exam, or result rows", async () => {
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    expect(prisma.question.create).not.toHaveBeenCalled();
    expect(prisma.question.upsert).not.toHaveBeenCalled();
    expect(prisma.questionOption.create).not.toHaveBeenCalled();
    expect(prisma.questionPaper.create).not.toHaveBeenCalled();
    expect(prisma.exam.create).not.toHaveBeenCalled();
    expect(prisma.examAttempt.create).not.toHaveBeenCalled();
    expect(prisma.examAssignment.create).not.toHaveBeenCalled();
    expect(prisma.result.create).not.toHaveBeenCalled();
  });

  it("leaves subjectId null rather than inventing a subject", async () => {
    vi.mocked(prisma.subject.findFirst).mockResolvedValue(null as never);

    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    const data = (vi.mocked(prisma.practicePaper.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.subjectId).toBeNull();
    // Critically: no subject row was fabricated.
    expect(prisma.question.create).not.toHaveBeenCalled();
  });
});

describe("B3 — practice import: rejection", () => {
  it("rejects empty HTML", async () => {
    await expect(
      importPracticePaperFromHtml({ htmlContent: "   ", studentId: STUDENT, studentClassId: null })
    ).rejects.toThrow(PracticeImportError);

    expect(prisma.practicePaper.create).not.toHaveBeenCalled();
  });

  it("rejects HTML without the Modern Learners payload", async () => {
    await expect(
      importPracticePaperFromHtml({
        htmlContent: "<html><body><p>nothing here</p></body></html>",
        studentId: STUDENT,
        studentClassId: null,
      })
    ).rejects.toThrow(/not valid/i);

    expect(prisma.practicePaper.create).not.toHaveBeenCalled();
  });

  it("rejects an MCQ with no correct option", async () => {
    const bad = validHtml();
    // Rewrite the payload so Q-1 has no correct answer.
    const withBadMcq = bad.replace(/"correct":true/, '"correct":false');

    await expect(
      importPracticePaperFromHtml({
        htmlContent: withBadMcq,
        studentId: STUDENT,
        studentClassId: null,
      })
    ).rejects.toThrow(/not valid/i);

    expect(prisma.practicePaper.create).not.toHaveBeenCalled();
  });

  it("rejects a marks total that does not match the questions", async () => {
    await expect(
      importPracticePaperFromHtml({
        htmlContent: validHtml({ totalMarks: 99 }),
        studentId: STUDENT,
        studentClassId: null,
      })
    ).rejects.toThrow(/not valid/i);
  });

  it("rejects an unauthenticated import", async () => {
    await expect(
      importPracticePaperFromHtml({ htmlContent: validHtml(), studentId: "", studentClassId: null })
    ).rejects.toThrow(PracticeImportError);

    expect(prisma.practicePaper.create).not.toHaveBeenCalled();
  });
});

describe("B3 — generatePracticeCode", () => {
  it("uses a PRAC- prefix with 6-digit padding", async () => {
    vi.mocked(prisma.practicePaper.count).mockResolvedValue(0);

    await expect(generatePracticeCode()).resolves.toBe("PRAC-000001");
  });

  it("walks forward past a collision instead of returning a taken code", async () => {
    vi.mocked(prisma.practicePaper.count).mockResolvedValue(3);
    // PRAC-000004 is taken, PRAC-000005 is free.
    vi.mocked(prisma.practicePaper.findUnique)
      .mockResolvedValueOnce({ id: "existing" } as never)
      .mockResolvedValueOnce(null as never);

    await expect(generatePracticeCode()).resolves.toBe("PRAC-000005");
  });

  it("never returns a code it has already seen taken", async () => {
    vi.mocked(prisma.practicePaper.count).mockResolvedValue(0);
    // Every lookup collides, exhausting the sequential window and the random
    // window, so the UUID last-resort path is reached.
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({ id: "existing" } as never);

    const code = await generatePracticeCode();

    // 50 sequential attempts + 20 random attempts were all verified as taken.
    expect(vi.mocked(prisma.practicePaper.findUnique).mock.calls.length).toBe(70);

    // The last resort is still PRAC- prefixed, and is UUID-derived so it cannot
    // collide even for two imports in the same millisecond.
    expect(code).toMatch(/^PRAC-[0-9A-F]{12}$/);
  });

  it("returns distinct codes on the UUID path for repeated calls", async () => {
    vi.mocked(prisma.practicePaper.count).mockResolvedValue(0);
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({ id: "existing" } as never);

    const codes = new Set<string>();
    for (let i = 0; i < 25; i++) {
      codes.add(await generatePracticeCode());
    }

    // 25 UUID-derived codes must all differ.
    expect(codes.size).toBe(25);
  });
});

describe("B3 — listing and ownership", () => {
  it("scopes the listing query to the student's own papers", async () => {
    await listPracticePapersForStudent(STUDENT);

    const where = vi.mocked(prisma.practicePaper.findMany).mock.calls[0][0]?.where;
    expect(where).toEqual({ ownerStudentId: STUDENT });
  });

  it("returns only summaries, never snapshots", async () => {
    vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([createdPaper] as never);

    const [summary] = await listPracticePapersForStudent(STUDENT);

    expect(summary.title).toBe("Newton Laws Practice");
    expect(summary).not.toHaveProperty("questions");
    expect(summary).not.toHaveProperty("questionSnapshot");
  });

  it("returns an empty list without touching attempts when there are no papers", async () => {
    vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([] as never);

    expect(await listPracticePapersForStudent(STUDENT)).toEqual([]);
    expect(prisma.practiceAttempt.findMany).not.toHaveBeenCalled();
  });

  it("rejects access to another student's paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({
      ...createdPaper,
      ownerStudentId: "someone-else",
    } as never);

    await expect(getOwnedPracticePaper("paper-1", STUDENT)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("reports a genuinely missing paper as not found", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(null as never);

    await expect(getOwnedPracticePaper("nope", STUDENT)).rejects.toMatchObject({
      code: "PAPER_NOT_FOUND",
    });
  });
});

describe("B3 — snapshot builder", () => {
  it("derives multiple_correct keys as an option-id array", () => {
    const snap = buildPracticeQuestionSnapshot(
      {
        id: "Q-9",
        type: "multiple_correct",
        difficulty: "hard",
        marks: 4,
        question: { text: "Select all" },
        options: [
          { id: "A", text: "a", correct: true },
          { id: "B", text: "b", correct: true },
          { id: "C", text: "c", correct: false },
        ],
      },
      1,
      null,
      null
    );

    expect(snap.correctAnswer).toEqual(["A", "B"]);
  });

  it("carries a true_false key straight through", () => {
    const snap = buildPracticeQuestionSnapshot(
      {
        id: "Q-10",
        type: "true_false",
        difficulty: "easy",
        marks: 1,
        question: { text: "Is it true?" },
        answer: true,
      },
      1,
      null,
      null
    );

    expect(snap.correctAnswer).toBe(true);
  });

  it("falls back to a generated customId when the question has none", () => {
    const snap = buildPracticeQuestionSnapshot(
      {
        id: "",
        type: "mcq",
        difficulty: "easy",
        marks: 1,
        question: { text: "x" },
        options: [{ id: "A", text: "a", correct: true }],
      },
      3,
      null,
      null
    );

    expect(snap.customId).toBe("Q-3");
  });
});

// ---------------------------------------------------------------------------
// B6.3.1 — objective-only policy (Decision 1, option A)
// ---------------------------------------------------------------------------

/**
 * B6.3.1: Practice is objective-only.
 *
 * A deferred type (short_answer / long_answer / image_based) is ungradeable by
 * `evaluateQuestionAnswer`, so storing one would inflate `maximumMarks` while
 * being impossible to answer — potentially putting `passed` (>=80%) permanently
 * out of reach. Per Decision 1 it is EXCLUDED at the Practice boundary and
 * reported per question, never silently dropped.
 */
describe("B6.3.1 — import excludes ungradeable question types", () => {
  /*
   * CHANGED: Practice now supports typed answers, so `short_answer` and
   * `long_answer` are IMPORTED rather than excluded. `image_based` is the only
   * remaining deferred type — Practice has no image understanding, so accepting it
   * would store a question that nothing can ever score.
   *
   * The exclusion MECHANISM is unchanged and still fully tested below: a deferred
   * question is not stored as a row, is reported by its SOURCE position, is
   * recorded in sourceMeta, is named in a warning line, and fails the whole paper
   * when nothing importable remains. Only the deferred SET shrank.
   */
  const DEFERRED = ["image_based"] as const;

  /** A question of a type Practice parses but cannot auto-grade. */
  function deferred(id: string, type: string, marks: number) {
    return {
      id,
      type,
      difficulty: "easy",
      marks,
      question: { text: `<p>${type} prompt</p>` },
      explanation: "Model answer recorded as prose.",
    };
  }

  /** A typed question Practice now accepts. */
  function typed(id: string, type: string, marks: number) {
    return {
      id,
      type,
      difficulty: "easy",
      marks,
      question: { text: `<p>${type} prompt</p>` },
      ...(type === "fill_in_blank" ? { answer: "Delhi" } : {}),
      explanation: "Model answer recorded as prose.",
    };
  }

  function paperWith(questions: Record<string, unknown>[], totalMarks?: number) {
    const declared = totalMarks ?? questions.reduce((sum, q) => sum + Number(q.marks ?? 1), 0);
    return validHtml({ totalMarks: declared }, { questions });
  }

  it("imports the objective questions and reports the excluded image_based one", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([...baseQuestions(), deferred("Q-3", "image_based", 4)]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    expect(result.questionsCount).toBe(2);
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0]).toMatchObject({
      questionNumber: 3,
      customId: "Q-3",
      type: "image_based",
    });
    expect(result.excluded[0].reason).toContain("cannot be auto-graded");
  });

  it("never stores an excluded question as a row", async () => {
    await importPracticePaperFromHtml({
      htmlContent: paperWith([...baseQuestions(), deferred("Q-3", "image_based", 4)]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });
    // 2 objective questions only — the third was never created.
    expect(vi.mocked(prisma.practicePaperQuestion.create).mock.calls).toHaveLength(2);
  });

  it("adds an explicit warning line naming the excluded question", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([...baseQuestions(), deferred("Q-3", "image_based", 4)]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });
    const line = result.warnings.find((w) => w.includes("Q-3"));
    expect(line).toBeDefined();
    expect(line).toContain("not imported");
    expect(line).toContain("image_based");
  });

  it("excludes every remaining deferred type", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([
        ...baseQuestions(),
        deferred("Q-3", "image_based", 1),
        deferred("Q-4", "image_based", 1),
      ]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });
    expect(result.excluded.map((e) => e.type)).toEqual([...DEFERRED, "image_based"]);
    expect(result.questionsCount).toBe(2);
  });

  it("reports the SOURCE position, not the filtered index", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([deferred("Q-0", "image_based", 1), ...baseQuestions()]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });
    // The deferred question was first in the file.
    expect(result.excluded[0].questionNumber).toBe(1);
  });

  it("fails loudly when EVERY question is ungradeable", async () => {
    await expect(
      importPracticePaperFromHtml({
        htmlContent: paperWith([
          deferred("Q-1", "image_based", 1),
          deferred("Q-2", "image_based", 1),
        ]),
        studentId: STUDENT,
        studentClassId: STUDENT_CLASS,
      })
    ).rejects.toMatchObject({ code: "EMPTY_PAPER" });
  });

  it("names the excluded questions in the all-deferred error", async () => {
    await expect(
      importPracticePaperFromHtml({
        htmlContent: paperWith([deferred("Q-1", "image_based", 1)]),
        studentId: STUDENT,
        studentClassId: STUDENT_CLASS,
      })
    ).rejects.toThrow(/image_based/);
  });

  /*
   * The positive half: typed questions are now imported, and mixed papers work.
   */

  it("IMPORTS typed long_answer and short_answer instead of excluding them", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([
        ...baseQuestions(),
        typed("Q-3", "long_answer", 4),
        typed("Q-4", "short_answer", 2),
      ]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    expect(result.excluded).toEqual([]);
    expect(result.questionsCount).toBe(4);
    expect(vi.mocked(prisma.practicePaperQuestion.create).mock.calls).toHaveLength(4);
  });

  it("IMPORTS a fill_in_blank and preserves its answer key", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([...baseQuestions(), typed("Q-3", "fill_in_blank", 1)]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    expect(result.excluded).toEqual([]);
    expect(result.questionsCount).toBe(3);

    const created = vi.mocked(prisma.practicePaperQuestion.create).mock.calls[2][0].data as {
      questionSnapshot: { type?: string; correctAnswer?: unknown };
    };
    expect(created.questionSnapshot.type).toBe("fill_in_blank");
    // The key is stored in the snapshot for server-side grading and must be
    // stripped by the delivery sanitizer.
    expect(created.questionSnapshot.correctAnswer).toBe("Delhi");
  });

  it("imports a MIXED paper of mcq, fill_in_blank and subjective with no exclusions", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: paperWith([
        {
          id: "M-1",
          type: "mcq",
          difficulty: "easy",
          marks: 1,
          question: { text: "<p>Pick one</p>" },
          options: [
            { id: "A", text: "a", correct: true },
            { id: "B", text: "b", correct: false },
          ],
        },
        typed("M-2", "fill_in_blank", 1),
        typed("M-3", "long_answer", 5),
      ]),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });

    expect(result.excluded).toEqual([]);
    expect(result.questionsCount).toBe(3);

    // Assert the VALUE WRITTEN, not the returned row: `result.paper` is whatever
    // the Prisma mock resolves to, so asserting on it would test the fixture.
    const written = vi.mocked(prisma.practicePaper.create).mock.calls[0][0].data as {
      totalMarks: number;
      totalQuestions: number;
    };
    expect(written.totalMarks).toBe(7); // 1 MCQ + 1 blank + 5 essay
    expect(written.totalQuestions).toBe(3);
  });

  it("an objective-only paper is completely unaffected", async () => {
    const result = await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: STUDENT_CLASS,
    });
    expect(result.excluded).toEqual([]);
    expect(result.questionsCount).toBe(2);
  });
});
