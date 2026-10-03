import { describe, it, expect } from "vitest";
import {
  TYPE_LABELS,
  seedDrafts,
  applyTypeChoice,
  collectIssues,
  canCreate,
  blockersFor,
  buildCreatePayload,
  candidatesFor,
  describeBlocker,
  deriveImportStep,
  isStepComplete,
  IMPORT_STEP_LABELS,
  type Drafts,
} from "@/lib/practice-import-ui";
import type { DetectedQuestion } from "@/lib/services/practice-import-detection.service";

/**
 * P2d — wizard decision logic.
 *
 * The wizard's behaviour is what protects students from a mis-typed paper, and
 * there is no browser E2E here, so the logic lives in a pure module and is tested
 * directly. The page component only renders these results.
 *
 * The central property: an unresolved question NEVER becomes a default, and the
 * create button NEVER unlocks while one remains.
 */

function detected(partial: Partial<DetectedQuestion> & { index: number }): DetectedQuestion {
  return {
    text: "Question text",
    marks: 1,
    declaredMarks: 1,
    options: [],
    boundarySource: "data-question",
    sourceIndex: partial.index,
    detected: { kind: "resolved", type: "short_answer", source: "structure-prose", confidence: "certain" },
    ...partial,
  } as DetectedQuestion;
}

const MCQ: DetectedQuestion = detected({
  index: 1,
  text: "Which is a capital?",
  options: [
    { key: "1", text: "Delhi", correct: true },
    { key: "2", text: "Mumbai", correct: false },
  ],
  detected: { kind: "resolved", type: "mcq", source: "structure-options", confidence: "certain" },
});

const BLANK: DetectedQuestion = detected({
  index: 1,
  text: "The capital is ______.",
  detected: { kind: "resolved", type: "fill_in_blank", source: "structure-blank", confidence: "certain" },
});

const AMBIGUOUS: DetectedQuestion = detected({
  index: 1,
  text: "Explain.",
  declaredMarks: null,
  detected: {
    kind: "ambiguous",
    candidates: ["short_answer", "long_answer"],
    reason: "Written-answer question with no declared marks.",
  },
});

const SHORT: DetectedQuestion = detected({
  index: 1,
  text: "Name the capital.",
  declaredMarks: 1,
  detected: { kind: "resolved", type: "short_answer", source: "structure-prose", confidence: "certain" },
});

/**
 * Renumber a list of fixtures to a contiguous 1..N run.
 *
 * Each constant above carries index 1, because individually they describe a
 * one-question paper. Drafts are keyed BY INDEX, so a multi-question test has to
 * renumber or every fixture overwrites the first.
 */
function numbered(...list: DetectedQuestion[]): DetectedQuestion[] {
  return list.map((q, i) => ({ ...q, index: i + 1, sourceIndex: i + 1 }));
}

describe("wizard — seeding from detection", () => {
  it("carries a confident type straight through", () => {
    const drafts = seedDrafts(numbered(MCQ, SHORT));
    expect(drafts[1].type).toBe("mcq");
    expect(drafts[2].type).toBe("short_answer");
  });

  it("leaves an ambiguous question with NO type selected", () => {
    // The headline behaviour: nothing is pre-chosen for the student.
    expect(seedDrafts([AMBIGUOUS])[1].type).toBeNull();
  });

  it("copies detected options into the draft", () => {
    expect(seedDrafts([MCQ])[1].options).toEqual([
      { key: "1", text: "Delhi", correct: true },
      { key: "2", text: "Mumbai", correct: false },
    ]);
  });

  it("uses the server's marks, never an invented one", () => {
    const q = detected({ index: 1, text: "x", marks: 7, declaredMarks: null });
    expect(seedDrafts([q])[1].marks).toBe(7);
  });

  it("reports the candidate types the backend supplied", () => {
    expect(candidatesFor(AMBIGUOUS)).toEqual(["short_answer", "long_answer"]);
    expect(candidatesFor(SHORT)).toEqual([]);
  });
});

describe("wizard — the create gate", () => {
  it("is closed while an ambiguity is unresolved", () => {
    const drafts = seedDrafts([AMBIGUOUS]);
    expect(canCreate([AMBIGUOUS], drafts)).toBe(false);
    expect(collectIssues([AMBIGUOUS], drafts)[0].reasons).toContain("TYPE_UNRESOLVED");
  });

  it("opens once the student chooses", () => {
    const drafts = applyTypeChoice(seedDrafts([AMBIGUOUS]), 1, "long_answer");
    expect(canCreate([AMBIGUOUS], drafts)).toBe(true);
  });

  it("is closed when there are no questions at all", () => {
    expect(canCreate([], {})).toBe(false);
  });

  it("stays closed if ANY one of several questions is unresolved", () => {
    const questions = numbered(MCQ, AMBIGUOUS, SHORT);
    const drafts = seedDrafts(questions);
    expect(canCreate(questions, drafts)).toBe(false);
    expect(collectIssues(questions, drafts).map((i) => i.questionIndex)).toEqual([2]);
  });

  it("opens only when every question is ready", () => {
    const questions = numbered(MCQ, AMBIGUOUS, SHORT);
    const drafts = applyTypeChoice(seedDrafts(questions), 2, "long_answer");
    expect(canCreate(questions, drafts)).toBe(true);
  });

  it("treats a missing draft as unresolved rather than skipping it", () => {
    // A question the wizard somehow has no state for must block, not pass.
    const drafts: Drafts = {};
    expect(canCreate([AMBIGUOUS], drafts)).toBe(false);
  });

  it("explains every blocker in plain language", () => {
    const reasons = blockersFor(AMBIGUOUS, seedDrafts([AMBIGUOUS])[1]);
    expect(reasons.map(describeBlocker)).toContain("Choose the question type.");
    // Every blocker reason must have copy, or the student sees a bare code.
    for (const r of reasons) {
      expect(describeBlocker(r).length).toBeGreaterThan(0);
    }
  });
});

