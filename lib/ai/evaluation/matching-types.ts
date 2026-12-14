import { z } from "zod";

/**
 * AI-01H — Question Matching response contract.
 *
 * The AI is only allowed to *reference* identifiers that the server already
 * supplied to it. It may never invent submissionId, extractionId, pageNumber,
 * blockIndex or examQuestionId. Every value returned here is re-validated
 * server-side against the persisted SER and the current exam before it is
 * accepted (see `question-matching.service.ts`).
 */

function clampMatchConfidence(value: unknown, fallback = 0.5): unknown {
  if (value === undefined || value === null || value === "") return fallback;
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(num)) return value;
  return Math.min(1, Math.max(0, num));
}

export interface MatchingBlockAssignment {
  pageNumber: number;
  blockIndex: number;
  examQuestionId: string;
  confidence: number;
}

export interface QuestionMatchingResponse {
  status: "MATCHED" | "AMBIGUOUS" | "UNMATCHED";
  confidence: number;
  reason: string;
  assignments: MatchingBlockAssignment[];
  uncertainties: string[];
}

export const matchingBlockAssignmentSchema = z.object({
  pageNumber: z.number().int().positive(),
  blockIndex: z.number().int().nonnegative(),
  examQuestionId: z.string().min(1),
  confidence: z.preprocess(
    (v) => clampMatchConfidence(v, 0.85),
    z.number().min(0).max(1)
  ) as unknown as z.ZodType<number>,
}) as unknown as z.ZodType<MatchingBlockAssignment>;

export const questionMatchingResponseSchema = z.object({
  status: z.enum(["MATCHED", "AMBIGUOUS", "UNMATCHED"]),
  confidence: z.preprocess(
    (v) => clampMatchConfidence(v, 0.5),
    z.number().min(0).max(1)
  ) as unknown as z.ZodType<number>,
  reason: z.preprocess(
    (v) => (v == null ? "" : v),
    z.string()
  ) as unknown as z.ZodType<string>,
  assignments: z.preprocess(
    (v) => (v == null ? [] : v),
    z.array(matchingBlockAssignmentSchema)
  ) as unknown as z.ZodType<MatchingBlockAssignment[]>,
  uncertainties: z.preprocess(
    (v) =>
      v == null
        ? []
        : Array.isArray(v)
          ? v
          : typeof v === "string" && v.trim()
            ? [v.trim()]
            : [],
    z.array(z.string())
  ) as unknown as z.ZodType<string[]>,
}) as unknown as z.ZodType<QuestionMatchingResponse>;

/**
 * AI-01H — Persisted matched-block contract.
 *
 * `SubmissionMapping.matchedBlocks` is a JSON column, so its shape is only
 * enforced at runtime by this schema. Both the record and the versioned
 * envelope are validated on WRITE and re-validated on READ, so a corrupt or
 * hand-edited row is rejected rather than trusted via a TypeScript cast.
 */

export const MATCHED_BLOCKS_VERSION = "matched-blocks-v1" as const;

export const matchedBlockSourceSchema = z.enum(["DETERMINISTIC", "AI"]);

export type MatchedBlockSource = z.infer<typeof matchedBlockSourceSchema>;

/**
 * A single block reference. Every coordinate is bound to the exact persisted
 * extraction it was derived from: the envelope is stored alongside the
 * extractionId it belongs to, `pageNumber` identifies the page, and
 * `blockIndex` is positional only within that exact SER.
 */
export const matchedBlockRecordSchema = z.object({
  pageNumber: z.number().int().positive(),
  blockIndex: z.number().int().nonnegative(),
  examQuestionId: z.string().min(1),
  confidence: z.number().min(0).max(1),
  source: matchedBlockSourceSchema,
});

export type MatchedBlockRecord = z.infer<typeof matchedBlockRecordSchema>;

/**
 * The versioned persisted envelope stored in `SubmissionMapping.matchedBlocks`.
 */
export const matchedBlocksEnvelopeSchema = z.object({
  version: z.literal(MATCHED_BLOCKS_VERSION),
  blocks: z.array(matchedBlockRecordSchema),
});

export type MatchedBlocksEnvelope = z.infer<typeof matchedBlocksEnvelopeSchema>;

export function buildMatchedBlocksEnvelope(blocks: MatchedBlockRecord[]): MatchedBlocksEnvelope {
  return { version: MATCHED_BLOCKS_VERSION, blocks };
}

export interface MatchingCandidateQuestion {
  examQuestionId: string;
  orderNumber: number;
  questionText: string;
  maxMarks: number;
}

export interface MatchingInput {
  submissionId: string;
  extractionId: string;
  blocks: Array<{
    pageNumber: number;
    blockIndex: number;
    text: string;
    bbox: { x: number; y: number; width: number; height: number };
    confidence: number;
  }>;
  candidates: MatchingCandidateQuestion[];
  threshold: number;
}
