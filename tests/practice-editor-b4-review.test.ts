import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  TYPES,
  LEGACY_TYPES,
  isAuthorableType,
  isKnownType,
  isOptionType,
  isBlankType,
  isSubjectiveType,
  toDraft,
  toPayload,
  emptyQuestion,
  type Draft,
  type AuthoredQuestionLike,
} from "@/components/practice/editor-state";
import { validatePracticeQuestion } from "@/lib/services/practice-question-validation.service";

/**
 * B5 — a focused REVIEW of the Batch 4 editor change.
 *
 * Batch 4 shipped a behavioural contract change. This file does not redesign
 * anything; it re-asserts the whole contract end-to-end so a later edit cannot
 * quietly undo one part of it. The list it checks is the specification, written
 * out once so it can be verified mechanically.
 */

function d(over: Partial<Draft> = {}): Draft {
  return { ...emptyQuestion(), text: "Question text", ...over };
}
function view(over: Partial<AuthoredQuestionLike["authored"]>): AuthoredQuestionLike {
  return { id: "q1", orderNumber: 1, marks: 1, authored: { question: { text: "x" }, ...over } };
}

describe("editor review — the four authorable types", () => {
  it("MCQ remains authorable and keeps its key in options[].correct", () => {
    expect(isAuthorableType("mcq")).toBe(true);
    expect(isOptionType("mcq")).toBe(true);
    const payload = toPayload(
      d({
        type: "mcq",
        options: [
          { id: "A", text: "a", correct: true },
          { id: "B", text: "b", correct: false },
        ],
      })
    );
    expect(payload).not.toHaveProperty("answer");
    expect(validatePracticeQuestion(payload).isValid).toBe(true);
  });

  it("fill_in_blank remains authorable, markable, and stores a real key", () => {
    expect(isAuthorableType("fill_in_blank")).toBe(true);
    expect(isBlankType("fill_in_blank")).toBe(true);
    const payload = toPayload(d({ type: "fill_in_blank", answer: ["Delhi", "New Delhi"] }));
    expect(payload.answer).toEqual(["Delhi", "New Delhi"]);
    expect(validatePracticeQuestion(payload).isValid).toBe(true);
  });

  it("short_answer records typed answers without pretending to have a key", () => {
    expect(isAuthorableType("short_answer")).toBe(true);
    expect(isSubjectiveType("short_answer")).toBe(true);
    const payload = toPayload(d({ type: "short_answer", marks: 2 }));
    // Explicitly null, not omitted: the PATCH path merges, so omitting would leave
    // a key from a previous type behind and compare it against the student's prose.
    expect(payload.answer).toBeNull();
    expect(validatePracticeQuestion(payload).isValid).toBe(true);
  });

  it("long_answer records typed answers without pretending to have a key", () => {
    expect(isAuthorableType("long_answer")).toBe(true);
    const payload = toPayload(d({ type: "long_answer", marks: 5 }));
    expect(payload.answer).toBeNull();
    expect(validatePracticeQuestion(payload).isValid).toBe(true);
  });

  it("TYPES is exactly the four, and nothing else is offered", () => {
    expect([...TYPES]).toEqual(["mcq", "fill_in_blank", "short_answer", "long_answer"]);
    for (const t of TYPES) expect(isAuthorableType(t), t).toBe(true);
    for (const t of LEGACY_TYPES) expect(isAuthorableType(t), t).toBe(false);
  });
});

describe("editor review — legacy types readable and round-trippable", () => {
  it("true_false is readable, round-trips its boolean, and is not offered", () => {
    expect(isKnownType("true_false")).toBe(true);
    expect(isAuthorableType("true_false")).toBe(false);
    const draft = toDraft(view({ type: "true_false", answer: true }));
    expect(draft.type).toBe("true_false");
    expect(toPayload(draft).answer).toBe(true);
  });

  it("multiple_correct preserves ALL correct options (C5)", () => {
    expect(isAuthorableType("multiple_correct")).toBe(false);
    const draft = toDraft(
      view({
        type: "multiple_correct",
        options: [
          { id: "A", text: "a", correct: true },
          { id: "B", text: "b", correct: true },
          { id: "C", text: "c", correct: false },
        ],
      })
    );
    const payload = toPayload(draft);
    const correct = (payload.options as Array<{ id: string; correct: boolean }>).filter(
      (o) => o.correct
    );
    expect(correct).toHaveLength(2);
    expect(correct.map((o) => o.id)).toEqual(["A", "B"]);
  });

  it("numerical survives an unrelated edit with tolerance AND unit (C4)", () => {
    expect(isAuthorableType("numerical")).toBe(false);
    const draft = toDraft(view({ type: "numerical", answer: { value: 50, tolerance: 2, unit: "kg" } }));
    // Change an unrelated field, then serialise.
    const edited: Draft = { ...draft, marks: 7, topic: "Unit 2" };
    const payload = toPayload(edited);
    expect(payload.answer).toEqual({ value: 50, tolerance: 2, unit: "kg" });
    expect(payload.marks).toBe(7);
  });

  it("a non-zero tolerance is never flattened to zero", () => {
    const draft = toDraft(view({ type: "numerical", answer: { value: 3, tolerance: 0.25 } }));
    expect((toPayload(draft).answer as { tolerance: number }).tolerance).toBe(0.25);
  });

  it("topic is preserved rather than hard-coded to null (C6)", () => {
    expect(toPayload(d({ type: "fill_in_blank", topic: "Unit 1", answer: ["x"] })).topic).toBe("Unit 1");
    expect(toPayload(d({ type: "mcq", topic: "Unit 1" })).topic).toBe("Unit 1");
    expect(toPayload(d({ type: "short_answer", topic: null })).topic).toBeNull();
  });

  it("image_based remains warning-only where it was previously supported", () => {
    // image_based is a VALID importable Practice type that merely cannot be
    // auto-graded. It must not be turned into a hard error, and must not appear
    // in the authoring picker.
    const result = validatePracticeQuestion(
      d2({ type: "image_based", marks: 1, question: { text: "x" }, options: [] })
    );
    expect(result.isValid).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.errors.length).toBe(0);
    expect(isAuthorableType("image_based")).toBe(false);
    expect([...TYPES]).not.toContain("image_based");
  });
});

