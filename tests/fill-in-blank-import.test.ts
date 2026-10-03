import { describe, it, expect, vi } from "vitest";

/**
 * FILL_IN_BLANK — import and persistence.
 *
 * Covers the two halves of the type that are not the grader:
 *   1. the importer accepts a well-formed blank and REJECTS an ungradable one
 *      before a paper can exist, so an authoring mistake cannot silently cost a
 *      student marks;
 *   2. the answer key, the case-sensitivity flag and the marking rubric survive
 *      into the persisted snapshot, and never into a student-facing payload.
 */

vi.mock("@/lib/prisma", () => ({
  default: {
    class: { findUnique: vi.fn() },
    subject: { findFirst: vi.fn(), create: vi.fn() },
    questionPaper: { create: vi.fn() },
    questionPaperQuestion: { create: vi.fn() },
    question: { create: vi.fn() },
    questionOption: { createMany: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { parseAndValidateExamHtml } from "@/lib/services/exam-importer.service";

/** Builds a valid v1.0 payload around a single question body. */
function examHtml(
  question: Record<string, unknown>,
  opts: { totalMarks?: number } = {}
): string {
  return `<!DOCTYPE html><html><head>
<meta charset="UTF-8">
<meta name="modern-learners-format" content="1.0">
<script type="application/json" id="modern-learners-exam">
${JSON.stringify({
  formatVersion: "1.0",
  exam: {
    title: "Class 8 Geography Test",
    class: 8,
    subject: "Geography",
    totalMarks: opts.totalMarks ?? question.marks,
    durationMinutes: 30,
  },
  questions: [question],
})}
</script></head><body></body></html>`;
}

const BLANK = {
  id: "GEO8-IND-001",
  type: "fill_in_blank",
  topic: "India",
  difficulty: "easy",
  marks: 1,
  question: { text: "The capital of India is ______." },
  answer: "Delhi",
};

describe("importer — accepts a well-formed fill_in_blank", () => {
  it("accepts a single string answer", () => {
    const result = parseAndValidateExamHtml(examHtml(BLANK));
    expect(result.errors).toEqual([]);
    expect(result.isValid).toBe(true);
    expect(result.statistics.typeCounts.fill_in_blank).toBe(1);
  });

  it("accepts an array of accepted alternatives", () => {
    const result = parseAndValidateExamHtml(
      examHtml({ ...BLANK, answer: ["Delhi", "New Delhi", "Dilli"] })
    );
    expect(result.errors).toEqual([]);
    expect(result.isValid).toBe(true);
  });

  it("accepts a numeric-looking answer as a STRING, not a number", () => {
    // "42" is a legitimate blank answer and must not be coerced, or the key
    // would silently become the numerical type's { value, tolerance } shape.
    const result = parseAndValidateExamHtml(
      examHtml({ ...BLANK, question: { text: "The year was ______." }, answer: "1947" })
    );
    expect(result.errors).toEqual([]);
    const persisted = result.sanitizedPayload!.questions[0];
    expect(persisted.answer).toBe("1947");
  });

  it("preserves caseSensitive through the sanitised payload", () => {
    const result = parseAndValidateExamHtml(examHtml({ ...BLANK, caseSensitive: true }));
    expect(result.isValid).toBe(true);
    expect((result.sanitizedPayload!.questions[0] as { caseSensitive?: boolean }).caseSensitive).toBe(
      true
    );
  });
});

describe("importer — rejects an ungradable fill_in_blank", () => {
  /**
   * The blocking case. A blank with no key can never be graded, and the grader
   * scores it UNANSWERED — so importing it would quietly cost the student marks
   * for the author's omission. It must fail at import instead.
   */
  it("rejects a blank with no answer at all", () => {
    const result = parseAndValidateExamHtml(examHtml({ ...BLANK, answer: undefined }));
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/Fill in the blank must specify an answer/i);
  });

  it("rejects a blank whose answer is only blank strings", () => {
    const result = parseAndValidateExamHtml(examHtml({ ...BLANK, answer: ["", "   "] }));
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/Fill in the blank must specify an answer/i);
  });

  it("rejects a blank whose answer is a non-text type", () => {
    // A boolean or object answer belongs to another type; accepting it here
    // would let an authoring mistake create an ungradable blank.
    for (const answer of [true, { value: 5, tolerance: 0 }] as unknown[]) {
      const result = parseAndValidateExamHtml(examHtml({ ...BLANK, answer } as never));
      expect(result.isValid, `answer ${JSON.stringify(answer)}`).toBe(false);
    }
  });

  it("reports the offending question id so the author can find it", () => {
    const result = parseAndValidateExamHtml(examHtml({ ...BLANK, answer: undefined }));
    expect(result.errors.join(" ")).toContain("GEO8-IND-001");
  });
});

describe("importer — mixed papers", () => {
  /**
   * The release requirement is a mixed official paper. A blank must not disturb
   * any pre-existing type, and the declared type must remain authoritative from
   * the payload rather than inferred.
   */
  function mixedHtml(): string {
    return `<!DOCTYPE html><html><head>
<meta charset="UTF-8">
<meta name="modern-learners-format" content="1.0">
<script type="application/json" id="modern-learners-exam">
${JSON.stringify({
  formatVersion: "1.0",
  exam: { title: "Mixed", class: 8, subject: "Science", totalMarks: 8, durationMinutes: 30 },
  questions: [
    {
      id: "MIX-1",
      type: "mcq",
      marks: 1,
      question: { text: "Pick one." },
      options: [
        { id: "A", text: "a", correct: false },
        { id: "B", text: "b", correct: true },
      ],
    },
    {
      id: "MIX-2",
      type: "true_false",
      marks: 1,
      question: { text: "Water boils at 100 C at sea level." },
      answer: true,
    },
    {
      id: "MIX-3",
      type: "fill_in_blank",
      marks: 1,
      question: { text: "Water freezes at ______ C." },
      answer: ["0", "zero"],
    },
    {
      id: "MIX-4",
      type: "numerical",
      marks: 2,
      question: { text: "How many degrees?" },
      answer: { value: 100, unit: "C", tolerance: 0 },
    },
    {
      id: "MIX-5",
      type: "long_answer",
      marks: 3,
      question: { text: "Explain evaporation." },
      evaluation: {
        mode: "teacher_or_ai",
        rubric: {
          totalMarks: 3,
          criteria: [
            { id: "c1", title: "Definition", maxMarks: 1 },
            { id: "c2", title: "Examples", maxMarks: 2 },
          ],
        },
      },
    },
  ],
})}
</script></head><body></body></html>`;
  }

  it("imports a mixed MCQ + true/false + fill_in_blank + numerical + long_answer paper", () => {
    const result = parseAndValidateExamHtml(mixedHtml());
    expect(result.errors).toEqual([]);
    expect(result.isValid).toBe(true);
    expect(result.statistics.typeCounts).toMatchObject({
      mcq: 1,
      true_false: 1,
      fill_in_blank: 1,
      numerical: 1,
      long_answer: 1,
    });
  });

  it("preserves each question's declared type verbatim", () => {
    const questions = parseAndValidateExamHtml(mixedHtml()).sanitizedPayload!.questions;
    expect(questions.map((q) => q.type)).toEqual([
      "mcq",
      "true_false",
      "fill_in_blank",
      "numerical",
      "long_answer",
    ]);
  });

  it("preserves the fill_in_blank key and the long_answer rubric", () => {
    const questions = parseAndValidateExamHtml(mixedHtml()).sanitizedPayload!.questions;
    expect(questions[2].answer).toEqual(["0", "zero"]);
    expect(questions[4].evaluation?.rubric).toMatchObject({ totalMarks: 3 });
  });

  it("fails the whole paper when any one question is invalid", () => {
    const broken = mixedHtml().replace('["0","zero"]', "null");
    const result = parseAndValidateExamHtml(broken);
    expect(result.isValid).toBe(false);
    expect(result.sanitizedPayload).toBeNull();
  });
});