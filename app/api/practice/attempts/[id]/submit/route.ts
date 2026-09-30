import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import {
  submitPracticeAttempt,
  PracticeAttemptError,
  practiceAttemptErrorStatus,
} from "@/lib/services/practice-attempt.service";

/**
 * POST — finalize an attempt and grade it server-side.
 *
 * Takes no grading input from the client whatsoever. Idempotent: submitting an
 * already-submitted attempt returns the existing result instead of creating a
 * second one.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const outcome = await submitPracticeAttempt(
      id,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      resultId: outcome.resultId,
      alreadySubmitted: outcome.alreadySubmitted,
      result: {
        rawMarks: outcome.result.rawMarks,
        maximumMarks: outcome.result.maximumMarks,
        percentage: outcome.result.percentage,
        grade: outcome.result.grade,
        performanceLabel: outcome.result.performanceLabel,
        passed: outcome.result.passed,
        correctCount: outcome.result.correctCount,
        wrongCount: outcome.result.wrongCount,
        unansweredCount: outcome.result.unansweredCount,
      },
    });
  } catch (error: unknown) {
    if (error instanceof PracticeAttemptError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: practiceAttemptErrorStatus(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/attempts/[id]/submit error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to submit practice attempt" },
      { status: 500 }
    );
  }
}
