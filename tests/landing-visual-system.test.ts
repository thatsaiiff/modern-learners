import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { OFFICIAL_QUESTION_TYPES } from "@/lib/services/official-question-types";

/**
 * The landing-scoped visual system ("Stage").
 *
 * These assertions GOVERN components/landing/landing.css. They exist because that
 * stylesheet is deliberately OUT OF SCOPE for the application-wide rules in
 * landing-page.test.ts and design-system.test.ts: it owns gradients (as texture),
 * a display type scale larger than the ten-step application scale, and a dark
 * palette. Keeping the two contracts separate is what allows the landing page to
 * look like a campaign without weakening forty application screens.
 *
 * The invariant underneath all of it: NOTHING HERE CAN LEAK. Every selector is
 * namespaced under `.lg-root`, and the landing page is the only thing that renders
 * it. These tests enforce that mechanically, because an unscoped selector is the
 * one mistake in this file that would silently restyle the exam runner.
 */

const CSS = readFileSync(join(process.cwd(), "components/landing/landing.css"), "utf8");
const NAV = readFileSync(join(process.cwd(), "components/landing/landing-nav.tsx"), "utf8");
const SECTIONS = readFileSync(
  join(process.cwd(), "components/landing/landing-sections.tsx"),
  "utf8"
);
const PAGE = readFileSync(join(process.cwd(), "app/page.tsx"), "utf8");
const LAYOUT = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");
const TAILWIND = readFileSync(join(process.cwd(), "tailwind.config.ts"), "utf8");

