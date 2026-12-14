import prisma from "@/lib/prisma";
import { EvaluationJobStatus, Prisma, SubmissionFormat } from "@prisma/client";
import { aiGateway, IAiGatewayService } from "@/lib/ai";
import { MODEL_ROUTES, createBoundedAbortSignal } from "@/lib/ai/config";
import { AiGatewayValidationError } from "@/lib/ai/errors";
import { assertEligibleForEvaluation } from "@/lib/services/question-matching.service";
import {
  SubjectiveEvaluationInput,
  SubjectiveEvaluationResult,
  subjectiveEvaluationResponseSchema,
  RubricInput,
} from "@/lib/ai/evaluation/types";
import {
  PROMPT_VERSIONS,
  buildSubjectiveEvaluationSystemPrompt,
  buildSubjectiveEvaluationUserPrompt,
  resolvePromptVersion,
} from "@/lib/ai/evaluation/prompts";

export class SubjectiveEvaluationService {
  private readonly gateway: IAiGatewayService;

  constructor(gateway?: IAiGatewayService) {
    this.gateway = gateway || aiGateway;
  }

  /**
   * Evaluates a subjective student answer directly via the AI Gateway.
   * Returns a strongly-typed, validated evaluation with bounded proposed marks.
   *
   * This is the single shared evaluation engine for BOTH AI-01C typed answers
   * and AI-01I handwritten answers. `input.variant` selects the system directive
   * and default prompt version only; gateway invocation, response schema, marks
   * clamping and error semantics are shared. Omitting the variant preserves the
   * historical typed behaviour byte-for-byte.
   */
  async evaluateSubjectiveAnswer(
    input: SubjectiveEvaluationInput,
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ): Promise<SubjectiveEvaluationResult> {
    const maxMarks = Math.max(0.5, input.maxMarks);
    const systemPrompt = buildSubjectiveEvaluationSystemPrompt(input.variant);
    const userPrompt = buildSubjectiveEvaluationUserPrompt({
      ...input,
      maxMarks,
    });
    const promptVersion = resolvePromptVersion(input.variant, input.promptVersion);
    const primaryModel =
      input.model || process.env.OMNIROUTE_EVAL_MODEL || MODEL_ROUTES.FAST;

    const evalStartMs = Date.now();
    const totalBudgetMs = options?.timeoutMs ?? 42_000;
    const primaryTimeoutMs =
      totalBudgetMs >= 40_000
        ? Math.min(18_000, totalBudgetMs)
        : Math.min(14_000, Math.max(3_000, Math.floor(totalBudgetMs * 0.45)));
    const combinedSignal = createBoundedAbortSignal(totalBudgetMs, options?.signal);

    let response;
    try {
      response = await this.gateway.generateStructured({
        messages: [{ role: "user", content: userPrompt }],
        systemPrompt,
        schema: subjectiveEvaluationResponseSchema,
        model: primaryModel,
        maxTokens: 1200,
        timeoutMs: primaryTimeoutMs,
        maxRetries: 0,
        promptVersion,
        signal: combinedSignal,
      });
    } catch (primaryErr) {
      const remainingMs = totalBudgetMs - (Date.now() - evalStartMs);
      const fallbackCapMs = totalBudgetMs >= 40_000 ? totalBudgetMs : 20_000;
      // Fallback to MODEL_ROUTES.AUTO if primary route fails/times out within shared budget
      if (
        primaryModel !== MODEL_ROUTES.AUTO &&
        !combinedSignal?.aborted &&
        remainingMs >= 3000 &&
        !(primaryErr instanceof AiGatewayValidationError)
      ) {
        response = await this.gateway.generateStructured({
          messages: [{ role: "user", content: userPrompt }],
          systemPrompt,
          schema: subjectiveEvaluationResponseSchema,
          model: MODEL_ROUTES.AUTO,
          maxTokens: 1200,
          timeoutMs: Math.min(fallbackCapMs, remainingMs),
          maxRetries: 0,
          promptVersion,
          signal: combinedSignal,
        });
      } else {
        throw primaryErr;
      }
    }

    const data = response.data;

    // Strict Invariant: proposedMarks must be within [0, maxMarks]
    const rawProposed = typeof data.proposedMarks === "number" ? data.proposedMarks : 0;
    const proposedMarks = Math.min(Math.max(0, parseFloat(rawProposed.toFixed(2))), maxMarks);
    const percentage = parseFloat(((proposedMarks / maxMarks) * 100).toFixed(2));

    // Ensure criteria awarded marks are also clamped within criterion maxMarks
    const sanitizedCriteria = (data.criteriaEvaluations || []).map((crit) => {
      const cMax = Math.max(0, crit.maxMarks);
      const cAwarded = Math.min(Math.max(0, crit.awardedMarks), cMax);
      return {
        ...crit,
        maxMarks: cMax,
        awardedMarks: parseFloat(cAwarded.toFixed(2)),
      };
    });

    return {
      proposedMarks,
      maxMarks,
      percentage,
      confidence: data.confidence ?? 0.9,
      criteriaEvaluations: sanitizedCriteria,
      deductions: (data.deductions || []).map((d) => ({
        ...d,
        category: d.category ?? "OTHER",
      })),
      positiveFeedback: data.positiveFeedback,
      improvementSuggestions: data.improvementSuggestions || [],
      extractedAnswerSummary: data.extractedAnswerSummary || null,
      uncertainties: data.uncertainties || [],
      evaluatorMetadata: {
        provider: response.metadata.provider,
        model: response.metadata.model,
        promptVersion,
        promptTokens: response.metadata.promptTokens ?? null,
        completionTokens: response.metadata.completionTokens ?? null,
        totalTokens: response.metadata.totalTokens ?? null,
        estimatedCostUsd: response.metadata.estimatedCostUsd ?? null,
        durationMs: response.metadata.durationMs,
        timestamp: response.metadata.timestamp,
      },
    };
  }

