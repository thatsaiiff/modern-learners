import { describe, it, expect } from "vitest";
import {
  validatePracticeQuestion,
  validatePracticeQuestionSet,
  PRACTICE_IMPORTABLE_QUESTION_TYPES,
  PRACTICE_AUTO_GRADED_QUESTION_TYPES,
  PRACTICE_DEFERRED_GRADING_TYPES,
  PRACTICE_QUESTION_ISSUE,
  practiceQuestionValidationService,
} from "@/lib/services/practice-question-validation.service";

/**
 * B5 Commit 1 — Practice question validation.
 *
 * These tests exercise the real validator against constructed fixtures. Nothing
 * here asserts on a value the test itself assigned to a local constant: every
 * expectation is about the validator's decision derived from an input fixture.
 *
 * The rule set is extracted from the HTML importer's inline per-question checks
 * (lib/services/exam-importer.service.ts:222-253) plus the gaps the B5 audit
 * identified in the weaker direct-create path:
 *   - option-id uniqueness (never checked anywhere in the repo)
 *   - a required boolean `option.correct` (optional on the create route)
 *   - numerical answer SHAPE, not merely presence
 *   - non-empty question text and marks > 0 enforced independently of Zod
 */

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const validMcq = () => ({
  id: "Q-1",
  type: "mcq",
  difficulty: "easy",
  marks: 2,
  question: { text: "<p>Which law applies?</p>" },
  options: [
    { id: "A", text: "First law", correct: true },
    { id: "B", text: "Second law", correct: false },
  ],
});

const validMultipleCorrect = () => ({
  id: "Q-2",
  type: "multiple_correct",
  difficulty: "medium",
  marks: 4,
  question: { text: "<p>Select all that apply</p>" },
  options: [
    { id: "A", text: "One", correct: true },
    { id: "B", text: "Two", correct: true },
    { id: "C", text: "Three", correct: false },
  ],
});

const validTrueFalse = () => ({
  id: "Q-3",
  type: "true_false",
  marks: 1,
  question: { text: "<p>Is this true?</p>" },
  answer: true,
});

const validNumerical = () => ({
  id: "Q-4",
  type: "numerical",
  marks: 3,
  question: { text: "<p>Value of g?</p>" },
  answer: { value: 9.8, tolerance: 0.1, unit: "m/s2" },
});

const codes = (result: ReturnType<typeof validatePracticeQuestion>) =>
  result.errors.map((e) => e.code);

// ---------------------------------------------------------------------------
// Valid questions
// ---------------------------------------------------------------------------

