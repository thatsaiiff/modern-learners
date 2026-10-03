import { describe, it, expect } from "vitest";
import {
  TYPES,
  emptyQuestion,
  toDraft,
  toPayload,
  moveQuestion,
  reconcileQuestions,
  isOptionType,
  setSingleCorrect,
  toggleCorrect,
  correctOptionIds,
  withNumericalValue,
  normalizeNumericalAnswer,
  LEGACY_TYPES,
  isKnownType,
  isAuthorableType,
  isBlankType,
  isSubjectiveType,
  readAcceptedAnswers,
  toAcceptedAnswerList,
  withAcceptedAnswer,
  addAcceptedAnswer,
  removeAcceptedAnswer,
  type AuthoredQuestionLike,
  type Draft,
} from "@/components/practice/editor-state";

/**
 * B6.2 — editor serialization / interaction logic.
 *
 * These functions were extracted out of the `"use client"` editor component into
 * `components/practice/editor-state.ts` precisely so they could be tested here
 * WITHOUT introducing a component-testing framework. They are pure: no React,
 * no Prisma, no network.
 *
 * Covers the four audit findings:
 *   B2 (HIGH)  — stale local state, so a later reorder sent a stale permutation
 *   C4 (MEDIUM)— a numerical edit always wrote `tolerance: 0`
 *   C5 (MEDIUM)— a radio control made two correct options unauthorable
 *   C6 (LOW)   — every payload hard-coded `topic: null`; stale options survived
 *                a switch to a non-option type
 */

function view(overrides: Partial<AuthoredQuestionLike["authored"]> = {}): AuthoredQuestionLike {
  return {
    id: "q1",
    orderNumber: 1,
    marks: 2,
    authored: {
      type: "mcq",
      marks: 2,
      difficulty: "medium",
      topic: null,
      question: { text: "<p>Q</p>" },
      options: [
        { id: "A", text: "a", correct: true },
        { id: "B", text: "b", correct: false },
      ],
      answer: "A",
      explanation: null,
      ...overrides,
    },
  };
}

// ---------------------------------------------------------------------------
// B2 — state reconciliation
// ---------------------------------------------------------------------------

describe("B6.2 / B2 — moveQuestion builds the payload from the same list it renders", () => {
  const list = [{ id: "q1" }, { id: "q2" }, { id: "q3" }];

  it("returns the reordered list AND a matching permutation", () => {
    const up = moveQuestion(list, 2, -1)!;
    expect(up.questions.map((q) => q.id)).toEqual(["q1", "q3", "q2"]);
    // The permutation sent to the server must describe the SAME order.
    expect(up.questionIds).toEqual(up.questions.map((q) => q.id));
  });

  it("moves down as well as up", () => {
    const down = moveQuestion(list, 0, 1)!;
    expect(down.questions.map((q) => q.id)).toEqual(["q2", "q1", "q3"]);
    expect(down.questionIds).toEqual(["q2", "q1", "q3"]);
  });

  it("returns null at the boundaries instead of producing a bad permutation", () => {
    expect(moveQuestion(list, 0, -1)).toBeNull();
    expect(moveQuestion(list, 2, 1)).toBeNull();
  });

  it("does not mutate the input list", () => {
    const original = [{ id: "q1" }, { id: "q2" }];
    moveQuestion(original, 0, 1);
    expect(original.map((q) => q.id)).toEqual(["q1", "q2"]);
  });
});

