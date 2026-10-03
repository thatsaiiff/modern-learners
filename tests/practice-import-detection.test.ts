import { describe, it, expect } from "vitest";
import {
  detectPracticeQuestionsFromHtml,
  detectQuestionType,
  DETECTABLE_PRACTICE_TYPES,
} from "@/lib/services/practice-import-detection.service";

/**
 * P2d — deterministic question-type detection.
 *
 * Three properties matter, in order:
 *
 *   1. NEVER GUESS. An undetermined type must come back AMBIGUOUS with candidates
 *      and a reason. The specific failure this exists to prevent is a subjective
 *      essay being silently converted into an MCQ because no options were found,
 *      which would produce a paper where that question is unanswerable.
 *   2. EXPLICIT METADATA WINS. An author who declared the type is never
 *      second-guessed.
 *   3. DETERMINISTIC. The same document classifies identically every time — no
 *      model, no randomness, no network.
 *
 * Plus: untrusted HTML is sanitized, never executed.
 */

function detectedType(result: ReturnType<typeof detectPracticeQuestionsFromHtml>, i: number) {
  const d = result.questions[i].detected;
  return d.kind === "resolved" ? d.type : `AMBIGUOUS(${d.candidates.join("|")})`;
}

describe("detection — explicit metadata takes precedence", () => {
  it("honours data-question-type over contradicting structure", () => {
    // Structure looks like an option list, but the author said long_answer. The
    // declaration wins: an author is never second-guessed.
    const html = `<div data-question data-question-type="long_answer">
      <p>Explain fully.</p>
      <ul><li>(a) one</li><li>(b) two</li></ul>
    </div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    expect(detectedType(r, 0)).toBe("long_answer");
  });

  it("accepts a comma-separated list of alternatives", () => {
    const html = `<div data-question data-question-type="short_answer, long_answer">
      <p>Explain.</p></div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    // Two declared types = genuinely ambiguous; the student's choice decides.
    expect(detectedType(r, 0)).toBe("AMBIGUOUS(short_answer|long_answer)");
  });

  it("ignores an unrecognised declared type and falls back to structure", () => {
    const html = `<div data-question data-question-type="essay">
      <p>Capital is ______.</p></div>`;
    expect(detectedType(detectPracticeQuestionsFromHtml(html), 0)).toBe("fill_in_blank");
  });

  it("reads a <meta name=\"ml-q-type\"> inside the block", () => {
    const html = `<div data-question>
      <meta name="ml-q-type" content="long_answer">
      <p>Explain.</p></div>`;
    expect(detectedType(detectPracticeQuestionsFromHtml(html), 0)).toBe("long_answer");
  });
});

