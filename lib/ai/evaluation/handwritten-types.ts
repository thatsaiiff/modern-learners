import { z } from "zod";
import { bboxSchema } from "./ser-schema";
import { matchedBlockSourceSchema } from "./matching-types";

/**
 * AI-01I — Handwritten answer resolution contract.
 *
 * A resolved answer is the deterministic, question-scoped view of a student's
 * handwriting: the exact text of the blocks that AI-01H bound to ONE
 * ExamQuestion within ONE immutable AI-01G extraction, in document order.
 *
 * This is a pure read model. Nothing here is persisted, and no field is ever
 * written back to SubjectiveSubmission.typedContent.
 */

export const HANDWRITTEN_ANSWER_SCHEMA_VERSION = "handwritten-answer-v1" as const;

/**
 * Legibility is a deterministic function of the selected block confidences and
 * the assembled text. It never calls the AI.
 */
export const legibilitySchema = z.enum(["CLEAR", "DEGRADED", "ILLEGIBLE"]);
export type Legibility = z.infer<typeof legibilitySchema>;

/** Below this confidence a block is treated as unreadable. */
export const ILLEGIBLE_CONFIDENCE_THRESHOLD = 0.4;
/** At or above this confidence every block is considered confidently legible. */
export const CLEAR_CONFIDENCE_THRESHOLD = 0.7;

/** One resolved block: the matched reference joined to the SER block content. */
export const resolvedHandwrittenBlockSchema = z.object({
  pageNumber: z.number().int().positive(),
  blockIndex: z.number().int().nonnegative(),
  text: z.string(),
  bbox: bboxSchema,
  confidence: z.number().min(0).max(1),
  source: matchedBlockSourceSchema,
});

export type ResolvedHandwrittenBlock = z.infer<typeof resolvedHandwrittenBlockSchema>;

export const handwrittenAnswerResolutionSchema = z.object({
  schemaVersion: z.literal(HANDWRITTEN_ANSWER_SCHEMA_VERSION),
  submissionId: z.string().min(1),
  examQuestionId: z.string().min(1),
  extractionId: z.string().min(1),
  mappingId: z.string().min(1),
  text: z.string(),
  blocks: z.array(resolvedHandwrittenBlockSchema),
  blockCount: z.number().int().nonnegative(),
  extractionOverallConfidence: z.number().min(0).max(1),
  lowestBlockConfidence: z.number().min(0).max(1).nullable(),
  legibility: legibilitySchema,
  legibilityReason: z.string(),
});

export type HandwrittenAnswerResolution = z.infer<typeof handwrittenAnswerResolutionSchema>;

/**
 * Classifies legibility deterministically. `ILLEGIBLE` wins over every other
 * state, so a blank answer with high-confidence blocks is still ILLEGIBLE.
 */
export function classifyLegibility(input: {
  text: string;
  blockConfidences: number[];
}): { legibility: Legibility; legibilityReason: string; lowestBlockConfidence: number | null } {
  const blank = input.text.trim().length === 0;
  const lowest =
    input.blockConfidences.length > 0 ? Math.min(...input.blockConfidences) : null;
  const highest =
    input.blockConfidences.length > 0 ? Math.max(...input.blockConfidences) : null;

  if (blank) {
    return {
      legibility: "ILLEGIBLE",
      legibilityReason:
        "Mapped blocks produced no readable text. The answer may be blank, fully struck through, or the handwriting may be beyond recognition.",
      lowestBlockConfidence: lowest,
    };
  }

  if (lowest === null) {
    return {
      legibility: "ILLEGIBLE",
      legibilityReason: "No blocks were resolved for this question, so no answer text exists.",
      lowestBlockConfidence: null,
    };
  }

  const belowIllegible = input.blockConfidences.filter(
    (c) => c < ILLEGIBLE_CONFIDENCE_THRESHOLD
  );

  if (belowIllegible.length > 0) {
    return {
      legibility: "ILLEGIBLE",
      legibilityReason: `${belowIllegible.length} of ${input.blockConfidences.length} mapped block(s) fell below the ${ILLEGIBLE_CONFIDENCE_THRESHOLD} transcription confidence floor (lowest ${lowest}). Requires teacher review.`,
      lowestBlockConfidence: lowest,
    };
  }

  if (lowest >= CLEAR_CONFIDENCE_THRESHOLD) {
    return {
      legibility: "CLEAR",
      legibilityReason: `All ${input.blockConfidences.length} mapped block(s) were transcribed at or above the ${CLEAR_CONFIDENCE_THRESHOLD} confidence threshold (lowest ${lowest}, highest ${highest}).`,
      lowestBlockConfidence: lowest,
    };
  }

  return {
    legibility: "DEGRADED",
    legibilityReason: `${input.blockConfidences.filter((c) => c < CLEAR_CONFIDENCE_THRESHOLD).length} of ${input.blockConfidences.length} mapped block(s) transcribed below the ${CLEAR_CONFIDENCE_THRESHOLD} confidence threshold (lowest ${lowest}, highest ${highest}). Review is recommended.`,
    lowestBlockConfidence: lowest,
  };
}
