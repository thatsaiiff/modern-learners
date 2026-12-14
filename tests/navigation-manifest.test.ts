import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  STUDENT_NAV,
  ADMIN_NAV,
  isNavItemActive,
  isNavActive,
  resolveActiveNavKey,
  navForSurface,
  findManifestConflicts,
  type NavItem,
} from "@/components/navigation/manifest";

/**
 * DESIGN.md section 11 — navigation.
 *
 * "Navigation is defined once and rendered, never defined twice."
 *
 * These tests exist because the previous implementation had four concrete,
 * observable violations of exactly that rule, and each one is reproduced here as
 * a failing case if it ever comes back:
 *
 *  - `/admin/exams` and `/admin/exams/import` are both in the admin manifest and
 *    are siblings, so the old bare `startsWith` matcher highlighted BOTH on the
 *    import page;
 *  - `/admin/retakes` was a live route with no manifest entry, so it rendered
 *    with nothing active at all;
 *  - the student's desktop and mobile lists shared four destinations under two
 *    conflicting label pairs, and `/student/report-card` existed on desktop only,
 *    so a phone user had no navigation path to it;
 *  - `/student/exams` was briefly added to the manifest and had no page file —
 *    a dead link the manifest must never be able to contain.
 */

const REPO_ROOT = process.cwd();

/** Every file that participates in the navigation contract. */
const SHELL_FILES = [
  "components/student/student-shell.tsx",
  "components/admin/admin-shell.tsx",
  "components/navigation/manifest.ts",
];

describe("navigation — active-route predicate", () => {
  it("matches an exact path", () => {
    expect(isNavItemActive("/admin", "/admin")).toBe(true);
    expect(isNavItemActive("/practice", "/practice")).toBe(true);
  });

  it("matches a genuinely nested descendant", () => {
    expect(isNavItemActive("/admin/exams/abc123", "/admin/exams")).toBe(true);
    expect(isNavItemActive("/practice/result/xyz", "/practice")).toBe(true);
    expect(isNavItemActive("/student/results/9", "/student/results")).toBe(true);
  });

  it("does NOT match a sibling that merely shares a textual prefix", () => {
    // The exact failure that lit up two admin nav items at once.
    expect(isNavItemActive("/admin/exams/import", "/admin/students")).toBe(false);
    expect(isNavItemActive("/practices", "/practice")).toBe(false);
    expect(isNavItemActive("/studentresults", "/student/results")).toBe(false);
    expect(isNavItemActive("/admin/exams", "/admin/exams/import")).toBe(false);
  });

  it("does not match an ancestor from a descendant", () => {
    // /admin is an ancestor of /admin/exams, not the other way round.
    expect(isNavItemActive("/admin/exams/import", "/admin")).toBe(true);
    expect(isNavItemActive("/admin", "/admin/exams")).toBe(false);
  });

  it("is safe with null, undefined, and trailing slashes", () => {
    expect(isNavItemActive(null, "/admin")).toBe(false);
    expect(isNavItemActive(undefined, "/admin")).toBe(false);
    expect(isNavItemActive("", "/admin")).toBe(false);
    expect(isNavItemActive("/admin/", "/admin")).toBe(true);
    expect(isNavItemActive("/admin/exams/", "/admin/exams")).toBe(true);
  });

  it("marks exactly ONE admin item active on every admin route", () => {
    // Sweeps the whole manifest, including the import page that previously
    // double-highlighted.
    // For an `exact` root, a synthetic nested path legitimately matches nothing,
    // so only prefix-matching items get a nested probe.
    const paths = ADMIN_NAV.flatMap((item) =>
      item.match === "exact" ? [item.href] : [item.href, `${item.href}/some/nested/route`]
    );

    for (const path of paths) {
      const key = resolveActiveNavKey(path, ADMIN_NAV);
      expect(key, `path "${path}" activated nothing`).not.toBeNull();
      const active = ADMIN_NAV.filter((item) => item.key === key);
      expect(active, `path "${path}" resolved oddly`).toHaveLength(1);
    }
  });

  it("marks exactly ONE student item active on every student route", () => {
    const paths = STUDENT_NAV.flatMap((item) =>
      item.match === "exact" ? [item.href] : [item.href, `${item.href}/detail`]
    );

    for (const path of paths) {
      const key = resolveActiveNavKey(path, STUDENT_NAV);
      expect(key, `path "${path}" activated nothing`).not.toBeNull();
      const active = STUDENT_NAV.filter((item) => item.key === key);
      expect(active, `path "${path}" resolved oddly`).toHaveLength(1);
    }
  });

  it("keeps a section root lit only on its OWN path", () => {
    // Regression: with prefix matching, `/admin` matched `/admin/students`, so
    // "Dashboard" stayed highlighted on every admin subpage and every subpage
    // ALSO highlighted — two active items at once, the same defect the segment
    // matcher fixes for siblings.
    const dashboard = ADMIN_NAV.find((i) => i.href === "/admin")!;
    expect(dashboard.match).toBe("exact");
    expect(isNavActive("/admin", dashboard)).toBe(true);
    for (const path of ["/admin/students", "/admin/exams/import", "/admin/results"]) {
      expect(isNavActive(path, dashboard), `${path} lit Dashboard`).toBe(false);
    }

    const home = STUDENT_NAV.find((i) => i.href === "/student")!;
    expect(home.match).toBe("exact");
    expect(isNavActive("/student", home)).toBe(true);
    for (const path of ["/student/results", "/student/attendance", "/student/report-card"]) {
      expect(isNavActive(path, home), `${path} lit Home`).toBe(false);
    }
  });

  it("still nests a non-root destination beneath its ancestor", () => {
    const exams = ADMIN_NAV.find((i) => i.href === "/admin/exams")!;
    expect(exams.match).toBeUndefined();
    expect(isNavActive("/admin/exams/abc/assign", exams)).toBe(true);
    expect(isNavActive("/admin/exams/import", exams)).toBe(true);
  });

  it("does not activate a student item from an admin path or vice versa", () => {
    for (const path of ["/admin", "/admin/students", "/admin/exams/import"]) {
      expect(STUDENT_NAV.some((item) => isNavActive(path, item))).toBe(false);
    }
    for (const path of ["/student", "/practice", "/practice/result/1"]) {
      expect(ADMIN_NAV.some((item) => isNavActive(path, item))).toBe(false);
    }
  });
});