/** Local helper so the image_based case exercises the validator directly. */
function d2(question: Record<string, unknown>) {
  return question;
}

describe("editor review — mixed paper round-trip", () => {
  it("every authorable type survives draft → payload → validator unchanged", () => {
    const paper = [
      { type: "mcq", marks: 1, options: [{ id: "A", text: "a", correct: true }, { id: "B", text: "b", correct: false }] },
      { type: "fill_in_blank", marks: 1, answer: ["Delhi"] },
      { type: "short_answer", marks: 2, answer: null },
      { type: "long_answer", marks: 5, answer: null },
    ];
    for (const original of paper) {
      const draft = toDraft(
        view({ type: original.type, marks: original.marks, options: original.options as never, answer: original.answer })
      );
      const payload = toPayload(draft);
      expect(payload.type, original.type).toBe(original.type);
      expect(payload.marks, original.type).toBe(original.marks);
      expect(validatePracticeQuestion(payload).isValid, original.type).toBe(true);
    }
  });

  it("a legacy type in the same paper still round-trips", () => {
    const draft = toDraft(view({ type: "numerical", answer: { value: 10, tolerance: 1 } }));
    const payload = toPayload(draft);
    expect(payload.type).toBe("numerical");
    expect(validatePracticeQuestion(payload).isValid).toBe(true);
  });
});

describe("editor review — the authoring UI matches the state module", () => {
  const EDITOR = readFileSync(
    join(process.cwd(), "components/practice/practice-paper-editor.tsx"),
    "utf8"
  );

  it("offers the accepted-answer editor for a blank", () => {
    expect(EDITOR).toMatch(/isBlankType\(draft\.type\)/);
    expect(EDITOR).toMatch(/Accepted answers/);
    expect(EDITOR).toMatch(/addAcceptedAnswer/);
    expect(EDITOR).toMatch(/removeAcceptedAnswer/);
    expect(EDITOR).toMatch(/withAcceptedAnswer/);
  });

  it("explains the REAL normalisation rules and does not promise fuzzy matching", () => {
    // Each clause below is checked against `normalizeFillInBlankAnswer`:
    //   trim + collapse whitespace  -> Rule 2/3
    //   capitalisation ignored     -> default caseSensitive === false
    //   surrounding punctuation     -> Rule 5 (trailing [.,;:!?] stripped)
    expect(EDITOR).toMatch(/Marking is exact/i);
    expect(EDITOR).toMatch(/trimming/i);
    expect(EDITOR).toMatch(/ignoring capitalisation/i);
    expect(EDITOR).toMatch(/surrounding punctuation/i);
    // Negative assertions apply to VISIBLE COPY only. The file's comments
    // legitimately say "there is no fuzzy matching", which is the opposite of a
    // promise and must not fail this check.
    const visible = EDITOR.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(visible).not.toMatch(/fuzzy|approximate/i);
  });

  it("offers NO answer control for a written answer", () => {
    expect(EDITOR).toMatch(/isSubjectiveType\(draft\.type\)/);
    const block = EDITOR.slice(EDITOR.indexOf("isSubjectiveType(draft.type)"));
    expect(block.slice(0, 900)).not.toMatch(/readAcceptedAnswerRows/);
  });

  it("shows a legacy type as a non-changeable existing question", () => {
    expect(EDITOR).toMatch(/!isAuthorableType\(draft\.type\) && isKnownType\(draft\.type\)/);
    expect(EDITOR).toMatch(/existing question/);
  });

  it("does not re-introduce the withdrawn numeric/boolean controls", () => {
    // B6.2 removed their state; re-adding one without the state is a half-control.
    expect(EDITOR).not.toMatch(/withNumericalValue/);
    expect(EDITOR).not.toMatch(/draft\.type === "numerical"/);
    expect(EDITOR).not.toMatch(/draft\.type === "true_false"/);
  });

  it("clears fields a newly chosen type cannot hold", () => {
    expect(EDITOR).toMatch(/if \(!isOptionType\(next\)\) base\.options = \[\]/);
    expect(EDITOR).toMatch(/if \(!isBlankType\(next\)\) base\.answer = null/);
  });
});
