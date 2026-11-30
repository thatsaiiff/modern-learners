import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getPendingEvaluationQueue } from "@/lib/services/evaluation-queue.service";
import { subjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";

export const maxDuration = 60;

/**
 * POST /api/admin/evaluations/process-pending
 *
 * Batch worker endpoint that generates advisory AI proposals for pending
 * subjective submissions across all exams that do not yet have an AI proposal.
 * Teacher sign-off via TeacherEvaluationReview remains mandatory before official publication.
 */
export async function POST() {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const queue = await getPendingEvaluationQueue();
    const targets = queue.filter((item) => !item.hasAIProposal).slice(0, 10);

    let evaluatedCount = 0;
    let failedCount = 0;
    const errors: Array<{ submissionId: string; error: string }> = [];

    await Promise.all(
      targets.map(async (item) => {
        try {
          await subjectiveEvaluationService.evaluateSubmissionDirect(item.submissionId);
          evaluatedCount += 1;
        } catch (err) {
          failedCount += 1;
          errors.push({
            submissionId: item.submissionId,
            error: err instanceof Error ? err.message : "Evaluation failed",
          });
        }
      })
    );

    return NextResponse.json({
      success: true,
      data: {
        queuedTotal: queue.length,
        attemptedCount: targets.length,
        evaluatedCount,
        failedCount,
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
