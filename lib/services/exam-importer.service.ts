import * as cheerio from "cheerio";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { sanitizeQuestionHtml } from "./sanitizer.service";
import { resolveFillInBlankKey } from "./fill-in-blank.service";
import { QuestionDifficulty, PaperSourceType } from "@prisma/client";
import { createQuestionPaper } from "./question-paper.service";
import {
  IMPORTABLE_QUESTION_TYPES,
  officialTypeToQuestionTypeEnum,
  isSubjectiveSnapshotType,
} from "./official-question-types";

// Zod schemas for validation
export const importedOptionSchema = z.object({
  id: z.string().min(1, "Option ID is required"),
  text: z.string().min(1, "Option text is required"),
  correct: z.boolean(),
});

/**
 * The rubric for a subjective question.
 *
 * `expectedPoints` is the field the AI evaluation prompt actually consumes, so it
 * is validated as a real array of non-empty strings rather than accepted as an
 * arbitrary record. `z.record(z.any())` would have accepted `{}`, an array, or
 * `{"expectedPoints": "a string"}` and carried all of it into the prompt.
 */
/**
 * A single marking criterion — the architecture-native rubric unit.
 *
 * Mirrors `RubricCriterionInput` (lib/ai/evaluation/types.ts), which is the shape
 * the evaluation prompt builder actually consumes. The importer deliberately
 * validates into THIS shape rather than inventing a parallel one, so the rubric
 * an author writes is the rubric the AI is given, with no translation step that
 * could quietly lose part of it.
 */
export const importedRubricCriterionSchema = z.object({
  id: z.string().trim().min(1, "Rubric criterion ID is required").max(64),
  title: z.string().trim().min(1, "Rubric criterion title is required").max(500),
  description: z.string().trim().max(2_000).optional(),
  maxMarks: z.number().positive("Each rubric criterion must be worth more than 0"),
  keywords: z.array(z.string().trim().min(1)).max(30).optional(),
});

/**
 * A subjective question's marking rubric.
 *
 * TWO ACCEPTED SPELLINGS, ONE PERSISTED SHAPE:
 *
 *   criteria       the architecture-native form, and what already worked
 *   expectedPoints a flat authoring shorthand: one string per point, with the
 *                  per-point marks derived by dividing the available marks
 *
 * `expectedPoints` is normalised into `criteria` at the import boundary, so only
 * the `RubricInput` shape is ever persisted and the evaluator reads exactly one
 * structure. Nothing is stored twice.
 *
 * Both `criteria` and `expectedPoints` may be present; `criteria` then wins,
 * because it is the more precise declaration and the only one that can express
 * per-point marks the author chose deliberately.
 */
export const importedRubricSchema = z
  .object({
    totalMarks: z.number().positive().optional(),
    /**
     * Criteria may be declared as objects (architecture-native, with per-point
     * marks) or as bare strings (a shorthand that means "one marking point with
     * this text").
     *
     * Both are accepted because the Practice importer deliberately reuses this
     * validator so both domains agree on what a valid paper is, and previously
     * accepted Practice papers declare `criteria: ["states value"]`. Rejecting
     * the string form would break content that used to import cleanly, for no
     * security or correctness gain.
     */
    criteria: z
      .array(z.union([importedRubricCriterionSchema, z.string().trim().min(1)]))
      .min(1)
      .max(50)
      .optional(),
    expectedPoints: z
      .array(z.string().trim().min(1, "Rubric points cannot be empty"))
      .min(1, "A rubric must declare at least one expected point")
      .max(50, "A rubric may declare at most 50 expected points")
      .optional(),
  })
  .refine(
    (r) =>
      r.criteria !== undefined ||
      (r.expectedPoints !== undefined && r.expectedPoints.length > 0),
    {
      message:
        "A rubric must declare either `criteria` or `expectedPoints` " +
        "(one entry per marking point).",
    }
  );

/** The validated shape of a subjective rubric, as authored. */
export type ImportedRubric = z.infer<typeof importedRubricSchema>;

/**
 * The rubric as PERSISTED and as the evaluator reads it: the `RubricInput` shape
 * from lib/ai/evaluation/types.ts. `expectedPoints` never survives normalisation.
 */
