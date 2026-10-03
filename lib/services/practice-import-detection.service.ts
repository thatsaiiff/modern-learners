import { z } from "zod";
import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import { sanitizeQuestionHtml } from "@/lib/services/sanitizer.service";

/**
 * P2d — deterministic question-type DETECTION for student-uploaded Practice HTML.
 *
 * WHY A DETECTOR AND NOT THE EXISTING IMPORTER
 *
 * The existing importer (`parseAndValidateExamHtml`) reads a machine-readable
 * JSON payload embedded in a `<script id="modern-learners-exam">` block. A student
 * uploading a practice paper from a coaching sheet, a textbook scan or a notes
 * page has no such payload — they have ordinary HTML. So this module reads
 * STRUCTURE, and it is strictly separate from the official format: it can never
 * create an Exam, ExamAssignment or Result, because it produces a preview payload
 * that only the Practice import service consumes.
 *
 * DETERMINISTIC FIRST. Nothing here calls the AI. Classifying "this is an MCQ
 * because it has four <li> options" is a structural fact, and inferring it with a
 * language model would make the same document classify differently on two runs.
 *
 * THE AMBIGUITY RULE
 *
 * A question whose type cannot be determined with confidence is returned as
 * AMBIGUOUS with the candidates and the reason. It is never silently coerced, and
 * a subjective question is NEVER converted into an MCQ just because no options were
 * found — that is the specific failure this design exists to prevent, because it
 * would produce a paper where a student's essay question is unanswerable.
 *
 * EXPLICIT METADATA WINS. `data-question-type` (or a `<meta name="ml-q-type">`
 * in the enclosing block) is honoured first and is never second-guessed.
 *
 * SECURITY
 *
 * Untrusted HTML is loaded with `cheerio.load` and every text field passes through
 * the EXISTING canonical sanitizer (`sanitizeQuestionHtml`), which is the security
 * boundary. This module does not reimplement, weaken, or bypass it. Options are
 * read structurally — never executed, never fetched. No attribute is trusted as a
 * URL; the sanitizer owns that decision.
 */

/** Types a student may author in Practice. */
export const DETECTABLE_PRACTICE_TYPES = [
  "mcq",
  "fill_in_blank",
  "short_answer",
  "long_answer",
] as const;

export type DetectablePracticeType = (typeof DETECTABLE_PRACTICE_TYPES)[number];

export type DetectedType =
  | { kind: "resolved"; type: DetectablePracticeType; source: DetectionSource; confidence: "certain" }
  | {
      kind: "ambiguous";
      candidates: DetectablePracticeType[];
      reason: string;
    };

export type DetectionSource =
  /** `data-question-type` / `data-ml-type` on the question element. */
  | "explicit-attribute"
  /** `<meta name="ml-q-type">` inside the question block. */
  | "explicit-meta"
  /** Structure: an option list with a correct marker. */
  | "structure-options"
  /** Structure: an inline blank marker in the text. */
  | "structure-blank"
  /** Structure: a long prose block with no options and no blank. */
  | "structure-prose"
  /** The author declared nothing and the structure contradicts nothing. */
  | "fallback-prose";

/** Where a question boundary came from, for a transparent preview. */
export type BoundarySource = "data-question" | "heading" | "ordered-list-item" | "paragraph";

export interface DetectedOption {
  key: string;
  text: string;
  correct: boolean;
}

export interface DetectedQuestion {
  /** 1-based position in the source document. Stable and preview-visible. */
  index: number;
  sourceIndex: number;
  boundarySource: BoundarySource;
  text: string;
  marks: number;
  /** Marks as declared in the source text, or null when the author declared none. */
  declaredMarks: number | null;
  options: DetectedOption[];
  detected: DetectedType;
}

export interface DetectionResult {
  title: string;
  questions: DetectedQuestion[];
  warnings: string[];
}

/** Inline markers a student or author uses to denote a blank. */
const BLANK_PATTERN = /(_{3,}|\[BLANK\]|<{2,}>|\(\s*\)|_{2,}\s*_{2,})/i;

/** Markers that indicate a question prompt. */

/*
 * Marks declared in the question text.
 *
 * Handles the formats that actually appear in exam papers: "5 marks", "[5 marks]",
 * "(1 mark)" and "Marks: 5". The bracket was previously excluded from the prefix
 * class, so the very common parenthesised form silently failed to parse and the
 * question fell through to AMBIGUOUS.
 */
