/**
 * B6.2 — pure editor-state logic for the Practice paper editor.
 *
 * Extracted verbatim-in-behaviour from `practice-paper-editor.tsx` so the
 * serialization rules that used to be locked inside a `"use client"` component
 * can be regression-tested WITHOUT introducing a component-testing framework.
 *
 * This module deliberately has NO React, NO Prisma and NO network dependency:
 * every export is a pure function. That is what makes the B2 reconciliation and
 * the C4/C5/C6 fidelity rules directly testable at the smallest sensible
 * boundary.
 *
 * The bugs this file exists to prevent:
 *   - B2: local question state going stale, so a later reorder sent a stale id
 *     permutation and the service rejected it.
 *   - C4: a numerical edit always writing `tolerance: 0`, destroying the
 *     tolerance a question was imported/authored with.
 *   - C5: a `radio` control for `multiple_correct`, making two correct options
 *     impossible to author.
 *   - C6: every payload hard-coding `topic: null`, silently erasing the topic;
 *     and option data surviving a switch to a non-option question type.
 */

/**
 * B4 — the types a student may AUTHOR in the Practice editor.
 *
 * Deliberately extended to match what the importer can produce and the runner can
 * attempt: `mcq`, `fill_in_blank`, `short_answer`, `long_answer`.
 *
 * `true_false`, `multiple_correct` and `numerical` are NOT re-enabled. They are
 * not being removed — see LEGACY_TYPES — they simply are not offered as new
 * authoring choices. Offering them again would mean re-exposing three answer
 * configuration UIs (boolean picker, multi-select correctness, numeric target +
 * tolerance) that the editor has not carried since B6.2, and a half-wired control
 * is worse than an absent one.
 */
export const TYPES = ["mcq", "fill_in_blank", "short_answer", "long_answer"] as const;

export type EditorQuestionType = (typeof TYPES)[number];

/**
 * Types that EXIST in stored papers but are not offered for new authoring.
 *
 * A paper imported or authored before B4 can contain any of these, and it must
 * stay fully readable, reorderable and attemptable. They are therefore still
 * recognised by `toDraft`/`toPayload` (which pass any string type through) and by
 * the snapshot builder and grader, which are untouched. What they do NOT get is a
 * new editor control: opening such a question shows its type and text, and
 * `toPayload` round-trips its stored answer unchanged rather than discarding it.
 *
 * This is the difference between "not offered" and "not supported".
 */
export const LEGACY_TYPES = ["true_false", "multiple_correct", "numerical"] as const;

export type LegacyQuestionType = (typeof LEGACY_TYPES)[number];

const ALL_KNOWN_TYPES: readonly string[] = [...TYPES, ...LEGACY_TYPES];

/** True for a type the editor recognises, whether or not it is authorable. */
export function isKnownType(type: string): boolean {
  return ALL_KNOWN_TYPES.includes(type);
}

/** True only for a type offered in the authoring Type picker. */
export function isAuthorableType(type: string): type is EditorQuestionType {
  return (TYPES as readonly string[]).includes(type);
}

/**
 * The only two types whose stored snapshot carries an options array.
 * Kept in lockstep with the validator's option rules (mcq => exactly one
 * correct, multiple_correct => at least one correct) and with the grader, which
 * resolves an MCQ by matching the selected option id against `options[].correct`
 * (grading.service.ts:117-121).
 */
const OPTION_TYPES: readonly string[] = ["mcq", "multiple_correct"];

export function isOptionType(type: string): boolean {
  return OPTION_TYPES.includes(type);
}

export interface DraftOption {
  id: string;
  text: string;
  correct: boolean;
}

export interface Draft {
  type: string;
  difficulty: string;
  marks: number;
  /** C6: carried through the draft so an edit cannot silently erase a topic. */
  topic?: string | null;
  text: string;
  options: DraftOption[];
  /**
   * C4: for a legacy `numerical` this is the whole answer object
   * (`{ value, tolerance, ... }`), never just the value.
   *
   * B4: for `fill_in_blank` this is the ACCEPTED ANSWER LIST — a string array,
   * which is exactly the shape `resolveFillInBlankKey` reads and the snapshot
   * builder stores in `correctAnswer`. Typed and written answers
   * (`short_answer` / `long_answer`) have no key at all: Practice never runs the AI
   * evaluator against them, so there is nothing to configure here.
   */
  answer: unknown;
}

