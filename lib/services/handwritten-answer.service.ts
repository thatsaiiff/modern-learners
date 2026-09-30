import { MappingStatus, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { structuredExtractionSchema, StructuredExtraction } from "@/lib/ai/evaluation/ser-schema";
import {
  matchedBlocksEnvelopeSchema,
  MATCHED_BLOCKS_VERSION,
  matchedBlockSourceSchema,
} from "@/lib/ai/evaluation/matching-types";
import {
  getCurrentExtractionMapping,
  QuestionMatchingError,
} from "@/lib/services/question-matching.service";
import {
  classifyLegibility,
  HANDWRITTEN_ANSWER_SCHEMA_VERSION,
  HandwrittenAnswerResolution,
  ResolvedHandwrittenBlock,
} from "@/lib/ai/evaluation/handwritten-types";

/**
 * AI-01I Step D — deterministic handwritten answer resolver.
 *
 * Converts the CURRENT AI-01G extraction plus the CURRENT AI-01H question
 * mapping into the exact answer text for one SubjectiveSubmission.
 *
 * Guarantees:
 *  - Pure read model. No writes, no AI calls, no evaluation, no marks.
 *  - SubjectiveSubmission.typedContent is never read or written.
 *  - Only MappingStatus.MATCHED for the CURRENT extraction is eligible.
 *    AMBIGUOUS, UNMATCHED, a missing mapping, or a mapping bound to a
 *    superseded extraction all hard-fail; there is no silent fallback to an
 *    older MATCHED mapping.
 *  - Every persisted block reference is re-validated against the persisted SER.
 *    Malformed references hard-fail rather than being dropped, so a mapping
 *    cannot quietly produce a truncated or duplicated answer.
 *  - Blocks are restricted to the submission's own ExamQuestion and ordered
 *    deterministically by pageNumber then blockIndex.
 */

export type HandwrittenAnswerErrorCode =
  | "SUBMISSION_NOT_FOUND"
  | "NO_EXAM_QUESTION"
  | "NOT_HANDWRITTEN"
  | "ATTEMPT_NOT_FOUND"
  | "MISSING_EXTRACTION"
  | "MALFORMED_SER"
  | "SER_DOCUMENT_ID_MISMATCH"
  | "MISSING_MAPPING"
  | "MAPPING_NOT_MATCHED"
  | "STALE_MAPPING"
  | "MALFORMED_MATCHED_BLOCKS"
  | "BLOCK_REFERENCE_NOT_IN_SER"
  | "FOREIGN_EXAM_QUESTION"
  | "DUPLICATE_BLOCK_REFERENCE"
  | "NO_MATCHED_BLOCKS"
  | "ILLEGIBLE_ANSWER";

export class HandwrittenAnswerError extends Error {
  constructor(
    message: string,
    readonly code: HandwrittenAnswerErrorCode
  ) {
    super(message);
    this.name = "HandwrittenAnswerError";
  }
}

interface LoadedSubmission {
  id: string;
  examQuestionId: string | null;
  submissionFormat: SubmissionFormat;
  documents: Array<{ id: string; structuredExtraction: unknown }>;
  attempt: {
    exam: { examQuestions: Array<{ id: string }> } | null;
  } | null;
}

async function loadSubmission(submissionId: string): Promise<LoadedSubmission> {
  const submission = (await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      // Same ordering as AI-01H: the newest document is the current extraction.
      documents: { orderBy: { createdAt: "desc" }, take: 1 },
      attempt: {
        include: { exam: { include: { examQuestions: { select: { id: true } } } } },
      },
    },
  })) as LoadedSubmission | null;

  if (!submission) {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" not found.`,
      "SUBMISSION_NOT_FOUND"
    );
  }

  return submission;
}

/** Validates the persisted SER and enforces the documentId integrity invariant. */
function parseSer(raw: unknown, extractionId: string): StructuredExtraction {
  if (raw === null || raw === undefined) {
    throw new HandwrittenAnswerError(
      `Extraction "${extractionId}" has no structured extraction.`,
      "MISSING_EXTRACTION"
    );
  }

  const parsed = structuredExtractionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HandwrittenAnswerError(
      `Extraction "${extractionId}" does not conform to the handwriting-ser-v1 schema.`,
      "MALFORMED_SER"
    );
  }

  if (parsed.data.documentId !== extractionId) {
    throw new HandwrittenAnswerError(
      `Extraction "${extractionId}" declares documentId "${parsed.data.documentId}", which does not match.`,
      "SER_DOCUMENT_ID_MISMATCH"
    );
  }

  return parsed.data;
}

