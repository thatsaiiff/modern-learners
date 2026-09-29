import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { matchSubjectiveAnswer, QuestionMatchingError } from "@/lib/services/question-matching.service";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ submissionId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { submissionId } = await params;

    // Actor identity is derived from the verified server session only.
    const mapping = await matchSubjectiveAnswer(
      submissionId,
      { userId: admin.userId, role: admin.role },
      { ipAddress: req.headers.get("x-forwarded-for") }
    );

    return NextResponse.json({ success: true, mapping });
  } catch (err) {
    if (err instanceof QuestionMatchingError) {
      const status = err.code === "SUBMISSION_NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ success: false, error: err.message, code: err.code }, { status });
    }
    console.error("POST /api/admin/submissions/:submissionId/match error:", err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || "Failed to match submission" },
      { status: 500 }
    );
  }
}