export type PersistedRubric = {
  totalMarks?: number;
  criteria: Array<z.infer<typeof importedRubricCriterionSchema>>;
};

/** The single persisted evaluation envelope. `rubric` is the ONLY rubric field. */
export type NormalisedEvaluation = {
  mode?: string;
  rubric?: PersistedRubric;
};

export const importedQuestionSchema = z.object({
  id: z.string().min(1, "Question ID is required"),
  /**
   * The supported official types, straight from the contract, PLUS the legacy
   * `image_based` type that previously-imported papers may still declare.
   *
   * Built from the contract via a mutable copy because z.enum requires one.
   * Note this union is WIDER than `OfficialQuestionType`, which is why the
   * persistence mapping below narrows with an explicit unknown-type guard rather
   * than an unchecked cast.
   */
  type: z.enum([...IMPORTABLE_QUESTION_TYPES]),
  topic: z.string().optional(),
  chapter: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  marks: z.number().positive("Marks must be greater than 0"),
  question: z.object({
    text: z.string().min(1, "Question text is required"),
    image: z
      .object({
        src: z.string(),
        alt: z.string().optional(),
        width: z.number().optional(),
      })
      .optional(),
  }),
  options: z.array(importedOptionSchema).optional(),
  /**
   * The authoritative answer key, in the form appropriate to `type`:
   *   true_false       -> boolean
   *   numerical        -> number, or { value, unit?, tolerance? }
   *   fill_in_blank    -> string, or string[] of accepted alternatives
   *   objective types  -> absent; correctness lives on options[].correct
   *
   * The string and string[] members were added for fill_in_blank. See
   * lib/services/fill-in-blank.service.ts for how alternatives are compared and
   * for what normalisation is applied.
   */
  answer: z
    .union([
      z.boolean(),
      z.number(),
      z.string(),
      z.array(z.string()),
      z.object({
        value: z.number(),
        unit: z.string().optional(),
        tolerance: z.number().min(0).optional(),
      }),
    ])
    .optional(),
  /**
   * fill_in_blank only. When true, case differences are significant. Defaults to
   * false (case-insensitive).
   */
  caseSensitive: z.boolean().optional(),
  explanation: z.string().optional(),
  evaluation: z
    .object({
      mode: z.string().optional(),
      rubric: importedRubricSchema.optional(),
    })
    .optional(),
  /**
   * TOP-LEVEL rubric — the documented authoring form for subjective questions.
   *
   * Previously a top-level `rubric` was silently DISCARDED: zod strips unknown
   * keys, so a paper written exactly as documented imported cleanly, passed every
   * validation, and lost its entire rubric. The AI evaluation therefore ran with
   * no expected points while the author believed they had supplied them.
   *
   * Both spellings are accepted and mean the same thing. This one is normalised
   * into `evaluation.rubric` at the single point below, so persistence, prompts
   * and the evaluation engine keep reading exactly one field and no duplicate
   * rubric is stored.
   */
  rubric: importedRubricSchema.optional(),
});

export const importedExamSchema = z.object({
  formatVersion: z.literal("1.0", {
    errorMap: () => ({ message: "Unsupported format version. Expected '1.0'" }),
  }),
  exam: z.object({
    title: z.string().min(1, "Exam title is required"),
    class: z.number().int().min(1).max(12, "Class must be between 1 and 12"),
    subject: z.string().min(1, "Subject is required"),
    chapter: z.string().optional(),
    description: z.string().optional(),
    instructions: z.string().optional(),
    totalMarks: z.number().positive().optional(),
    durationMinutes: z.number().int().positive().optional(),
    passingPercentage: z.number().min(0).max(100).optional(),
    negativeMarking: z
      .object({
        enabled: z.boolean().default(false),
        wrongAnswerMarks: z.number().min(0).default(0),
      })
      .optional(),
    randomization: z
      .object({
        questions: z.boolean().default(false),
        options: z.boolean().default(false),
      })
      .optional(),
  }),
  questions: z.array(importedQuestionSchema).min(1, "Exam must contain at least one question"),
});

export type ImportedExamPayload = z.infer<typeof importedExamSchema>;
export type ImportedQuestion = z.infer<typeof importedQuestionSchema>;

