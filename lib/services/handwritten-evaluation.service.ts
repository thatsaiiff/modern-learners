import { EvaluationJobStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { MODEL_ROUTES } from "@/lib/ai/config";
import { AiGatewayValidationError } from "@/lib/ai/errors";
import { RubricInput } from "@/lib/ai/evaluation/types";
import { EVALUATION_VARIANTS, PROMPT_VERSIONS } from "@/lib/ai/evaluation/prompts";
import { SubjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import {
  resolveHandwrittenAnswerForEvaluation,
  HandwrittenAnswerError,
  HandwrittenAnswerErrorCode,
} from "@/lib/services/handwritten-answer.service";

/**
 * AI-01I Step E — handwritten evaluation.
 *
 * A THIN ORCHESTRATOR, not a second evaluation engine. It:
 *   1. resolves the question-scoped handwritten answer (AI-01I Step D),
 *   2. refuses anything that is not a MATCHED mapping with a legible answer,
 *   3. delegates the actual evaluation to the shared AI-01C engine
 *      (`SubjectiveEvaluationService.evaluateSubjectiveAnswer`) with the
 *      handwritten-v1 variant,
 *   4. re-checks for a stale extraction/mapping immediately before persisting,
 *   5. persists an AIEvaluation carrying full extraction/mapping provenance.
 *
 * Gateway invocation, response schema, marks clamping and AI error semantics all
 * remain owned by the shared engine. Nothing here duplicates them.
 *
 * Marks proposed by the AI are proposals only. Result, AttemptAnswer,
 * TeacherEvaluationReview, leaderboards and analytics are never written here:
 * teacher review remains the only path to official subjective marks.
 */

/**
 * Step E's public error contract.
 *
 * The union deliberately SUBSUMES the Step D resolver codes rather than
 * flattening them: a caller can still distinguish an ILLEGIBLE answer from an
 * AMBIGUOUS mapping from a malformed SER. Resolution-stage codes are preserved
 * verbatim; the remaining codes are specific to job lifecycle and persistence.
 */
export type HandwrittenEvaluationErrorCode =
  | HandwrittenAnswerErrorCode
  | "JOB_NOT_FOUND"
  | "JOB_MISSING_EXTRACTION"
  | "RESOLUTION_REJECTED"
  | "STALE_EXTRACTION"
  | "PERSISTENCE_FAILED";

export class HandwrittenEvaluationError extends Error {
  constructor(
    message: string,
    readonly code: HandwrittenEvaluationErrorCode
  ) {
    super(message);
    this.name = "HandwrittenEvaluationError";
  }
}

/**
 * Normalises anything thrown during resolution into Step E's single public error
 * type, preserving the semantic code.
 *
 * Before this existed, `createHandwrittenEvaluationJob` resolved the answer
 * before any EvaluationJob existed and let a raw HandwrittenAnswerError escape,
 * forcing every caller to import a Step D type and special-case it. Now a
 * resolver failure always surfaces as a HandwrittenEvaluationError carrying the
 * same code, so Step E's contract is the only thing callers must handle.
 */
export function toHandwrittenEvaluationError(err: unknown): HandwrittenEvaluationError {
  if (err instanceof HandwrittenEvaluationError) return err;

  if (err instanceof HandwrittenAnswerError) {
    return new HandwrittenEvaluationError(err.message, err.code);
  }

  const message =
    (err as Error)?.message || "Handwritten answer could not be resolved.";
  return new HandwrittenEvaluationError(message, "RESOLUTION_REJECTED");
}

const PRISMA_UNIQUE_VIOLATION = "P2002";

interface EvaluationContext {
  questionText: string;
  maxMarks: number;
  referenceAnswer: string | null;
  rubric: RubricInput | undefined;
  subjectName: string | null;
  chapterName: string | null;
}

/**
 * Resolves the authoritative question context for a submission. Mirrors the
 * field resolution AI-01C performs in processEvaluationJob, but reads only from
 * ExamQuestion/Question and never from typedContent.
 */
async function loadEvaluationContext(submissionId: string): Promise<EvaluationContext> {
  const submission = await prisma.subjectiveSubmission.findUnique({
    where: { id: submissionId },
    include: {
      question: true,
      examQuestion: true,
      attempt: { include: { exam: { include: { subject: true, chapter: true } } } },
    },
  });

  if (!submission) {
    throw new HandwrittenEvaluationError(
      `Subjective submission "${submissionId}" not found.`,
      "RESOLUTION_REJECTED"
    );
  }

  const examQ = submission.examQuestion;
  const rawSnap = (examQ?.questionSnapshot as Record<string, unknown>) || {};
  const snapQuestion = rawSnap.question as { text?: unknown } | undefined;

  const questionText =
    (typeof snapQuestion?.text === "string" ? snapQuestion.text : null) ||
    submission.question?.questionText ||
    "Evaluate the student's submission.";

  const maxMarks = examQ?.marks || submission.question?.defaultMarks || 5.0;
  const referenceAnswer =
    (typeof rawSnap.explanation === "string" ? rawSnap.explanation : undefined) ||
    submission.question?.explanation ||
    null;

  const rawRubric = (submission.question?.rubric || rawSnap.rubric) as RubricInput | undefined;

  return {
    questionText,
    maxMarks,
    referenceAnswer,
    rubric: rawRubric,
    subjectName: submission.attempt?.exam?.subject?.name || null,
    chapterName: submission.attempt?.exam?.chapter?.name || null,
  };
}

export interface CreateHandwrittenJobOptions {
  targetModel?: string;
}

/**
 * Creates an EvaluationJob pinned to the CURRENT extraction. The extraction id
 * is resolved up front so a retry can never silently re-point the job at a newer
 * document.
 */
export async function createHandwrittenEvaluationJob(
  submissionId: string,
  options: CreateHandwrittenJobOptions = {}
) {
  // Resolving first guarantees we only ever create a job for a submission that
  // has a current, matched, legible handwritten answer. Because this runs before
  // any EvaluationJob exists, the resolver error is normalised here: no
  // EvaluationJob is created and no Step D type escapes to the caller.
  let resolution;
  try {
    resolution = await resolveHandwrittenAnswerForEvaluation(submissionId);
  } catch (err) {
    throw toHandwrittenEvaluationError(err);
  }

  // Expire stale in-flight jobs (>50s, e.g. interrupted serverless invocation) so retries recover cleanly
  if (typeof prisma.evaluationJob?.updateMany === "function") {
    await prisma.evaluationJob.updateMany({
      where: {
        submissionId,
        extractionId: resolution.extractionId,
        status: { in: [EvaluationJobStatus.QUEUED, EvaluationJobStatus.PROCESSING] },
        queuedAt: { lt: new Date(Date.now() - 50_000) },
      },
      data: {
        status: EvaluationJobStatus.FAILED,
        errorMessage: "Previous handwritten evaluation attempt timed out before completion.",
      },
    });
  }

  const existing = await prisma.evaluationJob.findFirst({
    where: { submissionId, extractionId: resolution.extractionId },
    orderBy: { queuedAt: "desc" },
  });

  if (existing) {
    const isInFlight =
      existing.status === EvaluationJobStatus.QUEUED ||
      existing.status === EvaluationJobStatus.PROCESSING;
    const refTime = (existing.startedAt ?? existing.queuedAt)?.getTime?.();
    if (isInFlight && typeof refTime === "number" && Date.now() - refTime > 50_000) {
      await prisma.evaluationJob.update({
        where: { id: existing.id },
        data: {
          status: EvaluationJobStatus.FAILED,
          errorMessage: "Previous handwritten evaluation attempt timed out before completion.",
          retryCount: { increment: 1 },
        },
      });
    } else {
      return existing;
    }
  }

  return await prisma.evaluationJob.create({
    data: {
      submissionId,
      extractionId: resolution.extractionId,
      status: EvaluationJobStatus.QUEUED,
      targetModel:
        options.targetModel || process.env.OMNIROUTE_EVAL_MODEL || MODEL_ROUTES.FAST,
      promptVersion: PROMPT_VERSIONS.HANDWRITTEN_V1,
    },
  });
}

export interface ProcessHandwrittenJobOptions {
  forceRetry?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  engine?: SubjectiveEvaluationService;
}

/**
 * The persisted outcome of a handwritten evaluation.
 *
 * `job` is the EvaluationJob row as returned by Prisma, so callers can report
 * the authoritative lifecycle status rather than assuming one. AIEvaluation has
 * no status column; EvaluationJob is the lifecycle authority.
 */
export interface HandwrittenEvaluationResult<
  TEvaluation = Awaited<ReturnType<typeof prisma.aIEvaluation.create>>,
  TJob = Awaited<ReturnType<typeof prisma.evaluationJob.update>>
> {
  evaluation: TEvaluation;
  job: TJob;
}

/**
 * Executes a handwritten EvaluationJob. Synchronous and in-process, matching the
 * existing AI-01C architecture: no external queue is introduced.
 */
export async function processHandwrittenEvaluationJob(
  jobId: string,
  options: ProcessHandwrittenJobOptions = {}
): Promise<HandwrittenEvaluationResult> {
  const job = await prisma.evaluationJob.findUnique({ where: { id: jobId } });

  if (!job) {
    throw new HandwrittenEvaluationError(`Evaluation job "${jobId}" not found.`, "JOB_NOT_FOUND");
  }

  if (!job.extractionId) {
    const message = `Evaluation job "${jobId}" has no extractionId; handwritten jobs must be pinned to an extraction.`;
    await failJob(jobId, EvaluationJobStatus.FAILED_VALIDATION, message, "JOB_MISSING_EXTRACTION");
    throw new HandwrittenEvaluationError(message, "JOB_MISSING_EXTRACTION");
  }

  // Database-backed idempotency: the AI-01I Step B partial unique index on
  // (submissionId, extractionId) guarantees at most one AIEvaluation per
  // extraction. This read is an optimisation, not the correctness mechanism.
  if (job.status === EvaluationJobStatus.COMPLETED && !options.forceRetry) {
    const existing = await prisma.aIEvaluation.findFirst({
      where: { submissionId: job.submissionId, extractionId: job.extractionId },
      orderBy: { createdAt: "desc" },
    });
    if (existing) return { evaluation: existing, job };
  }

  await prisma.evaluationJob.update({
    where: { id: jobId },
    data: { status: EvaluationJobStatus.PROCESSING, startedAt: new Date() },
  });

  const engine = options.engine || new SubjectiveEvaluationService();

  let firstResolution;
  try {
    // Step D enforces every pre-AI gate: HANDWRITTEN_DOCUMENT format, current
    // extraction, MATCHED mapping, SER schema + documentId integrity, matched
    // block references, question scoping, and non-ILLEGIBLE legibility.
    firstResolution = await resolveHandwrittenAnswerForEvaluation(job.submissionId);
  } catch (err) {
    const normalized = toHandwrittenEvaluationError(err);
    await failJob(jobId, EvaluationJobStatus.FAILED_VALIDATION, normalized.message, normalized.code);
    throw normalized;
  }

  if (firstResolution.extractionId !== job.extractionId) {
    const message = `Job "${jobId}" is pinned to extraction "${job.extractionId}" but the current extraction is "${firstResolution.extractionId}".`;
    await failJob(jobId, EvaluationJobStatus.FAILED_VALIDATION, message, "STALE_EXTRACTION");
    throw new HandwrittenEvaluationError(message, "STALE_EXTRACTION");
  }

  const context = await loadEvaluationContext(job.submissionId);

  let evaluationResult;
  try {
    evaluationResult = await engine.evaluateSubjectiveAnswer(
      {
        submissionId: job.submissionId,
        questionText: context.questionText,
        maxMarks: context.maxMarks,
        // Answer text comes exclusively from the matched SER blocks.
        studentAnswer: firstResolution.text,
        referenceAnswer: context.referenceAnswer,
        rubric: context.rubric,
        subjectName: context.subjectName,
        chapterName: context.chapterName,
        variant: EVALUATION_VARIANTS.HANDWRITTEN_V1,
        model: job.targetModel,
      },
      { signal: options.signal, timeoutMs: options.timeoutMs }
    );
  } catch (err) {
    const isValidation = err instanceof AiGatewayValidationError;
    await prisma.evaluationJob.update({
      where: { id: jobId },
      data: {
        status: isValidation ? EvaluationJobStatus.FAILED_VALIDATION : EvaluationJobStatus.FAILED,
        errorMessage: (err as Error)?.message || "Handwritten evaluation failed",
        errorMeta: isValidation
          ? ({
              validationIssues: (err as AiGatewayValidationError).validationIssues,
              rawText: (err as AiGatewayValidationError).rawText,
            } as Prisma.InputJsonValue)
          : ({ error: (err as Error)?.message || "Handwritten evaluation failed" } as Prisma.InputJsonValue),
        retryCount: { increment: 1 },
      },
    });
    throw err;
  }

  // Stale-extraction protection. The document or mapping could have changed while
  // the AI call was in flight. Re-resolve and compare before persisting, so a
  // proposal derived from superseded content is never attached to a newer
  // document. We do not silently retry against the new extraction.
  let secondResolution;
  try {
    secondResolution = await resolveHandwrittenAnswerForEvaluation(job.submissionId);
  } catch (err) {
    const normalized = toHandwrittenEvaluationError(err);
    await failJob(jobId, EvaluationJobStatus.FAILED_VALIDATION, normalized.message, normalized.code);
    throw normalized;
  }

  if (secondResolution.extractionId !== firstResolution.extractionId) {
    const message = `Extraction changed from "${firstResolution.extractionId}" to "${secondResolution.extractionId}" during evaluation; the result was discarded.`;
    await failJob(jobId, EvaluationJobStatus.FAILED_VALIDATION, message, "STALE_EXTRACTION");
    throw new HandwrittenEvaluationError(message, "STALE_EXTRACTION");
  }

  if (secondResolution.mappingId !== firstResolution.mappingId) {
    const message = `Mapping changed from "${firstResolution.mappingId}" to "${secondResolution.mappingId}" during evaluation; the result was discarded.`;
    await failJob(jobId, EvaluationJobStatus.FAILED_VALIDATION, message, "STALE_MAPPING");
    throw new HandwrittenEvaluationError(message, "STALE_MAPPING");
  }

  const promptVersion = PROMPT_VERSIONS.HANDWRITTEN_V1;

  try {
    const aiEvaluation = await prisma.aIEvaluation.create({
      data: {
        submissionId: job.submissionId,
        jobId: job.id,
        // Provenance is mandatory for a handwritten evaluation.
        extractionId: firstResolution.extractionId,
        mappingId: firstResolution.mappingId,
        proposedMarks: evaluationResult.proposedMarks,
        maxMarks: evaluationResult.maxMarks,
        confidence: evaluationResult.confidence,
        criteriaEvaluations: evaluationResult.criteriaEvaluations as unknown as Prisma.InputJsonValue,
        deductions: evaluationResult.deductions as unknown as Prisma.InputJsonValue,
        positiveFeedback: evaluationResult.positiveFeedback,
        improvementSuggestions: evaluationResult.improvementSuggestions as unknown as Prisma.InputJsonValue,
        extractedAnswerSummary: evaluationResult.extractedAnswerSummary,
        uncertainties: evaluationResult.uncertainties as unknown as Prisma.InputJsonValue,
        modelProvider: evaluationResult.evaluatorMetadata.provider,
        modelName: evaluationResult.evaluatorMetadata.model,
        promptVersion,
        tokenUsage: {
          promptTokens: evaluationResult.evaluatorMetadata.promptTokens,
          completionTokens: evaluationResult.evaluatorMetadata.completionTokens,
          totalTokens: evaluationResult.evaluatorMetadata.totalTokens,
        } as Prisma.InputJsonValue,
        estimatedCostUsd: evaluationResult.evaluatorMetadata.estimatedCostUsd,
        rawResponse: {
          durationMs: evaluationResult.evaluatorMetadata.durationMs,
          timestamp: evaluationResult.evaluatorMetadata.timestamp,
          legibility: firstResolution.legibility,
          legibilityReason: firstResolution.legibilityReason,
          blockCount: firstResolution.blockCount,
          lowestBlockConfidence: firstResolution.lowestBlockConfidence,
          extractionOverallConfidence: firstResolution.extractionOverallConfidence,
        } as Prisma.InputJsonValue,
      },
    });

    // The status is read back from the row Prisma just wrote, not assumed.
    const completedJob = await prisma.evaluationJob.update({
      where: { id: jobId },
      data: {
        status: EvaluationJobStatus.COMPLETED,
        completedAt: new Date(),
        errorMessage: null,
        errorMeta: Prisma.JsonNull,
      },
    });

    return { evaluation: aiEvaluation, job: completedJob };
  } catch (err) {
    // The Step B partial unique index is the authoritative idempotency guard: a
    // concurrent evaluation of the same (submissionId, extractionId) loses the
    // race here and we return the winner instead of inserting a duplicate.
    if ((err as { code?: string })?.code === PRISMA_UNIQUE_VIOLATION) {
      const existing = await prisma.aIEvaluation.findFirst({
        where: { submissionId: job.submissionId, extractionId: firstResolution.extractionId },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        const completedJob = await prisma.evaluationJob.update({
          where: { id: jobId },
          data: { status: EvaluationJobStatus.COMPLETED, completedAt: new Date() },
        });
        return { evaluation: existing, job: completedJob };
      }
    }

    await prisma.evaluationJob.update({
      where: { id: jobId },
      data: {
        status: EvaluationJobStatus.FAILED,
        errorMessage: (err as Error)?.message || "Failed to persist handwritten evaluation",
        retryCount: { increment: 1 },
      },
    });
    throw new HandwrittenEvaluationError(
      (err as Error)?.message || "Failed to persist handwritten evaluation",
      "PERSISTENCE_FAILED"
    );
  }
}

async function failJob(
  jobId: string,
  status: EvaluationJobStatus,
  message: string,
  reason: string
) {
  await prisma.evaluationJob.update({
    where: { id: jobId },
    data: {
      status,
      errorMessage: message,
      errorMeta: { reason } as Prisma.InputJsonValue,
      retryCount: { increment: 1 },
    },
  });
}

/** Creates and immediately executes a handwritten evaluation in one step. */
export async function evaluateHandwrittenSubmissionDirect(
  submissionId: string,
  options: ProcessHandwrittenJobOptions & CreateHandwrittenJobOptions = {}
) {
  const job = await createHandwrittenEvaluationJob(submissionId, options);
  return await processHandwrittenEvaluationJob(job.id, options);
}

export const handwrittenEvaluationService = {
  createHandwrittenEvaluationJob,
  processHandwrittenEvaluationJob,
  evaluateHandwrittenSubmissionDirect,
};

export default handwrittenEvaluationService;
