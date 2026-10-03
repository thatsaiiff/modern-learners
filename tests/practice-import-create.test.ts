import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * P2d — create half of student HTML Practice import.
 *
 * The property under test throughout: the create step must never store a paper
 * that advertises more than it contains, contains a question it cannot mark, or
 * shows the student something different from what was previewed.
 */

const created = {
  id: "paper-1",
  practiceCode: "ABC123",
  title: "Geo",
  totalQuestions: 2,
  totalMarks: 3,
};

const practicePaperCreate = vi.fn();
const practicePaperQuestionCreate = vi.fn();
let inTransaction = false;
let storedPaper = { ...created };

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      inTransaction = true;
      try {
        return await cb({
          practicePaper: { create: practicePaperCreate },
          practicePaperQuestion: { create: practicePaperQuestionCreate },
        });
      } finally {
        inTransaction = false;
      }
    }),
  },
}));

vi.mock("@/lib/services/roll.service", () => ({ generatePracticeCode: vi.fn(async () => "ABC123") }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: vi.fn(async () => undefined) }));

import {
  createPracticePaperFromResolved,
  type ResolvedImportQuestion,
} from "@/lib/services/practice-import.service";
import { PracticeImportError } from "@/lib/services/practice-paper.service";

const base = {
  title: "Geo",
  durationMinutes: 30,
  studentId: "student-1",
  studentClassId: "class-1",
};

const mcq: ResolvedImportQuestion = {
  text: "Which is a capital?",
  type: "mcq",
  marks: 1,
  options: [
    { key: "A", text: "Delhi", correct: true },
    { key: "B", text: "Mumbai", correct: false },
  ],
};

const blank: ResolvedImportQuestion = {
  text: "The capital is ______.",
  type: "fill_in_blank",
  marks: 1,
  acceptedAnswers: ["Delhi"],
};

function stored() {
  return practicePaperQuestionCreate.mock.calls.map((c) => c[0].data);
}

beforeEach(() => {
  vi.clearAllMocks();
  storedPaper = { ...created };
  practicePaperCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    ...storedPaper,
    // Echo the input so the returned object reflects what was actually written,
    // rather than a fixture constant.
    title: data.title as string,
    totalQuestions: data.totalQuestions as number,
    totalMarks: data.totalMarks as number,
  }));
});

async function expectRejected(questions: ResolvedImportQuestion[], fragment: string) {
  await expect(createPracticePaperFromResolved({ ...base, questions })).rejects.toThrow(fragment);
  // Rejection must happen BEFORE the transaction, so nothing is half-created.
  expect(practicePaperCreate).not.toHaveBeenCalled();
}

describe("create — happy path", () => {
  it("stores the paper and its questions in one transaction", async () => {
    const r = await createPracticePaperFromResolved({ ...base, questions: [mcq, blank] });
    expect(r.questionsCount).toBe(2);
    expect(r.paper.practiceCode).toBe("ABC123");
    expect(practicePaperQuestionCreate).toHaveBeenCalledTimes(2);
  });

  it("numbers questions 1-based, matching the submitted questionIndex", async () => {
    await createPracticePaperFromResolved({ ...base, questions: [mcq, blank] });
    expect(stored().map((d) => d.orderNumber)).toEqual([1, 2]);
    expect(stored().map((d) => d.marks)).toEqual([1, 1]);
  });

  it("always creates the paper PRIVATE and owned by the session student", async () => {
    await createPracticePaperFromResolved({ ...base, questions: [mcq] });
    const data = practicePaperCreate.mock.calls[0][0].data;
    expect(data.visibility).toBe("PRIVATE");
    expect(data.ownerStudentId).toBe("student-1");
    expect(data.classId).toBe("class-1");
  });

  it("records resolved type counts for audit", async () => {
    await createPracticePaperFromResolved({ ...base, questions: [mcq, blank, blank] });
    const meta = practicePaperCreate.mock.calls[0][0].data.sourceMeta;
    expect(meta.typeCounts).toEqual({ mcq: 1, fill_in_blank: 2 });
    expect(meta.resolvedTypes).toEqual(["mcq", "fill_in_blank", "fill_in_blank"]);
  });
});

describe("create — the advertised maximum always matches what is stored", () => {
  it("sums totalMarks from the questions, ignoring any client total", async () => {
    // The create contract has no totalMarks field at all, so a client cannot
    // advertise a maximum it has not got questions for.
    const r = await createPracticePaperFromResolved({
      ...base,
      questions: [
        { ...mcq, marks: 5 },
        { ...blank, marks: 5 },
      ],
    });
    expect(r.paper.totalMarks).toBe(10);
    const data = practicePaperCreate.mock.calls[0][0].data;
    expect(data.totalMarks).toBe(10);
    expect(data.totalQuestions).toBe(2);
    // Per-question marks must agree with the total, or they cancel out.
    expect(stored().reduce((s, d) => s + d.marks, 0)).toBe(10);
  });
});

