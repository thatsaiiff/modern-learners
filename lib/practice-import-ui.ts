import type { DetectablePracticeType, DetectedQuestion } from "@/lib/services/practice-import-detection.service";

/**
 * P2d — client-side logic for the Practice import wizard.
 *
 * WHY THIS EXISTS AS A SEPARATE MODULE
 *
 * There is no browser E2E in this repo, so component logic that is never
 * extracted is never verified. Everything that DECIDES something lives here as
 * pure functions, and the page component only renders their results. That is what
 * makes the wizard's behaviour testable at all.
 *
 * WHAT THIS MODULE MUST NOT DO
 *
 * It must not parse, classify, or sanitise anything. Every fact it uses arrives
 * already decided from the server (`DetectedQuestion`). The server stays
 * authoritative: this file's job is only to work out what the student still has
 * to confirm, and to build the final payload. If this module and the server ever
 * disagree, the server wins and the create call fails loudly — which is the
 * correct direction for a security-relevant boundary.
 */

export const TYPE_LABELS: Record<DetectablePracticeType, string> = {
  mcq: "MCQ",
  fill_in_blank: "Fill in the Blank",
  short_answer: "Short Answer",
  long_answer: "Long Answer",
};

/** Types a student may choose between when the backend reports an ambiguity. */
export const SHORT_OR_LONG: DetectablePracticeType[] = ["short_answer", "long_answer"];

export interface DraftOption {
  key: string;
  text: string;
  correct: boolean;
}

/**
 * The student's working state for one previewed question.
 *
 * `type` is null ONLY while an ambiguity is unresolved. It is never defaulted,
 * because silently pre-selecting a type is exactly the failure this wizard
 * exists to prevent.
 */
export interface QuestionDraft {
  type: DetectablePracticeType | null;
  marks: number;
  options: DraftOption[];
  acceptedAnswers: string[];
}

export type Drafts = Record<number, QuestionDraft>;

/**
 * Why a question still needs attention before the paper can be created.
 *
 * `null` in the array means it is ready.
 */
export type BlockerReason =
  | "TYPE_UNRESOLVED"
  | "MCQ_NO_CORRECT_OPTION"
  | "MCQ_TOO_FEW_OPTIONS"
  | "FILL_NO_ACCEPTED_ANSWER"
  | "EMPTY_TEXT"
  | "INVALID_MARKS"
  | "OPTIONS_ON_NON_MCQ"
  | "ANSWERS_ON_NON_BLANK";

export interface QuestionIssue {
  questionIndex: number;
  reasons: BlockerReason[];
}

/**
 * Seed a draft from a detected question.
 *
 * A confidently detected type is carried through. An ambiguous one starts as
 * `type: null` — the student must choose, and nothing is pre-selected for them.
 */
export function draftFromDetected(q: DetectedQuestion): QuestionDraft {
  const detectedType =
    q.detected.kind === "resolved" ? q.detected.type : null;

  return {
    type: detectedType,
    // Marks come from the server. When the author declared none, the server has
    // already defaulted it, and that is surfaced to the student rather than
    // guessed at here.
    marks: q.marks,
    options: q.options.map((o) => ({ key: o.key, text: o.text, correct: o.correct })),
    acceptedAnswers: [],
  };
}

export function seedDrafts(questions: DetectedQuestion[]): Drafts {
  const drafts: Drafts = {};
  for (const q of questions) {
    drafts[q.index] = draftFromDetected(q);
  }
  return drafts;
}

/** All reasons a single draft is not yet ready to save. */
export function blockersFor(
  question: Pick<DetectedQuestion, "index" | "text">,
  draft: QuestionDraft
): BlockerReason[] {
  const reasons: BlockerReason[] = [];

  if (!draft.type) reasons.push("TYPE_UNRESOLVED");
  if (!question.text.trim()) reasons.push("EMPTY_TEXT");
  if (!Number.isInteger(draft.marks) || draft.marks < 1 || draft.marks > 100) {
    reasons.push("INVALID_MARKS");
  }

  const type = draft.type;

  if (type === "mcq") {
    const options = draft.options.filter((o) => o.text.trim());
    if (options.length < 2) reasons.push("MCQ_TOO_FEW_OPTIONS");
    // Exactly one: zero leaves the question unmarkable, two is not an mcq.
    if (options.filter((o) => o.correct).length !== 1) {
      reasons.push("MCQ_NO_CORRECT_OPTION");
    }
  } else if (type === "fill_in_blank") {
    if (draft.acceptedAnswers.filter((a) => a.trim()).length === 0) {
      reasons.push("FILL_NO_ACCEPTED_ANSWER");
    }
  }

  // Keep what is stored identical to what the student sees. Options on a
  // non-MCQ, or accepted answers on a non-blank, would be silently dropped by the
  // server, so the UI refuses them instead of showing a lie.
  if (type && type !== "mcq" && draft.options.some((o) => o.text.trim())) {
    reasons.push("OPTIONS_ON_NON_MCQ");
  }
  if (type && type !== "fill_in_blank" && draft.acceptedAnswers.some((a) => a.trim())) {
    reasons.push("ANSWERS_ON_NON_BLANK");
  }

  return reasons;
}

/** Every not-yet-ready question, with the reasons, in document order. */
export function collectIssues(
  questions: Pick<DetectedQuestion, "index" | "text">[],
  drafts: Drafts
): QuestionIssue[] {
  return questions
    .map((q) => {
      const draft = drafts[q.index];
      if (!draft) {
        return { questionIndex: q.index, reasons: ["TYPE_UNRESOLVED"] as BlockerReason[] };
      }
      return { questionIndex: q.index, reasons: blockersFor(q, draft) };
    })
    .filter((i) => i.reasons.length > 0);
}