/** pageNumber -> blockIndex lookup, so every reference is proven to exist. */
function indexSerBlocks(ser: StructuredExtraction): Map<number, Set<number>> {
  const index = new Map<number, Set<number>>();
  for (const page of ser.pages) {
    const blockIndices = new Set<number>();
    page.blocks.forEach((_block, blockIndex) => blockIndices.add(blockIndex));
    index.set(page.pageNumber, blockIndices);
  }
  return index;
}

function resolveBlocks(input: {
  submissionId: string;
  examQuestionId: string;
  ser: StructuredExtraction;
  mapping: { id: string; extractionId: string; matchedBlocks: unknown; mappingStatus: MappingStatus };
  validExamQuestionIds: Set<string>;
}): ResolvedHandwrittenBlock[] {
  const { examQuestionId, ser, mapping, validExamQuestionIds } = input;

  const envelope = matchedBlocksEnvelopeSchema.safeParse(mapping.matchedBlocks);
  if (!envelope.success) {
    throw new HandwrittenAnswerError(
      `Mapping "${mapping.id}" does not match the ${MATCHED_BLOCKS_VERSION} contract.`,
      "MALFORMED_MATCHED_BLOCKS"
    );
  }

  const serIndex = indexSerBlocks(ser);
  const seen = new Set<string>();
  const resolved: ResolvedHandwrittenBlock[] = [];

  for (const record of envelope.data.blocks) {
    const key = `${record.pageNumber}:${record.blockIndex}`;

    if (seen.has(key)) {
      throw new HandwrittenAnswerError(
        `Mapping "${mapping.id}" references block ${key} more than once.`,
        "DUPLICATE_BLOCK_REFERENCE"
      );
    }
    seen.add(key);

    // A block claiming a question that does not exist on this exam is forged
    // and must not be silently discarded.
    if (!validExamQuestionIds.has(record.examQuestionId)) {
      throw new HandwrittenAnswerError(
        `Mapping "${mapping.id}" references examQuestionId "${record.examQuestionId}", which does not belong to this exam.`,
        "FOREIGN_EXAM_QUESTION"
      );
    }

    const pageBlockIndices = serIndex.get(record.pageNumber);
    if (!pageBlockIndices || !pageBlockIndices.has(record.blockIndex)) {
      throw new HandwrittenAnswerError(
        `Mapping "${mapping.id}" references block ${key}, which is absent from the current extraction.`,
        "BLOCK_REFERENCE_NOT_IN_SER"
      );
    }

    // Question-scoped selection. A multi-question document legitimately maps
    // blocks to several questions; only this submission's question is resolved.
    if (record.examQuestionId !== examQuestionId) continue;

    const page = ser.pages.find((p) => p.pageNumber === record.pageNumber)!;
    const block = page.blocks[record.blockIndex];

    // Re-validate the source enum at the point of use as a defence in depth
    // check; the envelope schema already constrains it.
    const source = matchedBlockSourceSchema.safeParse(record.source);
    if (!source.success) {
      throw new HandwrittenAnswerError(
        `Mapping "${mapping.id}" contains a block with an invalid source.`,
        "MALFORMED_MATCHED_BLOCKS"
      );
    }

    resolved.push({
      pageNumber: record.pageNumber,
      blockIndex: record.blockIndex,
      // Verbatim SER transcription: never trimmed, reworded or reordered.
      text: block.text,
      bbox: block.bbox,
      confidence: record.confidence,
      source: record.source,
    });
  }

  if (resolved.length === 0) {
    throw new HandwrittenAnswerError(
      `Mapping "${mapping.id}" contains no blocks for examQuestionId "${examQuestionId}".`,
      "NO_MATCHED_BLOCKS"
    );
  }

  // Deterministic document order: page ascending, then block index ascending.
  resolved.sort((a, b) =>
    a.pageNumber !== b.pageNumber ? a.pageNumber - b.pageNumber : a.blockIndex - b.blockIndex
  );

  return resolved;
}