describe("B5 — validator accepts well-formed questions", () => {
  it("accepts a valid MCQ", () => {
    const result = validatePracticeQuestion(validMcq());
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("accepts a valid multiple_correct", () => {
    const result = validatePracticeQuestion(validMultipleCorrect());
    expect(result.isValid).toBe(true);
  });

  it("accepts a valid true_false", () => {
    expect(validatePracticeQuestion(validTrueFalse()).isValid).toBe(true);
  });

  it("accepts a valid numerical with a value object", () => {
    expect(validatePracticeQuestion(validNumerical()).isValid).toBe(true);
  });

  it("accepts a valid numerical with a bare number", () => {
    const result = validatePracticeQuestion({
      id: "Q-5",
      type: "numerical",
      marks: 2,
      question: { text: "How many?" },
      answer: 42,
    });
    expect(result.isValid).toBe(true);
  });

  it("treats difficulty as optional (importer default is medium)", () => {
    const q = validMcq();
    delete (q as Record<string, unknown>).difficulty;
    expect(validatePracticeQuestion(q).isValid).toBe(true);
  });

  it("accepts extra unknown fields (e.g. explanation, evaluation) without complaint", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      explanation: "Because forces are paired.",
      evaluation: { mode: "rubric", rubric: { criteria: ["x"] } },
      topic: "Forces",
      chapter: "Newton",
    });
    expect(result.isValid).toBe(true);
  });

  it("accepts a zero tolerance as valid", () => {
    const result = validatePracticeQuestion({
      ...validNumerical(),
      answer: { value: 5, tolerance: 0 },
    });
    expect(result.isValid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Question type rules
// ---------------------------------------------------------------------------

describe("B5 — supported question types", () => {
  it("rejects a missing type", () => {
    const q = validMcq();
    delete (q as Record<string, unknown>).type;
    const result = validatePracticeQuestion(q);
    expect(codes(result)).toEqual([PRACTICE_QUESTION_ISSUE.TYPE_MISSING]);
  });

  it("rejects an unknown type", () => {
    const result = validatePracticeQuestion({ ...validMcq(), type: "essay" });
    expect(codes(result)).toEqual([PRACTICE_QUESTION_ISSUE.TYPE_UNSUPPORTED]);
    expect(result.errors[0].message).toContain("essay");
  });

  it("rejects a non-string type", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), type: 7 }))).toEqual([
      PRACTICE_QUESTION_ISSUE.TYPE_MISSING,
    ]);
  });

  it("rejects an invalid difficulty", () => {
    const result = validatePracticeQuestion({ ...validMcq(), difficulty: "impossible" });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.DIFFICULTY_INVALID);
  });

  it("stops after a bad type instead of cascading derived errors", () => {
    // A question with no type cannot be reliably checked for options/answer, so
    // exactly one error is emitted.
    const result = validatePracticeQuestion({
      id: "Q-9",
      marks: 0,
      question: { text: "" },
      options: [],
    });
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].code).toBe(PRACTICE_QUESTION_ISSUE.TYPE_MISSING);
  });

  it("warns, but does not fail, for a type Practice cannot auto-grade", () => {
    // CHANGED: long_answer is now supported, so it produces NO warning. The one
    // remaining deferred type is image_based, and that is what this test now
    // exercises. The warn-don't-fail contract itself is unchanged; only the type
    // used to demonstrate it moved.
    const supported = validatePracticeQuestion({
      id: "Q-10",
      type: "long_answer",
      marks: 5,
      question: { text: "Explain in detail." },
    });
    expect(supported.isValid).toBe(true);
    expect(supported.warnings.map((w) => w.code)).not.toContain("DEFERRED_GRADING_TYPE");

    const deferred = validatePracticeQuestion({
      id: "Q-11",
      type: "image_based",
      marks: 5,
      question: { text: "Label the diagram." },
    });

    // Importable today, so NOT an error.
    expect(deferred.isValid).toBe(true);
    expect(deferred.warnings.map((w) => w.code)).toEqual(["DEFERRED_GRADING_TYPE"]);
  });

  it("knows exactly which types are deferred", () => {
    // CHANGED: typed answers are now supported. fill_in_blank, long_answer and
    // short_answer joined PRACTICE_AUTO_GRADED_QUESTION_TYPES, so `image_based`
    // is the only remaining deferred type. It stays deferred because Practice has
    // no image understanding and nothing would ever score it.
    expect([...PRACTICE_DEFERRED_GRADING_TYPES].sort()).toEqual(["image_based"]);
    // Every importable type is either auto-graded or deferred — no gap.
    expect(PRACTICE_AUTO_GRADED_QUESTION_TYPES.length + PRACTICE_DEFERRED_GRADING_TYPES.length).toBe(
      PRACTICE_IMPORTABLE_QUESTION_TYPES.length
    );
  });
});

// ---------------------------------------------------------------------------
// Text and marks
// ---------------------------------------------------------------------------

describe("B5 — question text", () => {
  it("rejects a missing question object", () => {
    const q = validMcq();
    delete (q as Record<string, unknown>).question;
    expect(codes(validatePracticeQuestion(q))).toContain(
      PRACTICE_QUESTION_ISSUE.TEXT_MISSING
    );
  });

  it("rejects empty text", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), question: { text: "" } }))).toContain(
      PRACTICE_QUESTION_ISSUE.TEXT_MISSING
    );
  });

  it("rejects whitespace-only text", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), question: { text: "   \n  " } }))).toContain(
      PRACTICE_QUESTION_ISSUE.TEXT_MISSING
    );
  });

  it("rejects non-string text", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), question: { text: 42 } }))).toContain(
      PRACTICE_QUESTION_ISSUE.TEXT_INVALID
    );
  });
});

