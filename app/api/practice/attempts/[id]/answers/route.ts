import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  savePracticeAnswer,
  PracticeAttemptError,
  practiceAttemptErrorStatus,
} from "@/lib/services/practice-attempt.service";

/**
 * AUTOSAVE.
 *
 * The request body is deliberately narrow. It accepts ONLY the student's own
 * answer payload. `marks`, `isCorrect`, `grade`, `percentage`, `passed`,
 * `correctCount`, `wrongCount`, `unansweredCount`, `isOfficial` and
 * `aiEvaluation` are not in the schema, so Zod strips them and they can never
 * reach the database — correctness is recomputed server-side at submit.
 */
const answerSchema = z.object({
  questionIndex: z.number().int().positive(),
  selectedOptions: z.array(z.string()).max(64).optional(),
  answerText: z.string().max(4000).nullable().optional(),
  numericAnswer: z.number().finite().nullable().optional(),
});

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
    const body = await req.json();
    const parsed = answerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const result = await savePracticeAnswer({
      attemptId: id,
      studentId: student.studentId,
      questionIndex: parsed.data.questionIndex,
      selectedOptions: parsed.data.selectedOptions,
      answerText: parsed.data.answerText ?? null,
      numericAnswer: parsed.data.numericAnswer ?? null,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    if (error instanceof PracticeAttemptError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: practiceAttemptErrorStatus(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/attempts/[id]/answers error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to save answer" },
      { status: 500 }
    );
  }
}

/** PATCH is accepted as an alias so clients may use either verb for autosave. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return POST(req, { params });
}
