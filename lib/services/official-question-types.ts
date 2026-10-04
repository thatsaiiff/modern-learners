/**
 * THE authoritative question-type contract for OFFICIAL exams.
 *
 * WHY THIS FILE EXISTS
 *
 * Before this module the same seven question types were declared in at least five
 * places: the HTML importer's zod enum, `SUBJECTIVE_SNAPSHOT_TYPES` in
 * result-eligibility.service, `TYPED_SUBJECTIVE_SNAPSHOT_TYPES` in
 * typed-submission.service, the grading if-chain, and the Practice editor's
 * TYPES/LEGACY_TYPES. Two of those carried comments saying "kept in step with…"
 * — a comment is not an invariant. The two subjective lists in particular had to
 * agree for correctness: if eligibility required review for a type that
 * typed-submission did not create a submission for, a student's typed answer
 * could be published as an official zero.
 *
 * Everything now derives from here.
 *
 * SCOPE — OFFICIAL EXAMS ONLY
 *
 * This is the official-exam contract. Practice has a deliberately DIFFERENT and
 * narrower authoring surface (see components/practice/editor-state.ts): it
 * OFFERS only mcq / fill_in_blank / short_answer / long_answer, and keeps
 * true_false / multiple_correct / numerical readable for legacy papers without
 * offering them. That is an authoring POLICY layered on top of these types, not a
 * competing definition of them, so it imports from here rather than redeclaring.
 *
 * NAMING
 *
 * Snapshot `type` values are the lower-case strings below. The Prisma
 * `QuestionType` enum is UPPER-CASE and is a persistence concern only — the
 * importer maps between the two at a single site (see
 * officialTypeToQuestionTypeEnum). Nothing else in the codebase should compare
 * against an upper-case type string.
 */

import { QuestionType } from "@prisma/client";

/** Every question type an official exam may declare, in canonical order. */
export const OFFICIAL_QUESTION_TYPES = [
  "mcq",
  "true_false",
  "multiple_correct",
  "numerical",
  "fill_in_blank",
  "short_answer",
  "long_answer",
] as const;

export type OfficialQuestionType = (typeof OFFICIAL_QUESTION_TYPES)[number];

/**
 * Types that remain IMPORTABLE and READABLE for backward compatibility but are
 * not part of the supported official authoring surface.
 *
 * `image_based` exists in the Prisma enum and in previously-imported papers.
 * Removing it from the importer's accepted set would make an existing, previously
 * valid HTML paper fail to import — a silent backward-compatibility break for
 * content we did not write. It is accepted here, and it is graded as UNANSWERED
 * by the deterministic grader exactly as before; this change does not alter its
 * behaviour, only stops it being a hard validation error.
 */
export const LEGACY_IMPORTABLE_QUESTION_TYPES = ["image_based"] as const;

/** Everything the HTML importer will accept as a `type`. */
export const IMPORTABLE_QUESTION_TYPES = [
  ...OFFICIAL_QUESTION_TYPES,
  ...LEGACY_IMPORTABLE_QUESTION_TYPES,
] as const;

const OFFICIAL_TYPE_SET: ReadonlySet<string> = new Set(OFFICIAL_QUESTION_TYPES);

/**
 * Types graded by `evaluateQuestionAnswer` against a stored answer key. These
 * never reach the AI and never require teacher review — they resolve to official
 * marks at submit time.
 *
 * `fill_in_blank` is deterministic despite being typed: it is matched by exact
 * normalisation (fill-in-blank.service.ts), NOT by the AI. Treating it as
 * subjective would put it through a human review it does not need.
 */
export const DETERMINISTIC_QUESTION_TYPES = [
  "mcq",
  "true_false",
  "multiple_correct",
  "numerical",
  "fill_in_blank",
] as const;

/**
 * Types whose marks can only be settled by a human, and which therefore require a
 * completed review before a result may be published as official.
 *
 * ORDERED BY NOTHING IN PARTICULAR — membership is what matters. Short and long
 * answers are treated identically on purpose: a typed short answer is graded by
 * the same AI proposal + human review path as a long one, so gating only
 * `long_answer` let a short answer fall through the gate and be published as an
 * official zero with no evaluation and no review.
 *
 * `short_answer` vs `long_answer` is an AUTHORING distinction (one marks a
 * concise conceptual answer, the other a structured explanation). It is
 * deliberately NEVER inferred from answer length, prompt length, or marks — a
 * question that declares its type is trusted after schema validation.
 */
