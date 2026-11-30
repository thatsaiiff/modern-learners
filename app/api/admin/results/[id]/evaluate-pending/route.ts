import { NextRequest, NextResponse } from "next/server";
import { SubmissionFormat } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { subjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import { evaluateHandwrittenSubmissionDirect } from "@/lib/services/handwritten-evaluation.service";
import { materialiseTypedSubmissions } from "@/lib/services/typed-submission.service";

export const maxDuration = 60;

/**
 * Batch AI evaluation trigger for all unreviewed, unevaluated subjective
 * submissions belonging to a single Result.
 *
 * Preserves the core invariant: AI only writes `AIEvaluation.proposedMarks`.
 * Official marks still require explicit teacher review via `/api/admin/reviews/[submissionId]`.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: resultId } = await params;
    const result = await prisma.result.findUnique({
      where: { id: resultId },
      select: {
        id: true,
        attemptId: true,
        studentId: true,
        attempt: {
          select: {
            subjectiveSubmissions: {
              select: {
                id: true,
                submissionFormat: true,
                aiEvaluations: { select: { id: true }, take: 1 },
                teacherReviews: { select: { id: true }, take: 1 },
              },
            },
          },
        },
      },
    });

    if (!result || !result.attempt) {
      return NextResponse.json({ success: false, error: "Result not found" }, { status: 404 });
    }

    let submissions = result.attempt.subjectiveSubmissions;

    // Backfill typed submissions cleanly ONLY when an already-submitted pre-fix attempt had none recorded
    if (
      submissions.length === 0 &&
      result.attemptId &&
      result.studentId &&
      typeof prisma.subjectiveSubmission?.findMany === "function"
    ) {
      await materialiseTypedSubmissions(prisma, {
        attemptId: result.attemptId,
        studentId: result.studentId,
      });
      submissions = await prisma.subjectiveSubmission.findMany({
        where: { attemptId: result.attemptId },
        select: {
          id: true,
          submissionFormat: true,
          aiEvaluations: { select: { id: true }, take: 1 },
          teacherReviews: { select: { id: true }, take: 1 },
        },
      });
    }
    let evaluatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const errors: Array<{ submissionId: string; error: string }> = [];

    const typedTargets: string[] = [];
    const handwrittenTargets: string[] = [];

    for (const sub of submissions) {
      if (sub.teacherReviews.length > 0 || sub.aiEvaluations.length > 0) {
        skippedCount += 1;
        continue;
      }
      if (sub.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT) {
        handwrittenTargets.push(sub.id);
      } else if (sub.submissionFormat === SubmissionFormat.TYPED_TEXT) {
        typedTargets.push(sub.id);
      } else {
        skippedCount += 1;
      }
    }

    const pendingTypedTargets = typedTargets.slice(0, 5);
    const remainingTypedCount = Math.max(0, typedTargets.length - pendingTypedTargets.length);

    if (pendingTypedTargets.length === 1) {
      try {
        await subjectiveEvaluationService.evaluateSubmissionDirect(pendingTypedTargets[0]);
        evaluatedCount += 1;
      } catch (err) {
        failedCount += 1;
        errors.push({
          submissionId: pendingTypedTargets[0],
          error: err instanceof Error ? err.message : "Evaluation failed",
        });
      }
    } else if (pendingTypedTargets.length > 1) {
      const batchOutcome = await subjectiveEvaluationService.evaluateTypedBatchDirect(
        pendingTypedTargets
      );
      evaluatedCount += batchOutcome.evaluatedIds.length;
      failedCount += batchOutcome.errors.length;
      errors.push(...batchOutcome.errors);
    }

    for (const subId of handwrittenTargets) {
      try {
        await evaluateHandwrittenSubmissionDirect(subId);
        evaluatedCount += 1;
      } catch (err) {
        failedCount += 1;
        errors.push({
          submissionId: subId,
          error: err instanceof Error ? err.message : "Evaluation failed",
        });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        totalSubmissions: submissions.length,
        evaluatedCount,
        skippedCount,
        failedCount,
        remainingCount: remainingTypedCount,
        errors,
      },
    });
  } catch (error) {
    console.error("POST /api/admin/results/[id]/evaluate-pending error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to run batch AI evaluation" },
      { status: 500 }
    );
  }
}