/** The authored question shape the server sends to the editor. */
export interface AuthoredQuestionLike {
  id: string;
  orderNumber: number;
  marks: number;
  authored: {
    type?: string;
    marks?: number;
    difficulty?: string;
    topic?: string | null;
    question?: { text?: string };
    options?: Array<{ id: string; text: string; correct: boolean }>;
    answer?: unknown;
    explanation?: string | null;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function emptyQuestion(): Draft {
  return {
    type: "mcq",
    difficulty: "medium",
    marks: 1,
    topic: null,
    text: "",
    options: [
      { id: "A", text: "", correct: true },
      { id: "B", text: "", correct: false },
    ],
    // mcq keeps its key in `options[].correct`, so this default is inert: the
    // option branch of `toPayload` never reads it. It is kept so a draft always
    // has the key present.
    answer: true as unknown,
  };
}

/**
 * Projects a stored question into an editable draft.
 *
 * B6.2 fidelity rules:
 *   - `topic` is read so it can be echoed back unchanged (C6).
 *   - the numerical `answer` object is carried WHOLE, so `tolerance` (and any
 *     extra key such as `unit`) survives an unrelated edit (C4).
 *   - every option's `correct` flag is preserved, so an existing
 *     multiple_correct question round-trips with all of its correct options (C5).
 */
export function toDraft(q: AuthoredQuestionLike): Draft {
  const a = q.authored;
  const type = typeof a.type === "string" ? a.type : "mcq";
  return {
    type,
    difficulty: typeof a.difficulty === "string" ? a.difficulty : "medium",
    marks: typeof a.marks === "number" ? a.marks : 1,
    topic: a.topic ?? null,
    text: a.question?.text ?? "",
    options:
      Array.isArray(a.options) && a.options.length >= 2
        ? a.options.map((o) => ({ id: o.id, text: o.text, correct: Boolean(o.correct) }))
        : emptyQuestion().options,
    answer: isBlankType(type) ? readAcceptedAnswers(a.answer) : (a.answer ?? true),
  };
}

/**
 * B4 — the set of types whose answer is a LIST of accepted alternatives.
 *
 * `short_answer` / `long_answer` are excluded deliberately: Practice accepts a
 * typed answer for them but never scores it against a rubric, so exposing an
 * "answer" box for them would imply a key that does not exist.
 */
export function isBlankType(type: string): boolean {
  return type === "fill_in_blank";
}

export function isSubjectiveType(type: string): boolean {
  return type === "short_answer" || type === "long_answer";
}

function collectAccepted(answer: unknown, keepBlank: boolean): string[] {
  const out: string[] = [];

  const push = (value: unknown) => {
    if (typeof value !== "string") return;
    const trimmed = value.trim();
    const blank = trimmed.length === 0;
    // A blank row is meaningless in a stored key, but it is the row an author is
    // currently typing into — see `readAcceptedAnswerRows`.
    if (blank && !keepBlank) return;
    if (blank) {
      out.push("");
      return;
    }
    // De-duplicate case-insensitively against what is already held, so two
    // entries the grader would collapse cannot both reach the editor.
    if (out.some((existing) => existing !== "" && existing.toLowerCase() === trimmed.toLowerCase())) {
      return;
    }
    out.push(trimmed);
  };

  if (typeof answer === "string") {
    push(answer);
  } else if (Array.isArray(answer)) {
    answer.forEach(push);
  } else if (isRecord(answer) && Array.isArray((answer as { accepted?: unknown }).accepted)) {
    ((answer as { accepted: unknown[] }).accepted).forEach(push);
  } else if (isRecord(answer)) {
    push((answer as { accepted?: unknown }).accepted);
  }

  return out;
}

/**
 * The STRICT list: the accepted answers that actually count.
 *
 * Reads any shape the snapshot may hold, tolerating the same forms as
 * `resolveFillInBlankKey` (bare string, array, `{ accepted }`), so a blank
 * authored by any route round-trips without losing answers. Blank entries and
 * case-insensitive duplicates are dropped, because the grader drops them too.
 *
 * This is the function to use for anything that becomes a STORED KEY.
 */
export function readAcceptedAnswers(answer: unknown): string[] {
  return collectAccepted(answer, false);
}

/**
 * The EDITOR list: one row per accepted answer, INCLUDING the blank one.
 *
 * Distinct from `readAcceptedAnswers` on purpose. `addAcceptedAnswer` appends an
 * empty string so the author has a row to type into; if the editor rendered the
 * strict list, that row would be filtered out immediately and "Add alternative"
 * would appear to do nothing. The strict list stays correct for the payload, so
 * a half-typed row is still discarded before it is stored.
 */
export function readAcceptedAnswerRows(answer: unknown): string[] {
  return collectAccepted(answer, true);
}

/**
 * B4 — the stored form for a blank's accepted answers.
 *
 * Returns a string array (the shape the grader and snapshot builder both use)
 * rather than the looser single-string form, and drops blank entries so a
 * half-typed row cannot become a key the grader then ignores.
 */
export function toAcceptedAnswerList(draft: Draft): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of readAcceptedAnswers(draft.answer)) {
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(raw);
  }
  return out;
}

