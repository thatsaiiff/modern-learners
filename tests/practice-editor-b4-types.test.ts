import { describe, it, expect } from "vitest";
import {
  TYPES,
  LEGACY_TYPES,
  Draft,
  emptyQuestion,
  toDraft,
  toPayload,
  isOptionType,
  isBlankType,
  isSubjectiveType,
  isKnownType,
  isAuthorableType,
  readAcceptedAnswers,
  readAcceptedAnswerRows,
  toAcceptedAnswerList,
  withAcceptedAnswer,
  addAcceptedAnswer,
  removeAcceptedAnswer,
  AuthoredQuestionLike,
} from "@/components/practice/editor-state";
import { validatePracticeQuestion } from "@/lib/services/practice-question-validation.service";

/**
 * B4 — Practice authoring for the types the importer and runner already support.
 *
 * THE GAP THIS CLOSES
 *
 * The importer could produce `fill_in_blank`, `short_answer` and `long_answer`,
 * and the runner could attempt them — but the editor's `TYPES` offered only the
 * four legacy objective types. So a paper containing a blank or a written answer
 * could be READ and ATTEMPTED but never EDITED. A student who imported a paper
 * and then wanted to fix a typo in question 4 had no way to do it.
 *
 * The contract change is deliberate: `TYPES` is the AUTHORING set, and the legacy
 * types move to `LEGACY_TYPES` — recognised, round-tripped, still attemptable, but
 * not offered as new choices.
 */

function draft(over: Partial<Draft> = {}): Draft {
  // `emptyQuestion()` has empty text, which the validator refuses. Default to a
  // usable question so a test about blanks is not silently failing on text.
  return { ...emptyQuestion(), text: "The capital is ______.", ...over };
}

function view(over: Partial<AuthoredQuestionLike["authored"]> = {}): AuthoredQuestionLike {
  return { id: "q1", orderNumber: 1, marks: 1, authored: { type: "mcq", question: { text: "x" }, ...over } };
}

describe("B4 — authoring set", () => {
  it("offers exactly the four types the importer and runner support", () => {
    expect([...TYPES]).toEqual(["mcq", "fill_in_blank", "short_answer", "long_answer"]);
  });

  it("every authorable type is one the practice validator accepts", () => {
    // The picker must never offer a type the server will reject.
    for (const type of TYPES) {
      const question = {
        type,
        marks: 1,
        question: { text: "x" },
        options: type === "mcq" ? [{ id: "A", text: "a", correct: true }, { id: "B", text: "b", correct: false }] : [],
        answer: type === "fill_in_blank" ? ["Delhi"] : null,
      };
      expect(validatePracticeQuestion(question).isValid, type).toBe(true);
    }
  });

  it("keeps the legacy types recognised but not authorable", () => {
    for (const t of LEGACY_TYPES) {
      expect(isKnownType(t), t).toBe(true);
      expect(isAuthorableType(t), t).toBe(false);
    }
  });

  it("classifies blank and written-answer types", () => {
    expect(isBlankType("fill_in_blank")).toBe(true);
    expect(isBlankType("short_answer")).toBe(false);
    expect(isSubjectiveType("short_answer")).toBe(true);
    expect(isSubjectiveType("long_answer")).toBe(true);
    expect(isSubjectiveType("mcq")).toBe(false);
    expect(isOptionType("mcq")).toBe(true);
    expect(isOptionType("fill_in_blank")).toBe(false);
  });
});

