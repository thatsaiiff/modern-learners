/**
 * B5 — Practice question validation (pure, extraction only).
 *
 * WHY THIS EXISTS
 * The answer-correctness rules for Practice questions currently exist only as
 * inline `if/else` branches inside the HTML importer's per-question loop
 * (lib/services/exam-importer.service.ts:222-253). They are not exported, so they
 * cannot be reused by an authoring API. Worse, the only per-question validation
 * on the *direct create* path is route-level Zod that is materially weaker:
 *
 *   - `type` and `difficulty` are free-form strings (app/api/papers/route.ts:20)
 *   - `answer` is `z.any()` — completely unvalidated (app/api/papers/route.ts:29)
 *   - `options` is optional, so an MCQ can be authored with zero options
 *   - `option.correct` is OPTIONAL there, but REQUIRED in `importedOptionSchema`
 *   - option-id uniqueness is never checked anywhere in the repository
 *   - `totalMarks` may disagree with the sum of question marks
 *
 * This module centralises those rules so authoring has one authoritative gate.
 *
 * DELIBERATE SCOPE: EXTRACTION, NOT WIRING
 * The importer is intentionally NOT rewired in this commit, so no application
 * behaviour changes. A later commit switches the authoring service (and then the
 * importer) onto these functions. Until then the importer keeps its inline copy.
 * Do not assume calling these functions affects existing imports.
 *
 * PURITY CONTRACT
 * No Prisma, no filesystem, no HTTP, no AI, no clock, no randomness, no
 * mutation of the input. Given the same input it returns the same output,
 * including error ordering. The only import is `import type`, which is erased at
 * compile time, so this module has NO runtime dependency on the importer (and
 * therefore none on cheerio, Prisma, or question-paper.service).
 *
 * TYPE VOCABULARY
 * Deliberately reuses the established lowercase string types from
 * `ImportedQuestion` rather than inventing a second, incompatible model. Note
 * these differ from the Prisma enums `QuestionType`/`QuestionDifficulty`, which
 * are UPPERCASE — that is a pre-existing repo inconsistency, not something this
 * module introduces or resolves.
 */

/**
 * Importable question types. Mirrors `importedQuestionSchema`'s z.enum exactly
 * (exam-importer.service.ts:17-28) so a paper accepted here is accepted by the
 * importer's structural validation, and vice versa.
 */
export const PRACTICE_IMPORTABLE_QUESTION_TYPES = [
  "mcq",
  "true_false",
  "multiple_correct",
  "numerical",
  "fill_in_blank",
  "short_answer",
  "long_answer",
  "image_based",
] as const;

export type PracticeImportableQuestionType = (typeof PRACTICE_IMPORTABLE_QUESTION_TYPES)[number];

export const PRACTICE_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type PracticeDifficulty = (typeof PRACTICE_DIFFICULTIES)[number];

/**
 * Types Practice can auto-grade server-side today.
 *
 * Kept deliberately in lockstep with `validateAnswerShape`
 * (practice-attempt.service.ts:513-545), which is the only thing that decides
 * whether an answer can be stored. If that list changes, this one must change
 * with it, or a paper could validate here yet be impossible to answer.
 */
export const PRACTICE_AUTO_GRADED_QUESTION_TYPES = [
  "mcq",
  "true_false",
  "multiple_correct",
  "numerical",
  // Typed short answer. Deterministic, exactly like the official type: graded by
  // the shared grader on answerText, never by the AI.
  "fill_in_blank",
  // Typed long/short answer. Practice never runs the AI evaluator, so these are
  // "auto-graded" only in the sense that Practice ACCEPTS a typed answer and
  // records it. Marks come from the attempt snapshot's own key where one exists
  // and are otherwise left for the student to self-assess in the result view.
  // Deliberately NOT scored against a rubric in Practice: Practice is isolated
  // from official grading, and introducing an AI path here would create a second
  // evaluation surface with no review gate.
  "long_answer",
  "short_answer",
] as const;

export type PracticeAutoGradedQuestionType =
  (typeof PRACTICE_AUTO_GRADED_QUESTION_TYPES)[number];