describe("B5 — marks", () => {
  it("rejects zero marks", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), marks: 0 }))).toContain(
      PRACTICE_QUESTION_ISSUE.MARKS_INVALID
    );
  });

  it("rejects negative marks", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), marks: -1 }))).toContain(
      PRACTICE_QUESTION_ISSUE.MARKS_INVALID
    );
  });

  it("rejects NaN and Infinity (hostile)", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), marks: NaN }))).toContain(
      PRACTICE_QUESTION_ISSUE.MARKS_INVALID
    );
    expect(codes(validatePracticeQuestion({ ...validMcq(), marks: Infinity }))).toContain(
      PRACTICE_QUESTION_ISSUE.MARKS_INVALID
    );
  });

  it("rejects a missing or non-numeric marks value", () => {
    expect(codes(validatePracticeQuestion({ ...validMcq(), marks: "2" }))).toContain(
      PRACTICE_QUESTION_ISSUE.MARKS_INVALID
    );
    expect(codes(validatePracticeQuestion({ ...validTrueFalse(), marks: undefined }))).toContain(
      PRACTICE_QUESTION_ISSUE.MARKS_INVALID
    );
  });

  it("accepts fractional marks", () => {
    expect(validatePracticeQuestion({ ...validMcq(), marks: 1.5 }).isValid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// MCQ options
// ---------------------------------------------------------------------------

describe("B5 — MCQ options", () => {
  it("rejects a missing options array", () => {
    const q = validMcq();
    delete (q as Record<string, unknown>).options;
    expect(codes(validatePracticeQuestion(q))).toContain(PRACTICE_QUESTION_ISSUE.OPTIONS_MISSING);
  });

  it("rejects fewer than two options", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [{ id: "A", text: "Only", correct: true }],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTIONS_TOO_FEW);
  });

  it("rejects an empty options array", () => {
    const result = validatePracticeQuestion({ ...validMcq(), options: [] });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTIONS_TOO_FEW);
  });

  it("rejects a non-array options value (hostile)", () => {
    const result = validatePracticeQuestion({ ...validMcq(), options: { "0": "nope" } });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTIONS_NOT_ARRAY);
  });

  it("rejects zero correct options", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "a", correct: false },
        { id: "B", text: "b", correct: false },
      ],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_COUNT_ZERO);
  });

  it("rejects more than one correct option in an MCQ", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "a", correct: true },
        { id: "B", text: "b", correct: true },
      ],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_COUNT_MULTIPLE);
  });

  it("rejects duplicate option ids — the gap the audit identified", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "first", correct: true },
        { id: "A", text: "duplicate id", correct: false },
      ],
    });
    const dupes = result.errors.filter((e) => e.code === PRACTICE_QUESTION_ISSUE.OPTION_ID_DUPLICATE);
    expect(dupes).toHaveLength(1);
    expect(dupes[0].optionIndex).toBe(1);
  });

  it("allows identical option TEXT with distinct ids", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "Same", correct: true },
        { id: "B", text: "Same", correct: false },
      ],
    });
    expect(result.isValid).toBe(true);
  });

  it("treats option-id uniqueness as case-sensitive, matching the grader's ===", () => {
    // evaluateQuestionAnswer matches selected option ids with strict equality
    // (grading.service.ts:117-121), so "A" and "a" are genuinely distinct.
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "upper", correct: true },
        { id: "a", text: "lower", correct: false },
      ],
    });
    expect(result.isValid).toBe(true);
  });

  it("rejects an empty or missing option id", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "", text: "blank id", correct: true },
        { id: "B", text: "ok", correct: false },
      ],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_ID_MISSING);
  });

  it("rejects empty or missing option text", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "", correct: true },
        { id: "B", text: "ok", correct: false },
      ],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_TEXT_MISSING);
  });

  it("requires a boolean `correct` flag on every option", () => {
    // Optional on app/api/papers/route.ts; the grader depends on it being a real
    // boolean, so authoring must enforce it.
    const missing = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "a" },
        { id: "B", text: "b", correct: false },
      ] as never,
    });
    expect(codes(missing)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_INVALID);

    const stringy = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "A", text: "a", correct: "true" },
        { id: "B", text: "b", correct: false },
      ] as never,
    });
    expect(codes(stringy)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_INVALID);
  });

  it("rejects a non-object option entry (hostile)", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: ["A", { id: "B", text: "b", correct: false }] as never,
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_NOT_AN_OBJECT);
  });

  it("rejects a null option entry (hostile)", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [null, { id: "B", text: "b", correct: false }] as never,
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_NOT_AN_OBJECT);
  });

  it("reports every malformed option, not just the first", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "", text: "", correct: "yes" },
        { id: "B", text: "b", correct: false },
      ] as never,
    });
    // id, text and correct all flagged on option 0.
    expect(result.errors.filter((e) => e.optionIndex === 0).length).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// multiple_correct
// ---------------------------------------------------------------------------

