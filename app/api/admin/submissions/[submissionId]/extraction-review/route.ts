import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getExtractionReview, QuestionMatchingError } from "@/lib/services/question-matching.service";

export const maxDuration = 60;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ submissionId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { submissionId } = await params;
    const review = await getExtractionReview(submissionId);

    return NextResponse.json({ success: true, review });
  } catch (err) {
    if (err instanceof QuestionMatchingError) {
      const status = err.code === "SUBMISSION_NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ success: false, error: err.message, code: err.code }, { status });
    }
    console.error("GET /api/admin/submissions/:submissionId/extraction-review error:", err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || "Failed to load extraction review" },
      { status: 500 }
    );
  }
}