  /**
   * Creates an asynchronous EvaluationJob record for a subjective submission.
   */
  async createEvaluationJob(
    submissionId: string,
    options?: { targetModel?: string; promptVersion?: string }
  ) {
    const submission = await prisma.subjectiveSubmission.findUnique({
      where: { id: submissionId },
      include: {
        evaluationJobs: {
          orderBy: { queuedAt: "desc" },
        },
      },
    });

    if (!submission) {
      throw new Error(`Subjective submission "${submissionId}" not found.`);
    }

    // Mark stale in-flight jobs (>50s, e.g. interrupted serverless invocation) as FAILED so retries recover cleanly
    const nowMs = Date.now();
    const staleJob = submission.evaluationJobs.find((j) => {
      if (j.status !== EvaluationJobStatus.QUEUED && j.status !== EvaluationJobStatus.PROCESSING) {
        return false;
      }
      const refTime = (j.startedAt ?? j.queuedAt).getTime();
      return nowMs - refTime > 50_000;
    });
    if (staleJob && typeof prisma.evaluationJob?.update === "function") {
      await prisma.evaluationJob.update({
        where: { id: staleJob.id },
        data: {
          status: EvaluationJobStatus.FAILED,
          errorMessage: "Previous evaluation attempt timed out before completion.",
          retryCount: { increment: 1 },
        },
      });
    }

    // Idempotency: If a fresh active job is already queued or processing, return it
    const activeJob = submission.evaluationJobs.find((j) => {
      if (j.id === staleJob?.id) return false;
      return j.status === EvaluationJobStatus.QUEUED || j.status === EvaluationJobStatus.PROCESSING;
    });
    if (activeJob) {
      return activeJob;
    }

    const targetModel =
      options?.targetModel || process.env.OMNIROUTE_EVAL_MODEL || MODEL_ROUTES.FAST;
    const promptVersion = options?.promptVersion || PROMPT_VERSIONS.SUBJECTIVE_V1;

    return await prisma.evaluationJob.create({
      data: {
        submissionId,
        status: EvaluationJobStatus.QUEUED,
        targetModel,
        promptVersion,
      },
    });
  }

