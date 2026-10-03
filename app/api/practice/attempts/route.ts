import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  startPracticeAttempt,
  PracticeAttemptError,
  practiceAttemptErrorStatus,
} from "@/lib/services/practice-attempt.service";
import { getPracticeHistoryForStudent } from "@/lib/services/practice-paper.service";

const startSchema = z.object({
  paperId: z.string().min(1, "paperId is required"),
});

/**
 * GET — the student's practice history.
 *
 * Reads PracticeResult / PracticeAttempt / PracticePaper ONLY. Never Result,
 * ExamAttempt, ExamAssignment, and never the official eligibility gate.
 */
export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const history = await getPracticeHistoryForStudent(student.studentId);

    return NextResponse.json({ success: true, history });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/practice/attempts error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch practice history" },
      { status: 500 }
    );
  }
}

/**
 * POST — start (or resume) an attempt for one of the student's own papers.
 */
export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = startSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    // Both arguments are server-derived from the verified session. `classId` is
    // what authorises a CLASS-shared paper; a client cannot influence it.
    const attempt = await startPracticeAttempt(
      parsed.data.paperId,
      student.studentId,
      student.classId ?? null,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({ success: true, attempt }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof PracticeAttemptError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: practiceAttemptErrorStatus(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/attempts error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to start practice attempt" },
      { status: 500 }
    );
  }
}
