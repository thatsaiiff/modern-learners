/**
 * B3/B4 — Practice question delivery sanitizer.
 *
 * CRITICAL SECURITY MODULE.
 *
 * The authoritative question snapshot stores the answer key and rubric. As of B4
 * that snapshot lives in `PracticeAttemptQuestion.questionSnapshot` (the
 * immutable per-attempt copy), which is the single source for delivery, grading
 * and result rendering. It is persisted intact because grading needs the key, but
 * it must NEVER reach a student.
 *
 * The official exam domain solves this structurally: `startExamAttempt`
 * (lib/services/exam-attempt.service.ts) writes a SEPARATE, pre-sanitized
 * `AttemptQuestion.questionSnapshot`. Practice deliberately diverges: its
 * snapshot keeps the full key so historical grading is reproducible even after
 * the paper is edited, which means the sanitizer here — not a second sanitized
 * copy — is the barrier. That is why it is written as an explicit allowlist
 * rather than a denylist: a denylist silently leaks any answer-key field we
 * failed to anticipate.
 *
 * Design rules:
 *  - PURE. No Prisma, no I/O, no mutation of the input.
 *  - Allowlist. Only known-safe keys are copied; everything else is dropped.
 *  - Explicitly removes: answer, correctAnswer, explanation, evaluation.rubric,
 *    and the per-option `correct` flag, at any nesting depth.
 */

/** A question snapshot as stored in the Practice domain. */
export type PracticeQuestionSnapshot = Record<string, unknown>;

/** The student-safe projection of a Practice question. */
export interface DeliveredPracticeQuestion {
  /** 1-based position, matching PracticePaperQuestion.orderNumber. */
  questionIndex: number;
  customId: string | null;
  type: string | null;
  topic: string | null;
  chapter: string | null;
  difficulty: string | null;
  marks: number;
  question: { text: string; image?: { src: string; alt?: string } };
  options: Array<{ id: string; text: string }>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * Keys that must never be emitted, in any casing. Used as a belt-and-braces
 * guard on top of the allowlist so that a future field added to the allowlist
 * by mistake still cannot carry answer-key data.
 */
const FORBIDDEN_KEY_PATTERNS = [
  "answer",
  "answers",
  "correctanswer",
  "correct",
  "explanation",
  "explanations",
  "rubric",
  "evaluation",
  "solution",
  "answerkey",
  "markingscheme",
  "markingcriteria",
  "expectedanswer",
];

/**
 * Normalizes a key for comparison: lowercase, separators removed.
 * "markingScheme", "marking_scheme" and "MARKING SCHEME" all collapse to
 * "markingscheme".
 */
function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[\s_-]/g, "");
}

// The set is normalized at construction so a pattern containing a separator can
// never silently become unmatchable.
const FORBIDDEN_KEYS = new Set(FORBIDDEN_KEY_PATTERNS.map(normalizeKey));

function hasForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(normalizeKey(key));
}

/**
 * Strips answer-key data from an arbitrary nested value.
 *
 * Recurses so that a rubric nested inside `evaluation.rubric.criteria[].answer`
 * cannot survive merely by being deeper than the top-level allowlist. Also
 * removes any key whose name itself looks like answer-key material.
 */
function stripSensitive(value: unknown, depth = 0): unknown {
  if (depth > 12) return null;

  if (Array.isArray(value)) {
    return value.map((item) => stripSensitive(item, depth + 1));
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (hasForbiddenKey(key)) continue;
      out[key] = stripSensitive(inner, depth + 1);
    }
    return out;
  }

  return value;
}

/**
 * Projects a stored question snapshot into the student-safe payload.
 *
 * Never mutates `snapshot`. Always returns a newly constructed object, so a
 * caller cannot accidentally write the sanitized version back to the database.
 */
export function sanitizePracticeQuestionForDelivery(
  snapshot: unknown,
  questionIndex: number,
  fallbackMarks = 1
): DeliveredPracticeQuestion {
  const snap = isPlainObject(snapshot) ? snapshot : {};

  const rawQuestion = isPlainObject(snap.question) ? snap.question : {};
  const questionText = asString(rawQuestion.text) ?? "";

  const image = isPlainObject(rawQuestion.image)
    ? (() => {
        const src = asString(rawQuestion.image!.src);
        if (!src) return undefined;
        const alt = asString(rawQuestion.image!.alt);
        return alt ? { src, alt } : { src };
      })()
    : undefined;

  // Options: keep id + text only. `correct` is dropped unconditionally.
  const options = Array.isArray(snap.options)
    ? snap.options.filter(isPlainObject).map((opt) => ({
        id: asString(opt.id) ?? "",
        text: asString(opt.text) ?? "",
      }))
    : [];

  const marksRaw = snap.marks;
  const marks =
    typeof marksRaw === "number" && Number.isFinite(marksRaw) && marksRaw > 0
      ? marksRaw
      : fallbackMarks;

  return {
    questionIndex,
    customId: asString(snap.customId),
    type: asString(snap.type),
    topic: asString(snap.topic),
    chapter: asString(snap.chapter),
    difficulty: asString(snap.difficulty),
    marks,
    question: image ? { text: questionText, image } : { text: questionText },
    options,
  };
}

/**
 * Sanitizes a list of stored question rows into an ordered student-safe list.
 *
 * B4: the caller supplies rows derived from `PracticeAttemptQuestion`, passing
 * `displayOrder` as `orderNumber` so the delivered `questionIndex` continues to
 * equal `displayOrder` and the B3 client contract is unchanged.
 *
 * Ordering is by `orderNumber` ascending, and the delivered `questionIndex` is
 * derived from that ordering so it always matches the order the student sees.
 */
export function sanitizePracticeQuestionsForDelivery(
  rows: Array<{ orderNumber: number; marks: number; questionSnapshot: unknown }>
): DeliveredPracticeQuestion[] {
  return [...rows]
    .sort((a, b) => a.orderNumber - b.orderNumber)
    .map((row, idx) =>
      sanitizePracticeQuestionForDelivery(row.questionSnapshot, idx + 1, row.marks)
    );
}

/**
 * Returns the student's own stored answer for a question, in the shape the
 * runner submits. Contains no authoritative data — it is pure student input.
 */
export function serializeStudentAnswer(answer: {
  selectedOptions?: unknown;
  answerText?: string | null;
  numericAnswer?: number | null;
} | null): { selectedOptions: string[]; answerText: string | null; numericAnswer: number | null } {
  return {
    selectedOptions: asStringArray(answer?.selectedOptions),
    answerText: answer?.answerText ?? null,
    numericAnswer: typeof answer?.numericAnswer === "number" ? answer.numericAnswer : null,
  };
}

/**
 * Deep-removes answer-key material from an arbitrary object. Exported for the
 * result view, which builds question-level performance objects that must never
 * carry a rubric or correct answer.
 */
export function stripAnswerKeyDeep<T>(value: T): T {
  return stripSensitive(value) as T;
}