describe("detection — structural resolution", () => {
  it("resolves a blank marker to fill_in_blank", () => {
    for (const marker of ["______", "[BLANK]", "___", "<<>>"]) {
      const r = detectPracticeQuestionsFromHtml(`<div data-question><p>Capital ${marker}</p></div>`);
      expect(detectedType(r, 0), marker).toBe("fill_in_blank");
    }
  });

  it("resolves an option list WITH a correct marker to mcq", () => {
    const html = `<div data-question>
      <p>Which is a capital?</p>
      <ul>
        <li data-correct="true">(a) Delhi</li>
        <li>(b) Mumbai</li>
        <li>(c) Pune</li>
      </ul>
    </div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    expect(detectedType(r, 0)).toBe("mcq");
    expect(r.questions[0].options).toHaveLength(3);
    expect(r.questions[0].options.filter((o) => o.correct)).toHaveLength(1);
  });

  it("resolves an ORDERED list of short items with a correct marker to mcq", () => {
    const html = `<div data-question><p>Pick</p>
      <ol>
        <li data-correct="true">Delhi</li>
        <li>Mumbai</li>
        <li>Pune</li>
      </ol></div>`;
    expect(detectedType(detectPracticeQuestionsFromHtml(html), 0)).toBe("mcq");
  });

  it("resolves a short bulleted list with a correct marker to mcq", () => {
    const html = `<div data-question><p>Pick</p>
      <ul><li data-correct="true">Delhi</li><li>Mumbai</li></ul></div>`;
    expect(detectedType(detectPracticeQuestionsFromHtml(html), 0)).toBe("mcq");
  });

  it("uses declared MARKS to decide short vs long written answer", () => {
    // Marks is the honest signal; prompt length is not, because an essay prompt
    // can be five words long.
    const short = detectPracticeQuestionsFromHtml(
      `<div data-question><p>Name the capital. (1 mark)</p></div>`
    );
    expect(detectedType(short, 0)).toBe("short_answer");

    const long = detectPracticeQuestionsFromHtml(
      `<div data-question><p>Explain the water cycle. (5 marks)</p></div>`
    );
    expect(detectedType(long, 0)).toBe("long_answer");
  });
});

describe("detection — ambiguity is reported, never guessed", () => {
  it("flags an option list with NO correct marker as ambiguous", () => {
    const html = `<div data-question>
      <p>Which?</p>
      <ul><li>(a) one</li><li>(b) two</li><li>(c) three</li></ul>
    </div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    expect(detectedType(r, 0)).toBe("AMBIGUOUS(mcq|long_answer)");
    expect(r.warnings.join(" ")).toContain("no correct-answer marker");
  });

  it("does NOT convert a bare list into an MCQ", () => {
    // The headline failure this whole design prevents: an essay whose steps were
    // pasted as a bulleted list must not become an unanswerable multiple choice.
    const html = `<div data-question>
      <p>Describe the process.</p>
      <ul><li>First the seed germinates.</li><li>Then the shoot emerges.</li></ul>
    </div>`;
    expect(detectedType(detectPracticeQuestionsFromHtml(html), 0)).toContain("AMBIGUOUS");
  });

  it("flags a written answer with no declared marks as ambiguous", () => {
    const r = detectPracticeQuestionsFromHtml(`<div data-question><p>Explain.</p></div>`);
    expect(detectedType(r, 0)).toBe("AMBIGUOUS(short_answer|long_answer)");
  });

  it("gives a reason the UI can show", () => {
    const r = detectPracticeQuestionsFromHtml(`<div data-question><p>Explain.</p></div>`);
    const d = r.questions[0].detected;
    expect(d.kind).toBe("ambiguous");
    if (d.kind === "ambiguous") {
      expect(d.reason.length).toBeGreaterThan(20);
      expect(d.candidates.length).toBeGreaterThanOrEqual(2);
      for (const c of d.candidates) {
        expect(DETECTABLE_PRACTICE_TYPES).toContain(c);
      }
    }
  });

  it("keeps the ambiguous question — it is never discarded", () => {
    const html = `<div data-question><p>Explain.</p></div>
                  <div data-question><p>Capital is ______.</p></div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    expect(r.questions).toHaveLength(2);
    expect(r.questions[0].detected.kind).toBe("ambiguous");
  });
});

describe("detection — pure function, no guessing at the unit level", () => {
  it("explicit wins", () => {
    expect(
      detectQuestionType({
        explicit: ["mcq"],
        text: "",
        options: [],
        hasExplicitCorrect: false,
      })
    ).toMatchObject({ kind: "resolved", type: "mcq" });
  });

  it("a single option is not an option set", () => {
    // One choice cannot be an MCQ, so this is prose — not a broken MCQ.
    const d = detectQuestionType({
      explicit: null,
      text: "Some prose here",
      options: [{ key: "A", text: "one", correct: false }],
      hasExplicitCorrect: false,
    });
    expect(d.kind).toBe("ambiguous");
  });

  it("empty text is ambiguous, not resolved", () => {
    const d = detectQuestionType({ explicit: null, text: "   ", options: [], hasExplicitCorrect: false });
    expect(d.kind).toBe("ambiguous");
  });

  it("is deterministic across repeated runs", () => {
    const html = `<div data-question><p>Which?</p>
      <ul><li>(a) a</li><li>(b) b</li></ul></div>`;
    const runs = Array.from({ length: 5 }, () => detectPracticeQuestionsFromHtml(html));
    const first = JSON.stringify(runs[0]);
    for (const r of runs) expect(JSON.stringify(r)).toBe(first);
  });
});

describe("detection — mixed papers", () => {
  it("detects all four supported types in one document", () => {
    const html = `<html><head><title>Mixed</title></head><body>
      <div data-question data-question-type="mcq">
        <p>Pick one</p>
        <ul><li data-correct="true">(a) A</li><li>(b) B</li></ul>
      </div>
      <div data-question><p>The capital is ______.</p></div>
      <div data-question><p>Name the capital. (1 mark)</p></div>
      <div data-question><p>Explain the water cycle. (5 marks)</p></div>
    </body></html>`;

    const r = detectPracticeQuestionsFromHtml(html);
    expect(r.title).toBe("Mixed");
    expect(r.questions.map((_, i) => detectedType(r, i))).toEqual([
      "mcq",
      "fill_in_blank",
      "short_answer",
      "long_answer",
    ]);
    // Effective marks default to 1, except the long answer which declared 5.
    expect(r.questions.map((q) => q.marks)).toEqual([1, 1, 1, 5]);
    expect(r.questions.every((q) => (q.declaredMarks ?? 1) === q.marks)).toBe(true);
  });

  it("keeps questions in document order with a stable 1-based index", () => {
    const html = `<div data-question><p>A ______</p></div>
                  <div data-question><p>B ______</p></div>
                  <div data-question><p>C ______</p></div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    expect(r.questions.map((q) => q.index)).toEqual([1, 2, 3]);
    expect(r.questions.map((q) => q.sourceIndex)).toEqual([1, 2, 3]);
  });
});