  /**
   * Executes an EvaluationJob: updates lifecycle, requests evaluation from AiGateway,
   * validates result, and persists immutable AIEvaluation record.
   */
  async processEvaluationJob(
    jobId: string,
    options?: { forceRetry?: boolean; signal?: AbortSignal; timeoutMs?: number }
  ) {
    const job = await prisma.evaluationJob.findUnique({
      where: { id: jobId },
      include: {
        submission: {
          include: {
            question: true,
            examQuestion: true,
            attempt: {
              include: {
                exam: {
                  include: { subject: true, class: true, chapter: true },
                },
              },
            },
            aiEvaluations: {
              orderBy: { createdAt: "desc" },
            },
          },
        },
      },
    });

    if (!job) {
      throw new Error(`Evaluation job "${jobId}" not found.`);
    }

    // Idempotency check: Return existing evaluation if already completed and not force-retrying
    if (job.status === EvaluationJobStatus.COMPLETED && !options?.forceRetry) {
      const latestEvaluation = job.submission.aiEvaluations[0];
      if (latestEvaluation) {
        return latestEvaluation;
      }
    }

    // Transition lifecycle: PROCESSING
    await prisma.evaluationJob.update({
      where: { id: jobId },
      data: {
        status: EvaluationJobStatus.PROCESSING,
        startedAt: new Date(),
      },
    });

    const submission = job.submission;

    // Resolve question details from ExamQuestion snapshot or original Question
    const examQ = submission.examQuestion;
    const rawSnap = (examQ?.questionSnapshot as Record<string, unknown>) || {};
    const questionText =
      (typeof rawSnap.question === "object" && rawSnap.question && "text" in rawSnap.question
        ? String((rawSnap.question as { text?: string }).text)
        : null) ||
      submission.question?.questionText ||
      "Evaluate the student's submission.";

    const maxMarks = examQ?.marks || submission.question?.defaultMarks || 5.0;
    const studentAnswer = submission.typedContent || "";
    const fallbackCorrect =
      typeof rawSnap.correctAnswer === "string"
        ? rawSnap.correctAnswer
        : Array.isArray(rawSnap.correctAnswer)
          ? rawSnap.correctAnswer.join(", ")
          : null;
    const referenceAnswer =
      (rawSnap.explanation as string | undefined) ||
      submission.question?.explanation ||
      fallbackCorrect ||
      null;

    /*
     * Rubric resolution, in precedence order:
     *   1. Question.rubric            — the Question row's own column
     *   2. snapshot.rubric            — a top-level rubric on the snapshot
     *   3. snapshot.evaluation.rubric — where the IMPORTER persists it
     *
     * Path 3 was missing. question-paper.service writes the imported rubric to
     * `questionSnapshot.evaluation.rubric` (commented there as "the shape the
     * evaluator reads"), but this resolver read only paths 1 and 2. For every
     * imported official paper both of those are undefined — the importer writes
     * no Question.rubric, and the snapshot carries the rubric under
     * `evaluation`, not at the top level — so the AI was invoked with
     * `rubric: null` and evaluated the student's answer against the question text
     * alone, silently ignoring the marking scheme the author supplied.
     *
     * Added as an additional READ path only. Nothing is stored twice and no
     * existing resolution changes result.
     */
    const rawRubric = (submission.question?.rubric ||
      rawSnap.rubric ||
      (rawSnap.evaluation as { rubric?: RubricInput } | undefined)?.rubric) as
      | RubricInput
      | undefined;

    const subjectName = submission.attempt?.exam?.subject?.name || null;
    const chapterName = submission.attempt?.exam?.chapter?.name || null;

    try {
      // AI-01H boundary: a handwritten submission may only be evaluated when
      // its LATEST extraction has a verified MATCHED mapping. An older MATCHED
      // mapping from a superseded extraction never authorises evaluation.
      if (submission.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT) {
        await assertEligibleForEvaluation(submission.id);
      }

      const evaluationResult = await this.evaluateSubjectiveAnswer(
        {
          submissionId: submission.id,
          questionText,
          maxMarks,
          studentAnswer,
          referenceAnswer,
          rubric: rawRubric || null,
          subjectName,
          chapterName,
          promptVersion: job.promptVersion,
          model: job.targetModel,
        },
        { signal: options?.signal, timeoutMs: options?.timeoutMs }
      );

      // Persist AIEvaluation record
      const aiEvaluation = await prisma.aIEvaluation.create({
        data: {
          submissionId: submission.id,
          jobId: job.id,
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
          promptVersion: evaluationResult.evaluatorMetadata.promptVersion,
          tokenUsage: {
            promptTokens: evaluationResult.evaluatorMetadata.promptTokens,
            completionTokens: evaluationResult.evaluatorMetadata.completionTokens,
            totalTokens: evaluationResult.evaluatorMetadata.totalTokens,
          } as Prisma.InputJsonValue,
          estimatedCostUsd: evaluationResult.evaluatorMetadata.estimatedCostUsd,
          rawResponse: {
            durationMs: evaluationResult.evaluatorMetadata.durationMs,
            timestamp: evaluationResult.evaluatorMetadata.timestamp,
          } as Prisma.InputJsonValue,
        },
      });

      // Transition lifecycle: COMPLETED
      await prisma.evaluationJob.update({
        where: { id: jobId },
        data: {
          status: EvaluationJobStatus.COMPLETED,
          completedAt: new Date(),
          errorMessage: null,
          errorMeta: Prisma.JsonNull,
        },
      });

      return aiEvaluation;
    } catch (err: unknown) {
      const isValidationError = err instanceof AiGatewayValidationError;
      const status = isValidationError
        ? EvaluationJobStatus.FAILED_VALIDATION
        : EvaluationJobStatus.FAILED;

      const errorMessage = (err as Error)?.message || "Evaluation job failed";
      const errorMeta = isValidationError
        ? ({
            validationIssues: (err as AiGatewayValidationError).validationIssues,
            rawText: (err as AiGatewayValidationError).rawText,
          } as Prisma.InputJsonValue)
        : ({ error: errorMessage } as Prisma.InputJsonValue);

      await prisma.evaluationJob.update({
        where: { id: jobId },
        data: {
          status,
          errorMessage,
          errorMeta,
          retryCount: { increment: 1 },
        },
      });

      throw err;
    }
  }