describe("wizard — answerability mirrors the server", () => {
  it("blocks an mcq whose correct option is unchosen", () => {
    const q = detected({ ...MCQ, options: MCQ.options.map((o) => ({ ...o, correct: false })) });
    const drafts = seedDrafts([q]);
    expect(blockersFor(q, drafts[1])).toContain("MCQ_NO_CORRECT_OPTION");
  });

  it("blocks an mcq with two correct options", () => {
    const q = detected({ ...MCQ, options: MCQ.options.map((o) => ({ ...o, correct: true })) });
    expect(blockersFor(q, seedDrafts([q])[1])).toContain("MCQ_NO_CORRECT_OPTION");
  });

  it("blocks an mcq with fewer than two options", () => {
    const q = detected({ ...MCQ, options: [{ key: "1", text: "Delhi", correct: true }] });
    expect(blockersFor(q, seedDrafts([q])[1])).toContain("MCQ_TOO_FEW_OPTIONS");
  });

  it("blocks a blank with no accepted answer", () => {
    expect(blockersFor(BLANK, seedDrafts([BLANK])[1])).toContain("FILL_NO_ACCEPTED_ANSWER");
  });

  it("accepts a blank once an answer is supplied", () => {
    const drafts = seedDrafts([BLANK]);
    drafts[1].acceptedAnswers = ["Delhi"];
    expect(blockersFor(BLANK, drafts[1])).toEqual([]);
  });

  it("treats a whitespace-only answer as no answer", () => {
    const drafts = seedDrafts([BLANK]);
    drafts[1].acceptedAnswers = ["   "];
    expect(blockersFor(BLANK, drafts[1])).toContain("FILL_NO_ACCEPTED_ANSWER");
  });

  it("blocks marks outside 1..100 or non-integer", () => {
    for (const marks of [0, -1, 101, 1.5, Number.NaN]) {
      const drafts = seedDrafts([SHORT]);
      drafts[1].marks = marks;
      expect(blockersFor(SHORT, drafts[1]), String(marks)).toContain("INVALID_MARKS");
    }
  });

  it("blocks empty question text", () => {
    const q = detected({ index: 1, text: "   " });
    expect(blockersFor(q, seedDrafts([q])[1])).toContain("EMPTY_TEXT");
  });
});

describe("wizard — changing a type never leaves stale data behind", () => {
  it("drops options when switching away from mcq", () => {
    // Otherwise the payload would carry options the server rejects, and the
    // student would see a control that silently does nothing.
    const drafts = applyTypeChoice(seedDrafts([MCQ]), 1, "short_answer");
    expect(drafts[1].options).toEqual([]);
  });

  it("drops accepted answers when switching away from a blank", () => {
    const drafts = seedDrafts([BLANK]);
    drafts[1].acceptedAnswers = ["Delhi"];
    expect(applyTypeChoice(drafts, 1, "long_answer")[1].acceptedAnswers).toEqual([]);
  });

  it("keeps options when staying on mcq", () => {
    expect(applyTypeChoice(seedDrafts([MCQ]), 1, "mcq")[1].options).toHaveLength(2);
  });

  it("does not mutate the previous drafts object", () => {
    const before = seedDrafts([MCQ]);
    applyTypeChoice(before, 1, "short_answer");
    expect(before[1].options).toHaveLength(2);
  });

  it("is a no-op for an unknown question index", () => {
    const drafts = seedDrafts([MCQ]);
    expect(applyTypeChoice(drafts, 99, "long_answer")).toBe(drafts);
  });
});

