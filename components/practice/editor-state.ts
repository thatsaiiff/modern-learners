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

export const TYPES = ["mcq", "true_false", "multiple_correct", "numerical"] as const;

export type EditorQuestionType = (typeof TYPES)[number];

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
   * C4: for `numerical` this is the whole answer object
   * (`{ value, tolerance, ... }`), never just the value.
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
  return {
    type: typeof a.type === "string" ? a.type : "mcq",
    difficulty: typeof a.difficulty === "string" ? a.difficulty : "medium",
    marks: typeof a.marks === "number" ? a.marks : 1,
    topic: a.topic ?? null,
    text: a.question?.text ?? "",
    options:
      Array.isArray(a.options) && a.options.length >= 2
        ? a.options.map((o) => ({ id: o.id, text: o.text, correct: Boolean(o.correct) }))
        : emptyQuestion().options,
    answer: a.answer ?? true,
  };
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

  if (d.type === "true_false") {
    base.answer = d.answer === true || d.answer === "true";
  } else {
    base.answer = normalizeNumericalAnswer(d.answer);
  }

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