/**
 * The one gate for the create button.
 *
 * A paper cannot be created while ANY question is unresolved — not just the
 * ambiguous ones, because an MCQ with no correct option is equally unmarkable.
 */
export function canCreate(
  questions: Pick<DetectedQuestion, "index" | "text">[],
  drafts: Drafts
): boolean {
  return questions.length > 0 && collectIssues(questions, drafts).length === 0;
}

export interface CreatePayloadQuestion {
  text: string;
  type: DetectablePracticeType;
  marks: number;
  options?: Array<{ key: string; text: string; correct: boolean }>;
  acceptedAnswers?: string[];
}

export interface CreatePayload {
  mode: "create";
  title: string;
  durationMinutes: number;
  questions: CreatePayloadQuestion[];
}

/**
 * Build the create request body from the student's drafts.
 *
 * Returns null when anything is unresolved. Callers must treat null as "still
 * editing", never as "send an empty request" — the server rejects it anyway, but
 * a null here is what keeps the button disabled.
 *
 * Note it sends ONLY fields the resolved type actually needs, so the payload
 * cannot contradict itself (options on a short answer, and so on).
 */
export function buildCreatePayload(input: {
  questions: Pick<DetectedQuestion, "index" | "text">[];
  drafts: Drafts;
  title: string;
  durationMinutes: number;
}): CreatePayload | null {
  const { questions, drafts, title, durationMinutes } = input;

  if (!title.trim()) return null;
  if (!canCreate(questions, drafts)) return null;

  return {
    mode: "create",
    title: title.trim(),
    durationMinutes,
    questions: questions.map((q) => {
      const draft = drafts[q.index];
      // Safe: canCreate already proved a draft exists and type is non-null.
      const type = draft.type as DetectablePracticeType;

      const base = { text: q.text, type, marks: draft.marks };

      if (type === "mcq") {
        return {
          ...base,
          options: draft.options
            .filter((o) => o.text.trim())
            .map((o) => ({ key: o.key, text: o.text, correct: o.correct })),
        };
      }

      if (type === "fill_in_blank") {
        return {
          ...base,
          acceptedAnswers: draft.acceptedAnswers.map((a) => a.trim()).filter(Boolean),
        };
      }

      return base;
    }),
  };
}

/**
 * Apply a student's type choice, clearing fields the new type cannot hold.
 *
 * Switching to a non-MCQ drops options and switching away from a blank drops
 * accepted answers, so the draft never carries data the create step would reject
 * with OPTIONS_ON_NON_MCQ. Clearing is done here rather than at create time so
 * what the student sees is what will be sent.
 */
export function applyTypeChoice(
  drafts: Drafts,
  index: number,
  type: DetectablePracticeType
): Drafts {
  const current = drafts[index];
  if (!current) return drafts;

  const next: QuestionDraft = { ...current, type };

  if (type !== "mcq") next.options = [];
  if (type !== "fill_in_blank") next.acceptedAnswers = [];

  return { ...drafts, [index]: next };
}

/** The candidate types offered for a question the backend could not resolve. */
export function candidatesFor(q: DetectedQuestion): DetectablePracticeType[] {
  if (q.detected.kind === "ambiguous") return q.detected.candidates;
  return [];
}

/** Human-readable, plain-language explanation for a blocker. */
export function describeBlocker(reason: BlockerReason): string {
  switch (reason) {
    case "TYPE_UNRESOLVED":
      return "Choose the question type.";
    case "MCQ_NO_CORRECT_OPTION":
      return "Mark exactly one option as the correct answer.";
    case "MCQ_TOO_FEW_OPTIONS":
      return "A multiple-choice question needs at least 2 options.";
    case "FILL_NO_ACCEPTED_ANSWER":
      return "Add the answer(s) this blank accepts, so it can be marked.";
    case "EMPTY_TEXT":
      return "This question has no text.";
    case "INVALID_MARKS":
      return "Marks must be a whole number between 1 and 100.";
    case "OPTIONS_ON_NON_MCQ":
      return "This type cannot have options. Clear them or change the type.";
    case "ANSWERS_ON_NON_BLANK":
      return "Only fill-in-the-blank questions can have accepted answers.";
  }
}
/**
 * ── Step indicator ───────────────────────────────────────────────────────────
 *
 * The wizard has three real screens, not five: paste, review, created. The
 * five-step vocabulary is DERIVED from state rather than faked with extra screens
 * a student would click through without meaning:
 *
 *   1 Import   nothing loaded yet
 *   2 Preview  the server's verdict is on screen and nothing has been decided
 *   3 Resolve  something is outstanding, so the student must act
 *   4 Review   nothing is outstanding, so the paper can be created
 *   5 Created  done
 *
 * Steps 3 and 4 are the SAME screen. The indicator is what tells a student
 * whether they are looking at something that still needs their input or
 * something they are about to create, which is genuinely useful rather than
 * decorative.
 */
export type ImportStep = 1 | 2 | 3 | 4 | 5;

export const IMPORT_STEP_LABELS: Record<ImportStep, string> = {
  1: "Import",
  2: "Preview",
  3: "Resolve",
  4: "Review",
  5: "Created",
};

export function deriveImportStep(input: {
  step: "input" | "preview" | "created";
  questions: number;
  ready: boolean;
}): ImportStep {
  if (input.step === "created") return 5;
  if (input.step === "input") return 1;
  if (input.questions === 0) return 2;
  return input.ready ? 4 : 3;
}

/** True once a step is behind the student and needs no further attention. */
export function isStepComplete(current: ImportStep, step: ImportStep): boolean {
  return step < current;
}