describe("B4 — fill-in-the-blank authoring", () => {
  it("stores the accepted answers as a de-duplicated string list", () => {
    const p = toPayload(draft({ type: "fill_in_blank", answer: ["Delhi", " delhi ", "New Delhi", "  "] }));
    expect(p.answer).toEqual(["Delhi", "New Delhi"]);
  });

  it("clears options, because a blank cannot carry them", () => {
    expect(toPayload(draft({ type: "fill_in_blank", options: [{ id: "A", text: "a", correct: true }] })).options)
      .toEqual([]);
  });

  it("reads the accepted answers back out of a stored blank", () => {
    const d = toDraft(view({ type: "fill_in_blank", answer: ["Delhi", "New Delhi"] }));
    expect(d.answer).toEqual(["Delhi", "New Delhi"]);
  });

  it("reads a bare-string key, which the importer can produce", () => {
    expect(toDraft(view({ type: "fill_in_blank", answer: "Delhi" })).answer).toEqual(["Delhi"]);
  });

  it("reads the { accepted } object form", () => {
    expect(toDraft(view({ type: "fill_in_blank", answer: { accepted: ["Delhi"] } })).answer).toEqual(["Delhi"]);
  });

  it("edits one accepted answer without disturbing the others", () => {
    const d = draft({ type: "fill_in_blank", answer: ["Delhi", "New Delhi"] });
    const edited = withAcceptedAnswer(d, 1, "NCR");
    expect(edited.answer).toEqual(["Delhi", "NCR"]);
    // The original draft is untouched.
    expect(d.answer).toEqual(["Delhi", "New Delhi"]);
  });

  it("appends a VISIBLE blank row, then removes it", () => {
    // The regression this guards: the editor used to render the strict list, so
    // the empty row added by "Add alternative" was filtered out immediately and
    // the button appeared to do nothing.
    let d = draft({ type: "fill_in_blank", answer: ["Delhi"] });
    d = addAcceptedAnswer(d);
    expect(readAcceptedAnswerRows(d.answer)).toEqual(["Delhi", ""]);
    // The STRICT list still refuses to count the blank row as a key.
    expect(readAcceptedAnswers(d.answer)).toEqual(["Delhi"]);

    d = removeAcceptedAnswer(d, 0);
    expect(readAcceptedAnswerRows(d.answer)).toEqual([""]);
  });

  it("a half-typed row still counts as no answer until it has content", () => {
    const d = draft({ type: "fill_in_blank", answer: ["Delhi", "  "] });
    expect(readAcceptedAnswerRows(d.answer)).toHaveLength(2);
    expect(toAcceptedAnswerList(d)).toEqual(["Delhi"]);
    expect(validatePracticeQuestion(toPayload(d)).isValid).toBe(true);
  });

  it("a blank with only blank rows fails validation", () => {
    const d = draft({ type: "fill_in_blank", answer: ["", "   "] });
    expect(validatePracticeQuestion(toPayload(d)).isValid).toBe(false);
  });

  it("ignores out-of-range edits rather than corrupting the list", () => {
    const d = draft({ type: "fill_in_blank", answer: ["Delhi"] });
    expect(withAcceptedAnswer(d, 5, "x")).toBe(d);
    expect(removeAcceptedAnswer(d, -1)).toBe(d);
  });

  it("drops a blank accepted answer from the stored key", () => {
    // Whitespace-only entries are useless: the grader filters them, so keeping
    // them would pass validation and then score every student wrong.
    expect(toAcceptedAnswerList(draft({ type: "fill_in_blank", answer: ["Delhi", "  ", ""] })))
      .toEqual(["Delhi"]);
  });
});

describe("B4 — written-answer authoring", () => {
  it("stores NO answer key for short or long answers", () => {
    // Practice never scores a typed answer, so a stored key would be compared
    // against a student's prose.
    for (const type of ["short_answer", "long_answer"] as const) {
      expect(toPayload(draft({ type, answer: ["something"] })).answer, type).toBeNull();
    }
  });

  it("clears options, because a written answer cannot carry them", () => {
    for (const type of ["short_answer", "long_answer"] as const) {
      expect(toPayload(draft({ type })).options, type).toEqual([]);
    }
  });

  it("carries question text and marks, which are all a written answer needs", () => {
    const p = toPayload(draft({ type: "long_answer", text: "Explain.", marks: 5 }));
    expect(p.question).toEqual({ text: "Explain." });
    expect(p.marks).toBe(5);
  });
});

