import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B5 — print-media audit for the academic report card.
 *
 * This is a CODE-LEVEL audit. The card has NOT been printed, and no browser was
 * used. What is asserted here is that the CSS rules and the markup hooks a
 * correct print layout depends on are present and coherent.
 *
 * THE DEFECT THIS ADDRESSES
 *
 * The print stylesheet contained exactly one rule set — background, colour, and
 * hiding `.no-print` — and ZERO page-break control. The card routinely exceeds one
 * A4 page (a subject table plus a topic table plus remarks), so:
 *
 *   - a table row could be split across a page boundary, cutting a subject row in
 *     half mid-number. On a graded artifact that reads as a transcription error;
 *   - page 2 of a table would be a column of unlabelled figures, because `thead`
 *     was not set to repeat.
 *
 * Also audited: interactive controls are inside `.no-print` (so they never appear
 * on paper), and no server-side PDF dependency exists.
 */
const CSS = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
const CARD = readFileSync(
  join(process.cwd(), "components/report/printable-report-card.tsx"),
  "utf8"
);
const PKG = readFileSync(join(process.cwd(), "package.json"), "utf8");

function printBlock(): string {
  const i = CSS.indexOf("@media print");
  // The print block runs to the end of its closing brace.
  let depth = 0;
  for (let j = i; j < CSS.length; j++) {
    if (CSS[j] === "{") depth++;
    else if (CSS[j] === "}") {
      depth--;
      if (depth === 0) return CSS.slice(i, j + 1);
    }
  }
  return CSS.slice(i);
}

describe("print CSS — page-break behaviour exists at all", () => {
  const BLOCK = printBlock();

  it("declares break control (this was entirely absent before)", () => {
    expect(BLOCK).toMatch(/break-inside:\s*avoid/);
    // The legacy alias is kept alongside the modern property.
    expect(BLOCK).toMatch(/page-break-inside:\s*avoid/);
  });

  it("keeps a marked section whole across a page boundary", () => {
    expect(BLOCK).toMatch(/\.report-card-section[\s\S]*?break-inside:\s*avoid/);
  });

  it("keeps table rows whole", () => {
    expect(BLOCK).toMatch(/\.report-card-document tr[\s\S]*?break-inside:\s*avoid/);
  });

  it("repeats the column header on every printed page", () => {
    // Without this, page 2 of the subject table is unlabelled figures.
    expect(BLOCK).toMatch(/thead[\s\S]*?display:\s*table-header-group/);
  });

  it("never strands a heading at the foot of a page", () => {
    expect(BLOCK).toMatch(/break-after:\s*avoid/);
    expect(BLOCK).toMatch(/page-break-after:\s*avoid/);
  });

  it("sets orphans/widows so a lone row cannot head a page", () => {
    expect(BLOCK).toMatch(/orphans:\s*2/);
    expect(BLOCK).toMatch(/widows:\s*2/);
  });

  it("still hides chrome and the focus ring", () => {
    expect(BLOCK).toMatch(/\.no-print\s*\{\s*display:\s*none\s*!important/);
    expect(BLOCK).toMatch(/:focus-visible\s*\{\s*outline:\s*none\s*!important/);
  });

  it("forces a white page and black text", () => {
    expect(BLOCK).toMatch(/background:\s*#ffffff\s*!important/);
    expect(BLOCK).toMatch(/color:\s*#000000\s*!important/);
  });
});

describe("print CSS — deliberately does not force full colour", () => {
  const BLOCK = printBlock();

  it("does NOT set print-color-adjust: exact", () => {
    /*
     * Browsers strip backgrounds and shadows in print unless this is set. The card
     * is therefore built so no row NEEDS a tinted header or a shadow to be legible
     * — each row carries its own text weight and a border. Forcing exact colour
     * onto arbitrary printers (which may be greyscale) is a worse outcome than
     * losing a background tint, so it is intentionally not set.
     */
    expect(BLOCK).not.toMatch(/print-color-adjust/);
  });

  it("documents that decision in the stylesheet", () => {
    expect(CSS).toMatch(/print-color-adjust/i);
  });
});

describe("report card — markup hooks the print CSS needs", () => {
  it("the document carries the hook the CSS scopes break rules to", () => {
    expect(CARD).toMatch(/report-card-document/);
  });

  it("marks its sections so they can be kept whole", () => {
    expect((CARD.match(/report-card-section/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it("puts every interactive control inside .no-print", () => {
    // Print / Save PDF and Edit Teacher Remarks must never reach paper.
    const controlBar = CARD.slice(CARD.indexOf("no-print"), CARD.indexOf("report-card-document"));
    expect(controlBar).toMatch(/Print \/ Save PDF/);
    expect(controlBar).toMatch(/onClick=\{handlePrint\}/);
    // No interactive control may live INSIDE the printable document.
    const document = CARD.slice(CARD.indexOf("report-card-document"));
    expect(document).not.toMatch(/<button/);
    expect(document).not.toMatch(/<select/);
    expect(document).not.toMatch(/<input/);
  });

  it("uses browser-native printing only", () => {
    expect(CARD).toMatch(/window\.print\(\)/);
  });

  it("report card uses no server-side PDF library (pdfkit is used solely for tuition fee receipts)", () => {
    const reportService = readFileSync(
      join(process.cwd(), "lib/services/report.service.ts"),
      "utf8"
    );
    const reportSources = [CARD, reportService].join("\n").toLowerCase();
    for (const dep of ["pdfkit", "puppeteer", "playwright", "@react-pdf", "jspdf", "html2canvas", "pdfmake"]) {
      expect(reportSources, dep).not.toContain(dep);
    }
    for (const dep of ["puppeteer", "playwright", "@react-pdf", "jspdf", "html2canvas", "pdfmake"]) {
      expect(PKG.toLowerCase(), dep).not.toContain(dep);
    }
  });

  it("has balanced table markup", () => {
    const code = CARD.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const tag of ["thead", "tbody", "tr", "td", "th"]) {
      const open = (code.match(new RegExp(`<${tag}\\b`, "g")) ?? []).length;
      const close = (code.match(new RegExp(`</${tag}>`, "g")) ?? []).length;
      expect(open, `<${tag}> ${open}/${close}`).toBe(close);
    }
  });

  it("declares scope on its printed table headers", () => {
    expect(CARD).not.toMatch(/<th\b(?![^>]*\bscope=)/);
  });
});
