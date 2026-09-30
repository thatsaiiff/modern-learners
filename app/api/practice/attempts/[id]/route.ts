import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import {
  getPracticeAttempt,
  PracticeAttemptError,
  practiceAttemptErrorStatus,
} from "@/lib/services/practice-attempt.service";

/**
 * GET — student-safe attempt delivery payload.
 *
 * Returns ordered, sanitized questions plus the student's own saved answers.
 * Every question passes through practice-sanitizer, so `answer`, `correctAnswer`,
 * `explanation`, `evaluation.rubric` and per-option `correct` cannot be emitted
 * even if the raw snapshot is inspected downstream.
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
    const payload = await getPracticeAttempt(id, student.studentId);

    return NextResponse.json({ success: true, ...payload });
  } catch (error: unknown) {
    if (error instanceof PracticeAttemptError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: practiceAttemptErrorStatus(error) }
      );
    }

    const err = error as Error;
    console.error("GET /api/practice/attempts/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load practice attempt" },
      { status: 500 }
    );
  }
}
