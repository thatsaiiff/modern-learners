import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * B4 — admin table semantics and control labelling.
 *
 * Two properties, both of which are invisible until something goes wrong:
 *
 *   1. `<th>` inside `<thead>` needs `scope="col"`. Without it a screen reader
 *      announces the cell's position but not that it labels a column, so a row
 *      of bare values gives no clue what any of them mean.
 *   2. `LoadingState` / `ErrorState` / `EmptyState` render a `<div>`, which is
 *      INVALID inside a `<tbody>` — the parser hoists it out and the table
 *      breaks. Table-based admin lists therefore use `TableStateRow`, which emits
 *      a valid `<tr><td colSpan>`.
 */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(entry)) out.push(full);
  }
  return out;
}

const ADMIN_FILES = [...walk("app/admin"), ...walk("components/admin")];
const read = (p: string) => readFileSync(p, "utf8");
/** Source with comments removed — only markup can satisfy a markup invariant. */
const readCode = (p: string) =>
  read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("admin tables — header cells declare their scope", () => {
  it("finds admin tables to check", () => {
    expect(ADMIN_FILES.length).toBeGreaterThan(10);
    expect(ADMIN_FILES.some((p) => read(p).includes("<thead"))).toBe(true);
  });

  it("every <th> inside a <thead> carries scope=\"col\"", () => {
    const offenders: string[] = [];
    for (const p of ADMIN_FILES) {
      const src = read(p);
      for (const head of src.match(/<thead[\s\S]*?<\/thead>/g) ?? []) {
        for (const th of head.match(/<th\b[^>]*>/g) ?? []) {
          if (!/\bscope=/.test(th)) offenders.push(`${p}: ${th.slice(0, 60)}`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("did not corrupt <thead> while adding scope", () => {
    // A regex that matches `<th` as a prefix of `<thead` inserts scope INTO the
    // thead tag, producing `<th scope="col"ead`. That is the corruption to catch —
    // plain `<th scope="col">` is the goal, not a fault.
    for (const p of ADMIN_FILES) {
      const code = readCode(p);
      expect(code, p).not.toMatch(/<th scope="col"(?:ead|body|body\b)/);
      // Every scope="col" must sit on a real th element.
      for (const m of code.match(/<[a-z]+ scope="col"/g) ?? []) {
        expect(m, p).toBe("<th scope=\"col\"");
      }
    }
  });

  it("table markup is balanced on every admin screen", () => {
    const broken: string[] = [];
    for (const p of ADMIN_FILES) {
      const src = readCode(p);
      for (const tag of ["thead", "tbody", "tr", "td", "th"]) {
        const open = (src.match(new RegExp(`<${tag}\\b`, "g")) ?? []).length;
        const close = (src.match(new RegExp(`</${tag}>`, "g")) ?? []).length;
        if (open !== close) broken.push(`${p}: <${tag}> ${open}/${close}`);
      }
    }
    expect(broken, broken.join("\n")).toEqual([]);
  });
});

describe("admin tables — state rows stay valid table markup", () => {
  it("TableStateRow emits exactly one <tr> and one <td> with a colSpan", () => {
    const src = read("components/admin/table-state.tsx");
    // Comments mention the tags; check the JSX by counting the actual elements.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect((code.match(/<tr>/g) ?? []).length).toBe(1);
    expect((code.match(/<\/tr>/g) ?? []).length).toBe(1);
    expect((code.match(/<td\b/g) ?? []).length).toBe(1);
    expect((code.match(/<\/td>/g) ?? []).length).toBe(1);
    expect(code).toMatch(/colSpan=\{colSpan\}/);
  });

  it("TableStateRow takes colSpan from the caller, never a hardcoded default", () => {
    // A hardcoded column count would silently mis-span on a differently-shaped table.
    const src = read("components/admin/table-state.tsx");
    expect(src).toMatch(/colSpan: number/);
    expect(src).not.toMatch(/colSpan = \d/);
  });

  it("every TableStateRow caller passes colSpan", () => {
    for (const p of ADMIN_FILES) {
      const src = read(p);
      const uses = src.match(/<TableStateRow[\s\S]{0,200}?\/>/g) ?? [];
      for (const u of uses) {
        expect(u, `${p}: ${u.slice(0, 80)}`).toMatch(/colSpan=\{?\d+\}?/);
      }
    }
  });

  it("announces an error assertively and other states politely", () => {
    const src = read("components/admin/table-state.tsx");
    expect(src).toMatch(/role=\{variant === "error" \? "alert" : "status"\}/);
  });

  it("the decorative glyph is hidden from assistive tech", () => {
    const src = read("components/admin/table-state.tsx");
    expect(src).toMatch(/aria-hidden="true"/);
  });

  it("only offers retry on an error, never on empty", () => {
    // A retry button on an empty list invites the admin to retry something that
    // succeeded and returned nothing.
    const src = read("components/admin/table-state.tsx");
    expect(src).toMatch(/onRetry && variant === "error"/);
  });
});

describe("admin controls — accessible names and target size", () => {
  it("no control declares a target below the 44px floor", () => {
    const offenders: string[] = [];
    for (const p of ADMIN_FILES) {
      const src = read(p);
      for (const m of src.match(/min-[hw]-\[(?:[0-3][0-9]|4[0-3])px\]/g) ?? []) {
        offenders.push(`${p}: ${m}`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("no icon-only button lacks an accessible name", () => {
    const offenders: string[] = [];
    for (const p of ADMIN_FILES) {
      const src = read(p);
      for (const m of src.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
        const attrs = m[1];
        if (/aria-label\s*=|title=/.test(attrs)) continue;
        // Strip icons and class attributes; anything left is a real label.
        const text = m[2]
          .replace(/<svg[\s\S]*?<\/svg>/g, "")
          .replace(/<[A-Za-z]+\s+className="[^"]*"\s*\/>/g, "")
          .replace(/className="[^"]*"/g, "")
          .replace(/\s/g, "");
        if (text === "") offenders.push(`${p}: ${m[0].slice(0, 70).replace(/\n/g, " ")}`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("no admin screen uses alert() or window.confirm", () => {
    for (const p of ADMIN_FILES) {
      const src = read(p);
      expect(src, p).not.toMatch(/\balert\(/);
      expect(src, p).not.toMatch(/window\.confirm/);
    }
  });
});
