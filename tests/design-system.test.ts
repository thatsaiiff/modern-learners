import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import tailwindConfig from "@/tailwind.config";

/**
 * DESIGN.md is the authoritative design contract, and DESIGN.md section 17
 * ("Known UI debt") lists the specific violations it was written to have fixed.
 * Every rule below corresponds to a listed item, so this file fails the moment one
 * of them returns.
 */

const REPO_ROOT = process.cwd();

const extended = (tailwindConfig.theme ?? {}).extend ?? {};

/** Recursively collect every source file under a directory. */
function sourceFiles(dir: string, extensions = [".ts", ".tsx"]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      out.push(...sourceFiles(full, extensions));
    } else if (extensions.some((ext) => entry.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

const APP_AND_COMPONENT_SOURCES = [
  ...sourceFiles(join(REPO_ROOT, "app")),
  ...sourceFiles(join(REPO_ROOT, "components")),
];

/**
 * Strips comments before a source scan.
 *
 * Necessary, not fussy: several fixes document in a comment the very class they
 * removed ("`xs:` is not a Tailwind breakpoint — it emitted no CSS"). Without
 * this, the explanation of a fix fails the check the fix satisfies.
 */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
}

const readGlobals = () => readFileSync(join(REPO_ROOT, "app/globals.css"), "utf8");
const readLayout = () => code(readFileSync(join(REPO_ROOT, "app/layout.tsx"), "utf8"));

describe("design tokens — colours", () => {
  /**
   * Reproduced from DESIGN.md's frontmatter, which section 16 declares
   * authoritative. Duplicated here deliberately: a test that imported the values
   * from the same place as the implementation would assert nothing.
   */
  const CONTRACT = {
    brand: {
      50: "#eef2ff",
      100: "#e0e7ff",
      200: "#c7d2fe",
      500: "#6366f1",
      600: "#4f46e5",
      700: "#4338ca",
      950: "#1e1b4b",
    },
    ink: {
      50: "#f8fafc",
      100: "#f1f5f9",
      200: "#e2e8f0",
      300: "#cbd5e1",
      400: "#94a3b8",
      500: "#64748b",
      700: "#334155",
      900: "#0f172a",
    },
    surface: {
      page: "#f8fafc",
      raised: "#ffffff",
      sunken: "#f1f5f9",
      inverse: "#0f172a",
    },
    success: { bg: "#ecfdf5", fg: "#065f46", border: "#a7f3d0" },
    warning: { bg: "#fffbeb", fg: "#92400e", border: "#fde68a" },
    danger: { bg: "#fff1f2", fg: "#9f1239", border: "#fecdd3" },
    info: { bg: "#eef2ff", fg: "#3730a3", border: "#c7d2fe" },
  } as const;

  const colors = (extended.colors ?? {}) as Record<string, Record<string, string>>;

  it("keeps the brand token names the contract specifies", () => {
    // DESIGN.md explicitly forbids renaming these to `primary-*`.
    expect(Object.keys(colors.brand).map(Number)).toEqual(
      Object.keys(CONTRACT.brand).map(Number)
    );
  });

  it.each(Object.entries(CONTRACT))("%s matches the contract exactly", (family, expected) => {
    expect(colors[family]).toEqual(expected as Record<string, string>);
  });

  it("introduces no colour the contract does not list", () => {
    const allowed = new Set(Object.keys(CONTRACT));
    expect(Object.keys(colors).filter((f) => !allowed.has(f))).toEqual([]);
  });
});

describe("design tokens — type scale, radius, elevation, motion, spacing", () => {
  it("defines all ten type steps with their contract sizes", () => {
    const sizes = extended.fontSize as Record<string, unknown>;
    const expected: Record<string, string> = {
      label: "12px",
      "body-sm": "13px",
      body: "14px",
      "body-md": "16px",
      "title-sm": "18px",
      title: "20px",
      "title-lg": "24px",
      display: "30px",
      "display-lg": "36px",
      "display-xl": "48px",
    };

    for (const [step, px] of Object.entries(expected)) {
      const value = sizes[step];
      const first = Array.isArray(value) ? value[0] : undefined;
      expect(first, `fontSize.${step} is missing or not a tuple`).toBe(px);
    }
  });

  it("defines the four named radii", () => {
    const radius = extended.borderRadius as Record<string, string>;
    expect(radius.base).toBe("8px");
    expect(radius.control).toBe("12px");
    expect(radius.panel).toBe("16px");
    expect(radius.pill).toBe("9999px");
  });

  it("defines the four named elevations, including a flat level", () => {
    const shadows = extended.boxShadow as Record<string, string>;
    expect(shadows.flat).toBe("none");
    for (const level of ["raised", "lifted", "overlay"]) {
      expect(shadows[level], `boxShadow.${level} missing`).toBeTruthy();
    }
  });

  it("adds only the two spacing steps DESIGN.md section 7 sanctions", () => {
    const spacing = extended.spacing as Record<string, string>;
    expect(spacing["13"]).toBe("3.25rem");
    expect(spacing["15"]).toBe("3.75rem");
    expect(Object.keys(spacing).sort()).toEqual(["13", "15"]);
  });

  it("uses the contract's motion durations and easing", () => {
    const durations = extended.transitionDuration as Record<string, string>;
    expect(durations.fast).toBe("120ms");
    expect(durations.base).toBe("180ms");

    const easing = extended.transitionTimingFunction as Record<string, string>;
    expect(easing.base).toBe("cubic-bezier(0.16, 1, 0.3, 1)");
  });

  it("animates only opacity, transform and colour", () => {
    // DESIGN.md section 8: "Properties that trigger layout or paint are not
    // animated." A width/height/top keyframe is a layout thrash on the low-end
    // devices this product targets.
    const keyframes = extended.keyframes as Record<string, Record<string, Record<string, string>>>;
    const ALLOWED = new Set(["opacity", "transform", "background-color", "border-color"]);

    for (const [name, steps] of Object.entries(keyframes)) {
      for (const props of Object.values(steps)) {
        for (const property of Object.keys(props)) {
          expect(ALLOWED.has(property), `keyframe ${name} animates ${property}`).toBe(true);
        }
      }
    }
  });

  it("exposes a numeric font family for figures", () => {
    const families = extended.fontFamily as Record<string, string[]>;
    expect(families.numeric).toBeDefined();
    expect(families.numeric.join(" ")).toContain("mono");
  });

  it("requires no plugin that the contract already covers", () => {
    // DESIGN.md section 14: do not add a dependency to achieve a styling outcome
    // the contract already covers. `tailwindcss-animate` was the tempting way to
    // keep `animate-in`/`fade-in`/`zoom-in-95`; the real animations are defined
    // in the config instead.
    expect(tailwindConfig.plugins ?? []).toEqual([]);
  });
});

describe("accessibility — DESIGN.md section 10", () => {
  it("loads the intended webfont through next/font", () => {
    const layout = readLayout();
    expect(layout).toContain("next/font/google");
    expect(layout).toContain("Plus_Jakarta_Sans");
    // It must publish a variable the token and the body rule both read, so the
    // face cannot drift between the config and the page.
    expect(layout).toContain("--font-plus-jakarta");
    expect(readGlobals()).toContain("--font-plus-jakarta");
  });

  it("does not disable user zoom", () => {
    // Was `maximumScale: 1, userScalable: false` on the ROOT viewport, which
    // switched off pinch-zoom for every route — including the exam runner, where
    // a student may need to magnify a question.
    const layout = readLayout();
    expect(layout).not.toContain("maximumScale");
    expect(layout).not.toContain("userScalable");
    expect(layout).not.toContain("user-scalable");
  });

  it("always shows keyboard focus, via :focus-visible", () => {
    expect(readGlobals()).toContain(":focus-visible");
    expect(readGlobals()).toContain("outline:");
  });

  it("enforces a 44px minimum interactive target at EVERY breakpoint", () => {
    const globals = readGlobals();
    expect(globals).toContain("min-height: 44px");
    // The old rule was wrapped in `@media (max-width: 640px)`, so a desktop
    // sidebar link rendered at ~34px.
    expect(globals).not.toMatch(/@media\s*\(max-width:\s*640px\)[^}]*min-height:\s*44px/);
  });

  it("honours prefers-reduced-motion", () => {
    const globals = readGlobals();
    expect(globals).toContain("prefers-reduced-motion: reduce");
    // Durations must collapse, not merely animation-name.
    expect(globals).toMatch(/transition-duration:\s*1ms\s*!important/);
    expect(globals).toMatch(/animation-duration:\s*1ms\s*!important/);
  });
});

