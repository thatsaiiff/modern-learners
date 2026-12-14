import prisma from "@/lib/prisma";
import { MappingStatus, Prisma, SubmissionFormat } from "@prisma/client";
import { aiGateway, IAiGatewayService } from "@/lib/ai";
import { MODEL_ROUTES, createBoundedAbortSignal } from "@/lib/ai/config";
import { structuredExtractionSchema, StructuredExtraction } from "@/lib/ai/evaluation/ser-schema";
import {
  buildMatchedBlocksEnvelope,
  MATCHED_BLOCKS_VERSION,
  matchedBlocksEnvelopeSchema,
  MatchedBlockRecord,
  MatchingCandidateQuestion,
  questionMatchingResponseSchema,
  QuestionMatchingResponse,
} from "@/lib/ai/evaluation/matching-types";
import {
  MATCHING_PROMPT_VERSION,
  buildMatchingSystemPrompt,
  buildMatchingUserPrompt,
} from "@/lib/ai/evaluation/matching-prompts";
import { logAudit } from "./audit.service";
import { isSubjectiveSnapshotType } from "./official-question-types";

export const AI_01H_MATCHING_THRESHOLD_KEY = "AI_01H_MATCHING_THRESHOLD";
export const DEFAULT_AI_01H_MATCHING_THRESHOLD = 0.85;

export interface MatchActor {
  userId: string;
  role: string;
}

export class QuestionMatchingError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "QuestionMatchingError";
  }
}

/**
 * Reads the approved AI-01H threshold, preferring the existing SystemSetting
 * mechanism, then the environment variable, then the approved default.
 */
export async function getMatchingThreshold(): Promise<number> {
  const setting = await prisma.systemSetting.findUnique({
    where: { key: AI_01H_MATCHING_THRESHOLD_KEY },
  });

  const fromSetting = setting?.value as number | undefined;
  if (typeof fromSetting === "number" && Number.isFinite(fromSetting)) {
    return clampThreshold(fromSetting);
  }

  const fromEnv = parseFloat(process.env.AI_01H_MATCHING_THRESHOLD || "");
  if (Number.isFinite(fromEnv)) {
    return clampThreshold(fromEnv);
  }

  return DEFAULT_AI_01H_MATCHING_THRESHOLD;
}

function clampThreshold(value: number): number {
  return Math.min(1, Math.max(0, value));
}

interface LoadedSubmission {
  id: string;
  submissionFormat: SubmissionFormat;
  examQuestionId: string | null;
  typedContent: string | null;
  documents: Array<{ id: string; structuredExtraction: unknown }>;
  attempt: {
    examId: string;
    exam: {
      examQuestions: Array<{
        id: string;
        orderNumber: number;
        marks: number;
        questionSnapshot: unknown;
      }>;
    };
  };
}

async function loadSubmission(submissionId: string): Promise<LoadedSubmission> {
  const submission = (await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      documents: { orderBy: { createdAt: "desc" } },
      attempt: {
        include: {
          exam: {
            include: {
              examQuestions: {
                orderBy: { orderNumber: "asc" },
                select: {
                  id: true,
                  orderNumber: true,
                  marks: true,
                  questionSnapshot: true,
                },
              },
            },
          },
        },
      },
    },
  })) as LoadedSubmission | null;

  if (!submission) {
    throw new QuestionMatchingError(
      `Subjective submission "${submissionId}" not found.`,
      "SUBMISSION_NOT_FOUND"
    );
  }

  return submission;
}

const EXTRA_SUBJECTIVE_TYPES = new Set([
  "short_answer",
  "long_answer",
  "case_study",
  "essay",
  "short",
  "subjective",
]);

function isSubjectiveSnapshot(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object") return false;
  const snap = snapshot as { question?: { type?: unknown }; type?: unknown };
  const type = snap.question?.type ?? snap.type;
  if (typeof type !== "string") return false;
  return isSubjectiveSnapshotType(type) || EXTRA_SUBJECTIVE_TYPES.has(type.trim().toLowerCase());
}

function extractQuestionText(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== "object") return "";
  const snap = snapshot as { question?: { text?: unknown }; text?: unknown };
  const text = snap.question?.text ?? snap.text;
  return typeof text === "string" ? text : "";
}

