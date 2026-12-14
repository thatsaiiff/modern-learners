import { NextRequest, NextResponse } from "next/server";
import { SubmissionFormat } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import {
  evaluateHandwrittenSubmissionDirect,
  HandwrittenEvaluationError,
} from "@/lib/services/handwritten-evaluation.service";
import { subjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import {
  AI_RATE_LIMIT_USER_MESSAGE,
  AiGatewayError,
  AiGatewayRateLimitError,
  isRateLimitError,
} from "@/lib/ai/errors";

export const maxDuration = 60;

/**
 * Admin evaluation trigger for a subjective submission.
 *
 * A thin authenticated adapter for BOTH source formats:
 *
 *   TYPED_TEXT           -> subjective-evaluation.service (AI-01C)
 *   HANDWRITTEN_DOCUMENT -> handwritten-evaluation.service (AI-01I)
 *
 * It performs NO evaluation work of its own. For each format the service owns
 * resolver, prompt construction, gateway call, marks clamping, idempotency and
 * provenance persistence.
 *
 * The two engines share one response schema, one marks clamp, one AIEvaluation
 * record and one review path, so a typed answer and a handwritten answer are
 * reviewed identically by an admin and are indistinguishable to the result.
 *
 * Trust model: the only input is the submissionId from the URL. The request body
 * is never read, so a client cannot influence the extraction, the mapping, the
 * answer text, the marks, the prompt version or the evaluation variant. The
 * source format is read from the persisted row, never from the client. No client
 * value participates in authorization.
 *
 * The returned marks are ALWAYS proposed. Review remains the only path from an
 * AI proposal to an official mark; see /api/admin/reviews/[submissionId].
 */

/**
 * Step E error codes that mean the extraction or mapping moved mid-flight.
 * These are state conflicts rather than invalid input.
 */
const CONFLICT_CODES = new Set<string>(["STALE_EXTRACTION", "STALE_MAPPING"]);
/** Step E error codes that mean the submission does not exist. */
const NOT_FOUND_CODES = new Set<string>(["SUBMISSION_NOT_FOUND"]);

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ submissionId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { submissionId } = await params;

    if (!submissionId || typeof submissionId !== "string" || submissionId.trim().length === 0) {
      return NextResponse.json({ success: false, error: "Submission not found" }, { status: 404 });
    }

    // Cheap pre-flight so an ineligible submission fails with a precise code and
    // no evaluation job is created. The Step E service re-validates regardless;
    // this is a courtesy guard, not the authority.
    const submission = await prisma.subjectiveSubmission.findUnique({
      where: { id: submissionId },
      select: { id: true, submissionFormat: true },
    });

    if (!submission) {
      return NextResponse.json(
        { success: false, error: "Submission not found", code: "SUBMISSION_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (submission.submissionFormat !== SubmissionFormat.HANDWRITTEN_DOCUMENT) {
      /*
       * TYPED_TEXT is evaluated through the pre-existing AI-01C engine. This is
       * not a new architecture: subjective-evaluation.service.ts is documented
       * as the single shared engine for typed and handwritten answers, and
       * teacher-review.service.ts already carries a typed branch for resolving a
       * reviewable evaluation. Before typed answers had a create path this branch
       * was unreachable from any student action.
       */
      if (submission.submissionFormat !== SubmissionFormat.TYPED_TEXT) {
        return NextResponse.json(
          {
            success: false,
            error: "Submission has no evaluable answer source",
            code: "NOT_EVALUABLE",
          },
          { status: 400 }
        );
      }

      const evaluation = await subjectiveEvaluationService.evaluateSubmissionDirect(submissionId);
      const job = await prisma.evaluationJob.findFirst({
        where: { submissionId },
        orderBy: { queuedAt: "desc" },
        select: { id: true, status: true, promptVersion: true },
      });

      // Same explicit projection and same "these are NOT official marks" framing
      // as the handwritten branch, so the two paths cannot drift apart.
      return NextResponse.json({
        success: true,
        evaluation: {
          submissionId: evaluation.submissionId,
          evaluationId: evaluation.id,
          jobId: job?.id ?? null,
          status: job?.status ?? null,
          proposedMarks: evaluation.proposedMarks,
          maxMarks: evaluation.maxMarks,
          confidence: evaluation.confidence,
          promptVersion: job?.promptVersion ?? evaluation.promptVersion,
          // Always null for a typed answer: there is no extraction.
          extractionId: null,
          mappingId: null,
        },
      });
    }

    // submissionId only. No targetModel, no variant, no marks, no extraction.
    const { evaluation, job } = await evaluateHandwrittenSubmissionDirect(submissionId);

    // Explicit projection: never echo the whole row, and never expose anything
    // derived from private document storage.
    return NextResponse.json({
      success: true,
      evaluation: {
        submissionId: evaluation.submissionId,
        evaluationId: evaluation.id,
        jobId: evaluation.jobId ?? null,
        // Authoritative lifecycle status, read from the persisted EvaluationJob
        // row that Step E returned. Not assumed: EvaluationJob is the lifecycle
        // authority because AIEvaluation has no status column.
        status: job.status,
        // Proposed only. These are NOT official marks: teacher review remains
        // the only path from AI proposals to official subjective marks.
        proposedMarks: evaluation.proposedMarks,
        maxMarks: evaluation.maxMarks,
        confidence: evaluation.confidence,
        promptVersion: evaluation.promptVersion,
        extractionId: evaluation.extractionId,
        mappingId: evaluation.mappingId,
      },
    });
  } catch (err) {
    // Step E normalises every resolution failure into HandwrittenEvaluationError,
    // preserving the semantic code (ILLEGIBLE_ANSWER, MAPPING_NOT_MATCHED,
    // MALFORMED_SER, ...). This route handles Step E's contract only and never
    // needs to know about the Step D resolver error type.
    if (err instanceof HandwrittenEvaluationError) {
      const status = CONFLICT_CODES.has(err.code)
        ? 409
        : NOT_FOUND_CODES.has(err.code)
          ? 404
          : 400;
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status }
      );
    }

    if (err instanceof AiGatewayRateLimitError || isRateLimitError(err)) {
      console.error("Evaluation rate limit error:", err);
      return NextResponse.json(
        {
          success: false,
          error: AI_RATE_LIMIT_USER_MESSAGE,
          code: "AI_RATE_LIMITED",
        },
        { status: 429 }
      );
    }

    /*
     * Typed-path gateway failure. The provider's own message can name hosts,
     * models or key fragments, so it is never echoed — `sanitizeSecretString` has
     * already run inside the gateway, but the raw error is not the contract.
     */
    if (err instanceof AiGatewayError) {
      console.error("Typed evaluation gateway error:", err);
      return NextResponse.json(
        { success: false, error: "Evaluation service is temporarily unavailable", code: "AI_UNAVAILABLE" },
        { status: 502 }
      );
    }

    // Unexpected: log server-side, return a generic message so no database
    // error, private path or stack trace reaches the client.
    console.error("POST /api/admin/submissions/:submissionId/evaluate error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to evaluate submission" },
      { status: 500 }
    );
  }
}
