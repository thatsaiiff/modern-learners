import { NextRequest, NextResponse } from "next/server";
import { AttemptStatus, SubmissionFormat } from "@prisma/client";
import { getStudentSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { processVisionExtractionJob } from "@/lib/services/vision-extraction.service";

export const maxDuration = 60;

/**
 * AI-01I Step C — handwritten submission lifecycle, processing leg.
 *
 * Triggers the existing AI-01G vision extraction for the student's own
 * handwritten submission. No extraction logic is duplicated here: the SER is
 * produced and persisted by processVisionExtractionJob, which also owns the
 * immutability guard that refuses to overwrite an extraction already referenced
 * by a SubmissionMapping.
 *
 * Question matching (AI-01H), evaluation, marks, Result and teacher review are
 * all out of scope for this step and are never invoked.
 */

/** Attempt states in which accepting or mutating a submission is no longer allowed. */
const FINALIZED_ATTEMPT_STATES: AttemptStatus[] = [
  AttemptStatus.SUBMITTED,
  AttemptStatus.AUTO_SUBMITTED,
];

export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: attemptId, questionId: examQuestionId } = await params;

    const attempt = await prisma.examAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt) {
      return NextResponse.json({ success: false, error: "Attempt not found" }, { status: 404 });
    }

    // Ownership comes from the verified session compared against the persisted
    // attempt. A client-supplied student id is never consulted.
    if (attempt.studentId !== student.studentId) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const attemptQuestion = await prisma.attemptQuestion.findFirst({
      where: { attemptId, examQuestionId },
      select: { id: true },
    });
    if (!attemptQuestion) {
      return NextResponse.json(
        { success: false, error: "Question does not belong to this attempt" },
        { status: 404 }
      );
    }

    // Once the attempt is finalized the handwritten record is closed. Processing
    // afterwards could extract a new document and silently invalidate an
    // existing mapping, so it is refused.
    if (FINALIZED_ATTEMPT_STATES.includes(attempt.status as AttemptStatus)) {
      return NextResponse.json(
        {
          success: false,
          error: `Attempt is already ${attempt.status} and can no longer be processed`,
        },
        { status: 409 }
      );
    }

    const submission = await prisma.subjectiveSubmission.findUnique({
      where: { attemptId_examQuestionId: { attemptId, examQuestionId } },
      select: {
        id: true,
        submissionFormat: true,
        documents: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!submission) {
      return NextResponse.json(
        { success: false, error: "No handwritten submission found for this question" },
        { status: 404 }
      );
    }

    if (submission.submissionFormat !== SubmissionFormat.HANDWRITTEN_DOCUMENT) {
      return NextResponse.json(
        { success: false, error: "Submission is not a handwritten document" },
        { status: 400 }
      );
    }

    if (submission.documents.length === 0) {
      return NextResponse.json(
        { success: false, error: "No document uploaded for this question" },
        { status: 404 }
      );
    }

    // Delegate entirely to the existing AI-01G service. It re-reads the latest
    // document, creates its own EvaluationJob, produces the SER and persists it,
    // and enforces extraction immutability.
    await processVisionExtractionJob(submission.id);

    const document = await prisma.submissionDocument.findUnique({
      where: { id: submission.documents[0].id },
      select: { id: true, pageCount: true, structuredExtraction: true },
    });

    const ser = (document?.structuredExtraction ?? null) as
      | { overallConfidence?: number; plainText?: string }
      | null;

    const extractedText = ser?.plainText?.trim();

    return NextResponse.json({
      success: true,
      submissionId: submission.id,
      documentId: document?.id ?? null,
      pageCount: document?.pageCount ?? null,
      overallConfidence: ser?.overallConfidence ?? null,
      ...(extractedText ? { extractedText } : {}),
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/student/attempts/:id/:questionId/process error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to process handwritten document" },
      { status: 500 }
    );
  }
}
