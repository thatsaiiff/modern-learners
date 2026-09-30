import { NextRequest, NextResponse } from "next/server";
import { SubmissionFormat } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import {
  evaluateHandwrittenSubmissionDirect,
  HandwrittenEvaluationError,
} from "@/lib/services/handwritten-evaluation.service";

/**
 * AI-01I Step F — admin evaluation trigger for handwritten submissions.
 *
 * A thin authenticated adapter. It performs NO evaluation work of its own:
 * resolver, SER parsing, mapping validation, prompt construction, gateway call,
 * marks clamping, stale-extraction checks, idempotency and provenance
 * persistence all belong to the Step E service and the Step D resolver.
 *
 * Trust model: the only input is the submissionId from the URL. The request
 * body is never read, so a client cannot influence the extraction, the mapping,
 * the answer text, the marks, the prompt version or the evaluation variant. No
 * client value participates in authorization.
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
      return NextResponse.json(
        {
          success: false,
          error: "Submission is not a handwritten document and cannot be evaluated as one",
          code: "NOT_HANDWRITTEN",
        },
        { status: 400 }
      );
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

    // Unexpected: log server-side, return a generic message so no database
    // error, private path or stack trace reaches the client.
    console.error("POST /api/admin/submissions/:submissionId/evaluate error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to evaluate handwritten submission" },
      { status: 500 }
    );
  }
}