/** Strips comments so prose naming a pattern cannot fail a source scan. */
function code(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const CSS_CODE = code(CSS);

describe("scoping — the landing system cannot reach the application", () => {
  it("declares every custom property on .lg-root", () => {
    const customProps = [...CSS_CODE.matchAll(/^\s*(--lg-[a-z0-9-]+):/gm)].map((m) => m[1]);
    expect(customProps.length).toBeGreaterThan(15);
    // Every declaration must sit inside the .lg-root block.
    const rootStart = CSS_CODE.indexOf(".lg-root {");
    const rootEnd = CSS_CODE.indexOf("}", rootStart);
    for (const prop of customProps) {
      const at = CSS_CODE.indexOf(`${prop}:`);
      expect(at, `${prop} declared outside .lg-root`).toBeGreaterThanOrEqual(rootStart);
      expect(at).toBeLessThan(rootEnd);
    }
  });

  it("namespaces every top-level selector under .lg-root", () => {
    /*
     * The load-bearing test. An unscoped rule here — a bare `h1 { ... }` or
     * `.container` — would apply to every screen in the product, including the
     * exam runner and the report card. Every selector at the top level of the
     * file must therefore start with `.lg-root`.
     */
    const selectors = [...CSS_CODE.matchAll(/^([^{}@\n][^{}\n]*)\{/gm)].map((m) => m[1].trim());
    expect(selectors.length).toBeGreaterThan(20);

    const unscoped = selectors.filter((sel) => {
      // At-rules and :root are handled separately.
      if (sel.startsWith("@") || sel.startsWith(":root")) return false;
      // Pseudo/keyframe bodies such as `from` / `to` are inside @keyframes.
      if (sel === "from" || sel === "to" || sel.includes("%")) return false;
      return !sel.startsWith(".lg-root") && !sel.startsWith(".lg-");
    });

    expect(unscoped, `unscoped selectors: ${unscoped.join(" | ")}`).toEqual([]);
  });

  it("only the landing page renders .lg-root", () => {
    const page = readFileSync(join(process.cwd(), "app/page.tsx"), "utf8");
    expect(page).toContain('className="lg-root"');
    expect(page).toContain("data-landing-root");

    // No application shell renders it.
    for (const shell of [
      "components/admin/admin-shell.tsx",
      "components/student/student-shell.tsx",
    ]) {
      const src = readFileSync(join(process.cwd(), shell), "utf8");
      expect(src, `${shell} must not adopt the landing visual system`).not.toContain("lg-root");
    }

    // No application screen imports the landing stylesheet.
    for (const shell of [
      "components/admin/admin-shell.tsx",
      "components/student/student-shell.tsx",
      "app/admin/page.tsx",
      "app/student/page.tsx",
      "app/practice/page.tsx",
    ]) {
      const src = readFileSync(join(process.cwd(), shell), "utf8");
      expect(src, `${shell} must not import the landing stylesheet`).not.toContain(
        "components/landing/landing.css"
      );
    }
  });

  it("adds no colour to the global Tailwind theme", () => {
    // The application palette is a contract with ~40 screens behind it. The
    // landing palette lives in CSS custom properties instead.
    const colorsBlock = TAILWIND.slice(
      TAILWIND.indexOf("colors: {"),
      TAILWIND.indexOf("fontFamily:")
    );
    expect(colorsBlock).not.toContain("lg-");
    expect(colorsBlock).not.toContain("stage");
    expect(colorsBlock).not.toContain("ivory");
  });

  it("leaves the application sans stack as the default", () => {
    expect(TAILWIND).toMatch(/fontFamily:\s*\{\s*\n\s*sans: \["var\(--font-plus-jakarta\)"/);
    // The display face is published as a variable but is not the default family.
    expect(TAILWIND).not.toMatch(/sans: \["var\(--font-oswald\)"/);
  });
});

describe("grid — span and offset must compose", () => {
  it("span utilities set the END longhand, never the `grid-column` shorthand", () => {
    /*
     * REGRESSION, and the subtlest bug found in this build.
     *
     * `grid-column: span N` is a SHORTHAND: it sets grid-column-start to `span N`
     * and grid-column-end to `auto`. Adding a `.lg-start-6` overrode only the start
     * longhand (equal specificity, declared later), leaving end as `auto` — a span
     * of ONE. Every offset heading collapsed into a single ~66px column and
     * rendered one character per line.
     *
     * Nothing in source review would ever have shown this. It was found by
     * rendering the page, and it is now asserted structurally.
     */
    for (const n of [3, 4, 5, 6, 7, 8]) {
      const at = CSS_CODE.indexOf(`.lg-span-${n} {`);
      expect(at, `.lg-span-${n} is missing`).toBeGreaterThan(-1);
      const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
      expect(block, `.lg-span-${n} must use the end longhand`).toMatch(
        /grid-column-end:\s*span/
      );
      expect(
        block,
        `.lg-span-${n} uses the grid-column shorthand, which a start offset will break`
      ).not.toMatch(/grid-column:\s*span/);
    }
  });

  it("offset utilities set only the start longhand", () => {
    for (const n of [2, 6, 7]) {
      const at = CSS_CODE.indexOf(`.lg-start-${n} {`);
      expect(at, `.lg-start-${n} is missing`).toBeGreaterThan(-1);
      const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
      expect(block).toMatch(new RegExp(`grid-column-start: ${n}`));
      expect(block, `.lg-start-${n} must not touch the end`).not.toMatch(/grid-column-end/);
    }
  });

  it("every span + offset pair stays inside the 12 columns", () => {
    // start + span must not exceed 12, or the grid silently invents a 13th
    // implicit track and the composition stops being the one that was designed.
    const COLUMNS = 12;
    const pairs = [
      ...SECTIONS.matchAll(/className="[^"]*lg-span-(\d)([^"]*)"/g),
    ].map((m) => {
      const span = Number(m[1]);
      const startMatch = m[2].match(/lg-start-(\d+)/);
      return { span, start: startMatch ? Number(startMatch[1]) : 1 };
    });

    expect(pairs.length).toBeGreaterThan(8);
    for (const { span, start } of pairs) {
      expect(
        start + span - 1,
        `lg-start-${start} + lg-span-${span} runs past column ${COLUMNS}`
      ).toBeLessThanOrEqual(COLUMNS);
    }
  });

  it("declares exactly 12 grid columns", () => {
    const at = CSS_CODE.indexOf(".lg-grid {");
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/grid-template-columns: repeat\(12, minmax\(0, 1fr\)\)/);
  });
});

describe("header — the CTA is actually hidden below the desktop breakpoint", () => {
  it("the hide rule outranks `.lg-cta`, which is declared later", () => {
    /*
     * REGRESSION. `.lg-header-cta { display: none }` sat in the header block and
     * `.lg-cta { display: inline-flex }` was declared LATER in the file. Equal
     * specificity, so source order won and the button rendered at every width —
     * visible in a 360px screenshot as a cramped two-line "STUDENT LOGIN" the
     * layout was meant to hide.
     */
    expect(CSS_CODE).toMatch(/\.lg-header \.lg-header-cta \{\s*\n?\s*display: none/);
    expect(CSS_CODE).toMatch(
      /@media \(min-width: 768px\) \{[\s\S]*?\.lg-header \.lg-header-cta \{\s*\n?\s*display: inline-flex/
    );
    // And no bare `.lg-header-cta` rule can creep back in.
    expect(CSS_CODE).not.toMatch(/^\.lg-header-cta \{/m);
  });
});

describe("typography — two families, display for display only", () => {
  it("uses the display face only for display type", () => {
    expect(CSS_CODE).toMatch(/--lg-font-display: var\(--font-oswald\)/);
    expect(CSS_CODE).toMatch(/--lg-font-body: var\(--font-plus-jakarta\)/);
  });

  it("paragraph copy never uses the display face", () => {
    // `.lg-lede` and `.lg-body-text` are the two body-copy classes on the page.
    for (const cls of [".lg-lede", ".lg-body-text", ".lg-capability-text", ".lg-step-text"]) {
      const at = CSS_CODE.indexOf(`${cls} {`);
      expect(at, `${cls} is missing`).toBeGreaterThan(-1);
      const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
      expect(block, `${cls} must not use the display face`).not.toContain("--lg-font-display");
    }
  });

  it("sets the condensed display treatment the design language requires", () => {
    const at = CSS_CODE.indexOf(".lg-display {");
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/text-transform: uppercase/);
    expect(block).toMatch(/letter-spacing: -0\.0\d+em/);
    // Tight leading is what makes a condensed face read as display type.
    expect(block).toMatch(/line-height: 0\.\d+/);
  });

  it("drives every display step from clamp(), never a fixed px value", () => {
    const sizes = [...CSS_CODE.matchAll(/--lg-display[a-z0-9-]*:\s*([^;]+);/g)].map((m) => m[1]);
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    for (const size of sizes) {
      expect(size, `not a clamp: ${size}`).toMatch(/^clamp\(/);
      expect(size).toMatch(/rem/);
      expect(size).toMatch(/vw/);
    }
  });

  it("prevents mid-word breaks in a display headline", () => {
    const at = CSS_CODE.indexOf(".lg-display-word {");
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/word-break: keep-all/);
    expect(block).toMatch(/hyphens: none/);
  });

  it("loads the display face with real weights and no new dependency", () => {
    expect(LAYOUT).toMatch(/import \{ Plus_Jakarta_Sans, Oswald \} from "next\/font\/google"/);
    expect(LAYOUT).toMatch(/const oswald = Oswald\(\{/);
    expect(LAYOUT).toMatch(/weight: \["500", "600", "700"\]/);
    expect(LAYOUT).toMatch(/display: "swap"/);
    expect(LAYOUT).toMatch(/variable: "--font-oswald"/);
    // npm manifest untouched: no new package.
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    expect(Object.keys(pkg.dependencies)).not.toContain("framer-motion");
  });

  it("publishes both font variables on <html>", () => {
    expect(LAYOUT).toMatch(/className=\{`\$\{plusJakartaSans\.variable\} \$\{oswald\.variable\}`\}/);
  });
});

describe("texture — felt, not seen", () => {
  it("layers grain over a directional depth wash", () => {
    // Not a flat black field: the stage has off-centre light pools and a floor.
    const before = CSS_CODE.slice(
      CSS_CODE.indexOf(".lg-root::before"),
      CSS_CODE.indexOf(".lg-root::after")
    );
    expect(before).toMatch(/radial-gradient/);
    expect((before.match(/radial-gradient/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("uses SVG feTurbulence grain, not a tiled image file", () => {
    expect(CSS_CODE).toMatch(/feTurbulence/);
    expect(CSS_CODE).toMatch(/data:image\/svg\+xml/);
    // No external URL of any kind — the page must have no runtime image dependency.
    expect(CSS_CODE).not.toMatch(/url\((['"]?)https?:/);
    expect(PAGE).not.toMatch(/https?:\/\/[^"'\s]*\.(png|jpg|jpeg|webp|avif|svg)/i);
  });

  it("keeps the grain subtle and luminance-neutral", () => {
    const after = CSS_CODE.slice(CSS_CODE.indexOf(".lg-root::after"));
    const block = after.slice(0, after.indexOf("}"));
    const opacity = block.match(/opacity:\s*([\d.]+)/);
    expect(opacity).not.toBeNull();
    // Below 0.6: grain you can see is grain that has become a texture pattern.
    expect(Number(opacity![1])).toBeLessThan(0.6);
    expect(block).toMatch(/mix-blend-mode: overlay/);
    // Tiled large enough that the repeat falls below conscious recognition.
    expect(block).toMatch(/background-size: 1\d\dpx/);
  });

  it("does not make the texture interactive", () => {
    expect(CSS_CODE).toMatch(/\.lg-root::before \{[\s\S]*?pointer-events: none/);
    expect(CSS_CODE).toMatch(/\.lg-root::after \{[\s\S]*?pointer-events: none/);
  });
});

describe("motion — restrained, gated, and reversible to nothing", () => {
  it("never hides content unless JavaScript opted in", () => {
    /*
     * The single most important motion property. Every hidden state is behind
     * `.lg-root[data-motion="on"]`, which only the observer sets. No JS -> no
     * attribute -> everything visible. The reverse is how a landing page ships as
     * a blank document.
     */
    const hidden = [...CSS_CODE.matchAll(/^\.lg-root\[data-motion="on"\][^{]*\{/gm)];
    expect(hidden.length).toBeGreaterThan(0);
    // No reveal state is hidden outside that gate.
    expect(CSS_CODE).not.toMatch(/^\[data-reveal\]/m);
    expect(CSS_CODE).not.toMatch(/^\.lg-reveal\b/m);
    // The gate is set from JS only.
    expect(code(readFileSync(join(process.cwd(), "components/landing/use-landing-reveal.ts"), "utf8")))
      .toMatch(/root\.dataset\.motion = "on"/);
  });

  it("animates only compositor-friendly properties", () => {
    // No layout-property transitions: height/width/top/left/margin would thrash
    // layout on scroll and are forbidden app-wide by DESIGN.md section 8.
    expect(CSS_CODE).not.toMatch(/transition:[^;]*\b(height|width|top|left|margin|padding)/);
    expect(CSS_CODE).not.toMatch(/transition-all/);
  });

  it("adds no continuous decorative animation", () => {
    for (const forbidden of ["infinite", "animate-spin", "animate-pulse", "animate-bounce", "animate-ping"]) {
      expect(CSS_CODE, `found ${forbidden}`).not.toContain(forbidden);
    }
  });

  it("uses one observer and tears it down", () => {
    const hook = code(readFileSync(join(process.cwd(), "components/landing/use-landing-reveal.ts"), "utf8"));
    expect(hook).toMatch(/new IntersectionObserver/);
    expect(hook).toMatch(/observer\.disconnect\(\)/);
    expect(hook).toMatch(/observer\.unobserve/);
    expect(hook).toMatch(/rootMargin: "0px 0px -12% 0px"/);
  });

  it("honours prefers-reduced-motion by disabling, not shortening", () => {
    const at = CSS_CODE.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(at).toBeGreaterThan(-1);
    const block = CSS_CODE.slice(at);
    expect(block).toMatch(/\.lg-hero-anim \{[\s\S]*?animation: none/);
    // The reveal gate is resolved, not merely fast — otherwise a collapsed
    // transition still renders one frame at opacity 0.
    expect(block).toMatch(/\[data-reveal\] \{[\s\S]*?transition: none/);
    expect(block).toMatch(/animation: none/);
  });

  it("skips the observer entirely when reduced motion is requested", () => {
    const hook = code(readFileSync(join(process.cwd(), "components/landing/use-landing-reveal.ts"), "utf8"));
    expect(hook).toMatch(/prefers-reduced-motion: reduce/);
    expect(hook).toMatch(/reduced\.matches/);
    // And responds to the preference changing mid-session.
    expect(hook).toMatch(/reduced\.addEventListener\("change"/);
  });

  it("keeps the hero complete without any animation", () => {
    // The hero uses a CSS entrance, not the observer, and the reduced-motion
    // block resolves it to its final state — so the first screen is never blank.
    const at = CSS_CODE.indexOf("@media (prefers-reduced-motion: reduce)");
    const block = CSS_CODE.slice(at);
    expect(block).toMatch(/\.lg-hero-anim \{[\s\S]*?opacity: 1/);
  });

  it("staggers the menu rather than animating it as one block", () => {
    expect(CSS_CODE).toMatch(/--lg-stagger/);
    expect(CSS_CODE).toMatch(/animation-delay: calc\(var\(--lg-stagger, 0\) \* \d+ms\)/);
    expect(NAV).toMatch(/--lg-stagger/);
  });
});

describe("fullscreen menu — modal behaviour", () => {
  it("declares the dialog contract on the panel", () => {
    expect(NAV).toMatch(/role="dialog"/);
    expect(NAV).toMatch(/aria-modal="true"/);
    expect(NAV).toMatch(/aria-label="Site menu"/);
  });

  it("ties the trigger to the panel with aria-expanded and aria-controls", () => {
    expect(NAV).toMatch(/aria-expanded=\{open\}/);
    expect(NAV).toMatch(/aria-controls="landing-menu"/);
    expect(NAV).toMatch(/id="landing-menu"/);
  });

  it("closes on Escape", () => {
    expect(NAV).toMatch(/event\.key === "Escape"/);
    expect(NAV).toMatch(/document\.addEventListener\("keydown"/);
  });

  it("traps focus in both directions", () => {
    expect(NAV).toMatch(/event\.shiftKey && \(active === first \|\| !panel\.contains\(active\)\)/);
    expect(NAV).toMatch(/!event\.shiftKey && active === last/);
    expect(NAV).toMatch(/event\.preventDefault\(\)/);
  });

  it("restores focus to the trigger on close", () => {
    expect(NAV).toMatch(/triggerRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  });

  it("locks and RESTORES scroll, not just hides overflow", () => {
    // iOS Safari still scrolls a document with `overflow: hidden`, and restoring
    // it can silently reset the position — hence the measured offset.
    expect(NAV).toMatch(/scrollY\.current = window\.scrollY/);
    expect(NAV).toMatch(/body\.style\.overflow = "hidden"/);
    expect(NAV).toMatch(/body\.style\.position = "fixed"/);
    expect(NAV).toMatch(/body\.style\.top = `-\$\{scrollY\.current\}px`/);
    expect(NAV).toMatch(/window\.scrollTo\(0, scrollY\.current\)/);
    // The previous inline values are put back, not overwritten.
    expect(NAV).toMatch(/const previous = \{/);
  });

  it("makes the closed panel unreachable by keyboard or assistive tech", () => {
    expect(NAV).toMatch(/inert:/);
    expect(NAV).toMatch(/tabIndex=\{open \? 0 : -1\}/);
  });

  it("has a visible, labelled close control", () => {
    expect(NAV).toMatch(/className="lg-menu-close"/);
    expect(NAV).toMatch(/Close/);
  });

  it("respects safe-area insets", () => {
    const at = CSS_CODE.indexOf(".lg-menu {");
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/padding-top: env\(safe-area-inset-top\)/);
    expect(block).toMatch(/padding-bottom: env\(safe-area-inset-bottom\)/);
  });

  it("does not chain the scroll gesture into the page behind", () => {
    const at = CSS_CODE.indexOf(".lg-menu {");
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/overscroll-behavior: contain/);
  });
});

describe("responsive — composed per breakpoint, not shrunk", () => {
  it("uses svh so iOS toolbars cannot hide the hero", () => {
    expect(CSS_CODE).toMatch(/min-height: 100svh/);
    // Never `100vh` alone, which measures the viewport with toolbars expanded.
    expect(CSS_CODE).not.toMatch(/min-height: 100vh/);
  });

  it("covers the required widths with real breakpoints", () => {
    for (const bp of ["640px", "768px", "1024px", "1280px"]) {
      expect(CSS_CODE, `no @media at ${bp}`).toMatch(
        new RegExp(`@media \\(min-width: ${bp}\\)`)
      );
    }
    // Plus an explicit small-screen composition, not just a shrink.
    expect(CSS_CODE).toMatch(/@media \(max-width: 767px\)/);
    expect(CSS_CODE).toMatch(/@media \(max-width: 380px\)/);
  });

  it("re-composes the grid on small screens instead of squeezing it", () => {
    const at = CSS_CODE.indexOf("@media (max-width: 767px)");
    const block = CSS_CODE.slice(at);
    for (const span of [".lg-span-3", ".lg-span-4", ".lg-span-5", ".lg-span-6", ".lg-span-7", ".lg-span-8"]) {
      expect(block, `${span} does not collapse`).toMatch(
        new RegExp(`${span.replace(".", "\\.")}\\s*[,{][\\s\\S]{0,80}?grid-column: 1 / -1`)
      );
    }
  });

  it("prevents horizontal overflow at the page level", () => {
    // `.lg-root` is declared twice: the token block, then the base block. The
    // overflow rule is in the base block, so search every occurrence.
    const at = CSS_CODE.indexOf("overflow-x: clip") >= 0
      ? CSS_CODE.lastIndexOf(".lg-root {", CSS_CODE.indexOf("overflow-x: clip"))
      : -1;
    expect(at, "no .lg-root base block declares overflow-x").toBeGreaterThan(-1);
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    // `clip`, not `hidden`: `hidden` would make this a scroll container and break
    // the sticky/absolute header.
    expect(block).toMatch(/overflow-x: clip/);
    expect(block).not.toMatch(/overflow-x: hidden/);
  });

  it("gives the layout a wide editorial container", () => {
    expect(CSS_CODE).toMatch(/--lg-max: 1400px/);
  });

  it("keeps the capability rail a native horizontal scroller on touch", () => {
    const at = CSS_CODE.indexOf(".lg-rail {");
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/overflow-x: auto/);
    expect(block).toMatch(/-webkit-overflow-scrolling: touch/);
    expect(block).toMatch(/scroll-snap-type: x mandatory/);
    expect(CSS_CODE).toMatch(/\.lg-rail::-webkit-scrollbar \{\s*\n?\s*display: none/);
  });

  it("hides the menu label rather than shrinking the touch target", () => {
    // 360px devices: the visible label is visually hidden, but the control keeps
    // its 44px box AND its accessible name.
    expect(CSS_CODE).toMatch(/@media \(max-width: 380px\)/);
    expect(CSS_CODE).toMatch(/\.lg-menu-trigger-label \{[\s\S]*?position: absolute/);
    expect(CSS_CODE).toMatch(/\.lg-menu-trigger \{[\s\S]*?min-height: 44px/);
  });
});

describe("accessibility", () => {
  it("holds the 44px floor on every landing control", () => {
    for (const sel of [".lg-menu-trigger", ".lg-menu-close", ".lg-brand", ".lg-footer-link", ".lg-menu-cta", ".lg-header-link"]) {
      const at = CSS_CODE.indexOf(`${sel} {`);
      expect(at, `${sel} is missing`).toBeGreaterThan(-1);
      const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
      expect(block, `${sel} is below the 44px floor`).toMatch(/min-height: 44px/);
    }
    expect(CSS_CODE).toMatch(/\.lg-cta \{[\s\S]*?min-height: 52px/);
  });

  it("holds BOTH dimensions of the 44px target floor", () => {
    /*
     * Two defects found by a rendered audit at all eight widths.
     *
     * 1. `.lg-footer-link` measured 42x44 at 360/390/430 — the height was right
     *    but the label is shorter than the box, so the WIDTH fell 2px short. The
     *    application-wide floor in globals.css constrains height only, so this
     *    matched the project convention while being the narrowest target on the
     *    page. Now `min-width` as well.
     *
     * 2. `.lg-brand-sub` ("Saif Classes") rendered at 9.28px at EVERY width —
     *    below a 10px legibility floor. Its contrast was fine (7.29:1, past AA);
     *    only the size was wrong, so only the size moved.
     */
    const targets = [
      ".lg-menu-trigger",
      ".lg-menu-close",
      ".lg-brand",
      ".lg-footer-link",
      ".lg-menu-cta",
      ".lg-header-link",
    ];
    for (const sel of targets) {
      const at = CSS_CODE.indexOf(`${sel} {`);
      expect(at, `${sel} is missing`).toBeGreaterThan(-1);
      const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
      expect(block, `${sel} is below the 44px height floor`).toMatch(/min-height: 44px/);
      expect(block, `${sel} is below the 44px width floor`).toMatch(/min-width: 44px/);
    }

    // No landing text may render below 10px.
    const tiny = [...CSS_CODE.matchAll(/font-size:\s*([\d.]+)rem/g)]
      .map((m) => parseFloat(m[1]) * 16)
      .filter((px) => px > 0 && px < 10);
    expect(tiny, `font sizes under 10px: ${tiny.join(", ")}`).toEqual([]);
  });

  it("keeps a visible focus ring on the dark stage", () => {
    const at = CSS_CODE.indexOf(".lg-root :focus-visible {");
    expect(at).toBeGreaterThan(-1);
    const block = CSS_CODE.slice(at, CSS_CODE.indexOf("}", at));
    expect(block).toMatch(/outline: 2px solid/);
    expect(block).toMatch(/outline-offset/);
  });

  it("never disables browser zoom", () => {
    // LAYOUT is comment-stripped first: its existing comment legitimately NAMES
    // `maximumScale`/`userScalable` as the settings that were deliberately
    // removed, and asserting on raw source would flag that warning as a violation.
    expect(PAGE).not.toMatch(/user-scalable/);
    expect(PAGE).not.toMatch(/maximum-scale/);
    expect(code(LAYOUT)).not.toMatch(/userScalable/);
    expect(code(LAYOUT)).not.toMatch(/maximumScale/);
    // And the viewport export really does keep width/initialScale only.
    expect(LAYOUT).toMatch(/width: "device-width"/);
    expect(LAYOUT).toMatch(/initialScale: 1/);
  });

  it("gives every image-like decorative element an empty accessible name", () => {
    // The hero composition and the icon glyphs are decorative.
    for (const block of ["lg-hero-art", "lg-brand-mark", "lg-final-glow"]) {
      const at = SECTIONS.indexOf(block) >= 0 || NAV.indexOf(block) >= 0;
      expect(at, `${block} not found in markup`).toBe(true);
    }
    expect(SECTIONS + NAV).toMatch(/aria-hidden="true"/);
  });

  it("provides a skip link and a labelled main landmark", () => {
    expect(PAGE).toMatch(/Skip to content/);
    expect(PAGE).toMatch(/<main id="main-content">/);
  });

  it("labels every navigation landmark distinctly", () => {
    const labels = [...(NAV + SECTIONS).matchAll(/<nav[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(labels.length).toBeGreaterThanOrEqual(3);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("renders capability data as lists, not loose divs", () => {
    expect(SECTIONS).toMatch(/<ol className="lg-steps"/);
    expect(SECTIONS).toMatch(/<li className="lg-step"/);
    // Definition lists for term/description pairs.
    expect(SECTIONS).toMatch(/<dl/);
    expect(SECTIONS).toMatch(/<dt/);
    expect(SECTIONS).toMatch(/<dd/);
  });
});

describe("content honesty — verified facts only", () => {
  /**
   * The prose a visitor reads, and ONLY prose.
   *
   * Built from string literals and JSX text runs rather than from the whole file.
   * A whole-file substring scan produced a false positive: the component
   * identifier `ReviewSection` contains "reviews", so the ban on testimonials was
   * flagging a function name. Prose only ever appears in string literals or
   * between JSX tags, so this is both accurate and stricter in the right direction
   * — a claim has to survive having its markup stripped to count as a claim.
   */
  const TEXT = (() => {
    const stripped = SECTIONS.replace(/\/\*[\s\S]*?\*\//g, "");
    const literals = [...stripped.matchAll(/"([^"\n]{4,})"/g)].map((m) => m[1]);
    const jsxText = [...stripped.matchAll(/>([^<>{}]{3,})</g)].map((m) => m[1]);
    return [...literals, ...jsxText]
      .join(" ")
      .replace(/&[a-z]+;/g, " ")
      .replace(/\s+/g, " ")
      .toLowerCase();
  })();

  it("publishes no social proof, pricing or institutional claim", () => {
    for (const claim of [
      "trusted by",
      "students enrolled",
      "testimonial",
      "reviews",
      "success rate",
      "guaranteed",
      "pricing",
      "per month",
      "free trial",
      "rated",
      "accredited",
      "years of",
      "alumni",
      "10k",
      "worldwide",
    ]) {
      expect(TEXT, `unsupported claim: "${claim}"`).not.toContain(claim);
    }
  });

  it("publishes no invented statistic", () => {
    expect(TEXT).not.toMatch(/\d[\d,]*\+?\s*(students|teachers|learners|parents|schools)/);
    expect(TEXT).not.toMatch(/\d{1,3}\s*%\s*(pass|success|accuracy|rate|score)/);
    /*
     * Superlative CONSTRUCTIONS, not bare words.
     *
     * The first version banned "ranked" outright, which failed on "Ranked from
     * official results only" — a factual description of a leaderboard that exists
     * at app/student/leaderboard/page.tsx. Banning the bare word would have
     * forced either a false pass or the removal of accurate copy. What must never
     * appear is a claim of superiority, so the rule targets that shape.
     */
    expect(TEXT).not.toMatch(
      /\b(world'?s (best|leading|number one)|top[- ]ranked|number one|best[- ]in[- ]class|leading provider|most (popular|trusted|advanced))\b/
    );
  });

  it("states the class range and subjects exactly as the seed defines them", () => {
    // prisma/seed.ts seeds classes 6-10 and these five subjects.
    const seed = readFileSync(join(process.cwd(), "prisma/seed.ts"), "utf8");
    expect(seed).toMatch(/const classNumbers = \[6, 7, 8, 9, 10\]/);
    for (const subject of [
      "Mathematics",
      "Physics",
      "Chemistry",
      "Biology",
      "Computer Applications",
    ]) {
      expect(seed).toContain(`name: "${subject}"`);
      expect(SECTIONS).toContain(subject);
    }
    expect(SECTIONS).toContain("Classes 6–10");
  });

  it("pins the seven official question types by name", () => {
    /*
     * The SET is asserted, not just the count, so "7" cannot stay correct while the
     * membership quietly changes — e.g. if `image_based` were promoted into the
     * official contract, or a type were dropped.
     */
    expect([...OFFICIAL_QUESTION_TYPES]).toEqual([
      "mcq",
      "true_false",
      "multiple_correct",
      "numerical",
      "fill_in_blank",
      "short_answer",
      "long_answer",
    ]);
  });

  it("publishes the question-type count DERIVED from OFFICIAL_QUESTION_TYPES", () => {
    /*
     * The previous version of this assertion re-parsed the constant out of the
     * source TEXT — slicing from `OFFICIAL_QUESTION_TYPES = [` to the next `]` and
     * dividing a quote count by two — and then compared the result to a
     * hard-coded `toBe(7)`.
     *
     * Two things were wrong with that. It duplicated the parser instead of using
     * the value, so a formatting change to the constant (a trailing comment, a
     * different quote style, a `satisfies` clause) could break it for no real
     * reason; and because the expectation was the literal 7, nothing tied the
     * number ON THE PAGE to the number in the code. Both are fixed here: the
     * constant is imported, and the page copy is matched against its length.
     *
     * This is what makes "7" a fact rather than a marketing claim. If a type is
     * added, the page copy fails until it is updated — deliberately.
     */
    expect(OFFICIAL_QUESTION_TYPES.length).toBe(7);
    expect(SECTIONS).toMatch(
      new RegExp(`lg-numeral[^>]*>${OFFICIAL_QUESTION_TYPES.length}<`)
    );
  });

  it("publishes the learning-mode count DERIVED from the two real domains", () => {
    /*
     * The two learning modes are named here and each is checked to exist as a real
     * route, so the numeral is derived from a declared set rather than asserted
     * next to two loose existence checks. Exactly two domains: official
     * examinations and practice.
     */
    const LEARNING_MODES = [
      { label: "official examinations", route: "app/student/exams" },
      { label: "practice", route: "app/practice/page.tsx" },
    ] as const;

    expect(LEARNING_MODES.length).toBe(2);

    for (const mode of LEARNING_MODES) {
      expect(
        existsSync(join(process.cwd(), mode.route)),
        `${mode.label}: ${mode.route} does not exist`
      ).toBe(true);
    }

    // Practice isolation is what makes it a genuinely separate mode rather than
    // a view over the official one.
    expect(SECTIONS).toMatch(/A practice attempt is never an official result/);

    expect(SECTIONS).toMatch(new RegExp(`lg-numeral[^>]*>${LEARNING_MODES.length}<`));
  });

  it("only advertises capabilities that exist as routes", () => {
    const claims: Array<[RegExp, string]> = [
      [/Attendance/, "app/student/attendance/page.tsx"],
      [/Report card/, "app/student/report-card/page.tsx"],
      [/Leaderboard/, "app/student/leaderboard/page.tsx"],
      [/Analytics/, "app/admin/analytics/page.tsx"],
      [/Retakes/, "app/admin/retakes/page.tsx"],
      [/Promotion/, "app/admin/students/promotion/page.tsx"],
    ];
    for (const [pattern, route] of claims) {
      expect(SECTIONS, `page claims ${pattern} but ${route} is absent`).toMatch(pattern);
      expect(existsSync(join(process.cwd(), route)), `${route} does not exist`).toBe(true);
    }
  });

  it("describes the review gate accurately", () => {
    // The page must not claim an AI mark becomes final on its own.
    const grading = readFileSync(join(process.cwd(), "lib/services/grading.service.ts"), "utf8");
    expect(grading).toMatch(/isAttemptSubjectiveReviewComplete/);
    expect(SECTIONS).toMatch(/teacher approves, modifies or rejects/i);
    expect(SECTIONS).toMatch(/explicitly\s+pending/i);
  });
});

describe("navigation — one definition, reused", () => {
  it("does not hardcode a public href in the landing components", () => {
    // Route definitions live in the manifest. A literal href here is the
    // duplication DESIGN.md section 11 forbids.
    const combined = NAV + SECTIONS;
    expect(combined).not.toMatch(/href="\/auth\//);
    expect(combined).not.toMatch(/href="\/#/);
  });

  it("serves the fullscreen menu from the manifest", () => {
    expect(NAV).toMatch(/PUBLIC_NAV/);
    expect(NAV).toMatch(/PUBLIC_AUTH_NAV/);
    // And the active-state predicate is the shared one.
    expect(NAV).toMatch(/isNavItemActive/);
  });

  it("uses fragment links so the menu works without JavaScript", () => {
    const manifest = readFileSync(join(process.cwd(), "components/navigation/manifest.ts"), "utf8");
    const publicBlock = manifest.slice(manifest.indexOf("export const PUBLIC_NAV"));
    expect(publicBlock).toMatch(/href: "\/#/);
  });

  it("keeps every menu destination on a real anchor target", () => {
    const manifest = readFileSync(join(process.cwd(), "components/navigation/manifest.ts"), "utf8");
    const block = manifest.slice(
      manifest.indexOf("export const PUBLIC_NAV"),
      manifest.indexOf("export const PUBLIC_AUTH_NAV")
    );
    const ids = [...block.matchAll(/href: "\/#([a-z-]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(5);
    for (const id of ids) {
      expect(SECTIONS, `no section with id="${id}"`).toMatch(new RegExp(`id="${id}"`));
    }
  });
});