describe("B5 — multiple_correct options", () => {
  it("requires at least two options", () => {
    const result = validatePracticeQuestion({
      ...validMultipleCorrect(),
      options: [{ id: "A", text: "only", correct: true }],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTIONS_TOO_FEW);
  });

  it("requires at least one correct option", () => {
    const result = validatePracticeQuestion({
      ...validMultipleCorrect(),
      options: [
        { id: "A", text: "a", correct: false },
        { id: "B", text: "b", correct: false },
      ],
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_COUNT_ZERO);
  });

  it("permits all options being correct (unlike MCQ)", () => {
    const result = validatePracticeQuestion({
      ...validMultipleCorrect(),
      options: [
        { id: "A", text: "a", correct: true },
        { id: "B", text: "b", correct: true },
      ],
    });
    expect(result.isValid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Answer shape per type
// ---------------------------------------------------------------------------

describe("B5 — answer shape", () => {
  it("requires a boolean answer for true_false", () => {
    for (const bad of ["true", 1, {}, [], null]) {
      const result = validatePracticeQuestion({ ...validTrueFalse(), answer: bad });
      expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_NOT_BOOLEAN);
    }
  });

  it("requires an answer value for numerical", () => {
    for (const bad of [undefined, null]) {
      const result = validatePracticeQuestion({ ...validNumerical(), answer: bad });
      expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_MISSING);
    }
  });

  it("rejects a boolean numerical answer — a real gap the importer allows", () => {
    // The importer's Zod union permits boolean|number|object, so `answer: true`
    // on a numerical question passes structural validation. The grader would then
    // read a non-numeric expected value (grading.service.ts:196).
    const result = validatePracticeQuestion({ ...validNumerical(), answer: true });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_NOT_NUMERIC);
  });

  it("rejects a non-numeric value inside a numerical answer object", () => {
    const result = validatePracticeQuestion({
      ...validNumerical(),
      answer: { value: "9.8" },
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_VALUE_INVALID);
  });

  it("rejects a NaN or Infinity numerical value", () => {
    expect(
      codes(validatePracticeQuestion({ ...validNumerical(), answer: { value: NaN } }))
    ).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_VALUE_INVALID);
    expect(
      codes(validatePracticeQuestion({ ...validNumerical(), answer: { value: Infinity } }))
    ).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_VALUE_INVALID);
  });

  it("rejects a negative or non-numeric tolerance", () => {
    expect(
      codes(validatePracticeQuestion({ ...validNumerical(), answer: { value: 1, tolerance: -1 } }))
    ).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_TOLERANCE_INVALID);
    expect(
      codes(validatePracticeQuestion({ ...validNumerical(), answer: { value: 1, tolerance: "x" } }))
    ).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_TOLERANCE_INVALID);
  });

  it("rejects a non-string unit", () => {
    const result = validatePracticeQuestion({
      ...validNumerical(),
      answer: { value: 1, unit: 5 },
    });
    expect(codes(result)).toContain(PRACTICE_QUESTION_ISSUE.ANSWER_UNIT_INVALID);
  });

  it("does not require an answer for option-based types", () => {
    // MCQ's answer is derived from options[].correct, so `answer` is irrelevant.
    const result = validatePracticeQuestion(validMcq());
    expect(codes(result)).not.toContain(PRACTICE_QUESTION_ISSUE.ANSWER_MISSING);
  });
});

// ---------------------------------------------------------------------------
// Hostile / malformed top-level input
// ---------------------------------------------------------------------------

describe("B5 — hostile and malformed structures", () => {
  it("rejects non-object input without throwing", () => {
    for (const bad of [null, undefined, 0, "", "question", true, [], NaN]) {
      const result = validatePracticeQuestion(bad);
      expect(result.isValid).toBe(false);
      expect(result.errors[0].code).toBe(PRACTICE_QUESTION_ISSUE.NOT_AN_OBJECT);
    }
  });

  it("never throws on malformed data of any shape", () => {
    // Threat model: every real path into a Practice question is JSON.parse
    // (req.json()) or Cheerio (the HTML importer). Both yield plain data, so the
    // reachable hostile inputs are wrong-typed or wrong-shaped VALUES, which is
    // exactly what this list covers.
    const hostile: unknown[] = [
      null,
      undefined,
      0,
      "",
      "question",
      true,
      NaN,
      [],
      [[]],
      {},
      { type: "mcq" },
      { type: "mcq", options: null, question: null, marks: null },
      { type: "numerical", answer: { value: {} } },
      { type: "mcq", options: [1, 2, 3] },
      { type: "mcq", options: [{ id: {}, text: [], correct: null }] },
      { type: "mcq", question: { text: "x" }, marks: 1, options: "not-an-array" },
      Object.create(null),
    ];
    for (const input of hostile) {
      expect(() => validatePracticeQuestion(input)).not.toThrow();
    }
  });

  it("reads only the fields it validates, so a throwing getter on an unused field is never touched", () => {
    // The validator does not need `explanation`, `evaluation` or `aiEvaluation`.
    // Not reading them keeps the read surface small, which is what makes a
    // hostile getter on those fields harmless.
    const result = validatePracticeQuestion({
      id: "Q-1",
      type: "mcq",
      marks: 1,
      question: { text: "ok" },
      options: [],
      get explanation(): string {
        throw new Error("explanation must never be read");
      },
      get evaluation(): unknown {
        throw new Error("evaluation must never be read");
      },
    } as never);
    // Fails on the (empty) options, not by crashing.
    expect(result.isValid).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain(PRACTICE_QUESTION_ISSUE.OPTIONS_TOO_FEW);
  });

  it("documents the boundary: an object that throws on EVERY property read is out of scope", () => {
    // Deliberately NOT swallowed. Defending against this would mean wrapping every
    // field access in try/catch, adding real complexity for an input that no
    // production path can construct: JSON.parse and Cheerio both yield plain data,
    // and a Proxy cannot survive serialisation. Recorded here so the decision is
    // explicit rather than accidental.
    const throwsOnEveryRead = new Proxy(
      {},
      {
        get() {
          throw new Error("trap");
        },
      }
    );

    expect(() => validatePracticeQuestion(throwsOnEveryRead)).toThrow("trap");
  });

  it("echoes an empty questionId for hostile input without crashing", () => {
    const result = validatePracticeQuestion({ marks: 5 });
    expect(result.errors[0].questionId).toBe("");
    expect(result.errors[0].questionNumber).toBe(1);
  });

  it("uses the supplied 1-based question number in messages", () => {
    const result = validatePracticeQuestion({ ...validMcq(), marks: 0 }, 7);
    expect(result.errors[0].questionNumber).toBe(7);
    expect(result.errors[0].message).toContain("#7");
  });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe("B5 — deterministic errors", () => {
  it("returns byte-identical output for repeated calls", () => {
    const q = { ...validMcq(), marks: 0, question: { text: "" } };
    const a = validatePracticeQuestion(q, 3);
    const b = validatePracticeQuestion(q, 3);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("emits errors in a fixed order regardless of key insertion order", () => {
    const forward = { id: "Q", type: "mcq", marks: -1, question: { text: "" }, options: [] };
    const shuffled = { options: [], question: { text: "" }, marks: -1, type: "mcq", id: "Q" };
    expect(codes(validatePracticeQuestion(forward))).toEqual(
      codes(validatePracticeQuestion(shuffled))
    );
  });

  it("emits option issues in option-index order", () => {
    const result = validatePracticeQuestion({
      ...validMcq(),
      options: [
        { id: "", text: "", correct: "no" },
        { id: "", text: "", correct: "no" },
      ] as never,
    });
    const indices = result.errors.map((e) => e.optionIndex).filter((i) => i !== undefined);
    expect(indices).toEqual([...indices].sort((a, b) => (a as number) - (b as number)));
  });

  it("does not mutate the input question", () => {
    const q = validMcq();
    const before = JSON.stringify(q);
    validatePracticeQuestion(q);
    expect(JSON.stringify(q)).toBe(before);
  });

  it("does not mutate the input on failure either", () => {
    const q = { ...validMcq(), options: [{ id: "A", text: "a", correct: true }] };
    const before = JSON.stringify(q);
    validatePracticeQuestion(q);
    expect(JSON.stringify(q)).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// Question-set validation (paper level)
// ---------------------------------------------------------------------------

describe("B5 — question-set validation", () => {
  it("validates a whole valid paper", () => {
    const result = validatePracticeQuestionSet([
      validMcq(),
      validTrueFalse(),
      validNumerical(),
    ]);
    expect(result.isValid).toBe(true);
    expect(result.questionCount).toBe(3);
    expect(result.calculatedMarks).toBe(6); // 2 + 1 + 3
  });

  it("rejects a non-array questions value", () => {
    const result = validatePracticeQuestionSet("nope");
    expect(result.isValid).toBe(false);
    expect(result.errors[0].code).toBe(PRACTICE_QUESTION_ISSUE.QUESTIONS_NOT_ARRAY);
  });

  it("rejects an empty paper", () => {
    const result = validatePracticeQuestionSet([]);
    expect(result.isValid).toBe(false);
    expect(result.errors[0].code).toBe(PRACTICE_QUESTION_ISSUE.QUESTIONS_EMPTY);
  });

  it("propagates per-question errors with correct numbering", () => {
    const result = validatePracticeQuestionSet([
      validMcq(),
      { ...validTrueFalse(), answer: "yes" },
    ]);
    expect(result.isValid).toBe(false);
    const numbered = result.errors.find((e) => e.code === PRACTICE_QUESTION_ISSUE.ANSWER_NOT_BOOLEAN);
    expect(numbered?.questionNumber).toBe(2);
  });

  it("warns on duplicate question ids", () => {
    const result = validatePracticeQuestionSet([validMcq(), validMcq()]);
    const dupes = result.warnings.filter((w) => w.code === "QUESTION_ID_DUPLICATE");
    expect(dupes).toHaveLength(1);
    expect(dupes[0].message).toContain("Duplicate Question ID");
  });

  it("warns on a missing question id", () => {
    const q = validMcq();
    delete (q as Record<string, unknown>).id;
    const result = validatePracticeQuestionSet([q]);
    expect(result.warnings.map((w) => w.code)).toContain("QUESTION_ID_MISSING");
  });

  it("warns when declared totalMarks disagrees with the calculated sum", () => {
    const result = validatePracticeQuestionSet([validMcq(), validNumerical()], {
      declaredTotalMarks: 99,
    });
    const mismatch = result.warnings.find((w) => w.code === "TOTAL_MARKS_MISMATCH");
    expect(mismatch?.declared).toBe(99);
    expect(mismatch?.calculated).toBe(5);
  });

  it("does not warn when declared totalMarks matches (float-tolerant)", () => {
    const result = validatePracticeQuestionSet([validMcq()], { declaredTotalMarks: 2 });
    expect(result.warnings.map((w) => w.code)).not.toContain("TOTAL_MARKS_MISMATCH");
  });

  it("surfaces the deferred-grading warning through the set validator", () => {
    const result = validatePracticeQuestionSet([
      { id: "Q", type: "image_based", marks: 5, question: { text: "Explain" } },
    ]);
    expect(result.isValid).toBe(true);
    expect(result.warnings.map((w) => w.code)).toContain("DEFERRED_GRADING_TYPE");
  });

  it("accepts a mixed typed paper with no deferred warning at all", () => {
    // The realistic student case: an imported paper containing a blank and an
    // essay alongside MCQs. Nothing here should raise a deferred warning.
    const result = validatePracticeQuestionSet([
      { id: "Q1", type: "mcq", marks: 1, question: { text: "Pick one" }, options: [{ id: "A", text: "a", correct: true }, { id: "B", text: "b", correct: false }] },
      { id: "Q2", type: "fill_in_blank", marks: 1, question: { text: "Capital is ___" }, answer: "Delhi" },
      { id: "Q3", type: "long_answer", marks: 5, question: { text: "Explain" } },
    ]);
    expect(result.isValid).toBe(true);
    expect(result.warnings.map((w) => w.code)).not.toContain("DEFERRED_GRADING_TYPE");
    expect(result.calculatedMarks).toBe(7);
  });

  it("ignores non-finite marks when calculating the total", () => {
    const result = validatePracticeQuestionSet([{ ...validMcq(), marks: NaN }]);
    expect(result.isValid).toBe(false);
    expect(result.calculatedMarks).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Service surface
// ---------------------------------------------------------------------------

describe("B5 — validator service surface", () => {
  it("exposes exactly the two intended entry points", () => {
    expect(Object.keys(practiceQuestionValidationService).sort()).toEqual([
      "validatePracticeQuestion",
      "validatePracticeQuestionSet",
    ]);
  });

  it("exposes no paper-mutation or IO entry points (pure module)", () => {
    // Guards against a persistence/AI function being added to this module.
    for (const name of Object.keys(practiceQuestionValidationService)) {
      expect(name.toLowerCase()).not.toMatch(/save|create|update|delete|generate|evaluate|ai/);
    }
  });

  it("exposes the type vocabulary matching the importer", () => {
    // fill_in_blank added: it is a first-class type in the shared importer
    // vocabulary, so Practice must accept it too or the two importers disagree
    // about what a valid paper is.
    expect([...PRACTICE_IMPORTABLE_QUESTION_TYPES]).toEqual([
      "mcq",
      "true_false",
      "multiple_correct",
      "numerical",
      "fill_in_blank",
      "short_answer",
      "long_answer",
      "image_based",
    ]);
  });
});