describe("UI debt — DESIGN.md section 17", () => {
  /**
   * Every class here was present in source but emitted NO CSS under Tailwind
   * v3, so the intended shadow, animation, blur or control height was silently
   * missing. Two of them had visible consequences: `h-15` collapsed the mobile
   * admin header to auto height, and `h-4.5 w-4.5` rendered the practice
   * option's radio indicator at 0x0.
   */
  const DEAD_CLASSES = [
    "shadow-xs",
    "animate-in",
    "fade-in-0",
    "zoom-in-95",
    "slide-in-from-left",
    "backdrop-blur-xs",
    "h-13", // now a real spacing step, so this is allowed again
    "h-15", // likewise
    "h-4.5",
    "w-4.5",
  ];

  it.each(DEAD_CLASSES.filter((c) => c !== "h-13" && c !== "h-15"))(
    "no source uses the dead class %s",
    (cls) => {
      const offenders = APP_AND_COMPONENT_SOURCES.filter((file) => {
        const src = code(readFileSync(file, "utf8"));
        return new RegExp(`(?<![\\w-])${cls.replace(/\./g, "\\.")}(?![\\w-])`).test(src);
      });
      expect(
        offenders.map((f) => relative(REPO_ROOT, f)),
        `${cls} emits no CSS under Tailwind v3`
      ).toEqual([]);
    }
  );

  it("never writes an `xs:` breakpoint", () => {
    // DESIGN.md section 7: there is no xs breakpoint; such a class is inert.
    const offenders = APP_AND_COMPONENT_SOURCES.filter((file) =>
      /(?<![\w-])xs:/.test(code(readFileSync(file, "utf8")))
    );
    expect(offenders.map((f) => relative(REPO_ROOT, f))).toEqual([]);
  });

  it("never uses alert() as a feedback channel", () => {
    // DESIGN.md section 9.1: "a screen that fails silently is a defect" and
    // section 14 forbids alert() for reporting an error or a success. A blocking
    // browser dialog was being raised in the middle of a timed exam.
    const offenders = APP_AND_COMPONENT_SOURCES.filter((file) => {
      return /(^|[^.\w])alert\s*\(/.test(code(readFileSync(file, "utf8")));
    });
    expect(offenders.map((f) => relative(REPO_ROOT, f))).toEqual([]);
  });

  it("still ships the contract it implements", () => {
    // DESIGN.md is untracked in git today and is user-approved work; it must not
    // be deleted by a cleanup, and the token values above are transcribed from it.
    const designDoc = readFileSync(join(REPO_ROOT, "DESIGN.md"), "utf8");
    expect(designDoc).toContain("Calibrated Academic");
    for (const token of ["brand-50", "brand-950", "ink-900", "surface-page", "success-bg"]) {
      expect(designDoc, `DESIGN.md no longer mentions ${token}`).toContain(token);
    }
  });
});

describe("state primitives — DESIGN.md section 9.1", () => {
  const REQUIRED = [
    "components/ui/loading-state.tsx",
    "components/ui/empty-state.tsx",
    "components/ui/error-state.tsx",
    "components/ui/toast.tsx",
  ];

  it.each(REQUIRED)("%s exists", (file) => {
    expect(existsSync(join(REPO_ROOT, file))).toBe(true);
  });

  it("LoadingState requires a label, so it can never be a bare spinner", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/loading-state.tsx"), "utf8");
    expect(src).toMatch(/label:\s*string/);
    expect(src).not.toMatch(/label\?:\s*string/);
  });

  it("LoadingState announces itself politely to assistive tech", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/loading-state.tsx"), "utf8");
    expect(src).toContain('role="status"');
    expect(src).toContain('aria-live="polite"');
  });

  it("ErrorState announces itself assertively", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/error-state.tsx"), "utf8");
    expect(src).toContain('role="alert"');
    expect(src).toContain('aria-live="assertive"');
  });

  it("EmptyState takes a title and an action", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/empty-state.tsx"), "utf8");
    expect(src).toMatch(/title:\s*string/);
    expect(src).toMatch(/action\?:\s*React\.ReactNode/);
  });

  it("Toast mounts its live regions eagerly, or they will never be announced", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/toast.tsx"), "utf8");
    // A live region inserted into the DOM together with its content is frequently
    // not announced at all, so the regions are always mounted.
    expect(src).toContain('aria-live="polite"');
    expect(src).toContain('aria-live="assertive"');
    expect(src).toMatch(/useToast\(\)[\s\S]*?throw new Error/);
  });

  it("Toast is provided at the root, so any screen can raise one", () => {
    expect(readLayout()).toContain("ToastProvider");
  });
});