describe("B6.2 / B2 — reconcileQuestions adopts the server list", () => {
  const current = [{ id: "q1" }, { id: "q2" }];

  it("adopts the authoritative server list", () => {
    const server = [{ id: "q1" }, { id: "q2" }, { id: "q3" }];
    expect(reconcileQuestions(current, server)).toBe(server);
  });

  it("keeps current state when the response carried no list (never blanks the editor)", () => {
    expect(reconcileQuestions(current, undefined)).toBe(current);
    expect(reconcileQuestions(current, null)).toBe(current);
    expect(reconcileQuestions(current, "nope")).toBe(current);
    expect(reconcileQuestions(current, {})).toBe(current);
  });

  it("accepts an authoritative empty list (last-question removal is server truth)", () => {
    expect(reconcileQuestions(current, [])).toEqual([]);
  });

  /**
   * The exact B2 failure, reproduced as a sequence: add a question, then
   * reorder. Before the fix the local list still held two ids, so the reorder
   * permutation omitted the new question and the service rejected it.
   */
  it("add then reorder sends a permutation containing the NEW question", () => {
    // Server state after a successful add, as the mutation now returns it.
    const afterAdd = [
      { id: "q1" },
      { id: "q2" },
      { id: "q3" },
    ];
    const state = reconcileQuestions(current, afterAdd);
    expect(state.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);

    const moved = moveQuestion(state, 2, -1)!;
    // Complete permutation of the CURRENT set — the service accepts this.
    expect([...moved.questionIds].sort()).toEqual(["q1", "q2", "q3"]);
  });

  it("remove then reorder sends a permutation WITHOUT the removed question", () => {
    const afterRemove = [{ id: "q1" }, { id: "q3" }];
    const state = reconcileQuestions(current, afterRemove);
    const moved = moveQuestion(state, 0, 1)!;
    expect(moved.questionIds).toEqual(["q3", "q1"]);
    expect(moved.questionIds).not.toContain("q2");
  });

  it("edit then reorder still sends a complete permutation", () => {
    const afterEdit = [{ id: "q1" }, { id: "q2" }];
    const state = reconcileQuestions(current, afterEdit);
    const moved = moveQuestion(state, 0, 1)!;
    expect([...moved.questionIds].sort()).toEqual(["q1", "q2"]);
  });
});

// ---------------------------------------------------------------------------
// C5 — multiple_correct
// ---------------------------------------------------------------------------

