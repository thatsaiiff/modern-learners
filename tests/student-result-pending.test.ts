import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B2 — Student official result: pending must never look final.
 *
 * The defect this pins: the result hero rendered a score, a percentage and a grade
 * identically whether or not `isOfficial` was true. `isOfficial` is false whenever
 * `isAttemptSubjectiveReviewComplete` is false, i.e. whenever written answers are
 * still unreviewed — so a student could read a provisional auto-mark as a grade
 * that would later change.
 *
 * These assertions are structural because the screen is a client component with no
 * browser test runner available.
 */
const SRC = readFileSync(join(process.cwd(), "app/student/results/[id]/page.tsx"), "utf8");

describe("student result — status leads", () => {
  it("branches the hero on isOfficial", () => {
    expect(SRC).toMatch(/!result\.isOfficial &&/);
    expect(SRC).toMatch(/result\.isOfficial \? "Official result" : "Result pending"/);
  });

  it("explains WHY it is pending, in the warning family", () => {
    expect(SRC).toMatch(/Some subjective answers are still being evaluated\./);
    expect(SRC).toMatch(/marks are provisional/i);
    expect(SRC).toMatch(/bg-warning-bg/);
  });

  it("says the grade becomes official only after review", () => {
    expect(SRC.replace(/\s+/g, " ")).toMatch(/becomes official at that point/);
    expect(SRC).toMatch(/only then does it count towards your record/);
  });

  it("marks the pending state as a live status region", () => {
    expect(SRC).toMatch(/role="status"/);
  });
});

describe("student result — no official-looking finale while pending", () => {
  it("does not label a provisional result as final", () => {
    // The third figure column reads "Result: Final" only when official.
    expect(SRC).toMatch(/result\.isOfficial \? "Result" : "Correct"/);
    expect(SRC).toMatch(/\{result\.isOfficial \? "Final" : result\.correctCount\}/);
  });

  it("does not show the pass threshold as a verdict while pending", () => {
    // A "passed" framing on a provisional mark is the same defect in milder form.
    const start = SRC.indexOf('className="mt-4 flex items-start gap-2.5 rounded-control border border-warning-border bg-warning-bg');
    expect(start).toBeGreaterThan(-1);
    const panel = SRC.slice(start, start + 1200);
    expect(panel).not.toMatch(/text-success-fg/);
    expect(panel).toMatch(/text-warning-fg/);
  });
});

describe("student result — voided is unambiguous", () => {
  it("has a distinct voided presentation", () => {
    expect(SRC).toMatch(/result\.status === "VOIDED"/);
    expect(SRC).toMatch(/Result voided — excluded from your record/);
    expect(SRC).toMatch(/bg-danger-bg/);
  });

  it("shows the correction reason when one is recorded", () => {
    expect(SRC).toMatch(/result\.correctionReason/);
  });
});

describe("student result — design contract", () => {
  it("uses no gradient hero or backdrop blur", () => {
    // DESIGN.md section 2.1 reserves translucency for an open overlay; the
    // previous hero was a `from-emerald-600 to-teal-700` gradient.
    expect(SRC).not.toMatch(/bg-gradient-to/);
    expect(SRC).not.toMatch(/backdrop-blur/);
  });

  it("has no hardcoded palette left", () => {
    expect(SRC).not.toMatch(/\b(slate|indigo|emerald|rose|amber|teal)-\d{2,3}\b/);
  });

  it("has no off-scale type left", () => {
    expect(SRC).not.toMatch(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(SRC).not.toMatch(/text-\[\d+px\]/);
  });

  it("keeps every figure tabular", () => {
    // Marks, percentages and counts are compared in columns.
    expect(SRC).toMatch(/tabular-nums/);
  });

  it("uses the shared primitives for its states", () => {
    expect(SRC).toMatch(/<LoadingState/);
    expect(SRC).toMatch(/<EmptyState/);
    expect(SRC).toMatch(/<Card/);
  });
});