/** Question types that are importable but NOT auto-graded by Practice yet. */
export const PRACTICE_DEFERRED_GRADING_TYPES = PRACTICE_IMPORTABLE_QUESTION_TYPES.filter(
  (t): t is Exclude<PracticeImportableQuestionType, PracticeAutoGradedQuestionType> =>
    !(PRACTICE_AUTO_GRADED_QUESTION_TYPES as readonly string[]).includes(t)
);

/**
 * Reuses the importer's existing question schema type rather than declaring a
 * second, parallel domain model.
 *
 * `import type` is erased at compile time, so this creates NO runtime dependency
 * on the importer (and therefore none on cheerio, Prisma, or
 * question-paper.service). The alias is exported so authoring code can type a
 * *well-formed* question when it wants strictness, while
 * `validatePracticeQuestion` still accepts `unknown` for the hostile-input path.
 */
export type { ImportedQuestion as ValidatedPracticeQuestionInput } from "./exam-importer.service";

/**
 * Loose, defensive input shape for callers that are validating data they do not
 * yet trust. Every field is `unknown` so that none of the runtime guards in this
 * module can be bypassed by the type system.
 */
export type UntrustedPracticeQuestionInput = Record<string, unknown>;

/** Stable machine-readable codes, so an authoring UI can branch without string matching. */
export const PRACTICE_QUESTION_ISSUE = {
  NOT_AN_OBJECT: "NOT_AN_OBJECT",
  /** Set-level structural failures. `questionNumber` is 0 for these. */
  QUESTIONS_NOT_ARRAY: "QUESTIONS_NOT_ARRAY",
  QUESTIONS_EMPTY: "QUESTIONS_EMPTY",
  TYPE_MISSING: "TYPE_MISSING",
  TYPE_UNSUPPORTED: "TYPE_UNSUPPORTED",
  DIFFICULTY_INVALID: "DIFFICULTY_INVALID",
  TEXT_MISSING: "TEXT_MISSING",
  TEXT_INVALID: "TEXT_INVALID",
  MARKS_INVALID: "MARKS_INVALID",
  OPTIONS_MISSING: "OPTIONS_MISSING",
  OPTIONS_NOT_ARRAY: "OPTIONS_NOT_ARRAY",
  OPTIONS_TOO_FEW: "OPTIONS_TOO_FEW",
  OPTION_NOT_AN_OBJECT: "OPTION_NOT_AN_OBJECT",
  OPTION_ID_MISSING: "OPTION_ID_MISSING",
  OPTION_TEXT_MISSING: "OPTION_TEXT_MISSING",
  OPTION_CORRECT_INVALID: "OPTION_CORRECT_INVALID",
  OPTION_ID_DUPLICATE: "OPTION_ID_DUPLICATE",
  OPTION_CORRECT_COUNT_ZERO: "OPTION_CORRECT_COUNT_ZERO",
  OPTION_CORRECT_COUNT_MULTIPLE: "OPTION_CORRECT_COUNT_MULTIPLE",
  ANSWER_MISSING: "ANSWER_MISSING",
  ANSWER_NOT_BOOLEAN: "ANSWER_NOT_BOOLEAN",
  ANSWER_NOT_NUMERIC: "ANSWER_NOT_NUMERIC",
  ANSWER_VALUE_INVALID: "ANSWER_VALUE_INVALID",
  ANSWER_TOLERANCE_INVALID: "ANSWER_TOLERANCE_INVALID",
  ANSWER_UNIT_INVALID: "ANSWER_UNIT_INVALID",
  /** A fill_in_blank with no usable accepted answer, or a malformed key. */
  ANSWER_BLANK_KEY_INVALID: "ANSWER_BLANK_KEY_INVALID",
} as const;

export type PracticeQuestionIssueCode =
  (typeof PRACTICE_QUESTION_ISSUE)[keyof typeof PRACTICE_QUESTION_ISSUE];

export interface PracticeQuestionIssue {
  code: PracticeQuestionIssueCode;
  /** 1-based position, matching the importer's "Question #N" convention. */
  questionNumber: number;
  /** Echoed for diagnostics only; may be an empty string for hostile input. */
  questionId: string;
  message: string;
  /** Zero-based option index, when the issue is option-scoped. */
  optionIndex?: number;
}