function buildCandidates(submission: LoadedSubmission): MatchingCandidateQuestion[] {
  return submission.attempt.exam.examQuestions
    .filter((eq) => isSubjectiveSnapshot(eq.questionSnapshot))
    .map((eq) => ({
      examQuestionId: eq.id,
      orderNumber: eq.orderNumber,
      questionText: extractQuestionText(eq.questionSnapshot),
      maxMarks: eq.marks,
    }));
}

function parseSer(raw: unknown, extractionId: string): StructuredExtraction {
  const parsed = structuredExtractionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new QuestionMatchingError(
      `Extraction "${extractionId}" does not conform to the handwriting-ser-v1 schema.`,
      "MALFORMED_SER"
    );
  }

  // The SER carries its own document identity. A mismatch means this payload was
  // produced for a different document, so treating it as this extraction would
  // bind every block reference to the wrong extractionId.
  if (parsed.data.documentId !== extractionId) {
    throw new QuestionMatchingError(
      `Extraction "${extractionId}" declares documentId "${parsed.data.documentId}", which does not match.`,
      "SER_DOCUMENT_ID_MISMATCH"
    );
  }

  return parsed.data;
}

interface FlatBlock {
  pageNumber: number;
  blockIndex: number;
  text: string;
  bbox: { x: number; y: number; width: number; height: number };
  confidence: number;
}

function flattenBlocks(ser: StructuredExtraction): FlatBlock[] {
  return ser.pages.flatMap((page) =>
    page.blocks.map((block, blockIndex) => ({
      pageNumber: page.pageNumber,
      blockIndex,
      text: block.text,
      bbox: block.bbox,
      confidence: block.confidence,
    }))
  );
}

/**
 * Deterministic matching: the submission is already scoped to exactly one
 * exam question, and the document is scoped to that one submission. When every
 * block clears the confidence threshold, the mapping is unambiguous and no AI
 * call is required.
 */
function attemptDeterministicMatch(
  blocks: FlatBlock[],
  submission: LoadedSubmission,
  threshold: number
): MatchedBlockRecord[] | null {
  const examQuestionId = submission.examQuestionId;
  if (!examQuestionId) return null;
  if (blocks.length === 0) return null;
  if (blocks.some((b) => b.confidence < threshold)) return null;

  return blocks.map((b) => ({
    pageNumber: b.pageNumber,
    blockIndex: b.blockIndex,
    examQuestionId,
    confidence: b.confidence,
    source: "DETERMINISTIC" as const,
  }));
}

/**
 * Re-validates every AI-returned reference against the persisted SER and the
 * current exam. Any reference that cannot be verified is dropped and the
 * overall status is downgraded to AMBIGUOUS — the AI can never widen the
 * mapping's blast radius by inventing identifiers.
 */
function validateAiAssignments(
  response: QuestionMatchingResponse,
  blocks: FlatBlock[],
  validExamQuestionIds: Set<string>
): { accepted: MatchedBlockRecord[]; rejectedCount: number; minConfidence: number | null } {
  const knownBlocks = new Set(blocks.map((b) => `${b.pageNumber}:${b.blockIndex}`));
  const accepted: MatchedBlockRecord[] = [];
  const seen = new Set<string>();
  let rejectedCount = 0;

  for (const assignment of response.assignments) {
    const key = `${assignment.pageNumber}:${assignment.blockIndex}`;

    if (!knownBlocks.has(key)) {
      rejectedCount += 1;
      continue;
    }
    if (!validExamQuestionIds.has(assignment.examQuestionId)) {
      rejectedCount += 1;
      continue;
    }
    if (seen.has(key)) {
      rejectedCount += 1;
      continue;
    }

    seen.add(key);
    accepted.push({
      pageNumber: assignment.pageNumber,
      blockIndex: assignment.blockIndex,
      examQuestionId: assignment.examQuestionId,
      confidence: assignment.confidence,
      source: "AI",
    });
  }

  const minConfidence =
    accepted.length > 0 ? Math.min(...accepted.map((a) => a.confidence)) : null;

  return { accepted, rejectedCount, minConfidence };
}

