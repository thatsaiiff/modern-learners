import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B3 — Admin lists must not render a failed fetch as an empty list.
 *
 * The defect: every admin list caught a failed request with
 * `console.error(...)` and nothing else. An empty table was therefore
 * indistinguishable from "there is nothing here yet" — and on a control-centre
 * screen that conclusion is materially wrong. An admin looking at Results would
 * conclude there was nothing to review when the list had simply failed to load.
 *
 * Structural assertions, because these are client components and this repo has no
 * browser test runner. What they prove: each list has a load-error state, that
 * state is reachable from the failure path, it renders before the empty state,
 * and it offers a retry.
 */
const LISTS = [
  { slug: "students",   label: "students",           fetcher: "fetchStudents" },
  { slug: "exams",      label: "exams",              fetcher: "fetchExams" },
  { slug: "papers",     label: "question papers",    fetcher: "fetchPapers" },
  { slug: "attendance", label: "attendance sessions",fetcher: "fetchSessions" },
  { slug: "reports",    label: "students",           fetcher: "fetchStudents" },
  { slug: "results",    label: "results",            fetcher: "fetchResults" },
];

function read(slug: string) {
  return readFileSync(join(process.cwd(), `app/admin/${slug}/page.tsx`), "utf8");
}

describe.each(LISTS)("admin $slug — load failure is surfaced", ({ slug, label, fetcher }) => {
  const src = read(slug);

  it("holds a load-error state", () => {
    expect(src).toMatch(/const \[loadError, setLoadError\] = useState<string \| null>\(null\)/);
  });

  it("sets it from the failure path rather than the console", () => {
    expect(src).toMatch(
      /catch \(err\) \{[\s\S]{0,200}?setLoadError\(err instanceof Error \? err\.message : "Could not load/
    );
  });

  it("does not swallow the failure into console-only", () => {
    // The regression itself.
    expect(src).not.toMatch(/catch \(err\) \{\s*\n\s*console\.error\("Failed to load/);
  });

  it("treats an unsuccessful response as a failure, not as an empty page", () => {
    // Without this, `if (data.success)` simply fell through and left the list
    // untouched — no error, no message, nothing to distinguish it from "empty".
    expect(src).toMatch(/if \(!res\.ok \|\| !data\.success\) \{/);
    expect(src).toMatch(/throw new Error\(data\.error/);
  });

  it("renders the error BEFORE the empty state", () => {
    const errIdx = src.indexOf("loadError ?");
    const emptyIdx = src.search(/\.length === 0 \?/);
    expect(errIdx).toBeGreaterThan(-1);
    expect(emptyIdx).toBeGreaterThan(-1);
    expect(errIdx).toBeLessThan(emptyIdx);
  });

  it("offers a retry that re-runs the loader", () => {
    expect(src).toMatch(/onRetry=\{\(\) => void [a-zA-Z]+\(/);
    expect(src).toContain(fetcher);
  });

  it("clears a previous error when a later load succeeds", () => {
    // Otherwise a stale error would keep showing over fresh data.
    expect(src).toMatch(/setLoadError\(null\);/);
  });
});

describe("admin lists — states use the shared primitives", () => {
  it("cards (not table rows) use LoadingState / EmptyState", () => {
    // Inside a <tbody> those primitives render a <div>, which is invalid, so
    // only the card-based lists may use them.
    for (const slug of ["students", "papers", "results"]) {
      const src = read(slug);
      expect(src, slug).toMatch(/<LoadingState/);
      expect(src, slug).toMatch(/<EmptyState/);
    }
  });

  it("table-based lists keep valid table markup for their loading row", () => {
    for (const slug of ["exams", "attendance", "reports"]) {
      const src = read(slug);
      expect(src, slug).not.toMatch(/<LoadingState/);
      expect(src, slug).toMatch(/<td colSpan=\{?\d+\}?[^>]*>\s*\n\s*Loading/);
    }
  });

  it("no admin page uses alert() or window.confirm", () => {
    // Includes the dashboard, which is app/admin/page.tsx rather than a subpath.
    const slugs = [
      "students", "exams", "papers", "attendance", "reports", "results",
      "practice", "settings",
    ];
    const paths = slugs.map((s) => join(process.cwd(), `app/admin/${s}/page.tsx`));
    paths.push(join(process.cwd(), "app/admin/page.tsx"));
    for (const path of paths) {
      const src = readFileSync(path, "utf8");
      const slug = path.split("/admin/")[1];
      expect(src, slug).not.toMatch(/\balert\(/);
      expect(src, slug).not.toMatch(/window\.confirm/);
    }
  });
});
