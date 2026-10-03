import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePracticeQuestion } from "@/lib/services/practice-question-validation.service";
import { resolveFillInBlankKey } from "@/lib/services/fill-in-blank.service";
import { toPayload, emptyQuestion, type Draft } from "@/components/practice/editor-state";

/**
 * B5 — the fill_in_blank answer-key rule is stated in TWO places, on purpose.
 *
 * WHY THE DUPLICATION EXISTS
 *
 *   1. `practice-question-validation.service.ts` declares a PURITY CONTRACT in its
 *      header: no Prisma, no filesystem, no HTTP, no AI, no clock, no randomness,
 *      and "the only import is `import type`, which is erased at compile time, so
 *      this module has NO runtime dependency on the importer (and therefore none on
 *      cheerio, Prisma, or question-paper.service)".
 *   2. `fill-in-blank.service.ts` is the authoritative READER of a stored key.
 *
 * Importing (2) into (1) to deduplicate would create exactly the runtime coupling
 * the purity contract forbids, and would drag a service dependency into a module
 * that is currently dependency-free and directly unit-testable. So the rule is
 * written twice and this file is what keeps the two honest.
 *
 * If one side changes its accepted SHAPES, this test must change with it. That is
 * the whole purpose of the file — it is the missing link in an otherwise
 * un-enforced invariant.
 *
 * The two sides are NOT redundant, and it matters that they are not:
 *   - the VALIDATOR decides whether a key may be AUTHORED (write-time gate),
 *   - the GRADER decides what a stored key ACCEPTS at marking time (read-time).
 * A key could pass one and fail the other if they disagree; that is the bug.
 */

function blankWith(answer: unknown): Draft {
  return { ...emptyQuestion(), type: "fill_in_blank", text: "The capital is ______.", answer };
}

function validateKey(answer: unknown): boolean {
  return validatePracticeQuestion(toPayload(blankWith(answer))).isValid;
}

/** The grader's verdict on whether a stored key is usable. */
function graderHasKey(answer: unknown): boolean {
  return resolveFillInBlankKey(answer).hasKey;
}

/** Every shape both implementations claim to accept or reject. */
const SHAPES: Array<{ name: string; answer: unknown }> = [
  { name: "single accepted answer (string)", answer: "Delhi" },
  { name: "multiple accepted answers (array)", answer: ["Delhi", "New Delhi", "Dilli"] },
  { name: "object form { accepted }", answer: { accepted: ["Delhi"] } },
  { name: "object form { accepted } as string", answer: { accepted: "Delhi" } },
  { name: "single-element array", answer: ["Delhi"] },
  { name: "array with surrounding whitespace", answer: ["  Delhi  "] },
  { name: "answer ABSENT (undefined)", answer: undefined },
  { name: "answer NULL", answer: null },
  { name: "empty array", answer: [] },
  { name: "whitespace-only string", answer: "   " },
  { name: "whitespace-only entries in an array", answer: ["   ", "\n", "\t"] },
  { name: "empty object", answer: {} },
  { name: "object with a non-string accepted", answer: { accepted: [42, true] } },
  { name: "malformed: number", answer: 42 },
  { name: "malformed: boolean", answer: true },
  { name: "malformed: nested array", answer: [["Delhi"]] },
  { name: "malformed: object with wrong key", answer: { answers: ["Delhi"] } },
];

describe("fill-in-blank key rule — the two implementations AGREE", () => {
  it.each(SHAPES)("$name", ({ answer }) => {
    const authorable = validateKey(answer);
    const usable = graderHasKey(answer);

    // THE INVARIANT. If the validator lets an author store a key the grader then
    // cannot use, the question is stored-but-unmarkable. If the validator refuses
    // a key the grader would have accepted, an author is blocked from something
    // that would have worked.
    expect(
      authorable,
      `validator said ${authorable} but grader said ${usable} for ${JSON.stringify(answer)}`
    ).toBe(usable);
  });

  it("accepts every documented-valid shape", () => {
    for (const answer of [
      "Delhi",
      ["Delhi"],
      ["Delhi", "New Delhi"],
      { accepted: ["Delhi"] },
      { accepted: "Delhi" },
      ["  Delhi  "],
    ]) {
      expect(validateKey(answer), JSON.stringify(answer)).toBe(true);
      expect(graderHasKey(answer), JSON.stringify(answer)).toBe(true);
    }
  });

  it("rejects every shape that yields no usable key", () => {
    for (const answer of [
      undefined,
      null,
      [],
      "   ",
      ["   "],
      {},
      { accepted: [] },
      { accepted: 42 },
    ]) {
      expect(validateKey(answer), JSON.stringify(answer)).toBe(false);
      expect(graderHasKey(answer), JSON.stringify(answer)).toBe(false);
    }
  });
});

describe("fill-in-blank key rule — the duplication is guarded in source", () => {
  it("the validator module still has NO runtime dependency", () => {
    // If someone "fixes" the duplication by importing the grader, the purity
    // contract is broken. This test is the tripwire for that change.
    const src = readFileSync(
      join(process.cwd(), "lib/services/practice-question-validation.service.ts"),
      "utf8"
    );
    const imports = src.match(/^import .*from .*;$/gm) ?? [];
    for (const line of imports) {
      expect(line, `runtime import added: ${line}`).toMatch(/^import type /);
    }
  });

  it("the validator states WHY the rule is duplicated", () => {
    const src = readFileSync(
      join(process.cwd(), "lib/services/practice-question-validation.service.ts"),
      "utf8"
    );
    expect(src).toMatch(/mirror/i);
    expect(src).toMatch(/resolveFillInBlankKey/);
    // A future change must be told this is a paired edit, not an accident.
    expect(src).toMatch(/both places together/i);
  });

  it("the editor's payload builder also produces a shape the grader accepts", () => {
    // Third implementer: the editor's `toPayload` normalises what it stores. It
    // must emit a shape BOTH other sides understand.
    for (const draftAnswer of [["Delhi"], ["Delhi", "New Delhi"], ["Delhi", "  "]]) {
      const payload = toPayload(blankWith(draftAnswer));
      expect(validatePracticeQuestion(payload).isValid, JSON.stringify(payload)).toBe(true);
      expect(resolveFillInBlankKey(payload.answer).hasKey).toBe(true);
    }
  });
});
