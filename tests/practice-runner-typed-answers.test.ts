import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B2 — Practice runner typed-answer persistence.
 *
 * This is a REGRESSION test for a real defect, not a coverage exercise.
 *
 * The defect: `LocalAnswers` in the Practice runner carried only `selectedOptions`
 * and `numericAnswer`. A `fill_in_blank`, `short_answer` or `long_answer` question
 * therefore rendered NO input control at all. The student could read the question
 * and had no way to answer it, and the paper submitted with that question silently
 * blank. The delivery payload and the answers API both already carried
 * `answerText`; it was dropped in the client, at the point of seeding.
 *
 * Why a source-level test: the runner is a client component that fetches its own
 * attempt, and there is no browser test runner in this repo. The properties that
 * matter here are structural — does local state carry the field, is it seeded, is
 * it sent — and those are exactly what source assertions pin. What they cannot
 * prove is that typing produces the right POST; that is stated as a limitation
 * rather than claimed as covered.
 */
const SRC = readFileSync(
  join(process.cwd(), "app/practice/[id]/page.tsx"),
  "utf8"
);

describe("practice runner — typed answers exist at all", () => {
  it("carries answerText in local answer state", () => {
    // The defect itself: this field was absent, which is why text questions
    // rendered no control.
    expect(SRC).toMatch(/answerText\s*:\s*string\s*\|\s*null/);
  });

  it("seeds answerText from the server payload instead of discarding it", () => {
    expect(SRC).toMatch(/answerText:\s*saved\?\.answerText\s*\?\?\s*null/);
  });

  it("sends answerText to the answers endpoint", () => {
    // The POST body must spread the whole payload, not just the two old fields.
    expect(SRC).toMatch(/body:\s*JSON\.stringify\(\{\s*questionIndex,\s*\.\.\.value\s*\}\)/);
  });

  it("renders a control for every text-answerable type", () => {
    for (const t of ["fill_in_blank", "short_answer", "long_answer"]) {
      expect(SRC, t).toContain(`"${t}"`);
    }
    // A textarea for the written answers, and an input for the blank.
    expect(SRC).toMatch(/<textarea/);
    expect(SRC).toMatch(/fib-\$\{currentQ\.questionIndex\}/);
  });
});

describe("practice runner — answered counting includes typed answers", () => {
  it("counts a question answered on answerText alone", () => {
    expect(SRC).toMatch(
      /typeof a\.answerText === "string" && a\.answerText\.trim\(\)\.length > 0/
    );
  });

  it("routes the count and the palette through that same predicate", () => {
    // Two copies of the definition would let the palette and the count disagree.
    const uses = SRC.match(/isAnswered\(/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(3);
  });
});

describe("practice runner — answers are never lost", () => {
  it("flushes pending saves before submitting", () => {
    // Submit grades from the database, so an in-flight save must land first.
    expect(SRC).toMatch(/await flushPendingSaves\(\);[\s\S]{0,400}?submit/);
  });

  it("flushes pending saves before changing question", () => {
    expect(SRC).toMatch(/const goTo[\s\S]{0,300}?await flushPendingSaves\(\)/);
  });

  it("keeps a pending save per question so one burst cannot delay another", () => {
    expect(SRC).toMatch(/saveTimersRef\s*=\s*useRef<Record<number,/);
  });

  it("flushes EVERY pending save, not just the last one", () => {
    // A single-slot pending ref drops all but the newest save when the student
    // types on two questions inside the debounce window.
    expect(SRC).toMatch(/pendingSavesRef\s*=\s*useRef<Record<number,/);
    expect(SRC).not.toMatch(/pendingSaveRef/);
  });

  it("persists every question index, not one global slot", () => {
    expect(SRC).toMatch(/setAnswer\(\s*questionIndex/);
  });
});

describe("practice runner — one answer channel at a time", () => {
  it("clears answerText when an option is selected", () => {
    // A stale typed value surviving a switch to a choice would be graded as the
    // answer to a question the student answered by tapping.
    expect(SRC).toMatch(
      /selectedOptions:\s*next,\s*answerText:\s*null,\s*numericAnswer:\s*null/
    );
  });

  it("clears selections when text is typed", () => {
    expect(SRC).toMatch(
      /selectedOptions:\s*\[\],\s*answerText,?\s*\n?\s*numericAnswer:\s*null/
    );
  });
});

describe("practice runner — duplicate submission is impossible", () => {
  it("disables the confirm button while a submit is in flight", () => {
    expect(SRC).toMatch(/onClick=\{\(\) => void doSubmit\(\)\}[\s\S]{0,300}?disabled=\{submitting\}/);
  });

  it("guards doSubmit against re-entry with a synchronous ref", () => {
    // `disabled` alone does not cover a double tap: React has not re-rendered
    // between the two handlers, so both would observe submitting === false.
    expect(SRC).toMatch(/if \(submittingRef\.current\) return;/);
    expect(SRC).toMatch(/submittingRef\.current = true;/);
    // Cleared in `finally`, or a failed submit would wedge the button forever.
    expect(SRC).toMatch(/finally \{[\s\S]{0,120}?submittingRef\.current = false;/);
  });
});

describe("practice runner — practice is not presented as official", () => {
  it("says the attempt is practice at the point of submission", () => {
    // The whole point of Practice isolation, stated where the student decides to
    // submit rather than only on the result page.
    expect(SRC).toMatch(/practice attempt/i);
    expect(SRC).toMatch(/never\s+affects your official results/i);
  });
});

describe("practice runner — no correctness is revealed", () => {
  it("does not colour True/False with the success/danger families", () => {
    // Green True / red False would reveal the answer before the question is read.
    expect(SRC).not.toMatch(/text-success-fg[^"]*"[\s\S]{0,400}?true_false/);
    expect(SRC).not.toMatch(/"true_false"[\s\S]{0,400}?bg-danger-bg/);
  });

  it("never renders a correct-answer indicator in the runner", () => {
    expect(SRC).not.toMatch(/correctAnswer/);
    expect(SRC).not.toMatch(/isCorrect/);
  });
});