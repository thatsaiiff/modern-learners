import { describe, it, expect, vi } from "vitest";

import {
  normalizeFillInBlankAnswer,
  resolveFillInBlankKey,
  gradeFillInBlank,
} from "@/lib/services/fill-in-blank.service";
import { evaluateQuestionAnswer } from "@/lib/services/grading.service";

/**
 * FILL_IN_BLANK — deterministic grading.
 *
 * These tests exist to pin the contract this type was introduced with: exact
 * normalised comparison, never the AI, and a normalisation surface that removes
 * typographic artefacts WITHOUT ever removing content. Each "does not normalise"
 * test guards a case where an over-eager rule would award marks the author did
 * not authorise.
 */

describe("normalisation — artefacts that ARE removed", () => {
  it("trims surrounding whitespace", () => {
    expect(normalizeFillInBlankAnswer("   Delhi   ")).toBe("delhi");
  });

  it("collapses internal whitespace runs to one space", () => {
    expect(normalizeFillInBlankAnswer("New    Delhi")).toBe("new delhi");
    expect(normalizeFillInBlankAnswer("New\t\tDelhi")).toBe("new delhi");
    expect(normalizeFillInBlankAnswer("New\nDelhi")).toBe("new delhi");
  });

  it("converts non-breaking spaces a phone keyboard can emit", () => {
    // A student typing on a phone can produce U+00A0 without seeing it. Marking
    // such an answer wrong would be a defect, not a correct mark.
    expect(normalizeFillInBlankAnswer("New\u00a0Delhi")).toBe("new delhi");
  });

  it("unwraps one matched pair of surrounding quotes", () => {
    expect(normalizeFillInBlankAnswer('"Delhi"')).toBe("delhi");
    expect(normalizeFillInBlankAnswer("'Delhi'")).toBe("delhi");
    expect(normalizeFillInBlankAnswer("\u201CDelhi\u201D")).toBe("delhi");
    expect(normalizeFillInBlankArrayCase());
  });

  it("strips trailing sentence punctuation, and only trailing", () => {
    expect(normalizeFillInBlankAnswer("Delhi.")).toBe("delhi");
    expect(normalizeFillInBlankAnswer("Delhi, yes")).toBe("delhi, yes");
    expect(normalizeFillInBlankAnswer("Delhi!!")).toBe("delhi");
  });
});

/** Guards the one-pass unwrap so a doubly-quoted answer is not silently mangled. */
function normalizeFillInBlankArrayCase() {
  expect(normalizeFillInBlankAnswer('""Delhi""')).toBe('"delhi"');
  return true;
}

describe("normalisation — content that is NOT removed", () => {
  /**
   * Each of these would be a false positive if the rule existed. A false
   * positive awards marks for a wrong answer, which is the failure mode the
   * whole module exists to prevent.
   */
  it("keeps a period INSIDE a word", () => {
    expect(normalizeFillInBlankAnswer("U.S.")).toBe("u.s");
    expect(normalizeFillInBlankAnswer("U.S")).toBe("u.s");
    // The trailing period is stripped from "U.S." too — but the internal one
    // survives, so "u.s" and "us" remain different answers.
    expect(normalizeFillInBlankAnswer("U.S.")).not.toBe(normalizeFillInBlankAnswer("US"));
  });

  it("keeps thousands separators so 1,000 cannot match 1000", () => {
    expect(normalizeFillInBlankAnswer("1,000")).toBe("1,000");
    expect(normalizeFillInBlankAnswer("1,000")).not.toBe(normalizeFillInBlankAnswer("1000"));
  });

  it("keeps internal punctuation", () => {
    expect(normalizeFillInBlankAnswer("photosynthesis")).not.toBe(
      normalizeFillInBlankAnswer("photo-synthesis")
    );
    expect(normalizeFillInBlankAnswer("a-b")).not.toBe(normalizeFillInBlankAnswer("ab"));
  });

  it("does no fuzzy matching at all", () => {
    // Neither is close enough, and neither scores.
    expect(normalizeFillInBlankAnswer("Delhi")).not.toBe(normalizeFillInBlankAnswer("Delhee"));
    expect(normalizeFillInBlankAnswer("delhi")).not.toBe(normalizeFillInBlankAnswer("dlehi"));
  });

  it("is case-insensitive by default and case-significant on request", () => {
    expect(normalizeFillInBlankAnswer("Mumbai")).toBe(normalizeFillInBlankAnswer("mumbai"));
    expect(
      normalizeFillInBlankAnswer("Mumbai", { caseSensitive: true })
    ).not.toBe(normalizeFillInBlankAnswer("mumbai", { caseSensitive: true }));
  });

  it("is total — never throws, for any input", () => {
    for (const input of [null, undefined, 42, {}, [], true, "", "   ", "😀"]) {
      expect(() => normalizeFillInBlankAnswer(input as never)).not.toThrow();
      expect(typeof normalizeFillInBlankAnswer(input as never)).toBe("string");
    }
  });
});