/** Replaces one accepted answer in place. Operates on ROWS so blank rows survive. */
export function withAcceptedAnswer(draft: Draft, index: number, value: string): Draft {
  const list = readAcceptedAnswerRows(draft.answer);
  if (index < 0 || index >= list.length) return draft;
  const next = [...list];
  next[index] = value;
  return { ...draft, answer: next };
}

/** Appends an empty row so the author can add another accepted answer. */
export function addAcceptedAnswer(draft: Draft): Draft {
  return { ...draft, answer: [...readAcceptedAnswerRows(draft.answer), ""] };
}

/** Removes one accepted answer. */
export function removeAcceptedAnswer(draft: Draft, index: number): Draft {
  const list = readAcceptedAnswerRows(draft.answer);
  if (index < 0 || index >= list.length) return draft;
  return { ...draft, answer: list.filter((_, i) => i !== index) };
}

/**
 * Normalizes a numerical answer, PRESERVING its tolerance (C4) and any other
 * authored key such as `unit`, while guaranteeing `value`/`tolerance` are
 * numbers because the validator rejects non-numeric or negative tolerance.
 */
export function normalizeNumericalAnswer(answer: unknown): Record<string, unknown> {
  const base = isRecord(answer) ? answer : {};
  const value = typeof base.value === "number" ? base.value : Number(base.value ?? 0);
  const tolerance = typeof base.tolerance === "number" ? base.tolerance : 0;

  const out: Record<string, unknown> = { value, tolerance };
  for (const [key, v] of Object.entries(base)) {
    if (key !== "value" && key !== "tolerance") out[key] = v;
  }
  return out;
}

/**
 * Updates ONLY the numeric value, preserving `tolerance` and every other key.
 *
 * This is what the numerical input's onChange must call. The previous
 * implementation rebuilt the object as `{ value, tolerance: 0 }`, which silently
 * destroyed a non-zero tolerance on every keystroke.
 */
export function withNumericalValue(answer: unknown, value: number): Record<string, unknown> {
  const base = isRecord(answer) ? answer : {};
  return { ...base, value, tolerance: typeof base.tolerance === "number" ? base.tolerance : 0 };
}

/**
 * Builds the authored payload the API expects (the shared validator, not this
 * module, decides whether it is valid).
 *
 * B6.2 fidelity rules:
 *   - `topic` is echoed from the draft, never hard-coded to `null` (C6).
 *   - `options` is sent EXPLICITLY as `[]` for non-option types. This matters
 *     because the PATCH path MERGES the patch onto the existing authored
 *     question: omitting the key would leave stale MCQ options behind, so an
 *     explicit empty array is what actually clears them (C6).
 *   - the numerical answer is normalized with its tolerance intact (C4).
 *   - option-based types deliberately send NO `answer`: the key lives in
 *     `options[].correct` and `correctAnswer` is derived server-side, so sending
 *     the derived `correctAnswer` back would fight the derivation.
 */