export type PracticeQuestionWarningCode =
  | "DEFERRED_GRADING_TYPE"
  | "QUESTION_ID_MISSING"
  | "QUESTION_ID_DUPLICATE"
  | "TOTAL_MARKS_MISMATCH";

export interface PracticeQuestionWarning {
  code: PracticeQuestionWarningCode;
  /** 1-based position, matching the importer's "Question #N" convention. */
  questionNumber?: number;
  /** Echoed for diagnostics only; may be an empty string for hostile input. */
  questionId?: string;
  message: string;
  /** Present only for TOTAL_MARKS_MISMATCH. */
  declared?: number;
  calculated?: number;
}

export interface PracticeQuestionValidationResult {
  isValid: boolean;
  errors: PracticeQuestionIssue[];
  /** Non-fatal advisories, e.g. "importable but not auto-graded by Practice yet". */
  warnings: PracticeQuestionWarning[];
}

export interface PracticeQuestionSetValidationResult {
  isValid: boolean;
  errors: PracticeQuestionIssue[];
  warnings: PracticeQuestionWarning[];
  /** Sum of per-question marks, useful for a counter recomputation. */
  calculatedMarks: number;
  questionCount: number;
}

type UnknownRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function issue(
  code: PracticeQuestionIssueCode,
  questionNumber: number,
  questionId: string,
  message: string,
  optionIndex?: number
): PracticeQuestionIssue {
  return optionIndex === undefined
    ? { code, questionNumber, questionId, message }
    : { code, questionNumber, questionId, message, optionIndex };
}

/**
 * Validates the numerical answer shape.
 *
 * The importer's Zod union is `boolean | number | { value, unit?, tolerance? }`,
 * so a numerical question could legally declare `answer: true` and pass
 * structural validation — yet `evaluateQuestionAnswer` (grading.service.ts:196)
 * would then read a non-numeric expected value. This closes that gap.
 */
function validateNumericalAnswer(
  answer: unknown,
  questionNumber: number,
  questionId: string
): PracticeQuestionIssue[] {
  if (answer === undefined || answer === null) {
    return [
      issue(
        PRACTICE_QUESTION_ISSUE.ANSWER_MISSING,
        questionNumber,
        questionId,
        "Numerical question must specify an answer value."
      ),
    ];
  }

  if (isFiniteNumber(answer)) {
    return [];
  }

  if (!isPlainObject(answer)) {
    return [
      issue(
        PRACTICE_QUESTION_ISSUE.ANSWER_NOT_NUMERIC,
        questionNumber,
        questionId,
        "Numerical answer must be a number or an object with a numeric `value`."
      ),
    ];
  }

  const errors: PracticeQuestionIssue[] = [];

  if (!isFiniteNumber(answer.value)) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.ANSWER_VALUE_INVALID,
        questionNumber,
        questionId,
        "Numerical answer object must have a finite numeric `value`."
      )
    );
  }

  if (answer.tolerance !== undefined && answer.tolerance !== null) {
    if (!isFiniteNumber(answer.tolerance) || answer.tolerance < 0) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.ANSWER_TOLERANCE_INVALID,
          questionNumber,
          questionId,
          "Numerical answer `tolerance` must be a number greater than or equal to 0."
        )
      );
    }
  }

  if (answer.unit !== undefined && answer.unit !== null && typeof answer.unit !== "string") {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.ANSWER_UNIT_INVALID,
        questionNumber,
        questionId,
        "Numerical answer `unit` must be a string."
      )
    );
  }

  return errors;
}

/**
 * Validates the options array for types that require options.
 *
 * Enforces the rules the direct authoring path currently lacks: options must be
 * an array of well-formed objects with a REQUIRED boolean `correct`, and option
 * ids must be unique within the question. Uniqueness matters because
 * `evaluateQuestionAnswer` resolves an MCQ by matching the selected option id
 * against `options[].correct` (grading.service.ts:117-121) — a duplicate id makes
 * the correct answer ambiguous. Comparison is case-sensitive to match the
 * grader's exact `===` semantics.
 *
 * `mcqExpectation` distinguishes single-correct (MCQ) from at-least-one
 * (multiple_correct).
 */
