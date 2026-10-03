import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  reorderPracticePaperQuestions,
  getAuthoredQuestionViews,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import { questionAuthoringHttpStatus } from "@/lib/services/practice-question-http";

/**
 * POST — reorder every question of the authenticated student's paper.
 *
 * The body must be a COMPLETE permutation of the paper's current question ids.
 * The service rejects duplicates, omissions, and foreign ids before any write,
 * then performs a two-phase, collision-safe renumber inside one transaction.
 *
 * No partial reordering is offered on purpose: an incremental "move item 2 to
 * position 1" API is the classic way to corrupt an ordering, because it cannot
 * express the client's intent to leave the other items alone. Requiring the full
 * set makes the resulting order unambiguous.
 */
const reorderSchema = z
  .object({
    questionIds: z.array(z.string().min(1)).min(1, "questionIds must not be empty"),
  })
  .strict();

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = reorderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { id } = await params;
    const result = await reorderPracticePaperQuestions(
      id,
      student.studentId,
      parsed.data.questionIds,
      req.headers.get("x-forwarded-for") || undefined
    );

    // B6.2: the authoritative ordered list, so the editor reflects the server's
    // renumbering exactly (including the collision-safe two-phase renumber it
    // just performed) rather than an optimistic local guess (B2).
    return NextResponse.json({
      success: true,
      ...result,
      questions: await getAuthoredQuestionViews(id, student.studentId),
    });
  } catch (error: unknown) {
    if (error instanceof PracticeImportError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: questionAuthoringHttpStatus(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/papers/[id]/questions/reorder error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to reorder practice questions" },
      { status: 500 }
    );
  }
}