  /**
   * High-level convenience: creates and executes an evaluation job in one step.
   */
  async evaluateSubmissionDirect(
    submissionId: string,
    options?: { targetModel?: string; promptVersion?: string; signal?: AbortSignal; timeoutMs?: number }
  ) {
    const job = await this.createEvaluationJob(submissionId, options);
    return await this.processEvaluationJob(job.id, options);
  }

  /**
   * Evaluates typed subjective submissions STRICTLY ONE BY ONE in sequence.
   * Each question is evaluated, persisted to the database, and settled before
   * moving to the next so large multi-question prompts never time out or fail
   * JSON parsing in production.
   */
  async evaluateTypedBatchDirect(
    submissionIds: string[],
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ): Promise<{
    evaluatedIds: string[];
    errors: Array<{ submissionId: string; error: string }>;
  }> {
    const uniqueIds = [...new Set(submissionIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      return { evaluatedIds: [], errors: [] };
    }

    const submissions = await prisma.subjectiveSubmission.findMany({
      where: {
        id: { in: uniqueIds },
      },
      include: {
        documents: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { structuredExtraction: true },
        },
        aiEvaluations: { select: { id: true }, take: 1 },
      },
      orderBy: { createdAt: "asc" },
    });

    const hasAnswerText = (s: (typeof submissions)[number]): boolean => {
      const typed = (s.typedContent || "").trim();
      const ocr =
        (
          s.documents?.[0]?.structuredExtraction as
            | { plainText?: string }
            | null
            | undefined
        )?.plainText?.trim() || "";
      return typed.length > 0 || ocr.length > 0;
    };

    const pending = submissions.filter(
      (s) => s.aiEvaluations.length === 0 && hasAnswerText(s)
    );
    if (pending.length === 0) {
      return { evaluatedIds: [], errors: [] };
    }

    const evaluatedIds: string[] = [];
    const errors: Array<{ submissionId: string; error: string }> = [];

    for (const sub of pending) {
      if (options?.signal?.aborted) {
        errors.push({
          submissionId: sub.id,
          error: "Evaluation aborted before starting item",
        });
        continue;
      }

      try {
        await this.evaluateSubmissionDirect(sub.id, {
          timeoutMs: 34_000,
          ...options,
        });
        evaluatedIds.push(sub.id);
      } catch (err) {
        errors.push({
          submissionId: sub.id,
          error: err instanceof Error ? err.message : "Evaluation failed",
        });
      }
    }

    return { evaluatedIds, errors };
  }
}

export const subjectiveEvaluationService = new SubjectiveEvaluationService();
export default subjectiveEvaluationService;