describe("component primitives — DESIGN.md section 9", () => {
  const CONTRACT_VARIANTS: Record<string, string[]> = {
    "components/ui/button.tsx": ["primary", "secondary", "outline", "ghost", "danger", "link"],
    "components/ui/badge.tsx": ["default", "success", "warning", "danger", "info", "outline"],
    "components/ui/card.tsx": ["raised", "flat", "interactive"],
  };

  it.each(Object.entries(CONTRACT_VARIANTS))("%s declares exactly the contract variants", (file, variants) => {
    const src = readFileSync(join(REPO_ROOT, file), "utf8");
    const declared = src.match(/export type \w+Variant\s*=\s*([^;]+);/)?.[1] ?? "";
    const actual = [...declared.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
    expect(actual).toEqual([...variants].sort());
  });

  it("Button declares the four contract sizes", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/button.tsx"), "utf8");
    const declared = src.match(/export type ButtonSize\s*=\s*([^;]+);/)?.[1] ?? "";
    const actual = [...declared.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
    expect(actual).toEqual(["icon", "lg", "md", "sm"]);
  });

  it("Modal traps focus, returns it, and marks the background inert", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/modal.tsx"), "utf8");
    expect(src).toContain('aria-modal="true"');
    expect(src).toMatch(/event\.key\s*!==\s*"Tab"/);
    expect(src).toMatch(/triggerRef\.current\?\.focus/);
  });

  it("every status variant pairs a bg with its own fg", () => {
    // DESIGN.md section 3: text on a status background always uses that family's
    // -fg, so contrast is guaranteed by construction.
    for (const file of [
      "components/ui/badge.tsx",
      "components/ui/toast.tsx",
      "components/ui/error-state.tsx",
    ]) {
      const src = readFileSync(join(REPO_ROOT, file), "utf8");
      for (const family of ["success", "warning", "danger", "info"]) {
        if (!src.includes(`bg-${family}-bg`)) continue;
        expect(src, `${file}: ${family} has no matching fg`).toContain(`text-${family}-fg`);
      }
    }
  });

  it("Table exposes an accessible caption and a keyboard-reachable scroll region", () => {
    const src = readFileSync(join(REPO_ROOT, "components/ui/table.tsx"), "utf8");
    expect(src).toContain("<caption");
    expect(src).toContain("aria-label={caption}");
    expect(src).toMatch(/tabIndex=\{0\}/);
  });

  it("Inputs bind their label and announce errors", () => {
    for (const file of ["components/ui/input.tsx", "components/ui/select.tsx", "components/ui/textarea.tsx"]) {
      const src = readFileSync(join(REPO_ROOT, file), "utf8");
      expect(src, `${file} has no label binding`).toContain("htmlFor");
      expect(src, `${file} does not mark invalid state`).toContain("aria-invalid");
      expect(src, `${file} does not wire the message`).toContain("aria-describedby");
      expect(src, `${file} does not announce errors`).toContain('role="alert"');
    }
  });

  it("omits the native size attribute so the contract's size step is not shadowed", () => {
    // <input size> is a character count and <select size> a row count; both
    // collide by name with the design-system size step.
    for (const file of ["components/ui/input.tsx", "components/ui/select.tsx", "components/ui/textarea.tsx"]) {
      const src = readFileSync(join(REPO_ROOT, file), "utf8");
      expect(src, `${file} extends the native size attribute`).toContain('Omit<');
    }
  });
});