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

    /*
     * B6 — an AMBIGUOUS mapping is not a successful match.
     *
     * When the AI gateway is unavailable the service deliberately persists
     * `MappingStatus.AMBIGUOUS` and fails CLOSED (AMBIGUOUS blocks evaluation and
     * blocks review, so no marks can leak from it). That part was correct — but the
     * route reported `success: true`, so the UI showed a completed match for work
     * that never happened, and a teacher could believe the answer had been matched
     * to a question when it had not.
     *
     * The mapping is still returned (it is real, persisted state the reviewer needs
     * to see), but `success` now reflects what actually happened.
     */
    const ambiguous = mapping?.mappingStatus === "AMBIGUOUS";
    return NextResponse.json(
      {
        success: !ambiguous,
        mapping,
        ...(ambiguous
          ? {
              error:
                "The AI match was unavailable, so this submission was left ambiguous and " +
                "requires manual assignment before it can be reviewed.",
            }
          : {}),
      },
      { status: ambiguous ? 202 : 200 }
    );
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