/**
 * Resolves the question-scoped handwritten answer for a submission.
 *
 * Returns the full resolution even when legibility is ILLEGIBLE, so a teacher
 * review surface can show what was extracted. Callers that intend to evaluate
 * must use `resolveHandwrittenAnswerForEvaluation`, which refuses ILLEGIBLE.
 */
export async function resolveHandwrittenAnswer(
  submissionId: string
): Promise<HandwrittenAnswerResolution> {
  const submission = await loadSubmission(submissionId);

  if (!submission.examQuestionId) {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" is not bound to an exam question.`,
      "NO_EXAM_QUESTION"
    );
  }

  if (submission.submissionFormat !== SubmissionFormat.HANDWRITTEN_DOCUMENT) {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" is not a handwritten document submission.`,
      "NOT_HANDWRITTEN"
    );
  }

  if (!submission.attempt) {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" has no attempt.`,
      "ATTEMPT_NOT_FOUND"
    );
  }

  // Attempt status is deliberately NOT a gate: AI-01C/AI-01I evaluation runs
  // after an attempt is submitted, so SUBMITTED/AUTO_SUBMITTED is the normal
  // state here. Eligibility is decided by the extraction + mapping invariants.

  const currentDocument = submission.documents[0];
  if (!currentDocument) {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" has no uploaded document.`,
      "MISSING_EXTRACTION"
    );
  }
  const extractionId = currentDocument.id;

  // Reuse AI-01H's authoritative mapping resolution, which binds the mapping to
  // the current extraction rather than to any older one.
  let mapping;
  try {
    mapping = await getCurrentExtractionMapping(submissionId);
  } catch (err) {
    if (err instanceof QuestionMatchingError) {
      throw new HandwrittenAnswerError(err.message, err.code as HandwrittenAnswerErrorCode);
    }
    throw err;
  }

  if (!mapping) {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" has no mapping for its current extraction.`,
      "MISSING_MAPPING"
    );
  }

  if (mapping.extractionId !== extractionId) {
    throw new HandwrittenAnswerError(
      `Mapping "${mapping.id}" is bound to extraction "${mapping.extractionId}", not the current extraction "${extractionId}".`,
      "STALE_MAPPING"
    );
  }

  if (mapping.mappingStatus !== MappingStatus.MATCHED) {
    throw new HandwrittenAnswerError(
      `Mapping "${mapping.id}" for the current extraction is ${mapping.mappingStatus}, not MATCHED.`,
      "MAPPING_NOT_MATCHED"
    );
  }

  const ser = parseSer(currentDocument.structuredExtraction, extractionId);

  const blocks = resolveBlocks({
    submissionId,
    examQuestionId: submission.examQuestionId,
    ser,
    mapping,
    validExamQuestionIds: new Set(
      submission.attempt.exam?.examQuestions.map((eq) => eq.id) ?? []
    ),
  });

  // Block text is joined verbatim. A newline separator is structure imposed by
  // the block boundary, not invented content.
  const text = blocks.map((b) => b.text).join("\n");

  const { legibility, legibilityReason, lowestBlockConfidence } = classifyLegibility({
    text,
    blockConfidences: blocks.map((b) => b.confidence),
  });

  return {
    schemaVersion: HANDWRITTEN_ANSWER_SCHEMA_VERSION,
    submissionId,
    examQuestionId: submission.examQuestionId,
    extractionId,
    mappingId: mapping.id,
    text,
    blocks,
    blockCount: blocks.length,
    extractionOverallConfidence: ser.overallConfidence,
    lowestBlockConfidence,
    legibility,
    legibilityReason,
  };
}

/**
 * Step D's evaluation entry point. Identical to `resolveHandwrittenAnswer`
 * except that an ILLEGIBLE answer is refused, so Step E cannot score a blank or
 * unrecognised answer.
 */
export async function resolveHandwrittenAnswerForEvaluation(
  submissionId: string
): Promise<HandwrittenAnswerResolution> {
  const resolution = await resolveHandwrittenAnswer(submissionId);

  if (resolution.legibility === "ILLEGIBLE") {
    throw new HandwrittenAnswerError(
      `Subjective submission "${submissionId}" resolved to an ILLEGIBLE handwritten answer: ${resolution.legibilityReason}`,
      "ILLEGIBLE_ANSWER"
    );
  }

  return resolution;
}

export const handwrittenAnswerService = {
  resolveHandwrittenAnswer,
  resolveHandwrittenAnswerForEvaluation,
};

export default handwrittenAnswerService;