interface PersistMappingArgs {
  submissionId: string;
  extractionId: string;
  status: MappingStatus;
  reason: string | null;
  blocks: MatchedBlockRecord[];
  actor: MatchActor;
  ipAddress?: string | null;
}

/**
 * Idempotent upsert keyed on (submissionId, extractionId). Re-running matching
 * for the same extraction updates in place; a different extractionId creates a
 * new historical row and never overwrites the previous one.
 */
async function persistMapping(args: PersistMappingArgs) {
  const { submissionId, extractionId, status, reason, blocks, actor, ipAddress } = args;

  const existing = await prisma.submissionMapping.findUnique({
    where: { submissionId_extractionId: { submissionId, extractionId } },
  });

  // Persist the versioned envelope so the stored shape is self-describing and
  // can be re-validated on read rather than trusted via a cast.
  const envelope = buildMatchedBlocksEnvelope(blocks) as unknown as Prisma.InputJsonValue;

  const mapping = await prisma.submissionMapping.upsert({
    where: { submissionId_extractionId: { submissionId, extractionId } },
    update: {
      matchedBlocks: envelope,
      mappingStatus: status,
      mappingReason: reason,
    },
    create: {
      submissionId,
      extractionId,
      matchedBlocks: envelope,
      mappingStatus: status,
      mappingReason: reason,
    },
  });

  await logAudit(
    {
      actorId: actor?.userId ?? null,
      actorRole: actor?.role ?? null,
      action: "SUBMISSION_MAPPING_SET",
      entityType: "SubmissionMapping",
      entityId: mapping.id,
      oldValue: existing
        ? {
            mappingStatus: existing.mappingStatus,
            mappingReason: existing.mappingReason,
          }
        : null,
      newValue: { mappingStatus: status, mappingReason: reason, extractionId },
      ipAddress: ipAddress ?? null,
    },
    undefined
  );

  return mapping;
}

export interface MatchOptions {
  gateway?: IAiGatewayService;
  ipAddress?: string | null;
  signal?: AbortSignal;
}

/**
 * AI-01H — maps the latest persisted extraction of a handwritten submission to
 * the correct ExamQuestion(s).
 *
 * Guarantees:
 *  - Only HANDWRITTEN_DOCUMENT submissions are processed.
 *  - The persisted SER is validated through the real Zod schema.
 *  - Deterministic matching runs first; the AI is only a fallback.
 *  - The AI cannot invent identifiers; all references are re-validated.
 *  - typedContent, submittedAt, marks and results are never touched.
 */