describe("detection — boundaries", () => {
  it("uses [data-question] when present", () => {
    const r = detectPracticeQuestionsFromHtml(
      `<div data-question><p>A ______</p></div><div data-question><p>B ______</p></div>`
    );
    expect(r.questions).toHaveLength(2);
    expect(r.questions[0].boundarySource).toBe("data-question");
  });

  it("falls back to headings", () => {
    const r = detectPracticeQuestionsFromHtml(
      `<div><h3>Q1. Capital is ______</h3><p>hint</p></div>
       <div><h3>Q2. State is ______</h3><p>hint</p></div>`
    );
    expect(r.questions.length).toBeGreaterThanOrEqual(2);
  });

  it("falls back to an ordered list of questions", () => {
    const r = detectPracticeQuestionsFromHtml(
      `<ol><li>Capital is ______</li><li>State is ______</li></ol>`
    );
    expect(r.questions.length).toBeGreaterThanOrEqual(2);
  });

  it("warns rather than throwing when nothing is found", () => {
    const r = detectPracticeQuestionsFromHtml("<html><body></body></html>");
    expect(r.questions).toEqual([]);
    expect(r.warnings.join(" ")).toContain("No questions could be found");
  });

  it("never throws on malformed HTML", () => {
    for (const bad of ["<div><p>unclosed", "<<<>>>", "", "<html", "not html at all"]) {
      expect(() => detectPracticeQuestionsFromHtml(bad), bad).not.toThrow();
    }
  });
});

describe("detection — SECURITY: untrusted HTML", () => {
  /**
   * The sanitizer is the security boundary and this module must not weaken or
   * bypass it. Detection runs on a PARSE of the markup, so the dangerous part is
   * whether any of it survives into the returned text/options.
   */
  const PAYLOADS: Array<[string, string]> = [
    ["script tag", `<div data-question><p>Hi ______</p><script>alert('xss')</script></div>`],
    ["event handler", `<div data-question><p onclick="alert(1)">Hi ______</p></div>`],
    ["iframe", `<div data-question><p>Hi ______</p><iframe src="https://evil.example"></iframe></div>`],
    ["form", `<div data-question><p>Hi ______</p><form action="/x"><input name="a"></form></div>`],
    ["javascript: url", `<div data-question><p><a href="javascript:alert(1)">x</a> ______</p></div>`],
    ["img onerror", `<div data-question><p><img src=x onerror=alert(1)> ______</p></div>`],
    ["style expression", `<div data-question><p style="background:url(javascript:alert(1))">x ______</p></div>`],
  ];

  it.each(PAYLOADS)("strips %s from question text", (_name, html) => {
    const r = detectPracticeQuestionsFromHtml(html);
    for (const q of r.questions) {
      expect(q.text.toLowerCase(), _name).not.toContain("<script");
      expect(q.text.toLowerCase(), _name).not.toContain("onerror");
      expect(q.text.toLowerCase(), _name).not.toContain("onclick");
      expect(q.text.toLowerCase(), _name).not.toContain("<iframe");
      expect(q.text.toLowerCase(), _name).not.toContain("<form");
      expect(q.text.toLowerCase(), _name).not.toContain("javascript:");
    }
  });

  it("strips payloads from option text too", () => {
    const html = `<div data-question data-question-type="mcq">
      <ul>
        <li data-correct="true">(a) <img src=x onerror=alert(1)> Delhi</li>
        <li>(b) Mumbai</li>
      </ul></div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    for (const o of r.questions[0].options) {
      expect(o.text.toLowerCase()).not.toContain("onerror");
    }
  });

  it("does not fetch or execute anything referenced in the document", () => {
    // Detection is pure string parsing: no network, no fs, no execution.
    const html = `<div data-question><p>Hi ______</p>
      <img src="https://evil.example/track.gif"><script src="https://evil.example/x.js"></script></div>`;
    const start = Date.now();
    const r = detectPracticeQuestionsFromHtml(html);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(r.questions.length).toBeGreaterThan(0);
  });

  it("does not treat an attribute-declared type from an untrusted source as anything but a string", () => {
    const html = `<div data-question data-question-type="mcq; DROP TABLE Student">
      <p>x</p></div>`;
    const r = detectPracticeQuestionsFromHtml(html);
    // Unrecognised tokens are dropped rather than passed anywhere near a query.
    expect(detectedType(r, 0)).not.toContain("mcq;");
  });
});
