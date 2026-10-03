import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { saveAttemptAnswer } from "@/lib/services/exam-attempt.service";

const saveAnswerSchema = z.object({
  questionId: z.string().min(1, "Question ID is required"),
  /**
   * B6 — bounded. `answerText` is capped at 10,000 characters, but
   * `selectedOptions` was an unbounded array of unbounded strings, so a single
   * request could store an arbitrarily large JSON blob per question per attempt.
   * A real exam has well under 100 options in total, so these ceilings are far
   * above anything legitimate while removing the unbounded write.
   */
  selectedOptions: z
    .array(z.string().max(200, "Each selected option is too long"))
    .max(64, "Too many selected options")
    .optional(),
  /**
   * Bounded so a single answer cannot be used to bloat the table or the AI
   * prompt. 10,000 characters is roughly 1,600 words — comfortably more than any
   * exam essay, and about 2.5k tokens of prompt budget. Matches the Practice
   * autosave contract's intent (that route caps at 4,000 for the shorter
   * practice-style answers).
   */
  answerText: z.string().max(10_000, "Answer is too long (maximum 10,000 characters)").optional(),
  numericAnswer: z.number().optional().nullable(),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: attemptId } = await params;
    const body = await req.json();
    const parsed = saveAnswerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const result = await saveAttemptAnswer(
      {
        attemptId,
        questionId: parsed.data.questionId,
        selectedOptions: parsed.data.selectedOptions,
        answerText: parsed.data.answerText,
        numericAnswer: parsed.data.numericAnswer ?? undefined,
      },
      student.studentId
    );

    return NextResponse.json(result);
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PUT /api/student/attempts/:id/answers error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save answer" },
      { status: 400 }
    );
  }
}
