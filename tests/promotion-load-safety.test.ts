import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B5 — students/promotion: a failed load must not leave a usable-looking form.
 *
 * WHY THIS MATTERS MORE THAN ON A READ-ONLY LIST
 *
 * Promotion is the most destructive routine action in the product: it moves
 * students between academic sessions. It depends entirely on the session list.
 * Batch 4 added an error banner but left the form beneath it fully interactive —
 * only incidentally unusable, because the selects rendered empty so the ids
 * stayed "". That is accidental protection:
 *
 *   - the form LOOKED usable, so an admin could change the target class and
 *     believe the change took effect;
 *   - a session id left over from an EARLIER successful load would still have
 *     been submittable against data that failed to refresh.
 *
 * These assertions pin that the protection is now deliberate, at three layers:
 * the controls, the submit buttons, and the handlers themselves.
 *
 * An empty-but-successfully-loaded session list must stay a legitimate empty
 * state and must NOT be conflated with a load failure.
 */
const SRC = readFileSync(join(process.cwd(), "app/admin/students/promotion/page.tsx"), "utf8");

describe("promotion safety — load failure disables dependent actions", () => {
  it("derives one flag for 'the required data is unavailable'", () => {
    expect(SRC).toMatch(
      /const dataUnavailable = isLoading \|\| loadError !== null;/
    );
  });

  it("disables the promotion form's whole fieldset, not only its button", () => {
    // A disabled submit alone leaves the selects interactive and looking usable.
    expect(SRC).toMatch(/<fieldset disabled=\{dataUnavailable\} className="space-y-4">\s*<form onSubmit=\{handlePromote\}/);
  });

  it("disables the rollback form's fieldset too", () => {
    expect(SRC).toMatch(/<fieldset disabled=\{dataUnavailable\} className="space-y-4">\s*<form onSubmit=\{handleRollback\}/);
  });

  it("gates both submit buttons on dataUnavailable", () => {
    const buttons = SRC.match(/disabled=\{[^}]*isPromoting[^}]*\}|disabled=\{[^}]*isRollingBack[^}]*\}/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const b of buttons) {
      expect(b, b).toMatch(/dataUnavailable/);
    }
  });

  it("refuses in the PROMOTION handler itself, not only in the UI", () => {
    // Defence in depth: the form is disabled, but a submit must never promote
    // students using a session list that is known not to have loaded.
    expect(SRC).toMatch(
      /const handlePromote[\s\S]{0,700}?if \(loadError\) \{[\s\S]{0,400}?return;/
    );
  });

  it("refuses in the ROLLBACK handler as well", () => {
    expect(SRC).toMatch(
      /const handleRollback[\s\S]{0,400}?if \(loadError\) \{[\s\S]{0,400}?return;/
    );
  });

  it("says why the controls are inactive", () => {
    expect(SRC).toMatch(/disabled until the data loads/i);
    expect(SRC).toMatch(/not because they are broken/i);
  });

  it("preserves retry", () => {
    expect(SRC).toMatch(/onRetry=\{\(\) => void loadData\(\)\}/);
    expect(SRC).toMatch(/retryLabel="Retry"/);
  });
});

describe("promotion safety — load failure stays distinct from an empty result", () => {
  it("shows an EmptyState-free, non-error explanation for a genuinely empty list", () => {
    // An empty successful load is NOT a failure and must not look like one.
    expect(SRC).toMatch(
      /!dataUnavailable && sessions\.length === 0[\s\S]{0,400}?No academic sessions exist yet/
    );
  });

  it("does not call the empty state an error", () => {
    const emptyBlock = SRC.slice(SRC.indexOf("!dataUnavailable && sessions.length === 0"));
    expect(emptyBlock.slice(0, 500)).not.toMatch(/danger-fg|Could not load|ErrorState/);
  });

  it("an empty list still leaves the submit disabled", () => {
    // No sessions means no selectable ids, so promotion cannot run — but for the
    // right reason, stated in words.
    expect(SRC).toMatch(/dataUnavailable \|\| isPromoting \|\| !fromSessionId \|\| !toSessionId/);
  });

  it("loads a loading state distinct from both failure and empty", () => {
    expect(SRC).toMatch(/isLoading \? \(\s*<LoadingState label="Loading promotion data\.\.\."/);
  });
});

describe("promotion safety — success and failure surfaces are both present", () => {
  it("reports a promotion failure", () => {
    expect(SRC).toMatch(/promotionError/);
    expect(SRC).toMatch(/text-danger-fg/);
  });

  it("reports a promotion success", () => {
    expect(SRC).toMatch(/promotionSuccess/);
    expect(SRC).toMatch(/bg-success-bg/);
  });

  it("uses no blocking browser dialog", () => {
    expect(SRC).not.toMatch(/window\.confirm/);
    expect(SRC).not.toMatch(/\balert\(/);
  });
});