describe("B4 — legacy types stay readable and round-trip", () => {
  it("reads a legacy question into a draft without losing its answer", () => {
    const d = toDraft(view({ type: "numerical", answer: { value: 50, tolerance: 2, unit: "kg" } }));
    expect(d.type).toBe("numerical");
    expect(d.answer).toEqual({ value: 50, tolerance: 2, unit: "kg" });
  });

  it("preserves a non-zero numerical tolerance through an unrelated edit (C4 still holds)", () => {
    // The original B6.2 rule must not regress just because the control is gone:
    // toPayload still normalises numerically, keeping every authored key.
    const d = toDraft(view({ type: "numerical", answer: { value: 50, tolerance: 2, unit: "kg" } }));
    const p = toPayload(d);
    expect(p.answer).toEqual({ value: 50, tolerance: 2, unit: "kg" });
  });

  it("preserves a boolean true_false answer", () => {
    const d = toDraft(view({ type: "true_false", answer: true }));
    expect(toPayload(d).answer).toBe(true);
  });

  it("keeps every correct option of a legacy multiple_correct (C5 still holds)", () => {
    const d = toDraft(
      view({
        type: "multiple_correct",
        options: [
          { id: "A", text: "a", correct: true },
          { id: "B", text: "b", correct: true },
          { id: "C", text: "c", correct: false },
        ],
      })
    );
    expect(toPayload(d).options).toEqual([
      { id: "A", text: "a", correct: true },
      { id: "B", text: "b", correct: true },
      { id: "C", text: "c", correct: false },
    ]);
  });

  it("still echoes topic rather than hard-coding null (C6 still holds)", () => {
    expect(toPayload(draft({ type: "fill_in_blank", topic: "Unit 1" })).topic).toBe("Unit 1");
  });

  it("an UNRECOGNISED type is stored with no answer rather than coerced", () => {
    // The validator is the authority on type validity; the editor must not
    // invent a numerical answer for something it does not understand.
    //
    // `image_based` is deliberately NOT the case here: it is a valid importable
    // Practice type that merely cannot be auto-graded, so the validator accepts it
    // with a warning. Only a genuinely unknown type is refused.
    const unknown = toPayload(draft({ type: "not_a_real_type", answer: { value: 1 } }));
    expect(unknown.answer).toBeUndefined();
    expect(validatePracticeQuestion(unknown).isValid).toBe(false);

    // The distinction, pinned: image_based validates (with a warning), unknown does not.
    const imageBased = validatePracticeQuestion(
      toPayload(draft({ type: "image_based", answer: null }))
    );
    expect(imageBased.isValid).toBe(true);
    expect(imageBased.warnings.length).toBeGreaterThan(0);
  });
});

describe("B4 — mixed paper", () => {
  it("an imported mixed paper round-trips every type unchanged", () => {
    // The realistic scenario: a student imports a paper with all four types,
    // opens the editor, saves each question, and nothing is lost.
    const imported = [
      { type: "mcq", marks: 1, options: [{ id: "A", text: "a", correct: true }, { id: "B", text: "b", correct: false }], answer: undefined },
      { type: "fill_in_blank", marks: 1, answer: ["Delhi"] },
      { type: "short_answer", marks: 1, answer: null },
      { type: "long_answer", marks: 5, answer: null },
    ];

    for (const original of imported) {
      const d = toDraft(
        view({
          type: original.type,
          marks: original.marks,
          options: original.options as never,
          answer: original.answer,
        })
      );
      expect(d.type).toBe(original.type);
      const payload = toPayload(d);
      expect(payload.type).toBe(original.type);
      expect(payload.marks).toBe(original.marks);
      expect(validatePracticeQuestion(payload).isValid, original.type).toBe(true);
    }
  });

  it("an MCQ's key still lives in options[].correct, not in answer", () => {
    // Regression guard: sending a derived `correctAnswer` back would fight the
    // server's derivation.
    const p = toPayload(draft({ type: "mcq", options: [{ id: "A", text: "a", correct: true }, { id: "B", text: "b", correct: false }] }));
    expect(p).not.toHaveProperty("answer");
    expect((p.options as Array<{ correct: boolean }>).filter((o) => o.correct)).toHaveLength(1);
  });
});

describe("B4 — invalid configurations are refused by the validator", () => {
  it("refuses an MCQ with no correct option", () => {
    expect(
      validatePracticeQuestion(
        toPayload(draft({ type: "mcq", options: [{ id: "A", text: "a", correct: false }, { id: "B", text: "b", correct: false }] }))
      ).isValid
    ).toBe(false);
  });

  it("refuses an MCQ with only one option", () => {
    expect(validatePracticeQuestion(toPayload(draft({ type: "mcq", options: [{ id: "A", text: "a", correct: true }] }))).isValid).toBe(false);
  });

  it("refuses a blank with no accepted answer", () => {
    expect(validatePracticeQuestion(toPayload(draft({ type: "fill_in_blank", answer: [] }))).isValid).toBe(false);
  });

  it("refuses a question with no text", () => {
    expect(validatePracticeQuestion(toPayload(draft({ type: "short_answer", text: "  " }))).isValid).toBe(false);
  });

  it("refuses an empty question regardless of type", () => {
    for (const type of ["mcq", "fill_in_blank", "short_answer", "long_answer"] as const) {
      expect(validatePracticeQuestion(toPayload(draft({ type, text: "" }))).isValid, type).toBe(false);
    }
  });

  it("refuses non-positive marks", () => {
    expect(validatePracticeQuestion(toPayload(draft({ type: "short_answer", marks: 0 }))).isValid).toBe(false);
  });
});