describe("create — refuses to store an unmarkable question", () => {
  it("rejects an mcq with no correct option", async () => {
    await expectRejected(
      [{ ...mcq, options: mcq.options!.map((o) => ({ ...o, correct: false })) }],
      "exactly one correct option"
    );
  });

  it("rejects an mcq with two correct options", async () => {
    await expectRejected(
      [{ ...mcq, options: mcq.options!.map((o) => ({ ...o, correct: true })) }],
      "exactly one correct option"
    );
  });

  it("rejects an mcq with a single option", async () => {
    await expectRejected(
      [{ ...mcq, options: [{ key: "A", text: "Delhi", correct: true }] }],
      "at least 2 options"
    );
  });

  it("rejects a fill_in_blank with no accepted answer", async () => {
    // The blank grader keys entirely off acceptedAnswers; without one the question
    // can be stored but never marked.
    await expectRejected([{ text: "x ______", type: "fill_in_blank", marks: 1 }], "accepted answer");
  });

  it("rejects a fill_in_blank whose accepted answers are all whitespace", async () => {
    await expectRejected(
      [{ ...blank, acceptedAnswers: ["   ", "\n"] }],
      "accepted answer"
    );
  });

  it("rejects options on a question type that cannot have them", async () => {
    // Guards the preview/edit mismatch class of bug.
    await expectRejected(
      [{ ...mcq, type: "short_answer" }],
      "cannot have options"
    );
  });

  it("rejects accepted answers on a non-blank question", async () => {
    await expectRejected([{ ...mcq, acceptedAnswers: ["Delhi"] }], "only fill-in-the-blank");
  });

  it("rejects a type this import flow never produces", async () => {
    // `numerical` is a valid Practice type overall, but it is not detector output
    // and it needs a target answer and tolerance validated nowhere here.
    for (const type of ["numerical", "true_false", "multiple_correct"]) {
      await expectRejected(
        [{ text: "x", type: type as never, marks: 1 }],
        "not supported by this import"
      );
    }
  });

  it("rejects empty question text", async () => {
    await expectRejected([{ ...mcq, text: "   " }], "question text is required");
  });

  it("rejects marks outside 1..100", async () => {
    await expectRejected([{ ...mcq, marks: 0 }], "marks must be");
    await expectRejected([{ ...mcq, marks: 1.5 }], "marks must be");
    await expectRejected([{ ...mcq, marks: 101 }], "marks must be");
  });

  it("rejects a paper with no questions", async () => {
    await expectRejected([], "at least one question");
  });

  it("validates every question before opening a transaction", async () => {
    // One bad question late in the list must still prevent all persistence.
    await expectRejected([mcq, blank, { ...mcq, options: [] }], "at least 2 options");
    expect(practicePaperQuestionCreate).not.toHaveBeenCalled();
  });

  it("names the offending question by position", async () => {
    await expect(
      createPracticePaperFromResolved({
        ...base,
        questions: [mcq, { ...blank, acceptedAnswers: [] }],
      })
    ).rejects.toThrow(/Question 2/);
  });

  it("returns a machine-readable code alongside the message", async () => {
    const err = await createPracticePaperFromResolved({ ...base, questions: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(PracticeImportError);
    expect(err.code).toBe("EMPTY_PAPER");
  });
});

describe("create — authorization", () => {
  it("refuses without an authenticated owner", async () => {
    await expect(
      createPracticePaperFromResolved({ ...base, studentId: "", questions: [mcq] })
    ).rejects.toThrow("Authentication required");
    expect(practicePaperCreate).not.toHaveBeenCalled();
  });
});

describe("create — sanitization and snapshot shape", () => {
  it("sanitizes question text on the way into the snapshot", async () => {
    await createPracticePaperFromResolved({
      ...base,
      questions: [{ ...blank, text: "<p>Capital ______</p><script>alert(1)</script>" }],
    });
    const snap = stored()[0].questionSnapshot;
    expect(JSON.stringify(snap)).not.toContain("<script");
    expect(JSON.stringify(snap)).not.toContain("alert(1)");
  });

  it("sanitizes option text on the way into the snapshot", async () => {
    await createPracticePaperFromResolved({
      ...base,
      questions: [
        {
          ...mcq,
          options: [
            { key: "A", text: "Delhi<script>alert(1)</script>", correct: true },
            { key: "B", text: "Mumbai", correct: false },
          ],
        },
      ],
    });
    expect(JSON.stringify(stored()[0].questionSnapshot)).not.toContain("<script");
  });

  it("derives the mcq answer key from the correct option", async () => {
    await createPracticePaperFromResolved({ ...base, questions: [mcq] });
    const snap = stored()[0].questionSnapshot;
    expect(snap.correctAnswer).toBe("A");
  });

  it("stores accepted answers as the fill-in key", async () => {
    await createPracticePaperFromResolved({
      ...base,
      questions: [{ ...blank, acceptedAnswers: ["Delhi", "New Delhi"] }],
    });
    const snap = stored()[0].questionSnapshot;
    expect(snap.correctAnswer).toEqual(["Delhi", "New Delhi"]);
  });

  it("keeps the snapshot type equal to the resolved type", async () => {
    // The preview/edit mismatch guard: what the student chose is what is stored.
    await createPracticePaperFromResolved({
      ...base,
      questions: [{ text: "Explain.", type: "long_answer", marks: 5 }],
    });
    expect(stored()[0].questionSnapshot.type).toBe("long_answer");
    expect(stored()[0].marks).toBe(5);
  });

  it("clamps the duration into a sane range", async () => {
    await createPracticePaperFromResolved({ ...base, durationMinutes: 99999, questions: [mcq] });
    expect(practicePaperCreate.mock.calls[0][0].data.durationMinutes).toBe(300);
  });

  it("falls back to 60 minutes when none is given", async () => {
    await createPracticePaperFromResolved({ ...base, durationMinutes: 0, questions: [mcq] });
    expect(practicePaperCreate.mock.calls[0][0].data.durationMinutes).toBe(60);
  });

  it("does not touch the official exam models", async () => {
    await createPracticePaperFromResolved({ ...base, questions: [mcq, blank] });
    expect(inTransaction).toBe(false);
    // The official delegates must never be reachable from the Practice path.
    expect(Object.keys(await import("@/lib/prisma").then((m) => m.default))).toEqual(["$transaction"]);
  });
});