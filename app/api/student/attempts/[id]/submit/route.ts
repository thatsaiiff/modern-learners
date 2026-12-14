import { NextRequest, NextResponse, after } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { submitAttempt } from "@/lib/services/exam-attempt.service";
import { processAttemptAutoEvaluation } from "@/lib/services/auto-evaluation.service";

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: attemptId } = await params;

    /*
     * B6 — the server decides whether this was an auto-submission.
     */
    const result = await submitAttempt(
      attemptId,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

    // Run one-by-one AI evaluation + auto-review in the background after returning
    // the submission confirmation so the student never hits a request timeout.
    if (
      !result.alreadySubmitted &&
      "pendingSubjectiveReview" in result &&
      (result.pendingSubjectiveReview ?? 0) > 0
    ) {
      after(async () => {
        try {
          await processAttemptAutoEvaluation(attemptId, {
            autoReview: true,
            timeBudgetMs: 42_000,
          });
        } catch (bgErr) {
          console.error("Background auto-evaluation failed for attempt", attemptId, bgErr);
        }
      });
    }

    return NextResponse.json({
      success: true,
      message: result.autoSubmitted
        ? "Exam automatically submitted as time limit expired."
        : "Exam successfully submitted.",
      data: result,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/attempts/:id/submit error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to submit exam" },
      { status: 400 }
    );
  }
}
