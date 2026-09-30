import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import {
  duplicatePracticePaper,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import { questionAuthoringHttpStatus } from "@/lib/services/practice-question-http";

/**
 * POST — duplicate the authenticated student's own paper.
 *
 * Takes no body: there is no input to validate and, in particular, no field from
 * which ownership or a source paper id could be taken. The source is the route's
 * own `[id]`, and the owner is the session.
 *
 * The result is a fully independent ACTIVE paper with a new id, a new
 * practiceCode, and brand-new question rows. No attempts, snapshots, answers or
 * results are copied.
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
    const paper = await duplicatePracticePaper(
      id,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({ success: true, paper }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof PracticeImportError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: questionAuthoringHttpStatus(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/papers/[id]/duplicate error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to duplicate practice paper" },
      { status: 500 }
    );
  }
}
