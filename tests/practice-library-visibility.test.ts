import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B2 — Practice visibility control and library contract.
 *
 * Two properties are load-bearing here and neither is expressible as a unit test,
 * because the control is React state inside a client component and this repo has
 * no browser runner. So they are pinned structurally:
 *
 *   1. A FAILED visibility change must roll back. An optimistic update that is not
 *      reverted would leave a card reading "Class" for a paper no classmate can
 *      reach — the student would believe a share succeeded when it did not.
 *   2. The displayed value must be re-derived from the SERVER's response, never
 *      from the value that was requested.
 */
const LIB = readFileSync(join(process.cwd(), "app/practice/page.tsx"), "utf8");

describe("practice visibility — optimistic update is safe", () => {
  it("applies the change optimistically", () => {
    expect(LIB).toMatch(
      /setPapers\(\(prev\) => prev\.map\(\(p\) => \(p\.id === paperId \? \{ \.\.\.p, visibility: next \} : p\)\)\);/
    );
  });

  it("ROLLS BACK to the previous value on failure", () => {
    // This is the regression that matters. Without a restore, a failed share
    // leaves the card claiming classmates can see the paper.
    expect(LIB).toMatch(
      /catch \(err\) \{[\s\S]{0,400}?visibility: previousVisibility/
    );
  });

  it("captures the previous visibility BEFORE the optimistic write", () => {
    expect(LIB).toMatch(/const previousVisibility = previous\?\.visibility;[\s\S]{0,300}?setPapers/);
  });

  it("re-derives the value from the server response, not the request", () => {
    expect(LIB).toMatch(/visibility: body\.paper\?\.visibility \?\? previousVisibility/);
    // The success path re-reads from the response; the only `visibility: next`
    // write is the optimistic one, which runs BEFORE the fetch.
    const optimistic = LIB.indexOf("visibility: next");
    const rederived = LIB.indexOf("body.paper?.visibility");
    expect(optimistic).toBeGreaterThan(-1);
    expect(rederived).toBeGreaterThan(optimistic);
  });

  it("surfaces the failure inline as well as by toast", () => {
    expect(LIB).toMatch(/setChangeVisibilityError\(message\)/);
    expect(LIB).toMatch(/toast\.error\("Could not change visibility"/);
    expect(LIB).toMatch(/role="alert"/);
  });

  it("removes a now-private paper from the Class tab immediately", () => {
    expect(LIB).toMatch(
      /if \(next === "PRIVATE"\) \{[\s\S]{0,200}?setClassPapers\(\(prev\) => prev\.filter/
    );
  });

  it("clears any previous inline error when a new attempt starts", () => {
    expect(LIB).toMatch(/setChangeVisibilityError\(null\);/);
  });

  it("uses the existing /visibility API and does not change the server route", () => {
    expect(LIB).toMatch(/fetch\(`\/api\/practice\/papers\/\$\{paperId\}\/visibility`/);
    expect(LIB).toMatch(/method: "PATCH"/);
  });
});

describe("practice visibility — the effect is explained, not just named", () => {
  it("states what PRIVATE means", () => {
    expect(LIB).toMatch(/Only you can access this\./);
  });

  it("states what CLASS means", () => {
    expect(LIB).toMatch(/Students in your current class can access this\./);
  });

  it("explains the consequence of switching to CLASS", () => {
    expect(LIB).toMatch(
      /Students in your current class will be able to find and attempt this paper\./
    );
  });

  it("explains that switching back does NOT delete the paper", () => {
    // The reassurance a student needs before hiding their own paper.
    expect(LIB).toMatch(/paper itself is never deleted/);
  });

  it("explains why sharing is unavailable without a class", () => {
    expect(LIB).toMatch(/You need a class before you can share a paper\./);
  });
});

describe("practice library — no answer keys reach the student surface", () => {
  it("never reads a snapshot or correctAnswer in the library", () => {
    expect(LIB).not.toContain("questionSnapshot");
    expect(LIB).not.toContain("correctAnswer");
  });

  it("does not request the owned-question authoring endpoint", () => {
    // That endpoint carries the owner's answer key and is guarded per paper; the
    // library has no reason to call it.
    expect(LIB).not.toMatch(/\/questions(\/|`)/);
  });

  it("class papers come only from the server-authorized path", () => {
    expect(LIB).toMatch(/fetch\("\/api\/practice\/papers\/class-shared"\)/);
  });
});

describe("practice library — states use the shared primitives", () => {
  it("uses EmptyState for both empty tabs", () => {
    expect(LIB).toMatch(/Create your first practice paper/);
    expect(LIB).toMatch(/No class practice papers are available yet/);
    expect((LIB.match(/<EmptyState/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("uses LoadingState while loading and ErrorState with a retry on failure", () => {
    expect(LIB).toMatch(/<LoadingState/);
    expect(LIB).toMatch(/<ErrorState/);
    expect(LIB).toMatch(/onRetry=\{\(\) => void load\(\)\}/);
  });

  it("uses no alert() or window.confirm", () => {
    expect(LIB).not.toMatch(/\balert\(/);
    expect(LIB).not.toMatch(/window\.confirm/);
  });
});

describe("practice editor — no blocking browser dialog", () => {
  const EDITOR = readFileSync(
    join(process.cwd(), "components/practice/practice-paper-editor.tsx"),
    "utf8"
  );

  it("uses the Modal primitive to confirm a destructive removal", () => {
    expect(EDITOR).toMatch(/<Modal/);
    expect(EDITOR).toMatch(/title="Remove this question\?"/);
  });

  it("keeps the reassurance that existing attempts are unaffected", () => {
    // The part a student needs before agreeing to the deletion.
    expect(EDITOR).toMatch(/keep their own copy of this question/);
  });

  it("does not call window.confirm anywhere", () => {
    expect(EDITOR).not.toMatch(/window\.confirm\(/);
  });
});