function validateOptions(
  options: unknown,
  questionNumber: number,
  questionId: string,
  type: string,
  expectation: "exactly_one" | "at_least_one"
): PracticeQuestionIssue[] {
  if (options === undefined || options === null) {
    return [
      issue(
        PRACTICE_QUESTION_ISSUE.OPTIONS_MISSING,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): ${type} must provide options.`
      ),
    ];
  }

  if (!Array.isArray(options)) {
    return [
      issue(
        PRACTICE_QUESTION_ISSUE.OPTIONS_NOT_ARRAY,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): options must be an array.`
      ),
    ];
  }

  if (options.length < 2) {
    return [
      issue(
        PRACTICE_QUESTION_ISSUE.OPTIONS_TOO_FEW,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): ${type} must provide at least 2 options.`
      ),
    ];
  }

  const errors: PracticeQuestionIssue[] = [];
  const seenOptionIds = new Set<string>();
  let correctCount = 0;

  options.forEach((option, index) => {
    if (!isPlainObject(option)) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_NOT_AN_OBJECT,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): option #${index + 1} must be an object.`,
          index
        )
      );
      return;
    }

    const optionId = isNonEmptyString(option.id) ? option.id : "";
    if (!optionId) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_ID_MISSING,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): option #${index + 1} is missing a non-empty \`id\`.`,
          index
        )
      );
    } else if (seenOptionIds.has(optionId)) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_ID_DUPLICATE,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): duplicate option id "${optionId}" at option #${index + 1}.`,
          index
        )
      );
    } else {
      seenOptionIds.add(optionId);
    }

    if (!isNonEmptyString(option.text)) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_TEXT_MISSING,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): option #${index + 1} must have non-empty \`text\`.`,
          index
        )
      );
    }

    if (typeof option.correct !== "boolean") {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_INVALID,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): option #${index + 1} must have a boolean \`correct\` flag.`,
          index
        )
      );
      return;
    }

    if (option.correct === true) correctCount += 1;
  });

  if (expectation === "exactly_one") {
    if (correctCount === 0) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_COUNT_ZERO,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): Missing correct answer for MCQ.`
        )
      );
    } else if (correctCount > 1) {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_COUNT_MULTIPLE,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): Multiple correct answers found for MCQ. Single MCQ must have exactly 1 correct option.`
        )
      );
    }
  } else if (correctCount === 0) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.OPTION_CORRECT_COUNT_ZERO,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): Multiple Correct question must have at least 1 correct option marked.`
      )
    );
  }

  return errors;
}

/**
 * Validates one Practice question.
 *
 * Accepts `unknown` on purpose: this is a validation boundary, and the weaker
 * direct-create path means a caller can genuinely hand it malformed values. The
 * parameter is typed as the loose input shape rather than `ImportedQuestion` so
 * the guards are reachable, and so this works before any type coercion.
 *
 * Error order is fixed and deterministic: type, difficulty, text, marks, options,
 * answer. Option issues are emitted in option-index order.
 *
 * @param input   the question, possibly malformed
 * @param questionNumber 1-based position for messages; pass 1 for a single question
 */
/**
 * B4 — the `fill_in_blank` answer-key rule.
 *
 * A fill_in_blank was previously AUTHORABLE with no answer at all: the type
 * passed the vocabulary check and no answer rule applied, so a student could save
 * a blank question that the deterministic grader would then have to score as
 * unanswered. That is the "stored but impossible to mark" failure mode, and it
 * was reachable through the editor the moment this type was offered for authoring.
 *
 * SHAPES mirror `resolveFillInBlankKey` in fill-in-blank.service.ts exactly — a
 * bare string, an array of strings, or `{ accepted: string | string[] }`. This is
 * duplicated rather than imported on purpose: this module's header declares a
 * PURITY CONTRACT with no runtime dependency on the grader (so it stays testable
 * and so importing it cannot drag cheerio/Prisma in through the importer). The
 * duplication is deliberate and must be changed in both places together.
 */
function validateBlankAnswer(
  answer: unknown,
  questionNumber: number,
  questionId: string
): PracticeQuestionIssue[] {
  const candidates: string[] = [];

  if (typeof answer === "string") {
    candidates.push(answer);
  } else if (Array.isArray(answer)) {
    for (const entry of answer) if (typeof entry === "string") candidates.push(entry);
  } else if (isPlainObject(answer)) {
    const accepted = (answer as { accepted?: unknown }).accepted;
    if (typeof accepted === "string") candidates.push(accepted);
    else if (Array.isArray(accepted)) {
      for (const entry of accepted) if (typeof entry === "string") candidates.push(entry);
    }
  }

  // Whitespace-only entries are as useless as none at all: the grader filters
  // them, so accepting them here would pass validation and then score as blank.
  const usable = candidates.filter((c) => c.trim().length > 0);

  if (usable.length === 0) {
    return [
      issue(
        PRACTICE_QUESTION_ISSUE.ANSWER_BLANK_KEY_INVALID,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): fill-in-the-blank question must provide at ` +
          `least one accepted answer. A blank is marked by exact comparison, so without an ` +
          `answer it can never be scored.`
      ),
    ];
  }

  return [];
}

