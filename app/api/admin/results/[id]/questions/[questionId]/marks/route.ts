import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { adjustQuestionMarks } from "@/lib/services/question-mark-correction.service";

/**
 * PATCH /api/admin/results/[id]/questions/[questionId]/marks
 *
 * Adjust marks for a single question in an exam result.
 * - For objective questions: updates AttemptAnswer.marksAwarded directly.
 * - For subjective questions: creates / updates a TeacherEvaluationReview.
 * - Recalculates result totals (rawMarks, percentage, grade, passed).
 * - Writes a QUESTION_MARK_ADJUSTED audit record.
 *
 * Body: { marks: number, reason: string }
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: resultId, questionId } = await params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const { marks, reason } = body as { marks?: unknown; reason?: unknown };

    if (typeof marks !== "number" || isNaN(marks)) {
      return NextResponse.json(
        { success: false, error: "marks must be a number" },
        { status: 422 }
      );
    }

    if (typeof reason !== "string" || !reason.trim() || reason.trim().length < 3) {
      return NextResponse.json(
        { success: false, error: "reason must be at least 3 characters" },
        { status: 422 }
      );
    }

    const result = await adjustQuestionMarks({
      resultId,
      questionId,
      newMarks: marks,
      reason: reason.trim(),
      actor: { userId: admin.userId, role: "ADMIN" },
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/admin/results/[id]/questions/[questionId]/marks error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to adjust marks" },
      { status: 500 }
    );
  }
}
