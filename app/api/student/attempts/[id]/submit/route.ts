import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { submitAttempt } from "@/lib/services/exam-attempt.service";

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
     *
     * `autoSubmitted` used to be read from the request body. That let a client
     * record a MANUAL submit as EXAM_AUTO_SUBMITTED with actorRole STUDENT, which
     * is a falsified audit event; it also backdated `submittedAt` to
     * `serverDeadline`, so `durationSeconds` always equalled the full window
     * regardless of when the student actually finished.
     *
     * `submitAttempt` now derives it from the server deadline, which is the only
     * clock the system trusts. The body is ignored entirely.
     */
    const result = await submitAttempt(
      attemptId,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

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