describe("B6.2 / C5 — multiple correct options", () => {
  const three = [
    { id: "A", text: "a", correct: true },
    { id: "B", text: "b", correct: false },
    { id: "C", text: "c", correct: false },
  ];

  it("toggleCorrect ADDS a second correct option without clearing the first", () => {
    const next = toggleCorrect(three, 1);
    expect(correctOptionIds(next)).toEqual(["A", "B"]);
  });

  it("toggleCorrect supports three or more correct options", () => {
    let opts = three;
    opts = toggleCorrect(opts, 1);
    opts = toggleCorrect(opts, 2);
    expect(correctOptionIds(opts)).toEqual(["A", "B", "C"]);
  });

  it("toggleCorrect can also deselect, leaving the others intact", () => {
    const two = toggleCorrect(three, 1);
    const back = toggleCorrect(two, 0);
    expect(correctOptionIds(back)).toEqual(["B"]);
  });

  it("setSingleCorrect keeps MCQ strictly single-correct", () => {
    const next = setSingleCorrect(three, 2);
    expect(correctOptionIds(next)).toEqual(["C"]);
  });

  it("setSingleCorrect clears every other correct flag", () => {
    const many = toggleCorrect(toggleCorrect(three, 1), 2);
    const single = setSingleCorrect(many, 0);
    expect(correctOptionIds(single)).toEqual(["A"]);
  });

  it("the payload persists ALL selected correct options", () => {
    const draft: Draft = {
      ...emptyQuestion(),
      type: "multiple_correct",
      options: toggleCorrect(three, 2),
    };
    const payload = toPayload(draft);
    const options = payload.options as Array<{ id: string; correct: boolean }>;
    expect(options.filter((o) => o.correct).map((o) => o.id)).toEqual(["A", "C"]);
  });

  it("editing an existing multiple_correct preserves every correct option", () => {
    const existing = view({
      type: "multiple_correct",
      options: [
        { id: "A", text: "a", correct: true },
        { id: "B", text: "b", correct: true },
        { id: "C", text: "c", correct: false },
      ],
      answer: ["A", "B"],
    });
    const payload = toPayload(toDraft(existing));
    const options = payload.options as Array<{ id: string; correct: boolean }>;
    expect(options.filter((o) => o.correct).map((o) => o.id)).toEqual(["A", "B"]);
  });

  it("only the two option-based types are option types", () => {
    expect(isOptionType("mcq")).toBe(true);
    expect(isOptionType("multiple_correct")).toBe(true);
    expect(isOptionType("numerical")).toBe(false);
    expect(isOptionType("true_false")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// C4 — numerical tolerance
// ---------------------------------------------------------------------------

describe("B6.2 / C4 — numerical tolerance survives edits", () => {
  const numerical = view({
    type: "numerical",
    question: { text: "<p>Value of g?</p>" },
    options: [],
    answer: { value: 9.8, tolerance: 0.1 },
  });

  it("toDraft captures the existing tolerance", () => {
    expect(toDraft(numerical).answer).toEqual({ value: 9.8, tolerance: 0.1 });
  });

  it("toPayload preserves the tolerance (the old code forced 0)", () => {
    const payload = toPayload(toDraft(numerical));
    expect(payload.answer).toEqual({ value: 9.8, tolerance: 0.1 });
  });

  it("an unrelated edit (marks/text) does not disturb the tolerance", () => {
    const draft = toDraft(numerical);
    draft.marks = 5;
    draft.text = "<p>Edited question</p>";
    expect(toPayload(draft).answer).toEqual({ value: 9.8, tolerance: 0.1 });
  });

  it("a full draft->payload round-trip is lossless for tolerance", () => {
    const once = toPayload(toDraft(numerical));
    const twice = toPayload(toDraft({ ...numerical, authored: { ...numerical.authored, answer: once.answer } }));
    expect(twice.answer).toEqual({ value: 9.8, tolerance: 0.1 });
  });

  it("withNumericalValue changes ONLY the value, keeping tolerance", () => {
    expect(withNumericalValue({ value: 9.8, tolerance: 0.1 }, 10)).toEqual({
      value: 10,
      tolerance: 0.1,
    });
  });

  it("withNumericalValue keeps extra authored keys such as `unit`", () => {
    expect(withNumericalValue({ value: 50, tolerance: 0.5, unit: "J" }, 51)).toEqual({
      value: 51,
      tolerance: 0.5,
      unit: "J",
    });
  });

  it("withNumericalValue supplies a zero tolerance only when none existed", () => {
    expect(withNumericalValue(true, 5)).toEqual({ value: 5, tolerance: 0 });
    expect(withNumericalValue(undefined, 5)).toEqual({ value: 5, tolerance: 0 });
  });

  it("normalizeNumericalAnswer keeps tolerance and extra keys, coercing to numbers", () => {
    expect(normalizeNumericalAnswer({ value: "9.8", tolerance: 0.1, unit: "m/s2" })).toEqual({
      value: 9.8,
      tolerance: 0.1,
      unit: "m/s2",
    });
  });

  it("a zero tolerance stays zero rather than becoming undefined", () => {
    expect(toPayload(toDraft(view({ type: "numerical", options: [], answer: { value: 5, tolerance: 0 } }))).answer).toEqual({
      value: 5,
      tolerance: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// C6 — topic preservation and stale options
// ---------------------------------------------------------------------------

describe("B6.2 / C6 — topic survives an edit", () => {
  it("toDraft captures an existing topic", () => {
    expect(toDraft(view({ topic: "Forces" })).topic).toBe("Forces");
  });

  it("toPayload echoes the topic instead of hard-coding null (the old bug)", () => {
    const payload = toPayload(toDraft(view({ topic: "Forces" })));
    expect(payload.topic).toBe("Forces");
  });

  it("an unrelated edit does not erase the topic", () => {
    const draft = toDraft(view({ topic: "Forces" }));
    draft.marks = 7;
    draft.text = "<p>Changed</p>";
    expect(toPayload(draft).topic).toBe("Forces");
  });

  it("a question with no topic still sends null rather than undefined", () => {
    expect(toPayload(toDraft(view({ topic: null }))).topic).toBeNull();
  });

  it("an empty-string topic is preserved verbatim", () => {
    expect(toPayload(toDraft(view({ topic: "" }))).topic).toBe("");
  });

  it("topic survives on a numerical question too", () => {
    const numerical = view({
      type: "numerical",
      topic: "Gravitation",
      options: [],
      answer: { value: 9.8, tolerance: 0.1 },
    });
    const payload = toPayload(toDraft(numerical));
    expect(payload.topic).toBe("Gravitation");
    expect(payload.answer).toEqual({ value: 9.8, tolerance: 0.1 });
  });
});

describe("B6.2 / C6 — stale options are cleared on a type change", () => {
  it("MCQ -> numerical sends an EMPTY options array", () => {
    const draft = toDraft(view({ type: "mcq" }));
    draft.type = "numerical";
    draft.answer = { value: 5, tolerance: 0.5 };
    expect(toPayload(draft).options).toEqual([]);
  });

  it("MCQ -> true_false sends an EMPTY options array", () => {
    const draft = toDraft(view({ type: "mcq" }));
    draft.type = "true_false";
    draft.answer = true;
    expect(toPayload(draft).options).toEqual([]);
  });

  it("the options key is present (not merely absent) so the PATCH merge clears it", () => {
    const draft = toDraft(view({ type: "mcq" }));
    draft.type = "numerical";
    draft.answer = { value: 1, tolerance: 0 };
    expect("options" in toPayload(draft)).toBe(true);
  });

  it("MCQ -> multiple_correct keeps the options (it is still option-based)", () => {
    const draft = toDraft(view({ type: "mcq" }));
    draft.type = "multiple_correct";
    const options = toPayload(draft).options as Array<{ id: string }>;
    expect(options).toHaveLength(2);
  });

  it("MCQ stays single-correct through a payload round-trip", () => {
    const payload = toPayload(toDraft(view({ type: "mcq" })));
    const options = payload.options as Array<{ id: string; correct: boolean }>;
    expect(options.filter((o) => o.correct)).toHaveLength(1);
  });

  it("true_false coerces the answer to a real boolean", () => {
    const draft = toDraft(view({ type: "true_false", options: [], answer: true }));
    expect(toPayload(draft).answer).toBe(true);
    draft.answer = "true";
    expect(toPayload(draft).answer).toBe(true);
    draft.answer = false;
    expect(toPayload(draft).answer).toBe(false);
  });
});

describe("B6.2 — draft defaults", () => {
  it("emptyQuestion is a valid starting MCQ draft", () => {
    const d = emptyQuestion();
    expect(d.type).toBe("mcq");
    expect(d.topic).toBeNull();
    expect(correctOptionIds(d.options)).toEqual(["A"]);
  });

  it("TYPES offers exactly the four authorable types (B4)", () => {
    // Deliberately CHANGED in B4. The editor previously offered only the four
    // legacy objective types, which meant an imported paper containing a blank or
    // a written answer could be read but never edited.
    expect([...TYPES]).toEqual(["mcq", "fill_in_blank", "short_answer", "long_answer"]);
  });

  it("legacy types are recognised but NOT offered for authoring (B4)", () => {
    // "Not offered" must not become "not supported": these still exist in stored
    // papers and must stay readable and attemptable.
    expect([...LEGACY_TYPES]).toEqual(["true_false", "multiple_correct", "numerical"]);
    for (const t of LEGACY_TYPES) {
      expect(isKnownType(t), t).toBe(true);
      expect(isAuthorableType(t), t).toBe(false);
    }
    for (const t of TYPES) {
      expect(isAuthorableType(t), t).toBe(true);
    }
  });

  it("an unknown type is neither known nor authorable", () => {
    expect(isKnownType("image_based")).toBe(false);
    expect(isAuthorableType("image_based")).toBe(false);
  });

  it("toDraft falls back to safe defaults for a sparse authored question", () => {
    const d = toDraft({ id: "q", orderNumber: 1, marks: 1, authored: {} });
    expect(d.type).toBe("mcq");
    expect(d.marks).toBe(1);
    expect(d.text).toBe("");
    expect(d.topic).toBeNull();
  });

  it("toDraft substitutes default options when the stored question has fewer than two", () => {
    const d = toDraft(view({ options: [{ id: "A", text: "a", correct: true }] }));
    expect(d.options).toHaveLength(2);
  });
});