export const SUBJECTIVE_QUESTION_TYPES = ["short_answer", "long_answer"] as const;

const SUBJECTIVE_TYPE_SET: ReadonlySet<string> = new Set(SUBJECTIVE_QUESTION_TYPES);

/** True when `type` is one of the seven official types. */
export function isOfficialQuestionType(type: unknown): type is OfficialQuestionType {
  return typeof type === "string" && OFFICIAL_TYPE_SET.has(type);
}

/**
 * True when a snapshot `type` must be reviewed by a teacher before its marks are
 * official.
 *
 * This is the SINGLE definition of "subjective" for official exams. The result
 * eligibility gate and the typed-submission creator both read it, which is what
 * guarantees a type can never be gated for review without also having a
 * submission path that satisfies that gate.
 */
export function isSubjectiveSnapshotType(type: unknown): boolean {
  return typeof type === "string" && SUBJECTIVE_TYPE_SET.has(type);
}

/**
 * True when a question of this type must receive a TYPED_TEXT
 * SubjectiveSubmission. Same membership as subjective — an alias kept because
 * the submission creator reads better asking "is this a typed subjective type?"
 */
export function isTypedSubjectiveType(type: unknown): boolean {
  return isSubjectiveSnapshotType(type);
}

/** True when the type is graded deterministically from a stored answer key. */
export function isDeterministicQuestionType(type: unknown): boolean {
  return (
    typeof type === "string" &&
    (DETERMINISTIC_QUESTION_TYPES as readonly string[]).includes(type)
  );
}

/** True for the one typed-but-deterministic type. */
export function isFillInBlankType(type: unknown): boolean {
  return type === "fill_in_blank";
}

/**
 * Normalises an untrusted type string to its canonical lower-case form.
 *
 * Returns null for anything not in the contract. Callers MUST treat null as
 * "reject" and never coerce it to a default — silently guessing a type is how a
 * question ends up graded by the wrong rule. The importer surfaces null as a
 * validation error; the grader treats an unknown type as ungradeable.
 */
export function normaliseOfficialQuestionType(type: unknown): OfficialQuestionType | null {
  if (typeof type !== "string") return null;
  const lowered = type.trim().toLowerCase();
  return OFFICIAL_TYPE_SET.has(lowered) ? (lowered as OfficialQuestionType) : null;
}

/**
 * Maps a contract type to the Prisma enum value persisted on `Question.questionType`.
 *
 * The ONLY sanctioned upper-case mapping in the codebase. Typed with an explicit
 * exhaustive check so that adding a type to the contract without teaching this
 * function about it is a COMPILE ERROR rather than a silent `undefined` written
 * to the database.
 */
export function officialTypeToQuestionTypeEnum(
  type: OfficialQuestionType | (typeof LEGACY_IMPORTABLE_QUESTION_TYPES)[number]
): QuestionType {
  switch (type) {
    case "mcq":
      return QuestionType.MCQ;
    case "true_false":
      return QuestionType.TRUE_FALSE;
    case "multiple_correct":
      return QuestionType.MULTIPLE_CORRECT;
    case "numerical":
      return QuestionType.NUMERICAL;
    case "fill_in_blank":
      return QuestionType.FILL_IN_BLANK;
    case "short_answer":
      return QuestionType.SHORT_ANSWER;
    case "long_answer":
      return QuestionType.LONG_ANSWER;
    case "image_based":
      // Legacy-importable only. Mapped so previously-authored papers keep
      // round-tripping; it is not offered as a new authoring type.
      return QuestionType.IMAGE_BASED;
    default: {
      // Exhaustiveness guard. `type` is never at runtime outside the contract,
      // so this only fires if the two definitions drift.
      const unreachable: never = type;
      throw new Error(`Unhandled official question type: ${String(unreachable)}`);
    }
  }
}