export async function matchSubjectiveAnswer(
  submissionId: string,
  actor: MatchActor,
  options: MatchOptions = {}
) {
  const submission = await loadSubmission(submissionId);

  if (submission.submissionFormat !== SubmissionFormat.HANDWRITTEN_DOCUMENT) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" is not a handwritten document submission.`,
      "NOT_HANDWRITTEN"
    );
  }

  const latestDoc = submission.documents[0];
  if (!latestDoc) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" has no uploaded document.`,
      "MISSING_EXTRACTION"
    );
  }
  if (latestDoc.structuredExtraction == null) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" has no structured extraction available.`,
      "MISSING_EXTRACTION"
    );
  }

  const extractionId = latestDoc.id;
  const ser = parseSer(latestDoc.structuredExtraction, extractionId);
  const blocks = flattenBlocks(ser);
  const candidates = buildCandidates(submission);
  const validExamQuestionIds = new Set(
    submission.attempt.exam.examQuestions.map((eq) => eq.id)
  );

  const threshold = await getMatchingThreshold();

  if (blocks.length === 0) {
    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.UNMATCHED,
      reason: "Extraction contains no text blocks to match.",
      blocks: [],
      actor,
      ipAddress: options.ipAddress,
    });
  }

  if (candidates.length === 0) {
    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.UNMATCHED,
      reason: "No subjective ExamQuestion records belong to the current exam.",
      blocks: [],
      actor,
      ipAddress: options.ipAddress,
    });
  }

  const deterministic = attemptDeterministicMatch(blocks, submission, threshold);
  if (deterministic) {
    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.MATCHED,
      reason: `Deterministic match: all ${blocks.length} block(s) cleared the ${threshold} confidence threshold.`,
      blocks: deterministic,
      actor,
      ipAddress: options.ipAddress,
    });
  }

  const gateway = options.gateway ?? aiGateway;

  let response: QuestionMatchingResponse;
  try {
    const callSignal = createBoundedAbortSignal(24_000, options.signal);
    const result = await gateway.generateStructured({
      systemPrompt: buildMatchingSystemPrompt(),
      messages: [
        {
          role: "user",
          content: buildMatchingUserPrompt({
            submissionId,
            extractionId,
            blocks,
            candidates,
            threshold,
          }),
        },
      ],
      schema: questionMatchingResponseSchema,
      model: MODEL_ROUTES.REASONING,
      timeoutMs: 22000,
      maxRetries: 0,
      promptVersion: MATCHING_PROMPT_VERSION,
      temperature: 0,
      signal: callSignal,
    });
    // Strict re-parse guarantees the response shape is exactly the declared
    // output contract, not merely structurally similar to it.
    response = questionMatchingResponseSchema.parse(result.data);
  } catch (err) {
    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.AMBIGUOUS,
      reason: `AI fallback unavailable: ${(err as Error)?.message ?? "unknown error"}. Requires teacher review.`,
      blocks: [],
      actor,
      ipAddress: options.ipAddress,
    });
  }

  const { accepted, rejectedCount, minConfidence } = validateAiAssignments(
    response,
    blocks,
    validExamQuestionIds
  );

  if (rejectedCount > 0) {
    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.AMBIGUOUS,
      reason: `AI fallback returned ${rejectedCount} unverified block reference(s); rejected server-side. Requires teacher review.`,
      blocks: accepted,
      actor,
      ipAddress: options.ipAddress,
    });
  }

  const aiStatus = response.status as MappingStatus;

  if (aiStatus === MappingStatus.UNMATCHED) {
    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.UNMATCHED,
      reason: response.reason || "AI fallback could not attribute any block to a candidate question.",
      blocks: [],
      actor,
      ipAddress: options.ipAddress,
    });
  }

  if (aiStatus === MappingStatus.MATCHED) {
    const belowThreshold =
      minConfidence !== null && minConfidence < threshold;
    const incomplete = accepted.length < blocks.length;

    if (belowThreshold || incomplete) {
      return persistMapping({
        submissionId,
        extractionId,
        status: MappingStatus.AMBIGUOUS,
        reason: belowThreshold
          ? `AI confidence ${minConfidence} is below the ${threshold} threshold.`
          : `Only ${accepted.length} of ${blocks.length} block(s) were attributed.`,
        blocks: accepted,
        actor,
        ipAddress: options.ipAddress,
      });
    }

    return persistMapping({
      submissionId,
      extractionId,
      status: MappingStatus.MATCHED,
      reason: response.reason || `AI fallback match at confidence ${response.confidence}.`,
      blocks: accepted,
      actor,
      ipAddress: options.ipAddress,
    });
  }

  return persistMapping({
    submissionId,
    extractionId,
    status: MappingStatus.AMBIGUOUS,
    reason: response.reason || "AI fallback reported competing candidate questions.",
    blocks: accepted,
    actor,
    ipAddress: options.ipAddress,
  });
}

/**
 * Returns the authoritative mapping for a submission: strictly the mapping for
 * the LATEST extraction, regardless of that mapping's status. An older MATCHED
 * mapping is never promoted when the newest extraction is AMBIGUOUS/UNMATCHED.
 */
export async function getCurrentExtractionMapping(submissionId: string) {
  const submission = await loadSubmission(submissionId);
  const latestDoc = submission.documents[0];
  if (!latestDoc) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" has no uploaded document.`,
      "MISSING_EXTRACTION"
    );
  }

  return await prisma.submissionMapping.findUnique({
    where: {
      submissionId_extractionId: { submissionId, extractionId: latestDoc.id },
    },
  });
}

/**
 * AI-01C boundary guard. Returns the verified matched blocks for the current
 * extraction, or throws when the submission is not eligible for evaluation.
 */