/**
 * A question AFTER validation, sanitisation and rubric normalisation.
 *
 * Two things differ from `ImportedQuestion`, and callers that persist the payload
 * depend on both:
 *   - `evaluation.rubric` is the NORMALISED criteria shape, not the authored
 *     union, so `criteria[i].maxMarks` is always present and typed;
 *   - `rubric` no longer exists — it was consumed at the boundary.
 */
export type SanitisedImportedQuestion = Omit<ImportedQuestion, "rubric" | "evaluation"> & {
  evaluation?: NormalisedEvaluation;
};

/** A validated exam payload, with every question in its post-normalisation form. */
export type SanitisedExamPayload = Omit<ImportedExamPayload, "questions"> & {
  questions: SanitisedImportedQuestion[];
};

export interface ImportPreviewResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  examSummary: {
    title: string;
    classNumber: number;
    subject: string;
    chapter?: string;
    description?: string;
    durationMinutes: number;
    totalMarks: number;
    calculatedMarks: number;
    passingPercentage: number;
    totalQuestions: number;
  } | null;
  statistics: {
    typeCounts: Record<string, number>;
    difficultyCounts: Record<string, number>;
  };
  sanitizedPayload: SanitisedExamPayload | null;
}

/**
 * Collapses the two accepted rubric spellings into the ONE persisted field.
 *
 * A top-level `rubric` is the documented authoring form; `evaluation.rubric` is
 * the legacy/architecture-native form. They are merged into `evaluation.rubric` so
 * that nothing downstream — persistence, the evaluation prompt builder, the review
 * bundle — needs to know a second spelling ever existed.
 *
 * Merge semantics: the top-level rubric is applied LAST, so an author who
 * supplied both gets the top-level declaration. Keys are unioned rather than
 * replaced, so a legacy `evaluation.rubric.guidance` is not silently lost when a
 * top-level `expectedPoints` is also given. No invented defaults are introduced.
 */
/**
 * Converts one authored `expectedPoints` string into a criterion, splitting the
 * available marks as evenly as possible.
 *
 * Marks are integers, so an uneven split puts the remainder on the LAST point
 * rather than scattering fractional marks that would not survive a round-trip
 * through the `maxMarks: positive int` contract.
 */
function splitMarks(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, i) => (i < remainder ? base + 1 : base));
}

/**
 * Normalises one authored rubric into the single PERSISTED shape (`RubricInput`).
 *
 * `criteria` is passed through when present — it is the precise declaration and
 * the only one that can carry per-point marks the author chose. `expectedPoints`
 * is a flat shorthand and is expanded into equally-weighted criteria summing to
 * the question's marks.
 *
 * A criterion whose `maxMarks` is not a positive number is DROPPED rather than
 * repaired, and a rubric that ends up empty returns null so the question imports
 * without one. That is deliberate: silently coercing a broken rubric into a
 * plausible one would hand the AI a marking scheme the author never wrote.
 */
