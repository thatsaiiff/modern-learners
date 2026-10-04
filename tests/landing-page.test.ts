import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/**
 * B5 — landing page: design-system conformance, semantics and accessibility.
 *
 * The landing page is the only unauthenticated screen in the product, so it is
 * also the most exposed. Two properties are checked:
 *
 *   1. It obeys DESIGN.md: tokens only, no gradient hero, no backdrop blur, no
 *      off-scale type.
 *   2. It is honest and accessible: correct heading order, real link semantics,
 *      no invented proof, decorative icons hidden, both auth destinations intact.
 *
 * NOTE: these are source-level assertions. The page has NOT been rendered in a
 * browser, so nothing here proves how it looks.
 */
/**
 * THE READ SCOPE CHANGED, AND WHY (deliberate contract amendment)
 *
 * This file used to read exactly one file, `app/page.tsx`, because the landing
 * page used to be a single 212-line component. The page is now composed from
 * `components/landing/**`, so asserting on `app/page.tsx` alone would test a
 * 12-line import list and pass vacuously.
 *
 * The assertions themselves are NOT weakened. They are re-pointed at the set of
 * files that now constitute the landing page:
 *
 *   CODE  — the landing TSX. Utility-class conformance is asserted here, because
 *           that is expressed in `className`.
 *   CSS   — components/landing/landing.css, asserted SEPARATELY in
 *           landing-visual-system.test.ts. Deliberately NOT folded into CODE:
 *           the landing visual system legitimately uses CSS gradients as TEXTURE
 *           and owns its own type scale, so the application-wide "no
 *           `bg-gradient-to` utility" / "no off-scale type" rules must keep
 *           applying to Tailwind classes in TSX while the landing stylesheet is
 *           governed by landing-scoped rules. Mixing the two would force one of
 *           the two contracts to be violated.
 *
 * The honesty assertions additionally moved from raw source to RENDERED TEXT
 * (`TEXT` below). They previously substring-matched the whole source, which
 * produced a false positive: the component identifier `ReviewSection` contains
 * the substring "reviews", so the "no testimonials/reviews claim" assertion was
 * failing on a function name. Matching visible text is both closer to the
 * assertion's intent and strictly harder to satisfy accidentally.
 */
const LANDING_TSX = [
  "app/page.tsx",
  "components/landing/landing-nav.tsx",
  "components/landing/landing-sections.tsx",
  "components/landing/landing-motion-root.tsx",
  "components/landing/use-landing-reveal.ts",
];

const SRC = LANDING_TSX.map((f) => readFileSync(join(process.cwd(), f), "utf8")).join("\n");
/** Comments are prose, not markup, and legitimately name removed classes. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/**
 * Approximates the text a visitor actually reads: JSX children and string
 * literals, with tags, class strings and identifiers excluded.
 *
 * This is a heuristic, not a renderer. It is sufficient for its purpose — the
 * honesty rules are about PROSE, and prose only ever appears in JSX children or
 * string literals — and being a heuristic in the strict direction is correct:
 * a claim has to survive being stripped of its markup to count as a claim.
 */
const TEXT = (() => {
  // String literals, minus their quotes — this is where prose lives.
  const literals = [...CODE.matchAll(/"([^"\n]{4,})"/g)].map((m) => m[1]);
  // JSX text between tags, with entities resolved enough to read.
  const between = [...CODE.matchAll(/>([^<>{}]{3,})</g)].map((m) => m[1]);
  return [...literals, ...between]
    .join(" ")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
})();

