import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import {
  getPracticeResult,
  PracticeAttemptError,
  practiceAttemptErrorStatus,
} from "@/lib/services/practice-attempt.service";

/**
 * GET — a student-owned PracticeResult with conservative question-level detail.
 *
 * The authoritative answer key is intentionally NOT returned: the student sees
 * their own answer, the correctness verdict, and the marks awarded, but not the
 * correct answer or rubric. Nothing in this payload is sourced from Result,
 * ExamAttempt, or ExamAssignment.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const payload = await getPracticeResult(id, student.studentId);

    return NextResponse.json({ success: true, ...payload });
  } catch (error: unknown) {
    if (error instanceof PracticeAttemptError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: practiceAttemptErrorStatus(error) }
      );
    }

    const err = error as Error;
    console.error("GET /api/practice/results/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load practice result" },
      { status: 500 }
    );
  }
}