function toPersistedRubric(
  raw: unknown,
  questionMarks: number | undefined
): { rubric: PersistedRubric | null; warning?: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { rubric: null };
  const input = raw as ImportedRubric;

  // `criteria` may mix the two forms; separate them once, here.
  const rawCriteria = Array.isArray(input.criteria) ? input.criteria : [];
  const structuredCriteria = rawCriteria.filter(
    (c): c is z.infer<typeof importedRubricCriterionSchema> => typeof c === "object" && c !== null
  );
  const stringPoints = [
    ...rawCriteria.filter((c): c is string => typeof c === "string"),
    ...(input.expectedPoints ?? []),
  ];

  const totalMarks =
    typeof input.totalMarks === "number" && input.totalMarks > 0
      ? input.totalMarks
      : typeof questionMarks === "number" && questionMarks > 0
      ? questionMarks
      : undefined;

  // Path 1: architecture-native criteria survive untouched and take precedence.
  if (structuredCriteria.length > 0) {
    const criteria = structuredCriteria
      .filter(
        (c) =>
          c &&
          typeof c.id === "string" &&
          c.id.trim() !== "" &&
          typeof c.title === "string" &&
          c.title.trim() !== "" &&
          typeof c.maxMarks === "number" &&
          Number.isFinite(c.maxMarks) &&
          c.maxMarks > 0
      )
      .map((c) => ({
        id: c.id.trim(),
        title: c.title.trim(),
        ...(c.description ? { description: c.description } : {}),
        maxMarks: c.maxMarks,
        ...(Array.isArray(c.keywords) && c.keywords.length > 0 ? { keywords: c.keywords } : {}),
      }));

    if (criteria.length === 0) {
      return {
        rubric: null,
        warning:
          "A rubric was declared but every criterion was malformed (each needs an id, " +
          "a title and a positive maxMarks), so it was ignored.",
      };
    }

    const result: { rubric: PersistedRubric; warning?: string } = {
      rubric: { ...(totalMarks !== undefined ? { totalMarks } : {}), criteria },
    };
    if (stringPoints.length > 0) {
      // Structured criteria win, but say so rather than dropping entries quietly.
      result.warning =
        `A rubric declared both structured criteria and ${stringPoints.length} plain-text ` +
        `point(s); the structured criteria were used and the plain-text points were ignored.`;
    }
    return result;
  }

  // Path 2: expand the flat shorthand (bare-string criteria and/or expectedPoints).
  const points = stringPoints.filter((p) => typeof p === "string" && p.trim() !== "");
  if (points.length === 0) return { rubric: null };

  let warning: string | undefined;

  // Every criterion needs at least 1 mark, so a question worth fewer marks than
  // the author listed points cannot represent them all. Cap the list and say so
  // rather than emitting zero-mark criteria the evaluator would have to honour.
  let usable = points;
  if (totalMarks !== undefined && totalMarks < points.length) {
    usable = points.slice(0, Math.max(1, Math.floor(totalMarks)));
    warning =
      `A rubric declared ${points.length} expected points but the question is worth ${totalMarks} ` +
      `mark(s); each criterion needs at least one mark, so only the first ${usable.length} ` +
      `point(s) were kept.`;
  }

  const marks = splitMarks(totalMarks ?? usable.length, usable.length);

  return {
    rubric: {
      ...(totalMarks !== undefined ? { totalMarks } : {}),
      criteria: usable.map((title, i) => ({
        id: `p${i + 1}`,
        title: title.trim(),
        maxMarks: marks[i],
      })),
    },
    ...(warning ? { warning } : {}),
  };
}

/**
 * Collapses the two accepted rubric spellings into the ONE persisted field.
 *
 * A top-level `rubric` is the documented authoring form; `evaluation.rubric` is
 * the legacy/architecture-native form. Both are normalised to `criteria` and
 * merged into `evaluation.rubric`, so persistence, the evaluation prompt builder
 * and the review bundle read exactly one structure and never learn a second
 * spelling exists.
 */
export function normaliseEvaluationRubric(question: {
  rubric?: ImportedRubric | null;
  evaluation?: { mode?: string; rubric?: unknown } | null;
  marks?: number;
}): { evaluation: NormalisedEvaluation | null; rubricWarning?: string } {
  /*
   * `mode` is carried across verbatim; `rubric` is REPLACED by the normalised form
   * below, so the loose input type cannot leak into the persisted type.
   *
   * `mode` is only set when actually declared. Spreading it unconditionally would
   * produce `{ mode: undefined }`, which has one key and therefore looked
   * non-empty — turning "this question has no evaluation block" into an empty
   * evaluation envelope that would be persisted as a truthy object.
   */
  const evaluation: NormalisedEvaluation = question.evaluation?.mode
    ? { mode: question.evaluation.mode }
    : {};
  const warnings: string[] = [];

  const legacy = toPersistedRubric(question.evaluation?.rubric, question.marks);
  if (legacy.warning) warnings.push(legacy.warning);

  const incoming = question.rubric
    ? toPersistedRubric(question.rubric, question.marks)
    : { rubric: null as PersistedRubric | null };

  if (incoming.warning) warnings.push(incoming.warning);

  // The top-level `rubric` is the documented form and wins when both are given.
  const chosen = incoming.rubric ?? legacy.rubric;

  if (legacy.rubric && incoming.rubric) {
    warnings.push(
      "Both a top-level `rubric` and `evaluation.rubric` were declared; the top-level " +
        "`rubric` was used."
    );
  }

  if (chosen) evaluation.rubric = chosen;
  else delete evaluation.rubric;

  if (Object.keys(evaluation).length === 0) {
    return { evaluation: null, ...(warnings.length ? { rubricWarning: warnings.join(" ") } : {}) };
  }

  return {
    evaluation,
    ...(warnings.length ? { rubricWarning: warnings.join(" ") } : {}),
  };
}