describe("answer-key resolution", () => {
  it("accepts a single string key", () => {
    expect(resolveFillInBlankKey("Delhi")).toEqual({
      accepted: ["delhi"],
      caseSensitive: false,
      hasKey: true,
    });
  });

  it("accepts an array of alternatives", () => {
    expect(resolveFillInBlankKey(["Delhi", "New Delhi", "Dilli"]).accepted).toEqual([
      "delhi",
      "new delhi",
      "dilli",
    ]);
  });

  it("de-duplicates alternatives after normalising", () => {
    expect(resolveFillInBlankKey(["Delhi", "delhi", " DELHI "]).accepted).toEqual(["delhi"]);
  });

  it("honours caseSensitive when resolving the key", () => {
    const key = resolveFillInBlankKey(["Mumbai"], { caseSensitive: true });
    expect(key.accepted).toEqual(["Mumbai"]);
    expect(key.caseSensitive).toBe(true);
  });

  it("reports hasKey false for every unusable shape rather than guessing", () => {
    for (const input of [undefined, null, 42, true, {}, [], ["", "   "]]) {
      expect(resolveFillInBlankKey(input).hasKey, `input ${JSON.stringify(input)}`).toBe(false);
    }
  });

  it("tolerates an { accepted: [...] } object form", () => {
    expect(resolveFillInBlankKey({ accepted: ["Delhi"] }).accepted).toEqual(["delhi"]);
    expect(resolveFillInBlankKey({ accepted: "Delhi" }).accepted).toEqual(["delhi"]);
  });

  it("ignores non-string array members instead of coercing them", () => {
    // `[42]` must not become the answer "42".
    expect(resolveFillInBlankKey(["Delhi", 42 as never, null as never]).accepted).toEqual(["delhi"]);
  });
});

describe("gradeFillInBlank", () => {
  const base = { correctAnswer: "Delhi", maxMarks: 2 };

  it("awards full marks on an exact match", () => {
    expect(gradeFillInBlank({ ...base, studentAnswer: "Delhi" })).toEqual({
      isCorrect: true,
      marksAwarded: 2,
      isUnanswered: false,
      keyMissing: false,
    });
  });

  it("awards full marks for ANY declared alternative", () => {
    const verdict = gradeFillInBlank({
      studentAnswer: "New Delhi",
      correctAnswer: ["Delhi", "New Delhi"],
      maxMarks: 1,
    });
    expect(verdict.isCorrect).toBe(true);
  });

  it("awards zero on a near miss, and marks it WRONG rather than unanswered", () => {
    const verdict = gradeFillInBlank({ ...base, studentAnswer: "Delhee" });
    expect(verdict.isCorrect).toBe(false);
    expect(verdict.isUnanswered).toBe(false);
  });

  it("treats empty, whitespace-only and non-string input as unanswered", () => {
    for (const input of ["", "   ", "\u00a0", null, undefined, 42 as never]) {
      const verdict = gradeFillInBlank({ ...base, studentAnswer: input });
      expect(verdict.isUnanswered, `input ${JSON.stringify(input)}`).toBe(true);
      expect(verdict.marksAwarded).toBe(0);
    }
  });

  it("applies negative marking only when the exam enables it", () => {
    expect(gradeFillInBlank({ ...base, studentAnswer: "Delhee" }).marksAwarded).toBe(0);
    expect(
      gradeFillInBlank({
        ...base,
        studentAnswer: "Delhee",
        negativeMarkingEnabled: true,
        negativeMarkValue: 0.5,
      }).marksAwarded
    ).toBe(-0.5);
  });

  it("surfaces a missing key instead of silently scoring the student wrong", () => {
    const verdict = gradeFillInBlank({ studentAnswer: "Delhi", correctAnswer: undefined, maxMarks: 2 });
    expect(verdict.keyMissing).toBe(true);
    expect(verdict.marksAwarded).toBe(0);
  });
});