describe("navigation — manifest structure", () => {
  const manifests: Array<[string, NavItem[]]> = [
    ["STUDENT_NAV", STUDENT_NAV],
    ["ADMIN_NAV", ADMIN_NAV],
  ];

  it.each(manifests)("%s has no duplicate destination, key, or label", (_name, manifest) => {
    expect(findManifestConflicts(manifest)).toEqual([]);

    const labels = manifest.map((i) => i.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it.each(manifests)("%s declares a surface for every item", (_name, manifest) => {
    for (const item of manifest) {
      expect(
        item.surfaces && item.surfaces.length > 0,
        `${item.key} declares no surface`
      ).toBe(true);
    }
  });

  it("makes every student destination reachable on BOTH breakpoints", () => {
    // DESIGN.md section 11: "a destination reachable on one breakpoint is
    // reachable on the other, or is deliberately excluded in the manifest itself."
    // A phone user losing access to the report card is the exact regression.
    const desktop = new Set(navForSurface(STUDENT_NAV, "desktop").map((i) => i.href));
    const mobile = new Set(
      [...navForSurface(STUDENT_NAV, "mobile"), ...navForSurface(STUDENT_NAV, "mobile-bar")].map(
        (i) => i.href
      )
    );

    expect([...desktop].filter((h) => !mobile.has(h))).toEqual([]);
    expect([...mobile].filter((h) => !desktop.has(h))).toEqual([]);
  });

  it("keeps the mobile tab bar to a readable number of destinations at 360px", () => {
    // Sanity bound, not a contract number: past ~6 the labels truncate.
    expect(navForSurface(STUDENT_NAV, "mobile").length).toBeLessThanOrEqual(6);
  });

  it("renders the admin sidebar and the mobile drawer from the same list", () => {
    // The two presentations must not be able to diverge.
    expect(navForSurface(ADMIN_NAV, "sidebar")).toEqual(ADMIN_NAV);
    expect(navForSurface(ADMIN_NAV, "drawer")).toEqual(ADMIN_NAV);
  });

  it("covers /admin/retakes, which previously had no manifest entry", () => {
    expect(ADMIN_NAV.some((i) => i.href === "/admin/retakes")).toBe(true);
  });

  it("covers the /admin/exams + /admin/exams/import pair exactly once each", () => {
    expect(ADMIN_NAV.filter((i) => i.href === "/admin/exams")).toHaveLength(1);
    expect(ADMIN_NAV.filter((i) => i.href === "/admin/exams/import")).toHaveLength(1);
  });

  it("resolves the most specific match, never the prefix", () => {
    // THE regression. `/admin/exams/import` satisfies a prefix match for BOTH
    // `/admin` and `/admin/exams`; only the longest match may be lit, or the
    // sidebar shows two or three active items at once.
    expect(resolveActiveNavKey("/admin/exams/import", ADMIN_NAV)).toBe("exam-import");
    expect(resolveActiveNavKey("/admin/exams", ADMIN_NAV)).toBe("exams");
    expect(resolveActiveNavKey("/admin/exams/abc/assign", ADMIN_NAV)).toBe("exams");
    expect(resolveActiveNavKey("/admin", ADMIN_NAV)).toBe("dashboard");
    expect(resolveActiveNavKey("/admin/students/promotion", ADMIN_NAV)).toBe("students");
    expect(resolveActiveNavKey("/student", STUDENT_NAV)).toBe("home");
    expect(resolveActiveNavKey("/student/results/9", STUDENT_NAV)).toBe("results");
    expect(resolveActiveNavKey("/practice/result/abc", STUDENT_NAV)).toBe("practice");
  });

  it("resolves nothing for a genuinely unknown path rather than guessing", () => {
    expect(resolveActiveNavKey("/nowhere", ADMIN_NAV)).toBeNull();
    expect(resolveActiveNavKey(null, ADMIN_NAV)).toBeNull();
  });
});

describe("navigation — no dead links", () => {
  /**
   * A nav entry pointing at a path with no page is a link to a 404, and DESIGN.md
   * section 14 forbids claiming anything the product does not do. This caught
   * `/student/exams` during development, which had only an `[id]` child and no
   * index.
   */
  function pageExists(href: string): boolean {
    const rel = href === "/" ? "app/page.tsx" : `app${href}/page.tsx`;
    return existsSync(join(REPO_ROOT, rel));
  }

  it.each([...STUDENT_NAV, ...ADMIN_NAV])("$href resolves to a real page", (item) => {
    expect(pageExists(item.href), `no page file for ${item.href}`).toBe(true);
  });
});

/** Strips comments so a prose mention of a pattern cannot fail a source scan. */
function code(only: string): string {
  return only
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
}

describe("navigation — single source of truth in the shells", () => {
  it.each(SHELL_FILES)("%s does not declare its own active-state rule", (file) => {
    const source = code(readFileSync(join(REPO_ROOT, file), "utf8"));

    // The old inline matchers. The predicate lives in manifest.ts and nowhere
    // else; a shell that reinvents it is the duplication DESIGN.md forbids.
    expect(source).not.toMatch(/pathname\?\.startsWith/);
    expect(source).not.toMatch(/pathname\s*===\s*\w+\.href/);
  });

  it.each(SHELL_FILES)("%s does not hardcode a nav href", (file) => {
    const source = code(readFileSync(join(REPO_ROOT, file), "utf8"));

    // href="/..." literals belong in the manifest. A shell may only pass through
    // `item.href`.
    const literalHrefs = source.match(/href="\/[a-z-]+(\/[a-z-]+)*"/g) ?? [];

    // The student's identity link to their own home, and the admin login
    // redirect target, are references rather than manifest entries.
    const ALLOWED = ['href="/student"', 'href="/auth/student-login"', 'href="/auth/admin-login"'];

    for (const literal of literalHrefs) {
      if (ALLOWED.includes(literal)) continue;
      // A manifest href would appear in manifest.ts, not in a shell.
      if (file === "components/navigation/manifest.ts") continue;
      expect(literal, `${file} hardcodes ${literal}`).not.toBeDefined();
    }
  });

  it("uses the shared predicate in both shells", () => {
    for (const file of SHELL_FILES.filter((f) => f.endsWith("shell.tsx"))) {
      const source = readFileSync(join(REPO_ROOT, file), "utf8");
      expect(source).toContain("resolveActiveNavKey");
      expect(source).toMatch(/aria-current=\{isActive \? "page" : undefined\}/);
    }
  });

  it("does not post logout through a bare form action", () => {
    // A native <form action="/api/auth/logout" method="POST"> navigates the browser
    // to a JSON endpoint and renders the raw response as a page.
    for (const file of SHELL_FILES.filter((f) => f.endsWith("shell.tsx"))) {
      const source = code(readFileSync(join(REPO_ROOT, file), "utf8"));
      expect(source, `${file} still uses a bare logout form`).not.toMatch(
        /action="\/api\/auth\/logout"/
      );
    }
  });
});
/**
 * B3 — Admin shell navigation behaviour.
 *
 * The shell is a client component with no browser test runner, so these pin the
 * structural properties that matter. The focus trap is the important one: the
 * drawer declares `aria-modal="true"`, which is a promise the DOM does not keep
 * on its own — without an explicit Tab wrap, Tab walks out of the drawer into a
 * page the keyboard user cannot see behind the scrim.
 */
describe("admin shell — drawer and sidebar", () => {
  it("renders BOTH presentations from the single ADMIN_NAV manifest", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    // Two map() calls over the same manifest, not two hardcoded lists.
    expect((src.match(/ADMIN_NAV\.map\(/g) ?? []).length).toBe(2);
    expect(src).not.toMatch(/href="\/admin\/(students|exams|results|attendance)"/);
  });

  it("resolves the active key ONCE and compares every surface against it", () => {
    // Comments are stripped: the file's prose explains the `startsWith` bug it
    // fixed, so a raw text search would match the very history it documents.
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    )
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^[ \t]*\/\/.*$/gm, "");

    expect((src.match(/resolveActiveNavKey\(/g) ?? []).length).toBe(1);
    // No per-surface active predicate in executable code.
    expect(src).not.toMatch(/pathname\.startsWith\(/);
    expect(src).not.toMatch(/function isNavItemActive/);
  });

  it("marks the active destination with aria-current on both surfaces", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    expect((src.match(/aria-current=\{isActive \? "page" : undefined\}/g) ?? []).length).toBe(2);
  });

  it("traps Tab inside the open drawer", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    expect(src).toMatch(/event\.key !== "Tab"/);
    expect(src).toMatch(/event\.preventDefault\(\);\s*\n\s*last\.focus\(\)/);
    expect(src).toMatch(/event\.preventDefault\(\);\s*\n\s*first\.focus\(\)/);
  });

  it("closes the drawer on Escape and returns focus to the toggle", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    expect(src).toMatch(/event\.key === "Escape"[\s\S]{0,200}?toggleRef\.current\?\.focus\(\)/);
  });

  it("moves focus into the drawer when it opens", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    expect(src).toMatch(/drawerRef\.current\?\.focus\(\)/);
    expect(src).toMatch(/aria-modal="true"/);
  });

  it("closes the drawer on navigation so the destination is revealed", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    expect(src).toMatch(/setIsMobileDrawerOpen\(false\);\s*\n\s*\}, \[pathname\]\)/);
  });

  it("keeps every shell control at the 44px target floor", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    // Desktop sidebar links were ~34px before this.
    expect(src).toMatch(/min-h-\[44px\]/);
    expect(src).not.toMatch(/min-h-9\b/);
  });

  it("has no hardcoded palette or off-scale type in its classes", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    // The class list only, not the prose in the colour-note comment.
    const classNames = src.match(/className=\{?["`][^"`]*["`]/g) ?? [];
    const joined = classNames.join(" ");
    expect(joined).not.toMatch(/\b(slate|indigo|emerald|rose|amber|teal)-\d{2,3}\b/);
    expect(joined).not.toMatch(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/);
  });

  it("pins the desktop sidebar full-height with internal nav scrolling and a fixed footer", () => {
    const src = readFileSync(
      join(process.cwd(), "components/admin/admin-shell.tsx"),
      "utf8"
    );
    expect(src).toMatch(/<aside[^>]*className="[^"]*sticky top-0[^"]*h-screen[^"]*"/);
    expect(src).toMatch(/ref=\{sidebarNavRef\}[^>]*className="[^"]*min-h-0 flex-1[^"]*overflow-y-auto[^"]*"/);
    expect(src).toMatch(/className="shrink-0 space-y-3 border-t border-ink-200 p-4"/);
  });
});