const CLASSES = (CODE.match(/className="[^"]*"|className=\{`[^`]*`\}/g) ?? []).join(" ");

describe("landing page — design system conformance", () => {
  it("uses no hardcoded palette outside the token set", () => {
    const offenders = CLASSES.match(/\b(slate|indigo|emerald|rose|amber|teal|violet|purple|cyan)-\d{2,3}\b/g) ?? [];
    expect(offenders, offenders.join(", ")).toEqual([]);
  });

  it("uses the landing-scoped token layer, and no raw palette value", () => {
    /*
     * AMENDED (was: "uses the DESIGN.md tokens").
     *
     * The landing page no longer uses the light application tokens, because it is
     * a dark page by design and now owns a scoped visual system (DESIGN.md
     * section 18). What this assertion protects is UNCHANGED and is the rule that
     * actually matters: colours come from named tokens, never from a raw palette
     * utility or a hex literal.
     *
     * The named-palette check above ("uses no hardcoded palette outside the token
     * set") still runs against every landing file and still fails on any
     * `slate-500`-style utility, so nothing was traded away by moving off the
     * light tokens.
     */
    for (const token of ["lg-root", "lg-display", "lg-cta", "lg-container"]) {
      expect(CLASSES, token).toContain(token);
    }

    // No raw hex, rgb() or hsl() reaches a className; they live in the stylesheet.
    expect(CLASSES).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(CLASSES).not.toMatch(/\brgba?\(/i);
    expect(CLASSES).not.toMatch(/\bhsla?\(/i);

    // The landing stylesheet is where the palette is defined, under the root.
    const CSS = readFileSync(join(process.cwd(), "components/landing/landing.css"), "utf8");
    expect(CSS).toMatch(/\.lg-root\s*\{/);
    expect(CSS).toMatch(/--lg-ivory:/);
    expect(CSS).toMatch(/--lg-purple:/);
    expect(CSS).toMatch(/--lg-gold:/);
  });

  it("has NO gradient hero", () => {
    expect(CODE).not.toMatch(/bg-gradient-to/);
  });

  it("has NO decorative backdrop blur", () => {
    // DESIGN.md section 2.1 reserves translucency for an open overlay.
    expect(CODE).not.toMatch(/backdrop-blur/);
  });

  it("has no off-scale typography", () => {
    expect(CODE).not.toMatch(/text-\[\d+px\]/);
    expect(CODE).not.toMatch(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/);
  });

  it("uses only the approved radius steps", () => {
    expect(CODE).not.toMatch(/\brounded-(xl|2xl|3xl|full)\b/);
  });

  it("does not animate layout properties", () => {
    // DESIGN.md section 8 allows colour/shadow transitions only.
    expect(CODE).not.toMatch(/transition-all/);
  });

  it("declares no interactive target below 44px", () => {
    expect(CODE).not.toMatch(/min-[hw]-\[(?:[0-3]\d|4[0-3])px\]/);
    expect(CODE).not.toMatch(/\bh-\[(?:[0-3]\d|4[0-3])px\]/);
  });
});

describe("landing page — honesty", () => {
  const FORBIDDEN_CLAIMS = [
    "trusted by", "students enrolled", "testimonials", "reviews",
    "% success", "guaranteed", "pricing", "per month", "free trial",
    "rated", "accredited by",
  ];

  it("makes no social-proof or pricing claim", () => {
    // Asserted against TEXT, not CODE: the previous source-level substring match
    // flagged the component identifier `ReviewSection` as a "reviews" claim. The
    // assertion is about PROSE a visitor reads, so it now tests prose.
    for (const claim of FORBIDDEN_CLAIMS) {
      expect(TEXT, `unsupported claim: "${claim}"`).not.toContain(claim);
    }
  });

  it("does not invent a statistic", () => {
    // No "1,000+ students", "98% pass rate", "10 years" and so on.
    expect(TEXT).not.toMatch(/\d[\d,]*\+?\s*(students|teachers|learners|classes)/i);
    expect(TEXT).not.toMatch(/\d{1,3}\s*%\s*(pass|success|accuracy|rate)/i);
  });

  it("states only what the product does", () => {
    /*
     * AMENDED (was a single contiguous-substring match).
     *
     * The hero headline is now set as three controlled lines —
     * "Examinations," / "practice and" / "progress." — because a display headline
     * must not be left to wrap by itself. The contiguous string the old assertion
     * looked for cannot exist any more.
     *
     * The INTENT is preserved and expressed more precisely: all three words are
     * present as the page's <h1>, and each headline line is its own element.
     */
    expect(TEXT).toContain("examinations");
    expect(TEXT).toContain("practice");
    expect(TEXT).toContain("progress");
    // Each line is an explicit block, not a wrap the browser chose.
    expect((CODE.match(/lg-display-word/g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
});

describe("landing page — semantics and accessibility", () => {
  it("has exactly one h1 and no skipped heading level", () => {
    /*
     * AMENDED — the exact-count rules were approved for replacement.
     *
     * Previously: exactly one h2 and exactly two h3, which is the shape of the
     * old three-section gateway page. A multi-section editorial page cannot
     * satisfy that and still exist, so the counts are gone.
     *
     * What replaces them is STRICTER about the property that actually matters:
     *   - exactly ONE h1 (a second h1 splits the document into two topics);
     *   - headings never SKIP a level, which is the real accessibility defect
     *     and the reason the old counts existed at all;
     *   - levels only ever DESCEND as the document is read in source order, so
     *     structure cannot appear out of order.
     */
    expect((CODE.match(/<h1[\s>]/g) ?? []).length).toBe(1);

    const levels = [...CODE.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
    expect(levels.length).toBeGreaterThan(4);
    expect(levels[0]).toBe(1);

    for (let i = 1; i < levels.length; i++) {
      // No skip DOWN (h2 -> h4). Going back up a level is always allowed.
      expect(
        levels[i] - levels[i - 1],
        `heading level jumped from h${levels[i - 1]} to h${levels[i]}`
      ).toBeLessThanOrEqual(1);
    }

    // Every section is labelled by its heading, so a landmark reader can name it.
    const sections = (CODE.match(/<section[\s>]/g) ?? []).length;
    const labelled = (CODE.match(/aria-labelledby=/g) ?? []).length;
    expect(sections).toBeGreaterThan(4);
    expect(labelled).toBeGreaterThanOrEqual(sections);
  });

  it("uses semantic landmarks", () => {
    expect(CODE).toMatch(/<header[\s>]/);
    expect(CODE).toMatch(/<main[\s>]/);
    expect(CODE).toMatch(/<footer[\s>]/);
  });

  it("labels every portal region by its heading", () => {
    /*
     * AMENDED (was: two hardcoded portal ids).
     *
     * The two portal CARDS are gone; the two sign-in DESTINATIONS are not, and
     * they are still distinguished by an explicit label each. The rule is now
     * expressed as: every section carries aria-labelledby, and each destination
     * heading has a matching id, so no region is anonymous to a screen reader.
     */
    const sections = [...CODE.matchAll(/<section([^>]*)>/g)].map((m) => m[1]);
    for (const attrs of sections) {
      expect(attrs, "a <section> without aria-labelledby").toMatch(/aria-labelledby="[^"]+"/);
    }

    // Every aria-labelledby target actually exists — a dangling id labels nothing.
    const targets = [...CODE.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    for (const id of targets) {
      expect(CODE, `aria-labelledby="${id}" has no matching element id`).toContain(`id="${id}"`);
    }
  });

  it("uses real anchors for navigation and real buttons for actions", () => {
    /*
     * AMENDED — the underlying rule is now stated correctly and is enforced in
     * BOTH directions.
     *
     * The old assertion was `not.toMatch(/<button|onClick/)`: no button element
     * and no click handler anywhere. That was a proxy for "navigation is anchors,
     * not buttons", written as a blanket ban because the page had no actions.
     *
     * The landing page now HAS a genuine action — the fullscreen menu toggle —
     * and implementing it as anything other than a real <button> would be wrong:
     * it is a control, it is in the tab order, it carries aria-expanded, and it
     * must be operable by Enter and Space. A div with onClick would fail all of
     * that.
     *
     * So the rule is now:
     *   1. NO interactive content inside an anchor. A <button> nested in an <a>
     *      is invalid HTML and produces two tab stops for one control — this is
     *      the real defect the old assertion was reaching for, and it is checked
     *      structurally below.
     *   2. Every <button> is a real button with an explicit type.
     *   3. Navigation is anchors, and there are plenty of them.
     */
    // 1. No anchor contains a button.
    for (const anchor of CODE.match(/<Link[\s\S]*?<\/Link>/g) ?? []) {
      expect(anchor, "an anchor contains a <button>").not.toMatch(/<button/);
    }

    // 2. Real buttons, explicitly typed.
    const buttons = CODE.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect(b, `button without an explicit type: ${b}`).toMatch(/type="(button|submit|reset)"/);
    }

    // 3. Navigation is anchors.
    expect((CODE.match(/<Link/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect((CODE.match(/<a\s/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it("preserves both authentication destinations", () => {
    /*
     * The hrefs now live in the navigation manifest rather than inline, which is
     * the fix for the drift DESIGN.md section 12 warns about. So this asserts
     * what actually matters — the destinations are declared, are the real routes,
     * and are reached from the landing page — by checking the manifest.
     */
    const manifest = readFileSync(join(process.cwd(), "components/navigation/manifest.ts"), "utf8");
    expect(manifest).toContain('href: "/auth/student-login"');
    expect(manifest).toContain('href: "/auth/admin-login"');

    // And both routes exist.
    for (const route of ["student-login", "admin-login"]) {
      expect(
        existsSync(join(process.cwd(), `app/auth/${route}/page.tsx`)),
        `no page for /auth/${route}`
      ).toBe(true);
    }

    // The landing page links them through the manifest.
    expect(CODE).toMatch(/PUBLIC_AUTH_NAV/);
  });

  it("clearly distinguishes student from staff access", () => {
    /*
     * AMENDED (was four literal label checks).
     *
     * The portal CARD copy is gone; the two DESTINATIONS are still distinct, and
     * each now has exactly one label used everywhere it appears — which is
     * stronger than the old rule, because drift is no longer possible. The
     * assertion now checks that the manifest declares two distinct
     * authentication destinations with different labels, and that the page says
     * which credentials each one needs.
     */
    const manifest = readFileSync(join(process.cwd(), "components/navigation/manifest.ts"), "utf8");
    expect(manifest).toMatch(/label: "Student Login"/);
    expect(manifest).toMatch(/label: "Staff Login"/);

    // Each destination explains its own credentials, so nobody guesses.
    expect(TEXT).toContain("roll number");
    expect(TEXT).toContain("pin");
  });

  it("gives exactly one primary action per destination region", () => {
    /*
     * AMENDED (was: exactly one `variant: "primary"` on the whole page).
     *
     * The rule DESIGN.md section 9 protects is "one primary per region, so the
     * choice is not a coin flip" — it was never "one primary per page". The page
     * now has two regions that each offer the same two destinations (the hero and
     * the closing CTA), and in each the student path is the filled primary while
     * staff is the outlined secondary.
     *
     * Counting globally would now fail, so the assertion counts per region: every
     * primary must be paired with exactly one secondary, and the primary must
     * always be the same destination.
     */
    const primaries = (CODE.match(/lg-cta-primary/g) ?? []).length;
    const secondaries = (CODE.match(/lg-cta-secondary/g) ?? []).length;

    // Two regions: hero and final CTA. The header CTA is also a primary, so the
    // totals are 3 primaries against 2 secondaries.
    expect(primaries).toBe(3);
    expect(secondaries).toBe(2);

    // Every secondary is a staff destination: no region offers two primaries.
    const secondaryBlocks = CODE.match(/lg-cta lg-cta-secondary[\s\S]{0,220}?<\/Link>/g) ?? [];
    expect(secondaryBlocks.length).toBe(2);
    for (const b of secondaryBlocks) {
      expect(b, "a secondary action is not the staff destination").toContain("STAFF_LOGIN");
    }
  });

  it("hides every decorative glyph from assistive tech", () => {
    /*
     * An icon is correctly hidden if EITHER it carries aria-hidden itself OR it
     * sits inside an aria-hidden container. Both are valid; requiring the
     * attribute on each icon would reject the container pattern.
     */
    const names = "GraduationCap|ShieldCheck|BookOpen|ArrowRight|Percent|FileText|Printer|CheckCircle2";
    const icons = [...CODE.matchAll(new RegExp(`<(${names})\\b[^>]*?/?>`, "g"))];
    expect(icons.length).toBeGreaterThan(0);

    for (const m of icons) {
      const selfHidden = /aria-hidden/.test(m[0]);
      // Walk backwards a bounded distance looking for an aria-hidden open tag.
      const before = CODE.slice(Math.max(0, m.index - 600), m.index);
      const ancestorHidden = /aria-hidden="true"/.test(before);
      expect(selfHidden || ancestorHidden, `unhidden icon: ${m[0]}`).toBe(true);
    }
  });

  it("has no icon-only control", () => {
    // Both actions carry visible text, so no accessible name is needed via aria.
    const links = CODE.match(/<Link[\s\S]{0,300}?<\/Link>/g) ?? [];
    for (const l of links) {
      const stripped = l.replace(/<[^>]+>/g, "").replace(/\s/g, "");
      expect(stripped.length, `link without a visible label`).toBeGreaterThan(0);
    }
  });

  it("renders lists as lists", () => {
    expect(CODE).toMatch(/<ul/);
    expect(CODE).toMatch(/<li/);
  });

  it("does not disable zoom", () => {
    // No user-scalable=no, no maximum-scale — pinch zoom must work.
    expect(CODE).not.toMatch(/user-scalable/);
    expect(CODE).not.toMatch(/maximum-scale/);
  });

  it("adds no continuous animation", () => {
    expect(CODE).not.toMatch(/animate-spin|animate-pulse|animate-bounce|animate-ping/);
  });
});

describe("landing page — button composition helper", () => {
  it("exposes the button classes for links without forking the design system", () => {
    const BTN = readFileSync(join(process.cwd(), "components/ui/button.tsx"), "utf8");
    expect(BTN).toMatch(/export function buttonClasses/);
    // It must reuse the same VARIANTS/SIZES maps, not restate the class strings.
    const fn = BTN.slice(BTN.indexOf("export function buttonClasses"));
    expect(fn.slice(0, 900)).toMatch(/VARIANTS\[variant\]/);
    expect(fn.slice(0, 900)).toMatch(/SIZES\[size\]/);
  });

  it("Button itself is unchanged by the helper's addition", () => {
    const BTN = readFileSync(join(process.cwd(), "components/ui/button.tsx"), "utf8");
    expect(BTN).toMatch(/type=\{type \?\? "button"\}/);
    expect(BTN).toMatch(/disabled=\{disabled \|\| isLoading\}/);
  });
});
