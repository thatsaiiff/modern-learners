import { NextResponse } from "next/server";
import { SubmissionFormat } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { getPendingEvaluationQueue } from "@/lib/services/evaluation-queue.service";
import { subjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import { evaluateHandwrittenSubmissionDirect } from "@/lib/services/handwritten-evaluation.service";

export const maxDuration = 60;

const BATCH_SLICE_LIMIT = 4;

/**
 * POST /api/admin/evaluations/process-pending
 *
 * Bounded batch worker endpoint that generates advisory AI proposals for pending
 * subjective submissions in small reliable slices (up to 4 per request) so runs
 * finish well inside serverless timeouts and never drop items silently.
 * Teacher sign-off via TeacherEvaluationReview remains mandatory before official publication.
 */
export async function POST() {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const queue = await getPendingEvaluationQueue();
    const pendingItems = queue.filter((item) => !item.hasAIProposal);
    const targets = pendingItems.slice(0, BATCH_SLICE_LIMIT);

    let evaluatedCount = 0;
    let failedCount = 0;
    const errors: Array<{ submissionId: string; error: string }> = [];

    if (targets.length > 0) {
      const submissionFormats = await prisma.subjectiveSubmission.findMany({
        where: { id: { in: targets.map((t) => t.submissionId) } },
        select: { id: true, submissionFormat: true },
      });
      const formatMap = new Map(submissionFormats.map((s) => [s.id, s.submissionFormat]));

      const typedIds = targets
        .map((t) => t.submissionId)
        .filter((id) => formatMap.get(id) !== SubmissionFormat.HANDWRITTEN_DOCUMENT);
      const handwrittenIds = targets
        .map((t) => t.submissionId)
        .filter((id) => formatMap.get(id) === SubmissionFormat.HANDWRITTEN_DOCUMENT);

      if (typedIds.length === 1) {
        try {
          await subjectiveEvaluationService.evaluateSubmissionDirect(typedIds[0]);
          evaluatedCount += 1;
        } catch (err) {
          failedCount += 1;
          errors.push({
            submissionId: typedIds[0],
            error: err instanceof Error ? err.message : "Evaluation failed",
          });
        }
      } else if (typedIds.length > 1) {
        const batchOutcome = await subjectiveEvaluationService.evaluateTypedBatchDirect(typedIds);
        evaluatedCount += batchOutcome.evaluatedIds.length;
        failedCount += batchOutcome.errors.length;
        errors.push(...batchOutcome.errors);
      }

      for (const hwId of handwrittenIds) {
        try {
          await evaluateHandwrittenSubmissionDirect(hwId);
          evaluatedCount += 1;
        } catch (err) {
          failedCount += 1;
          errors.push({
            submissionId: hwId,
            error: err instanceof Error ? err.message : "Evaluation failed",
          });
        }
      }
    }

    const remainingCount = Math.max(0, pendingItems.length - evaluatedCount);

    return NextResponse.json({
      success: true,
      data: {
        queuedTotal: queue.length,
        pendingTotal: pendingItems.length,
        attemptedCount: targets.length,
        evaluatedCount,
        failedCount,
        remainingCount,
        errors,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/evaluations/process-pending error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to process pending evaluations" },
      { status: 500 }
    );
  }
}