describe("wizard — create payload", () => {
  it("returns null while anything is unresolved", () => {
    expect(
      buildCreatePayload({
        questions: [AMBIGUOUS],
        drafts: seedDrafts([AMBIGUOUS]),
        title: "T",
        durationMinutes: 30,
      })
    ).toBeNull();
  });

  it("returns null for an empty title", () => {
    const drafts = applyTypeChoice(seedDrafts([AMBIGUOUS]), 1, "short_answer");
    expect(
      buildCreatePayload({ questions: [AMBIGUOUS], drafts, title: "   ", durationMinutes: 30 })
    ).toBeNull();
  });

  it("sends options only for an mcq", () => {
    const p = buildCreatePayload({
      questions: [MCQ],
      drafts: seedDrafts([MCQ]),
      title: "T",
      durationMinutes: 30,
    });
    expect(p?.questions[0]).toHaveProperty("options");
    expect(p?.questions[0].type).toBe("mcq");
  });

  it("sends acceptedAnswers only for a blank", () => {
    const drafts = seedDrafts([BLANK]);
    drafts[1].acceptedAnswers = ["Delhi", "New Delhi"];
    const p = buildCreatePayload({
      questions: [BLANK],
      drafts,
      title: "T",
      durationMinutes: 30,
    });
    expect(p?.questions[0].acceptedAnswers).toEqual(["Delhi", "New Delhi"]);
  });

  it("omits options and acceptedAnswers entirely for a written answer", () => {
    const p = buildCreatePayload({
      questions: [SHORT],
      drafts: seedDrafts([SHORT]),
      title: "T",
      durationMinutes: 30,
    });
    const q = p?.questions[0];
    expect(q).not.toHaveProperty("options");
    expect(q).not.toHaveProperty("acceptedAnswers");
    expect(q?.type).toBe("short_answer");
  });

  it("trims the title and the accepted answers", () => {
    const drafts = seedDrafts([BLANK]);
    drafts[1].acceptedAnswers = ["  Delhi  ", ""];
    const p = buildCreatePayload({
      questions: [BLANK],
      drafts,
      title: "  Geo  ",
      durationMinutes: 30,
    });
    expect(p?.title).toBe("Geo");
    expect(p?.questions[0].acceptedAnswers).toEqual(["Delhi"]);
  });

  it("preserves document order and 1-based marks", () => {
    const questions = numbered(MCQ, SHORT, BLANK);
    const drafts = seedDrafts(questions);
    drafts[3].acceptedAnswers = ["Delhi"];
    drafts[2].marks = 5;
    const p = buildCreatePayload({ questions, drafts, title: "T", durationMinutes: 30 });
    expect(p?.questions.map((q) => q.type)).toEqual(["mcq", "short_answer", "fill_in_blank"]);
    expect(p?.questions.map((q) => q.marks)).toEqual([1, 5, 1]);
  });

  it("sends mode:create so the API can discriminate", () => {
    const p = buildCreatePayload({
      questions: [SHORT],
      drafts: seedDrafts([SHORT]),
      title: "T",
      durationMinutes: 30,
    });
    expect(p?.mode).toBe("create");
  });
});

describe("wizard — type labels", () => {
  it("labels every type the server can return", () => {
    for (const t of ["mcq", "fill_in_blank", "short_answer", "long_answer"] as const) {
      expect(TYPE_LABELS[t]).toBeTruthy();
    }
  });
});
describe("wizard — step indicator is derived, not tracked", () => {
  it("starts on Import", () => {
    expect(
      deriveImportStep({ step: "input", questions: 0, ready: false })
    ).toBe(1);
  });

  it("is Preview when nothing is loaded and nothing is outstanding", () => {
    expect(
      deriveImportStep({ step: "preview", questions: 0, ready: false })
    ).toBe(2);
  });

  it("is Resolve while anything is outstanding", () => {
    expect(
      deriveImportStep({ step: "preview", questions: 3, ready: false })
    ).toBe(3);
  });

  it("is Review once nothing is outstanding", () => {
    expect(
      deriveImportStep({ step: "preview", questions: 3, ready: true })
    ).toBe(4);
  });

  it("is Created once the paper exists", () => {
    expect(
      deriveImportStep({ step: "created", questions: 3, ready: true })
    ).toBe(5);
  });

  it("cannot claim Review while a blocker remains", () => {
    // The whole point of deriving: a separate counter could drift and tell a
    // student they are ready to create while a question is still unresolved.
    const questions = numbered(AMBIGUOUS);
    const drafts = seedDrafts(questions);
    expect(canCreate(questions, drafts)).toBe(false);
    expect(deriveImportStep({ step: "preview", questions: 1, ready: false })).toBe(3);

    const resolved = applyTypeChoice(drafts, 1, "long_answer");
    expect(canCreate(questions, resolved)).toBe(true);
    expect(deriveImportStep({ step: "preview", questions: 1, ready: true })).toBe(4);
  });

  it("marks only steps strictly behind the student as complete", () => {
    expect(isStepComplete(3, 1)).toBe(true);
    expect(isStepComplete(3, 2)).toBe(true);
    expect(isStepComplete(3, 3)).toBe(false);
    expect(isStepComplete(3, 4)).toBe(false);
  });

  it("has copy for every step", () => {
    for (const s of [1, 2, 3, 4, 5] as const) {
      expect(IMPORT_STEP_LABELS[s]).toBeTruthy();
    }
  });
});