export async function assertEligibleForEvaluation(
  submissionId: string
): Promise<{ extractionId: string; mappingId: string; blocks: MatchedBlockRecord[] }> {
  const mapping = await getCurrentExtractionMapping(submissionId);

  if (!mapping) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" has no mapping for its current extraction. Run question matching first.`,
      "NO_CURRENT_MAPPING"
    );
  }

  if (mapping.mappingStatus !== MappingStatus.MATCHED) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" current extraction mapping is ${mapping.mappingStatus}, not MATCHED.`,
      "MAPPING_NOT_MATCHED"
    );
  }

  const submission = await loadSubmission(submissionId);
  const latestDoc = submission.documents[0];
  if (!latestDoc || latestDoc.id !== mapping.extractionId) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" mapping is stale relative to the current extraction.`,
      "STALE_MAPPING"
    );
  }

  const ser = parseSer(latestDoc.structuredExtraction, latestDoc.id);
  const knownBlocks = new Set(
    flattenBlocks(ser).map((b) => `${b.pageNumber}:${b.blockIndex}`)
  );
  const validExamQuestionIds = new Set(
    submission.attempt.exam.examQuestions.map((eq) => eq.id)
  );

  const stored = matchedBlocksEnvelopeSchema.safeParse(mapping.matchedBlocks);
  if (!stored.success) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" mapping stored matchedBlocks that do not match the ${MATCHED_BLOCKS_VERSION} contract.`,
      "INVALID_MAPPING_REFERENCES"
    );
  }

  const blocks: MatchedBlockRecord[] = [];
  for (const record of stored.data.blocks) {
    const key = `${record.pageNumber}:${record.blockIndex}`;
    if (knownBlocks.has(key) && validExamQuestionIds.has(record.examQuestionId)) {
      blocks.push(record);
    }
  }

  if (blocks.length === 0) {
    throw new QuestionMatchingError(
      `Submission "${submissionId}" mapping contains no verifiable block references.`,
      "INVALID_MAPPING_REFERENCES"
    );
  }

  return { extractionId: mapping.extractionId, mappingId: mapping.id, blocks };
}

export interface ExtractionReview {
  submissionId: string;
  submissionFormat: SubmissionFormat;
  extractionId: string | null;
  extractionAvailable: boolean;
  mappingStatus: MappingStatus | null;
  mappingReason: string | null;
  matchedBlocks: unknown;
  eligibleForEvaluation: boolean;
  threshold: number;
}

/**
 * Read-only review payload for teachers/admins. Exposes the current extraction,
 * its mapping outcome, and whether AI-01C may proceed.
 */
export async function getExtractionReview(submissionId: string): Promise<ExtractionReview> {
  const submission = await loadSubmission(submissionId);
  const latestDoc = submission.documents[0];
  const threshold = await getMatchingThreshold();

  if (!latestDoc) {
    return {
      submissionId,
      submissionFormat: submission.submissionFormat,
      extractionId: null,
      extractionAvailable: false,
      mappingStatus: null,
      mappingReason: null,
      matchedBlocks: [],
      eligibleForEvaluation: false,
      threshold,
    };
  }

  const mapping = await prisma.submissionMapping.findUnique({
    where: {
      submissionId_extractionId: { submissionId, extractionId: latestDoc.id },
    },
  });

  const eligibleForEvaluation =
    mapping?.mappingStatus === MappingStatus.MATCHED &&
    latestDoc.structuredExtraction != null;

  return {
    submissionId,
    submissionFormat: submission.submissionFormat,
    extractionId: latestDoc.id,
    extractionAvailable: latestDoc.structuredExtraction != null,
    mappingStatus: mapping?.mappingStatus ?? null,
    mappingReason: mapping?.mappingReason ?? null,
    matchedBlocks: mapping?.matchedBlocks ?? [],
    eligibleForEvaluation,
    threshold,
  };
}

export const questionMatchingService = {
  matchSubjectiveAnswer,
  getCurrentExtractionMapping,
  assertEligibleForEvaluation,
  getExtractionReview,
  getMatchingThreshold,
};

export default questionMatchingService;
