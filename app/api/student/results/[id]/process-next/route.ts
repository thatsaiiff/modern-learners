import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { processNextPendingForResult } from "@/lib/services/auto-evaluation.service";

export const maxDuration = 60;

/**
 * POST /api/student/results/[id]/process-next
 *
 * Advances automatic AI evaluation & auto-review by ONE subjective question for
 * the authenticated student's own submitted result, keeping every HTTP call short
 * and serverless-safe while updating the database after each question.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: resultId } = await params;
    const outcome = await processNextPendingForResult(resultId, {
      studentId: student.studentId,
      autoReview: true,
    });

    return NextResponse.json({
      success: true,
      data: outcome,
    });
  } catch (error: unknown) {
    const err = error as Error;
    const message = err.message || "Failed to process evaluation step";
    const status = message.includes("Unauthorized")
      ? 403
      : message.includes("not found")
        ? 404
        : 500;
    return NextResponse.json(
      { success: false, error: message },
      { status }
    );
  }
}