/**
 * Parses, validates, and sanitizes untrusted HTML examination papers
 */
export function parseAndValidateExamHtml(htmlContent: string): ImportPreviewResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!htmlContent || typeof htmlContent !== "string" || htmlContent.trim().length === 0) {
    return {
      isValid: false,
      errors: ["Uploaded file is empty."],
      warnings: [],
      examSummary: null,
      statistics: { typeCounts: {}, difficultyCounts: {} },
      sanitizedPayload: null,
    };
  }

  // 1. Parse HTML DOM using Cheerio
  const $ = cheerio.load(htmlContent);

  // 2. Check Modern Learners Format meta tag
  const formatMeta = $('meta[name="modern-learners-format"]').attr("content");
  if (!formatMeta) {
    warnings.push("Missing <meta name='modern-learners-format' content='1.0'> tag in HTML header.");
  } else if (formatMeta !== "1.0") {
    errors.push(`Unsupported modern-learners-format version "${formatMeta}". Expected "1.0".`);
  }

  // 3. Locate and extract JSON payload
  const scriptTag = $("script#modern-learners-exam");
  if (!scriptTag || scriptTag.length === 0) {
    return {
      isValid: false,
      errors: [
        "Missing exam JSON payload script tag. Expected <script type='application/json' id='modern-learners-exam'>",
      ],
      warnings,
      examSummary: null,
      statistics: { typeCounts: {}, difficultyCounts: {} },
      sanitizedPayload: null,
    };
  }

  let rawJson: unknown;
  try {
    const rawScriptContent = scriptTag.html() || "";
    rawJson = JSON.parse(rawScriptContent.trim());
  } catch (err: unknown) {
    const jsonErr = err as Error;
    return {
      isValid: false,
      errors: [`Invalid JSON in #modern-learners-exam script tag: ${jsonErr.message}`],
      warnings,
      examSummary: null,
      statistics: { typeCounts: {}, difficultyCounts: {} },
      sanitizedPayload: null,
    };
  }

  // 4. Validate schema structure with Zod
  const parsed = importedExamSchema.safeParse(rawJson);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join(".");
      errors.push(`${path ? `[${path}] ` : ""}${issue.message}`);
    }
    return {
      isValid: false,
      errors,
      warnings,
      examSummary: null,
      statistics: { typeCounts: {}, difficultyCounts: {} },
      sanitizedPayload: null,
    };
  }

  const payload = parsed.data;

  // 5. Deep semantic validation on questions & IDs
  const seenIds = new Set<string>();
  let calculatedMarks = 0;
  const typeCounts: Record<string, number> = {};
  const difficultyCounts: Record<string, number> = { easy: 0, medium: 0, hard: 0 };

  const sanitizedQuestions: SanitisedImportedQuestion[] = [];

  for (let i = 0; i < payload.questions.length; i++) {
    const q = payload.questions[i];
    const qNum = i + 1;

    // Check Question ID uniqueness
    if (seenIds.has(q.id)) {
      errors.push(`Duplicate Question ID "${q.id}" found at Question #${qNum}.`);
    }
    seenIds.add(q.id);

    calculatedMarks += q.marks;
    typeCounts[q.type] = (typeCounts[q.type] || 0) + 1;
    difficultyCounts[q.difficulty] = (difficultyCounts[q.difficulty] || 0) + 1;

    // Sanitize question text & explanation
    const sanitizedText = sanitizeQuestionHtml(q.question.text);
    const sanitizedExplanation = q.explanation ? sanitizeQuestionHtml(q.explanation) : undefined;

    // Type-specific answer validation
    if (q.type === "mcq") {
      if (!q.options || q.options.length < 2) {
        errors.push(`Question #${qNum} (${q.id}): MCQ must provide at least 2 options.`);
      } else {
        const correctOptions = q.options.filter((o) => o.correct === true);
        if (correctOptions.length === 0) {
          errors.push(`Question #${qNum} (${q.id}): Missing correct answer for MCQ.`);
        } else if (correctOptions.length > 1) {
          errors.push(
            `Question #${qNum} (${q.id}): Multiple correct answers found for MCQ. Single MCQ must have exactly 1 correct option.`
          );
        }
      }
    } else if (q.type === "true_false") {
      if (typeof q.answer !== "boolean") {
        errors.push(`Question #${qNum} (${q.id}): True/False question must provide a boolean answer (true/false).`);
      }
    } else if (q.type === "multiple_correct") {
      if (!q.options || q.options.length < 2) {
        errors.push(`Question #${qNum} (${q.id}): Multiple Correct question must provide at least 2 options.`);
      } else {
        const correctCount = q.options.filter((o) => o.correct === true).length;
        if (correctCount === 0) {
          errors.push(`Question #${qNum} (${q.id}): Multiple Correct question must have at least 1 correct option marked.`);
        }
      }
    } else if (q.type === "numerical") {
      if (q.answer === undefined || q.answer === null) {
        errors.push(`Question #${qNum} (${q.id}): Numerical question must specify an answer value.`);
      }
    } else if (q.type === "fill_in_blank") {
      /*
       * FILL_IN_BLANK must carry a usable answer key. A blank with no key can
       * never be graded, and grading.service.ts scores it as UNANSWERED — which
       * would silently cost a student marks for an authoring mistake. This is a
       * BLOCKING import error, reported in the preview, so a paper is never
       * created with an ungradable blank in it.
       *
       * The key is validated through the same resolver the grader uses, so the
       * importer and the grader can never disagree about what counts as a key.
       */
      const key = resolveFillInBlankKey(q.answer, { caseSensitive: q.caseSensitive === true });
      if (!key.hasKey) {
        errors.push(
          `Question #${qNum} (${q.id}): Fill in the blank must specify an answer as a string ` +
            `(e.g. "answer": "Delhi") or an array of accepted alternatives ` +
            `(e.g. "answer": ["Delhi", "New Delhi"]). A blank with no answer key can never be graded.`
        );
      }
    } else if (isSubjectiveSnapshotType(q.type)) {
      /*
       * SHORT_ANSWER / LONG_ANSWER.
       *
       * These are typed, human-graded questions. Nothing about them is
       * deterministic, so the checks that protect an objective paper do not apply
       * and different ones do:
       *
       *  - `answer` / `options` are REJECTED. A subjective question carries no
       *    answer key, so an author who supplied one has misunderstood the type
       *    and the key would silently never be used by the grader. Rejecting it
       *    turns a silent mis-authoring into a visible import error.
       *
       *  - A rubric is OPTIONAL. Short conceptual answers are often marked whole
       *    or on a simple scale, and forcing expected points on every one would
       *    reject legitimate papers. When present it is already validated as a
       *    real array of non-empty strings by the schema, so there is nothing
       *    further to assert here — a malformed rubric is a schema error, not a
       *    per-type one.
       *
       *  - `short_answer` vs `long_answer` is NEVER inferred. The declared type is
       *    trusted as-is; length of prompt or expected answer is not consulted.
       */
      if (q.answer !== undefined) {
        errors.push(
          `Question #${qNum} (${q.id}): A ${q.type} question must not provide an "answer". ` +
            `Subjective questions are marked by a teacher after AI evaluation, so an answer key ` +
            `would never be used. Use a "rubric" with expectedPoints instead.`
        );
      }
      if (q.options !== undefined && q.options.length > 0) {
        errors.push(
          `Question #${qNum} (${q.id}): A ${q.type} question must not provide "options". ` +
            `Subjective questions take a typed text answer, not a selection.`
        );
      }
      if (q.caseSensitive !== undefined) {
        errors.push(
          `Question #${qNum} (${q.id}): "caseSensitive" applies only to fill_in_blank questions, ` +
            `not to ${q.type}.`
        );
      }
    }

    // Sanitize options text if present
    const sanitizedOptions = q.options?.map((opt) => ({
      ...opt,
      text: sanitizeQuestionHtml(opt.text),
    }));

    /*
     * Collapse the two rubric spellings into the single persisted field. Done
     * HERE, at the boundary, so that everything downstream — persistence, prompts,
     * the review bundle — only ever reads `evaluation.rubric` and never learns a
     * top-level `rubric` exists.
     */
    const { evaluation: normalisedEvaluation, rubricWarning } = normaliseEvaluationRubric({
      rubric: q.rubric,
      evaluation: q.evaluation,
      marks: q.marks,
    });
    if (rubricWarning) warnings.push(`Question #${qNum} (${q.id}): ${rubricWarning}`);

    /*
     * `rubric` is destructured OUT rather than overwritten with undefined: it has
     * already been consumed into `evaluation.rubric` above, and leaving the key
     * present — even as undefined — would keep the undocumented second spelling
     * alive in the payload for some later reader to pick up by accident.
     */
    const { rubric: _consumedRubric, ...questionWithoutRubricAlias } = q;
    void _consumedRubric;

    sanitizedQuestions.push({
      ...questionWithoutRubricAlias,
      question: {
        ...q.question,
        text: sanitizedText,
      },
      options: sanitizedOptions,
      explanation: sanitizedExplanation,
      // `null` here means "no evaluation block at all"; the schema models the
      // field as optional rather than nullable, so it is normalised to undefined.
      evaluation: normalisedEvaluation ?? undefined,
    });
  }

  // 6. Total Marks Validation
  const declaredMarks = payload.exam.totalMarks || calculatedMarks;
  if (payload.exam.totalMarks && Math.abs(payload.exam.totalMarks - calculatedMarks) > 0.001) {
    errors.push(
      `Total marks mismatch: Declared totalMarks is ${payload.exam.totalMarks}, but sum of question marks is ${calculatedMarks}.`
    );
  }

  const isValid = errors.length === 0;

  const sanitizedPayload: SanitisedExamPayload = {
    ...payload,
    exam: {
      ...payload.exam,
      totalMarks: declaredMarks,
    },
    questions: sanitizedQuestions,
  };

  return {
    isValid,
    errors,
    warnings,
    examSummary: {
      title: payload.exam.title,
      classNumber: payload.exam.class,
      subject: payload.exam.subject,
      chapter: payload.exam.chapter,
      description: payload.exam.description,
      durationMinutes: payload.exam.durationMinutes || 60,
      totalMarks: declaredMarks,
      calculatedMarks,
      passingPercentage: payload.exam.passingPercentage || 80,
      totalQuestions: payload.questions.length,
    },
    statistics: {
      typeCounts,
      difficultyCounts,
    },
    sanitizedPayload: isValid ? sanitizedPayload : null,
  };
}