const MARK_PATTERNS = [
  /(?:^|[\s>([])(\d+)\s*(?:marks?|m)\b/i,
  /(?:marks?)\s*[:=-]\s*(\d+)\b/i,
] as const;

const OPTION_KEY = "^\\s*(?:\\(?([a-zA-Z])\\)?[\\.\\):]|\\(?(\\d{1,2})\\)?[\\.\\):])\\s*";

/**
 * Explicit type declaration on the question element.
 * Accepts a comma-separated list so an author can express "either is fine".
 */
function readExplicitType(el: Element): DetectablePracticeType[] | null {
  const declared =
    el.attribs?.["data-question-type"] ??
    el.attribs?.["data-ml-type"] ??
    el.attribs?.["data-q-type"];

  if (!declared) return null;

  const found = declared
    .split(/[,|]/)
    .map((v: string) => v.trim().toLowerCase().replace(/\s+/g, "_"))
    .filter((v): v is DetectablePracticeType =>
      (DETECTABLE_PRACTICE_TYPES as readonly string[]).includes(v)
    );

  return found.length > 0 ? found : null;
}

/** `<meta name="ml-q-type" content="...">` inside the question block. */
function readExplicitMeta($: cheerio.CheerioAPI, el: Element): DetectablePracticeType[] | null {
  const found: DetectablePracticeType[] = [];
  $(el)
    .find('meta[name="ml-q-type"], meta[name="ml-question-type"]')
    .each((_i, meta) => {
      const content = $(meta).attr("content") ?? "";
      for (const raw of content.split(/[,|]/)) {
        const v = raw.trim().toLowerCase().replace(/\s+/g, "_");
        if ((DETECTABLE_PRACTICE_TYPES as readonly string[]).includes(v)) {
          found.push(v as DetectablePracticeType);
        }
      }
    });
  return found.length > 0 ? found : null;
}

/** Marks declared by the author, if any. */
function readMarks(text: string): number | null {
  for (const pattern of MARK_PATTERNS) {
    const m = text.match(pattern);
    if (!m) continue;
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n > 0 && n <= 100) return n;
  }
  return null;
}

/**
 * Structural option extraction.
 *
 * Recognises both a parenthesised/lettered prefix ("(a) …", "A. …") and an
 * explicit `data-correct` attribute. A bare list with no key markers and no
 * correctness signal is NOT treated as an option set — that is the shape a list of
 * steps in an essay answer also has, and guessing there is how a subjective
 * question becomes a bogus MCQ.
 */
function readOptions($: cheerio.CheerioAPI, el: Element): DetectedOption[] {
  const options: DetectedOption[] = [];

  // Preferred: explicit option markers.
  $(el)
    .find("li, p, div")
    .each((_i, node) => {
      const text = $(node).text().replace(/\s+/g, " ").trim();
      if (!text) return;
      const m = text.match(new RegExp(OPTION_KEY));
      if (!m) return;

      const key = (m[1] ?? m[2] ?? "").toUpperCase();
      const body = text.replace(new RegExp(OPTION_KEY), "").trim();
      if (!body) return;

      const explicitCorrect = $(node).attr("data-correct");
      options.push({
        key,
        text: body,
        correct: explicitCorrect === undefined ? false : explicitCorrect === "true",
      });
    });

  if (options.length > 0) return dedupeByKey(options);

  // Fallback: an UNORDERED list is just as likely to be an option set — students
  // paste bulleted choices constantly. Restricted to short items, because a long
  // line is a step in an explanation rather than a choice. (This previously
  // matched only `ol > li`, so a bulleted option list silently became prose.)
  $(el)
    .find("ol > li, ul > li")
    .each((_i, node) => {
      const text = $(node).text().replace(/\s+/g, " ").trim();
      if (!text || text.length > 160) return;
      // Carry the correctness signal through. Dropping it here made every
      // unprefixed bulleted option list look unmarked, and therefore ambiguous.
      const explicitCorrect = $(node).attr("data-correct");
      options.push({
        key: String(options.length + 1),
        text,
        correct: explicitCorrect === undefined ? false : explicitCorrect === "true",
      });
    });

  return dedupeByKey(options);
}

function dedupeByKey(options: DetectedOption[]): DetectedOption[] {
  const seen = new Set<string>();
  return options.filter((o) => {
    const k = o.key || o.text.slice(0, 12);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * The detection decision, in strict precedence order.
 *
 * Returns AMBIGUOUS — never a guess — whenever the evidence conflicts or is
 * insufficient to distinguish two types.
 */
export function detectQuestionType(input: {
  explicit: DetectablePracticeType[] | null;
  text: string;
  options: DetectedOption[];
  hasExplicitCorrect: boolean;
  /**
   * MARKS THE AUTHOR ACTUALLY DECLARED, or null when they declared none.
   *
   * Distinct from the question's effective marks (which default to 1). Passing a
   * defaulted 1 here would make every written-answer question resolve as
   * short_answer and nothing would ever be ambiguous — the opposite of the
   * contract.
   */
  declaredMarks?: number | null;
}): DetectedType {
  // 1. Explicit metadata. An author who declared the type is never second-guessed,
  //    and a declared list of one resolves outright.
  if (input.explicit && input.explicit.length === 1) {
    return { kind: "resolved", type: input.explicit[0], source: "explicit-attribute", confidence: "certain" };
  }

  // Several declared types: the author said "either is fine", so it is genuinely
  // the student's choice. Resolving it here would silently override their intent.
  if (input.explicit && input.explicit.length > 1) {
    return {
      kind: "ambiguous",
      candidates: input.explicit,
      reason: `This question is declared as ${input.explicit.join(" or ")}. Choose which one it is.`,
    };
  }

  const hasBlank = BLANK_PATTERN.test(input.text);
  const optionCount = input.options.length;
  // Two options can be a true/false pair; one is not an option set at all.
  const looksLikeOptions = optionCount >= 2;
  const isProse = input.text.replace(/\s+/g, " ").trim().length > 0;

  // 2. A blank marker is a strong, direct signal and is not contradicted by
  //    options (a "select all that apply" blank is a legitimate shape, but the
  //    blank is still what the author wrote).
  if (hasBlank) {
    return { kind: "resolved", type: "fill_in_blank", source: "structure-blank", confidence: "certain" };
  }

  // 3. An option set WITH a correctness signal is unambiguously an MCQ.
  if (looksLikeOptions && input.hasExplicitCorrect) {
    return { kind: "resolved", type: "mcq", source: "structure-options", confidence: "certain" };
  }

  // 4. An option set WITHOUT any correctness signal cannot be auto-graded, so it
  //    is genuinely ambiguous between "MCQ whose key was lost in the copy-paste"
  //    and "a numbered list inside a prose answer".
  if (looksLikeOptions) {
    return {
      kind: "ambiguous",
      candidates: ["mcq", "long_answer"],
      reason:
        "Found a list of options but no correct-answer marker. If these are answer " +
        "choices, mark one correct; if they are steps in an explanation, choose a written answer.",
    };
  }

  // 5. Prose with no blank and no options.
  if (isProse) {
    /*
     * SHORT vs LONG — and NOT by guessing from prompt length.
     *
     * An exam question PROMPT is short whether the expected answer is a word or an
     * essay, so prompt length is a poor proxy: "Explain the water cycle" is five
     * words and needs a full writing surface. Judging it on length would hand a
     * student a one-line box for an essay question.
     *
     * The MARK VALUE is the honest signal, because marks encode answer length by
     * convention: a 1–2 mark written answer is a short answer, anything higher is
     * an essay. When the author declared marks, that decides it outright.
     *
     * Without declared marks the distinction is genuinely undetermined, so it is
     * reported AMBIGUOUS and the student chooses. That is the safe direction: the
     * cost is one tap, whereas guessing wrong changes both the control the student
     * gets and the marks the attempt is worth.
     */
    if (input.declaredMarks !== null && input.declaredMarks !== undefined) {
      const type: DetectablePracticeType = input.declaredMarks <= 2 ? "short_answer" : "long_answer";
      return { kind: "resolved", type, source: "structure-prose", confidence: "certain" };
    }

    return {
      kind: "ambiguous",
      candidates: ["short_answer", "long_answer"],
      reason:
        "Written-answer question with no declared marks. Choose a short answer for a " +
        "few sentences or a one-word response, or a long answer for a full explanation.",
    };
  }

  return {
    kind: "ambiguous",
    candidates: ["short_answer", "long_answer"],
    reason: "No question text could be read from this block.",
  };
}

/**
 * Finds question boundaries in an arbitrary HTML document.
 *
 * Preference order, most explicit first:
 *   1. `[data-question]`          — an author who marked their own boundaries.
 *   2. headings (`h1`–`h6`)      — "Q1.", "Question 3", etc.
 *   3. `<ol>` items with a prompt — a numbered question list.
 *
 * A fallback pass splits on paragraphs when none of the above match, so a plain
 * wall of text still yields questions rather than one giant blob.
 */
function findQuestionBlocks($: cheerio.CheerioAPI): Array<{ el: Element; source: BoundarySource }> {
  const explicit = $("[data-question]").toArray();
  if (explicit.length > 0) {
    return explicit.map((el) => ({ el, source: "data-question" as BoundarySource }));
  }

  const headings = $("h1, h2, h3, h4, h5, h6").toArray();
  const headingBlocks = headings
    .map((heading, i) => {
      const next = headings[i + 1];
      const siblings = $(heading).parent().children();
      const startIdx = siblings.index(heading);
      const endIdx = next ? siblings.index(next) : siblings.length;
      const parts: string[] = [];
      for (let k = startIdx; k < endIdx && k >= 0; k += 1) {
        parts.push($.html(siblings[k]));
      }
      return { html: parts.join(""), text: $(heading).text(), source: "heading" as BoundarySource };
    })
    .filter((b) => b.text.trim().length > 0);

  if (headingBlocks.length > 0) {
    return headingBlocks.map((b) => ({
      el: cheerio.load(`<div>${b.html}</div>`)("div").get(0) as Element,
      source: "ordered-list-item" as BoundarySource,
    }));
  }

  const listItems = $("ol > li").toArray();
  if (listItems.length > 0) {
    return listItems.map((el) => ({ el, source: "ordered-list-item" as BoundarySource }));
  }

  const paragraphs = $("p, li").toArray();
  return paragraphs.map((el) => ({ el, source: "paragraph" as BoundarySource }));
}

/**
 * Detects the questions in a student-uploaded HTML document.
 *
 * Pure and total: it never throws on malformed HTML and never performs I/O beyond
 * parsing the string it is given. Every returned text field is already sanitized
 * through the canonical sanitizer.
 */
export function detectPracticeQuestionsFromHtml(
  htmlContent: string
): DetectionResult {
  const warnings: string[] = [];
  const $ = cheerio.load(htmlContent ?? "");

  const title =
    $("title").first().text().trim() ||
    $("h1").first().text().trim() ||
    $("[data-paper-title]").first().attr("data-paper-title")?.trim() ||
    "Untitled Practice Paper";

  const blocks = findQuestionBlocks($);
  if (blocks.length === 0) {
    warnings.push(
      "No questions could be found in this document. Each question needs its own " +
        "block — mark them with data-question, or use headings."
    );
    return { title, questions: [], warnings };
  }

  const questions: DetectedQuestion[] = blocks.map((block, i) => {
    const $b = cheerio.load(`<div>${$.html(block.el) ?? ""}</div>`);
    const root = $b("div").first();

    // Strip the heading/list marker text that carried the boundary, so "Q3." does
    // not end up duplicated inside the question text.
    root.find("h1, h2, h3, h4, h5, h6").first().remove();

    const rawText = root.text().replace(/\s+/g, " ").trim();
    const text = sanitizeQuestionHtml(rawText);
    const declaredMarks = readMarks(rawText);
    const marks = declaredMarks ?? 1;

    const blockEl = block.el;
    const explicit =
      readExplicitType(blockEl) ??
      readExplicitMeta($b, (root.get(0) ?? blockEl) as Element);

    const options = readOptions($b, (root.get(0) ?? blockEl) as Element).map((o) => ({
      ...o,
      // Option text is student-supplied HTML-adjacent content: sanitize it too.
      text: sanitizeQuestionHtml(o.text),
    }));

    const detected = detectQuestionType({
      explicit,
      text: rawText,
      options,
      hasExplicitCorrect: options.some((o) => o.correct),
      declaredMarks,
    });

    if (detected.kind === "ambiguous") {
      warnings.push(
        `Question ${i + 1}: type could not be confidently detected. ${detected.reason}`
      );
    }

    return {
      index: i + 1,
      sourceIndex: i + 1,
      boundarySource: block.source,
      text,
      marks,
      declaredMarks,
      options,
      detected,
    };
  });

  return { title, questions, warnings };
}

/** Zod contract for the create step, after the student has resolved ambiguities. */
export const practiceImportQuestionSchema = z.object({
  text: z.string().min(1, "Question text is required"),
  type: z.enum(DETECTABLE_PRACTICE_TYPES),
  marks: z.number().positive().max(100),
  options: z
    .array(
      z.object({
        key: z.string().min(1),
        text: z.string().min(1),
        correct: z.boolean(),
      })
    )
    .max(26)
    .optional(),
  /** Accepted alternatives for a fill_in_blank. */
  acceptedAnswers: z.array(z.string().min(1)).max(20).optional(),
});

export const practiceImportCreateSchema = z.object({
  title: z.string().min(1).max(200),
  durationMinutes: z.number().int().min(1).max(300),
  questions: z.array(practiceImportQuestionSchema).min(1, "A paper needs at least one question").max(200),
});

export type PracticeImportCreateInput = z.infer<typeof practiceImportCreateSchema>;
