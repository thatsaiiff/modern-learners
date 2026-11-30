import { z } from "zod";
import prisma from "@/lib/prisma";
import {
  EvaluationJobStatus,
  Prisma,
  SubmissionFormat,
} from "@prisma/client";
import { aiGateway, IAiGatewayService } from "@/lib/ai";
import { MODEL_ROUTES } from "@/lib/ai/config";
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

const batchSubjectiveEvaluationResponseSchema = z.object({
  evaluations: z.array(
    subjectiveEvaluationResponseSchema.extend({
      submissionId: z.string().min(1),
    })
  ),
});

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
    options?: { signal?: AbortSignal }
  ): Promise<SubjectiveEvaluationResult> {
    const maxMarks = Math.max(0.5, input.maxMarks);
    const systemPrompt = buildSubjectiveEvaluationSystemPrompt(input.variant);
    const userPrompt = buildSubjectiveEvaluationUserPrompt({
      ...input,
      maxMarks,
    });
    const promptVersion = resolvePromptVersion(input.variant, input.promptVersion);
    const model = input.model || MODEL_ROUTES.REASONING;

    const response = await this.gateway.generateStructured({
      messages: [{ role: "user", content: userPrompt }],
      systemPrompt,
      schema: subjectiveEvaluationResponseSchema,
      model,
      maxTokens: 900,
      timeoutMs: 42000,
      promptVersion,
      signal: options?.signal,
    });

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

    // Mark stale in-flight jobs (>75s, e.g. interrupted serverless invocation) as FAILED so retries recover cleanly
    const nowMs = Date.now();
    const staleJob = submission.evaluationJobs.find((j) => {
      if (j.status !== EvaluationJobStatus.QUEUED && j.status !== EvaluationJobStatus.PROCESSING) {
        return false;
      }
      const refTime = (j.startedAt ?? j.queuedAt).getTime();
      return nowMs - refTime > 75_000;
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

    const targetModel = options?.targetModel || MODEL_ROUTES.REASONING;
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
    options?: { forceRetry?: boolean; signal?: AbortSignal }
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
        { signal: options?.signal }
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
    options?: { targetModel?: string; promptVersion?: string; signal?: AbortSignal }
  ) {
    const job = await this.createEvaluationJob(submissionId, options);
    return await this.processEvaluationJob(job.id, options);
  }

  /**
   * Evaluates multiple typed subjective submissions in compact sequential batches
   * (up to 7 items per OmniRoute request) so 6–15 short answers finish in ~15–30s
   * without overwhelming upstream model concurrency or hitting serverless timeouts.
   */
  async evaluateTypedBatchDirect(
    submissionIds: string[],
    options?: { signal?: AbortSignal }
  ): Promise<{
    evaluatedIds: string[];
    errors: Array<{ submissionId: string; error: string }>;
  }> {
    const uniqueIds = [...new Set(submissionIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      return { evaluatedIds: [], errors: [] };
    }
    if (uniqueIds.length === 1) {
      try {
        await this.evaluateSubmissionDirect(uniqueIds[0], options);
        return { evaluatedIds: [uniqueIds[0]], errors: [] };
      } catch (err) {
        return {
          evaluatedIds: [],
          errors: [
            {
              submissionId: uniqueIds[0],
              error: err instanceof Error ? err.message : "Evaluation failed",
            },
          ],
        };
      }
    }

    const submissions = await prisma.subjectiveSubmission.findMany({
      where: {
        id: { in: uniqueIds },
        submissionFormat: SubmissionFormat.TYPED_TEXT,
      },
      include: {
        question: true,
        examQuestion: true,
        attempt: {
          include: {
            exam: { include: { subject: true, class: true, chapter: true } },
          },
        },
        aiEvaluations: { select: { id: true }, take: 1 },
      },
    });

    const pending = submissions.filter(
      (s) => s.aiEvaluations.length === 0 && (s.typedContent || "").trim().length > 0
    );
    if (pending.length === 0) {
      return { evaluatedIds: [], errors: [] };
    }
    if (pending.length === 1) {
      try {
        await this.evaluateSubmissionDirect(pending[0].id, options);
        return { evaluatedIds: [pending[0].id], errors: [] };
      } catch (err) {
        return {
          evaluatedIds: [],
          errors: [
            {
              submissionId: pending[0].id,
              error: err instanceof Error ? err.message : "Evaluation failed",
            },
          ],
        };
      }
    }

    const evaluatedIds: string[] = [];
    const errors: Array<{ submissionId: string; error: string }> = [];
    // Batch up to 6 concise short-answer items per OmniRoute call so every batch
    // finishes comfortably within serverless limits, with individual fallback on error.
    const CHUNK_SIZE = 6;

    for (let offset = 0; offset < pending.length; offset += CHUNK_SIZE) {
      const chunk = pending.slice(offset, offset + CHUNK_SIZE);
      const itemBlocks = chunk.map((sub, idx) => {
        const examQ = sub.examQuestion;
        const rawSnap = (examQ?.questionSnapshot as Record<string, unknown>) || {};
        const qText =
          (typeof rawSnap.question === "object" && rawSnap.question && "text" in rawSnap.question
            ? String((rawSnap.question as { text?: string }).text)
            : null) ||
          sub.question?.questionText ||
          "Evaluate the student's submission.";
        const maxMarks = Math.max(0.5, examQ?.marks || sub.question?.defaultMarks || 5.0);
        const fallbackCorrect =
          typeof rawSnap.correctAnswer === "string"
            ? rawSnap.correctAnswer
            : Array.isArray(rawSnap.correctAnswer)
              ? rawSnap.correctAnswer.join(", ")
              : null;
        const referenceAnswer =
          (rawSnap.explanation as string | undefined) ||
          sub.question?.explanation ||
          fallbackCorrect ||
          null;
        const rawRubric = (sub.question?.rubric ||
          rawSnap.rubric ||
          (rawSnap.evaluation as { rubric?: RubricInput } | undefined)?.rubric) as
          | RubricInput
          | undefined;

        const rubricLines =
          rawRubric?.criteria?.map(
            (c, cIdx) => `  - (${cIdx + 1}) [ID: ${c.id}] ${c.title} (Max ${c.maxMarks})`
          ) ?? [];

        return [
          `[ITEM ${idx + 1}] submissionId="${sub.id}" | maxMarks=${maxMarks}`,
          `QUESTION: ${qText.trim()}`,
          referenceAnswer ? `MODEL ANSWER: ${referenceAnswer.trim()}` : null,
          rubricLines.length > 0 ? `RUBRIC CRITERIA:\n${rubricLines.join("\n")}` : null,
          `STUDENT ANSWER:\n<student_submission>\n${(sub.typedContent || "").trim()}\n</student_submission>`,
        ]
          .filter(Boolean)
          .join("\n");
      });

      const firstAttemptExam = chunk[0]?.attempt?.exam;
      const contextHeader = [
        firstAttemptExam?.subject?.name ? `Subject: ${firstAttemptExam.subject.name}` : null,
        firstAttemptExam?.chapter?.name ? `Chapter: ${firstAttemptExam.chapter.name}` : null,
      ]
        .filter(Boolean)
        .join(" | ");

      const userPrompt = [
        contextHeader ? `[ACADEMIC CONTEXT]\n${contextHeader}` : null,
        `Evaluate ALL ${chunk.length} student answers below strictly against their questions, model answers, and rubric criteria. Accept valid scientific synonyms or clear minor phonetic spelling typos when scientific intent is unambiguous. Keep every feedback string very brief (max 15 words) so JSON stays compact.`,
        itemBlocks.join("\n\n---\n\n"),
        `[REQUIRED JSON OUTPUT FORMAT]
Return compact minified/valid JSON with an "evaluations" array containing ONE entry per submissionId above:
{
  "evaluations": [
    {
      "submissionId": "<exact submissionId>",
      "proposedMarks": <number 0..maxMarks>,
      "maxMarks": <item maxMarks>,
      "confidence": <number 0..1>,
      "criteriaEvaluations": [],
      "deductions": [
        { "category": "CONCEPTUAL_ERROR | INCOMPLETE_STEP | CALCULATION_ERROR | MISSING_UNITS | POOR_STRUCTURE | FACTUAL_ERROR | OTHER", "pointsDeducted": <number>, "explanation": "<max 12 words>" }
      ],
      "positiveFeedback": "<non-empty concise feedback, max 15 words>",
      "improvementSuggestions": ["<only if marks deducted, max 12 words>"],
      "extractedAnswerSummary": null,
      "uncertainties": []
    }
  ]
}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      try {
        const res = await this.gateway.generateStructured({
          messages: [{ role: "user", content: userPrompt }],
          systemPrompt: buildSubjectiveEvaluationSystemPrompt(),
          schema: batchSubjectiveEvaluationResponseSchema,
          model: MODEL_ROUTES.AUTO,
          maxTokens: Math.min(3000, Math.max(800, chunk.length * 190)),
          timeoutMs: 50000,
          promptVersion: PROMPT_VERSIONS.SUBJECTIVE_V1,
          signal: options?.signal,
        });

        const byId = new Map(res.data.evaluations.map((e) => [e.submissionId, e]));

        const missingFromBatch: typeof chunk = [];
        for (const sub of chunk) {
          const item = byId.get(sub.id);
          if (!item) {
            missingFromBatch.push(sub);
            continue;
          }
          const maxMarks = Math.max(0.5, sub.examQuestion?.marks || sub.question?.defaultMarks || 5.0);
          const proposedMarks = Math.min(
            Math.max(0, parseFloat((typeof item.proposedMarks === "number" ? item.proposedMarks : 0).toFixed(2))),
            maxMarks
          );
          const sanitizedCriteria = (item.criteriaEvaluations || []).map((crit) => {
            const cMax = Math.max(0, crit.maxMarks);
            const cAwarded = Math.min(Math.max(0, crit.awardedMarks), cMax);
            return { ...crit, maxMarks: cMax, awardedMarks: parseFloat(cAwarded.toFixed(2)) };
          });

          const now = new Date();
          const job = await prisma.evaluationJob.create({
            data: {
              submissionId: sub.id,
              status: EvaluationJobStatus.COMPLETED,
              targetModel: res.metadata.model || MODEL_ROUTES.AUTO,
              promptVersion: PROMPT_VERSIONS.SUBJECTIVE_V1,
              startedAt: now,
              completedAt: now,
            },
          });

          await prisma.aIEvaluation.create({
            data: {
              submissionId: sub.id,
              jobId: job.id,
              proposedMarks,
              maxMarks,
              confidence: item.confidence ?? 0.9,
              criteriaEvaluations: sanitizedCriteria as unknown as Prisma.InputJsonValue,
              deductions: (item.deductions || []).map((d) => ({
                ...d,
                category: d.category ?? "OTHER",
              })) as unknown as Prisma.InputJsonValue,
              positiveFeedback: item.positiveFeedback,
              improvementSuggestions: (item.improvementSuggestions || []) as unknown as Prisma.InputJsonValue,
              extractedAnswerSummary: item.extractedAnswerSummary || null,
              uncertainties: (item.uncertainties || []) as unknown as Prisma.InputJsonValue,
              modelProvider: res.metadata.provider,
              modelName: res.metadata.model,
              promptVersion: PROMPT_VERSIONS.SUBJECTIVE_V1,
              tokenUsage: {
                promptTokens: res.metadata.promptTokens ?? null,
                completionTokens: res.metadata.completionTokens ?? null,
                totalTokens: res.metadata.totalTokens ?? null,
              } as Prisma.InputJsonValue,
              estimatedCostUsd: res.metadata.estimatedCostUsd ?? null,
              rawResponse: {
                durationMs: res.metadata.durationMs,
                timestamp: res.metadata.timestamp,
                batchSize: chunk.length,
              } as Prisma.InputJsonValue,
            },
          });
          evaluatedIds.push(sub.id);
        }

        // Fall back to individual evaluations only for any entries omitted by the batch model
        for (const sub of missingFromBatch.slice(0, 2)) {
          try {
            await this.evaluateSubmissionDirect(sub.id, options);
            evaluatedIds.push(sub.id);
          } catch (fallbackErr) {
            errors.push({
              submissionId: sub.id,
              error: fallbackErr instanceof Error ? fallbackErr.message : "Evaluation failed",
            });
          }
        }
        for (const sub of missingFromBatch.slice(2)) {
          errors.push({ submissionId: sub.id, error: "Omitted from batch response" });
        }
      } catch (err) {
        // Fallback: if batch call fails on JSON/model routing, try single-item sequential
        // evaluation (proven ~14s/item on OmniRoute) up to 2 items cleanly within time budget.
        let recovered = 0;
        for (const sub of chunk) {
          if (recovered >= 2 || options?.signal?.aborted) {
            errors.push({
              submissionId: sub.id,
              error: err instanceof Error ? err.message : "Batch evaluation failed",
            });
            continue;
          }
          try {
            await this.evaluateSubmissionDirect(sub.id, options);
            evaluatedIds.push(sub.id);
            recovered += 1;
          } catch (singleErr) {
            errors.push({
              submissionId: sub.id,
              error: singleErr instanceof Error ? singleErr.message : "Evaluation failed",
            });
          }
        }
      }
    }

    return { evaluatedIds, errors };
  }
}

export const subjectiveEvaluationService = new SubjectiveEvaluationService();
export default subjectiveEvaluationService;