export function toPayload(d: Draft): Record<string, unknown> {
  const base: Record<string, unknown> = {
    type: d.type,
    difficulty: d.difficulty,
    marks: Number(d.marks),
    question: { text: d.text },
    topic: d.topic ?? null,
  };

  if (isOptionType(d.type)) {
    base.options = d.options.map((o) => ({ id: o.id, text: o.text, correct: o.correct }));
    return base;
  }

  // Non-option type: clear obsolete option data so the stored snapshot matches
  // the selected question type.
  base.options = [];

  if (isBlankType(d.type)) {
    // B4: the accepted-answer list, de-duplicated and blank-free. This is the
    // exact shape the snapshot builder stores in `correctAnswer` and that
    // `resolveFillInBlankKey` reads back. Whitespace-only rows are dropped here
    // so a half-typed answer cannot become a key the grader silently ignores.
    base.answer = toAcceptedAnswerList(d);
    return base;
  }

  if (isSubjectiveType(d.type)) {
    /*
     * B4: a written answer has NO key in Practice. Sending `answer: null` is
     * explicit rather than omitting the key, because the PATCH path MERGES onto
     * the stored question — omitting would leave a key from a previous type
     * behind, which would then be compared against a typed essay.
     */
    base.answer = null;
    return base;
  }

  if (isKnownType(d.type)) {
    /*
     * B4: a LEGACY type (true_false / multiple_correct / numerical) that already
     * exists in a stored paper. Its answer is round-tripped EXACTLY as read, so
     * editing an unrelated field cannot destroy a numeric tolerance or a boolean
     * choice. Note `multiple_correct` is handled above by the option branch,
     * which is where its key lives.
     */
    if (d.type === "true_false") {
      base.answer = d.answer === true || d.answer === "true";
    } else if (d.type === "numerical") {
      base.answer = normalizeNumericalAnswer(d.answer);
    }
    return base;
  }

  // An unrecognised type is left with no answer rather than being coerced into a
  // numerical one; the validator is the authority and will report it.
  return base;
}

/** C5 / MCQ: exactly one correct option. */
export function setSingleCorrect(options: DraftOption[], index: number): DraftOption[] {
  return options.map((o, i) => ({ ...o, correct: i === index }));
}

/**
 * C5 / multiple_correct: toggles one option WITHOUT clearing the others.
 *
 * Deselecting every option is allowed to reach the validator, which rejects a
 * multiple_correct with no correct option. Failing loudly with the validator's
 * own message is preferred over silently re-selecting one the author did not
 * choose.
 */
export function toggleCorrect(options: DraftOption[], index: number): DraftOption[] {
  return options.map((o, i) => (i === index ? { ...o, correct: !o.correct } : o));
}

/** The correct option ids, in order — the value that must persist. */
export function correctOptionIds(options: DraftOption[]): string[] {
  return options.filter((o) => o.correct).map((o) => o.id);
}

/**
 * B2 — swaps one question within the list and returns BOTH the reordered list
 * and the exact id permutation to send to the reorder endpoint.
 *
 * Returning the permutation alongside the list removes the previous class of bug
 * where the list and the payload were derived by two separate ad-hoc code paths
 * that could disagree.
 */
export function moveQuestion<T extends { id: string }>(
  questions: T[],
  index: number,
  delta: number
): { questions: T[]; questionIds: string[] } | null {
  const target = index + delta;
  if (target < 0 || target >= questions.length) return null;

  const next = [...questions];
  const moved = next[index];
  next[index] = next[target];
  next[target] = moved;

  return { questions: next, questionIds: next.map((q) => q.id) };
}

/**
 * B2 — the single reconciliation point.
 *
 * After a successful mutation the server is authoritative: it returns the full
 * ordered question list in exactly the shape the server component renders, so
 * replacing local state with it is what guarantees the editor is synchronized
 * (including `orderNumber`, which the server renumbers).
 *
 * A failed mutation never reaches this function, and if a response somehow
 * carried no list the CURRENT state is kept rather than blanked — so a bad
 * response can never corrupt the editor.
 */
export function reconcileQuestions<T>(current: T[], serverQuestions: unknown): T[] {
  return Array.isArray(serverQuestions) ? (serverQuestions as T[]) : current;
}
