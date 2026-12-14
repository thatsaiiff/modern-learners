import { z } from "zod";
import type { EvaluationVariant } from "./prompts";

const rawDeductionCategoryEnum = z.enum([
  "CONCEPTUAL_ERROR",
  "INCOMPLETE_STEP",
  "CALCULATION_ERROR",
  "MISSING_UNITS",
  "POOR_STRUCTURE",
  "FACTUAL_ERROR",
  "OTHER",
]);

export type DeductionCategory = z.infer<typeof rawDeductionCategoryEnum>;

const DEDUCTION_CATEGORY_ALIASES: Record<string, DeductionCategory> = {
  CONCEPTUAL_ERROR: "CONCEPTUAL_ERROR",
  CONCEPT_ERROR: "CONCEPTUAL_ERROR",
  MISCONCEPTION: "CONCEPTUAL_ERROR",
  INCOMPLETE_STEP: "INCOMPLETE_STEP",
  INCOMPLETE_STEPS: "INCOMPLETE_STEP",
  MISSING_STEP: "INCOMPLETE_STEP",
  MISSING_STEPS: "INCOMPLETE_STEP",
  OMISSION: "INCOMPLETE_STEP",
  CALCULATION_ERROR: "CALCULATION_ERROR",
  ARITHMETIC_ERROR: "CALCULATION_ERROR",
  MATH_ERROR: "CALCULATION_ERROR",
  MISSING_UNITS: "MISSING_UNITS",
  UNIT_ERROR: "MISSING_UNITS",
  UNITS_ERROR: "MISSING_UNITS",
  POOR_STRUCTURE: "POOR_STRUCTURE",
  STRUCTURE_ERROR: "POOR_STRUCTURE",
  FACTUAL_ERROR: "FACTUAL_ERROR",
  FACT_ERROR: "FACTUAL_ERROR",
  OTHER: "OTHER",
};

function normalizeDeductionCategory(value: unknown): unknown {
  if (value === undefined || value === null) return "OTHER";
  if (typeof value !== "string") return value;
  const key = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return DEDUCTION_CATEGORY_ALIASES[key] ?? "OTHER";
}

export const deductionCategoryEnum = z.preprocess(
  normalizeDeductionCategory,
  rawDeductionCategoryEnum
) as unknown as z.ZodType<DeductionCategory>;

export const rubricCriterionEvaluationSchema = z.object({
  criterionId: z.string().min(1, "Criterion ID is required"),
  title: z.string().min(1, "Criterion title is required"),
  maxMarks: z.number().nonnegative(),
  awardedMarks: z.number().nonnegative(),
  evidenceQuote: z.string().nullable().optional(),
  reasoning: z.string().min(1, "Reasoning is required"),
});

export type RubricCriterionEvaluation = z.infer<typeof rubricCriterionEvaluationSchema>;

export const deductionItemSchema = z.object({
  category: deductionCategoryEnum.default("OTHER"),
  pointsDeducted: z.number().nonnegative(),
  explanation: z.string().min(1, "Deduction explanation is required"),
  locationHint: z.string().nullable().optional(),
});

export type DeductionItem = z.infer<typeof deductionItemSchema>;

function normalizeNullableStringArray(value: unknown): unknown {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  return value;
}

function normalizeCriteriaArray(value: unknown): unknown {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).map(([key, item]) =>
      typeof item === "object" && item !== null && !Array.isArray(item)
        ? { criterionId: key, ...(item as Record<string, unknown>) }
        : item
    );
  }
  return value;
}

function normalizeDeductionsArray(value: unknown): unknown {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>);
  }
  return value;
}

export interface SubjectiveEvaluationResponse {
  proposedMarks: number;
  maxMarks: number;
  confidence: number;
  criteriaEvaluations: RubricCriterionEvaluation[];
  deductions: DeductionItem[];
  positiveFeedback: string;
  improvementSuggestions: string[];
  extractedAnswerSummary?: string | null;
  uncertainties: string[];
}

export const subjectiveEvaluationResponseSchema = z.object({
  proposedMarks: z.number().nonnegative(),
  maxMarks: z.number().positive(),
  confidence: z.preprocess(
    (v) => (v == null ? 0.9 : v),
    z.number().min(0.0).max(1.0)
  ) as unknown as z.ZodType<number>,
  criteriaEvaluations: z.preprocess(
    normalizeCriteriaArray,
    z.array(rubricCriterionEvaluationSchema)
  ) as unknown as z.ZodType<RubricCriterionEvaluation[]>,
  deductions: z.preprocess(
    normalizeDeductionsArray,
    z.array(deductionItemSchema)
  ) as unknown as z.ZodType<DeductionItem[]>,
  positiveFeedback: z.string().min(1, "Positive feedback is required"),
  improvementSuggestions: z.preprocess(
    normalizeNullableStringArray,
    z.array(z.string())
  ) as unknown as z.ZodType<string[]>,
  extractedAnswerSummary: z.string().nullable().optional(),
  uncertainties: z.preprocess(
    normalizeNullableStringArray,
    z.array(z.string())
  ) as unknown as z.ZodType<string[]>,
}) as unknown as z.ZodType<SubjectiveEvaluationResponse>;

export interface RubricCriterionInput {
  id: string;
  title: string;
  description?: string | null;
  maxMarks: number;
  keywords?: string[];
}

export interface RubricInput {
  totalMarks?: number;
  criteria: RubricCriterionInput[];
}

export interface SubjectiveEvaluationInput {
  submissionId?: string;
  questionText: string;
  maxMarks: number;
  studentAnswer: string;
  referenceAnswer?: string | null;
  rubric?: RubricInput | null;
  subjectName?: string | null;
  topicName?: string | null;
  chapterName?: string | null;
  promptVersion?: string;
  model?: string;
  /**
   * Selects the evaluation source variant. Omitted or "typed" reproduces the
   * historical AI-01C typed evaluation exactly; "handwritten-v1" appends the
   * AI-01I machine-transcription directive. The response schema, marks clamping
   * and gateway call are identical for both.
   */
  variant?: EvaluationVariant;
}

export interface SubjectiveEvaluationResult {
  proposedMarks: number;
  maxMarks: number;
  percentage: number;
  confidence: number;
  criteriaEvaluations: RubricCriterionEvaluation[];
  deductions: DeductionItem[];
  positiveFeedback: string;
  improvementSuggestions: string[];
  extractedAnswerSummary: string | null;
  uncertainties: string[];
  evaluatorMetadata: {
    provider: string;
    model: string;
    promptVersion: string;
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
    estimatedCostUsd: number | null;
    durationMs: number;
    timestamp: Date;
  };
}