export interface ConfirmExamImportInput {
  htmlContent: string;
  classNumberOverride?: number;
  subjectCodeOverride?: string;
  chapterIdOverride?: string;
  durationMinutesOverride?: number;
  passingPercentageOverride?: number;
  addToQuestionBank?: boolean;
  startAt?: string | Date;
  loginDeadline?: string | Date;
  sourceTypeOverride?: PaperSourceType;
  sourceMetaExtra?: Record<string, unknown>;
}

/**
 * Imports an HTML examination paper and creates ONE reusable Question Paper (QP-XXXXXX)
 */
export async function confirmAndPersistQuestionPaper(
  input: ConfirmExamImportInput,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
) {
  const preview = parseAndValidateExamHtml(input.htmlContent);
  if (!preview.isValid || !preview.sanitizedPayload) {
    throw new Error(`Cannot import invalid exam: ${preview.errors.join("; ")}`);
  }

  const { exam: examMeta, questions } = preview.sanitizedPayload;
  const targetClassNumber = input.classNumberOverride || examMeta.class;
  const targetDuration = input.durationMinutesOverride || examMeta.durationMinutes || 60;
  /*
   * SERVER-AUTHORITATIVE total marks.
   *
   * The stored total is the sum of the per-question marks THIS SERVER computed
   * during validation — never the author's declared `exam.totalMarks`.
   *
   * A declared/calculated mismatch is already a BLOCKING import error (see the
   * total-marks validation above), so on any paper that imports successfully the
   * two are necessarily equal and this change alters no persisted value today. It
   * is made because the previous expression preferred the declared number and
   * merely fell back to the calculated one: if that guard were ever relaxed to a
   * warning, a client-declared total would silently become the exam's real
   * maximum, and every percentage, grade band and pass threshold would move with
   * it. Deriving the value from the server sum removes that dependency entirely.
   */
  const serverCalculatedTotalMarks = preview.examSummary!.calculatedMarks;
  const calculatedTotalMarks = serverCalculatedTotalMarks;

  // 1. Create Question Paper (QP-000001)
  const questionPaper = await createQuestionPaper(
    {
      title: examMeta.title,
      description: examMeta.description || null,
      instructions: examMeta.instructions || null,
      classNumber: targetClassNumber,
      subjectCode: input.subjectCodeOverride || examMeta.subject,
      chapter: examMeta.chapter || null,
      topic: preview.examSummary?.chapter || null,
      durationMinutes: targetDuration,
      totalMarks: calculatedTotalMarks,
      sourceType: input.sourceTypeOverride ?? PaperSourceType.HTML_IMPORT,
      sourceMeta: {
        formatVersion: "1.0",
        importedAt: new Date().toISOString(),
        ...(input.sourceMetaExtra ?? {}),
      },
      questions: questions.map((q) => ({
        customId: q.id,
        type: q.type,
        topic: q.topic,
        difficulty: q.difficulty,
        marks: q.marks,
        question: q.question,
        options: q.options,
        answer: q.answer,
        explanation: q.explanation,
        // Previously dropped, which silently disarmed rubric-guided evaluation.
        evaluation: q.evaluation ?? null,
        ...(q.type === "fill_in_blank" ? { caseSensitive: q.caseSensitive === true } : {}),
      })),
    },
    actor,
    ipAddress
  );

  // 2. Optionally upsert individual questions into Question Bank
  if (input.addToQuestionBank !== false) {
    for (const q of questions) {
      const existingQ = await prisma.question.findUnique({
        where: { customId: q.id },
      });

      if (!existingQ) {
        const newQ = await prisma.question.create({
          data: {
            customId: q.id,
            classId: questionPaper.classId,
            subjectId: questionPaper.subjectId,
            /*
             * The single sanctioned lower->upper mapping, with an exhaustive
             * switch behind it. The previous `q.type.toUpperCase() as QuestionType`
             * was an unchecked cast: an unrecognised type became a string the
             * Prisma enum does not contain, which fails at the database with an
             * opaque error instead of at validation with a clear one.
             */
            questionType: officialTypeToQuestionTypeEnum(q.type),
            difficulty: q.difficulty.toUpperCase() as QuestionDifficulty,
            questionText: q.question.text,
            explanation: q.explanation || null,
            defaultMarks: q.marks,
            imageSrc: q.question.image?.src || null,
            imageAlt: q.question.image?.alt || null,
            isActive: true,
          },
        });

        if (q.options && q.options.length > 0) {
          for (let optIdx = 0; optIdx < q.options.length; optIdx++) {
            const opt = q.options[optIdx];
            await prisma.questionOption.create({
              data: {
                questionId: newQ.id,
                optionKey: opt.id,
                optionText: opt.text,
                isCorrect: opt.correct,
                orderNumber: optIdx + 1,
              },
            });
          }
        }
      }
    }
  }

  return {
    questionPaper,
    paperId: questionPaper.id,
    paperCode: questionPaper.paperCode,
    questionsCount: questions.length,
  };
}

/**
 * Confirms import and persists the exam and immutable question snapshots to the database
 */
export async function confirmAndPersistExam(
  input: ConfirmExamImportInput,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
) {
  const paperResult = await confirmAndPersistQuestionPaper(input, actor, ipAddress);
  return {
    exam: paperResult.questionPaper,
    questionsCount: paperResult.questionsCount,
    paperCode: paperResult.paperCode,
    paperId: paperResult.paperId,
  };
}