export function validatePracticeQuestion(
  input: unknown,
  questionNumber: number = 1
): PracticeQuestionValidationResult {
  const errors: PracticeQuestionIssue[] = [];
  const warnings: PracticeQuestionWarning[] = [];

  if (!isPlainObject(input)) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.NOT_AN_OBJECT,
        questionNumber,
        "",
        `Question #${questionNumber}: question must be an object.`
      )
    );
    return { isValid: false, errors, warnings };
  }

  const questionId = typeof input.id === "string" ? input.id : "";

  // 1. type
  const type = input.type;
  if (!isNonEmptyString(type)) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.TYPE_MISSING,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): question type is required.`
      )
    );
    // Without a type there is no reliable branch for the remaining rules, so stop
    // here rather than emitting a cascade of derived errors.
    return { isValid: false, errors, warnings };
  }

  if (!(PRACTICE_IMPORTABLE_QUESTION_TYPES as readonly string[]).includes(type)) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.TYPE_UNSUPPORTED,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): unsupported question type "${type}".`
      )
    );
    return { isValid: false, errors, warnings };
  }

  if (!(PRACTICE_AUTO_GRADED_QUESTION_TYPES as readonly string[]).includes(type)) {
    // Advisory, not an error: the importer accepts these today, and Practice
    // scores them via the UNSUPPORTED_QUESTION_TYPE path at autosave. Flagging it
    // here is how an authoring surface can warn a student before they upload.
    warnings.push({
      code: "DEFERRED_GRADING_TYPE",
      questionNumber,
      questionId,
      message: `Question #${questionNumber} (${questionId}): type "${type}" cannot be auto-graded by Practice yet and will not accept answers.`,
    });
  }

  // 2. difficulty (optional; defaults to medium, matching the importer)
  if (
    input.difficulty !== undefined &&
    input.difficulty !== null &&
    !(PRACTICE_DIFFICULTIES as readonly string[]).includes(input.difficulty as string)
  ) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.DIFFICULTY_INVALID,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): difficulty must be one of ${PRACTICE_DIFFICULTIES.join(", ")}.`
      )
    );
  }

  // 3. question text
  if (!isPlainObject(input.question)) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.TEXT_MISSING,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): question text is required.`
      )
    );
  } else if (typeof input.question.text !== "string") {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.TEXT_INVALID,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): question text must be a string.`
      )
    );
  } else if (input.question.text.trim().length === 0) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.TEXT_MISSING,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): question text is required.`
      )
    );
  }

  // 4. marks
  if (!isFiniteNumber(input.marks) || input.marks <= 0) {
    errors.push(
      issue(
        PRACTICE_QUESTION_ISSUE.MARKS_INVALID,
        questionNumber,
        questionId,
        `Question #${questionNumber} (${questionId}): marks must be a number greater than 0.`
      )
    );
  }

  // 5. options, for the types that need them
  if (type === "mcq") {
    errors.push(...validateOptions(input.options, questionNumber, questionId, type, "exactly_one"));
  } else if (type === "multiple_correct") {
    errors.push(...validateOptions(input.options, questionNumber, questionId, type, "at_least_one"));
  }

  // 6. answer shape, per type
  if (type === "true_false") {
    if (typeof input.answer !== "boolean") {
      errors.push(
        issue(
          PRACTICE_QUESTION_ISSUE.ANSWER_NOT_BOOLEAN,
          questionNumber,
          questionId,
          `Question #${questionNumber} (${questionId}): True/False question must provide a boolean answer (true/false).`
        )
      );
    }
  } else if (type === "numerical") {
    errors.push(...validateNumericalAnswer(input.answer, questionNumber, questionId));
  } else if (type === "fill_in_blank") {
    errors.push(...validateBlankAnswer(input.answer, questionNumber, questionId));
  }

  return { isValid: errors.length === 0, errors, warnings };
}

