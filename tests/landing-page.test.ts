import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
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
const SRC = readFileSync(join(process.cwd(), "app/page.tsx"), "utf8");
/** Comments are prose, not markup, and legitimately name removed classes. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const CLASSES = (CODE.match(/className="[^"]*"|className=\{`[^`]*`\}/g) ?? []).join(" ");

describe("landing page — design system conformance", () => {
  it("uses no hardcoded palette outside the token set", () => {
    const offenders = CLASSES.match(/\b(slate|indigo|emerald|rose|amber|teal|violet|purple|cyan)-\d{2,3}\b/g) ?? [];
    expect(offenders, offenders.join(", ")).toEqual([]);
  });

  it("uses the DESIGN.md tokens", () => {
    for (const token of ["bg-surface-page", "bg-surface-raised", "border-ink-200", "text-ink-900", "bg-brand-600"]) {
      expect(CLASSES, token).toContain(token);
    }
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
    const text = CODE.toLowerCase();
    for (const claim of FORBIDDEN_CLAIMS) {
      expect(text, `unsupported claim: "${claim}"`).not.toContain(claim);
    }
  });

  it("does not invent a statistic", () => {
    // No "1,000+ students", "98% pass rate", "10 years" and so on.
    expect(CODE).not.toMatch(/\d[\d,]*\+?\s*(students|teachers|learners|classes)/i);
    expect(CODE).not.toMatch(/\d{1,3}\s*%\s*(pass|success|accuracy|rate)/i);
  });

  it("states only what the product does", () => {
    expect(CODE).toMatch(/Examinations, practice and progress/);
  });
});

describe("landing page — semantics and accessibility", () => {
  it("has exactly one h1 and a valid heading order", () => {
    expect((CODE.match(/<h1[\s>]/g) ?? []).length).toBe(1);
    // h1 (brand) -> h2 (hero) -> h3 (each portal). No skipped level.
    expect((CODE.match(/<h2[\s>]/g) ?? []).length).toBe(1);
    expect((CODE.match(/<h3[\s>]/g) ?? []).length).toBe(2);
    expect(CODE.indexOf("<h2")).toBeGreaterThan(CODE.indexOf("<h1"));
    expect(CODE.indexOf("<h3")).toBeGreaterThan(CODE.indexOf("<h2"));
  });

  it("uses semantic landmarks", () => {
    expect(CODE).toMatch(/<header[\s>]/);
    expect(CODE).toMatch(/<main[\s>]/);
    expect(CODE).toMatch(/<footer[\s>]/);
  });

  it("labels each portal section by its heading", () => {
    expect(CODE).toMatch(/aria-labelledby="student-portal-heading"/);
    expect(CODE).toMatch(/aria-labelledby="staff-console-heading"/);
    expect(CODE).toMatch(/id="student-portal-heading"/);
    expect(CODE).toMatch(/id="staff-console-heading"/);
  });

  it("uses real anchors for navigation, not buttons", () => {
    // A <button> inside an <a> is invalid: an anchor must not contain
    // interactive content, and it produces two tab stops for one control.
    expect(CODE).not.toMatch(/<button/);
    expect(CODE).not.toMatch(/onClick/);
    expect((CODE.match(/<Link/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it("preserves both authentication destinations", () => {
    expect(CODE).toContain('href="/auth/student-login"');
    expect(CODE).toContain('href="/auth/admin-login"');
  });

  it("clearly distinguishes student from staff access", () => {
    expect(CODE).toMatch(/Student portal/);
    expect(CODE).toMatch(/Admin &amp; faculty console|Admin & faculty console/);
    expect(CODE).toMatch(/Student login/);
    expect(CODE).toMatch(/Staff login/);
  });

  it("gives exactly one primary action", () => {
    // DESIGN.md section 9: one primary per region. Two equal-weight primaries
    // would make the choice a coin flip.
    const primaries = (CODE.match(/variant: "primary"/g) ?? []).length;
    expect(primaries).toBe(1);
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