describe("integration — evaluateQuestionAnswer branches for fill_in_blank", () => {
  const snap = {
    type: "fill_in_blank",
    marks: 2,
    correctAnswer: ["Delhi", "New Delhi"],
    question: { text: "The capital of India is ______." },
  };

  it("grades a correct typed answer CORRECT for full marks", () => {
    const res = evaluateQuestionAnswer(snap, { answerText: "new  delhi" });
    expect(res).toEqual({ isCorrect: true, marksAwarded: 2, status: "CORRECT" });
  });

  it("grades a wrong typed answer WRONG for zero", () => {
    expect(evaluateQuestionAnswer(snap, { answerText: "Mumbai" })).toEqual({
      isCorrect: false,
      marksAwarded: 0,
      status: "WRONG",
    });
  });

  it("reports an empty typed answer as UNANSWERED, not WRONG", () => {
    expect(evaluateQuestionAnswer(snap, { answerText: "  " }).status).toBe("UNANSWERED");
    expect(evaluateQuestionAnswer(snap, {}).status).toBe("UNANSWERED");
  });

  it("reads answerText — the field every other type ignores", () => {
    // Guards the regression that made answerText dead across the whole codebase.
    expect(evaluateQuestionAnswer(snap, { selectedOptions: ["Delhi"] }).status).toBe("UNANSWERED");
    expect(evaluateQuestionAnswer(snap, { answerText: "Delhi" }).status).toBe("CORRECT");
  });

  it("honours a per-question caseSensitive flag", () => {
    const cased = { ...snap, correctAnswer: "Mumbai", caseSensitive: true };
    expect(evaluateQuestionAnswer(cased, { answerText: "mumbai" }).status).toBe("WRONG");
    expect(evaluateQuestionAnswer(cased, { answerText: "Mumbai" }).status).toBe("CORRECT");
  });

  it("scores a missing key as UNANSWERED rather than deducting marks", () => {
    const res = evaluateQuestionAnswer({ type: "fill_in_blank", marks: 2 }, { answerText: "anything" });
    expect(res).toEqual({ isCorrect: false, marksAwarded: 0, status: "UNANSWERED" });
  });

  it("applies exam-level negative marking", () => {
    expect(evaluateQuestionAnswer(snap, { answerText: "Mumbai" }, true, 0.25)).toEqual({
      isCorrect: false,
      marksAwarded: -0.25,
      status: "WRONG",
    });
  });

  it("is case-insensitive about the type itself, like every other branch", () => {
    expect(evaluateQuestionAnswer({ ...snap, type: "FILL_IN_BLANK" }, { answerText: "Delhi" }).status).toBe(
      "CORRECT"
    );
  });
});

describe("integration — existing types are unaffected", () => {
  it("still grades every pre-existing type exactly as before", () => {
    const mcq = {
      type: "mcq",
      marks: 1,
      options: [
        { id: "A", text: "x", correct: false },
        { id: "B", text: "y", correct: true },
      ],
      correctAnswer: "B",
    };
    expect(evaluateQuestionAnswer(mcq, { selectedOptions: ["B"] }).status).toBe("CORRECT");
    expect(evaluateQuestionAnswer(mcq, { selectedOptions: ["A"] }).status).toBe("WRONG");

    expect(
      evaluateQuestionAnswer({ type: "true_false", marks: 1, correctAnswer: true }, { selectedOptions: ["true"] })
        .status
    ).toBe("CORRECT");

    expect(
      evaluateQuestionAnswer(
        { type: "numerical", marks: 1, correctAnswer: { value: 50, tolerance: 1 } },
        { numericAnswer: 50.5 }
      ).status
    ).toBe("CORRECT");

    expect(
      evaluateQuestionAnswer(
        { type: "multiple_correct", marks: 2, correctAnswer: ["A", "C"] },
        { selectedOptions: ["C", "A"] }
      ).status
    ).toBe("CORRECT");
  });

  it("still returns UNANSWERED for a genuinely unknown type", () => {
    expect(evaluateQuestionAnswer({ type: "image_based", marks: 1 }, { answerText: "x" })).toEqual({
      isCorrect: false,
      marksAwarded: 0,
      status: "UNANSWERED",
    });
  });
});