/**
 * Validates a whole set of questions: the per-question rules plus the
 * paper-level rules the importer applies in its loop.
 *
 * Adds two things a single-question call cannot know:
 *  - duplicate question ids (importer line 209-211)
 *  - declared totalMarks vs the sum of question marks (importer line 274)
 *
 * Duplicate-id and total-marks findings are WARNINGS rather than errors, to match
 * the importer exactly: the importer records a mismatch in `errors` for
 * totalMarks but still returns `sanitizedPayload` only when `isValid`, so a
 * total-marks mismatch does block an import. That asymmetry is a pre-existing
 * quirk; rather than silently re-decide it here, this function surfaces both as
 * warnings and lets the caller decide. Callers that must match importer
 * behaviour should treat TOTAL_MARKS_MISMATCH as fatal.
 */
export function validatePracticeQuestionSet(
  questions: unknown,
  options?: { declaredTotalMarks?: number | null }
): PracticeQuestionSetValidationResult {
  const errors: PracticeQuestionIssue[] = [];
  const warnings: PracticeQuestionWarning[] = [];

  if (!Array.isArray(questions)) {
    errors.push({
      code: PRACTICE_QUESTION_ISSUE.QUESTIONS_NOT_ARRAY,
      questionNumber: 0,
      questionId: "",
      message: "questions must be an array.",
    });
    return { isValid: false, errors, warnings, calculatedMarks: 0, questionCount: 0 };
  }

  if (questions.length === 0) {
    errors.push({
      code: PRACTICE_QUESTION_ISSUE.QUESTIONS_EMPTY,
      questionNumber: 0,
      questionId: "",
      message: "A Practice paper must contain at least one question.",
    });
    return { isValid: false, errors, warnings, calculatedMarks: 0, questionCount: 0 };
  }

  const seenQuestionIds = new Set<string>();
  let calculatedMarks = 0;

  questions.forEach((question, index) => {
    const questionNumber = index + 1;
    const result = validatePracticeQuestion(question, questionNumber);
    errors.push(...result.errors);

    warnings.push(...result.warnings);

    if (isPlainObject(question)) {
      const id = typeof question.id === "string" ? question.id : "";

      if (!id) {
        warnings.push({
          code: "QUESTION_ID_MISSING",
          questionNumber,
          message: `Question #${questionNumber}: missing question id.`,
        });
      } else if (seenQuestionIds.has(id)) {
        warnings.push({
          code: "QUESTION_ID_DUPLICATE",
          questionNumber,
          questionId: id,
          message: `Duplicate Question ID "${id}" found at Question #${questionNumber}.`,
        });
      } else {
        seenQuestionIds.add(id);
      }

      if (isFiniteNumber(question.marks)) {
        calculatedMarks += question.marks;
      }
    }
  });

  const declared = options?.declaredTotalMarks;
  if (isFiniteNumber(declared) && Math.abs(declared - calculatedMarks) > 0.001) {
    warnings.push({
      code: "TOTAL_MARKS_MISMATCH",
      declared,
      calculated: calculatedMarks,
      message: `Total marks mismatch: Declared totalMarks is ${declared}, but sum of question marks is ${calculatedMarks}.`,
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    calculatedMarks,
    questionCount: questions.length,
  };
}

export const practiceQuestionValidationService = {
  validatePracticeQuestion,
  validatePracticeQuestionSet,
};

export default practiceQuestionValidationService;
