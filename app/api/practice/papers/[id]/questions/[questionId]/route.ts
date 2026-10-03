import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  updateQuestionInPracticePaper,
  removeQuestionFromPracticePaper,
  getAuthoredQuestionViews,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import { questionAuthoringHttpStatus } from "@/lib/services/practice-question-http";

/**
 * PATCH — partially update one question of the authenticated student's paper.
 *
 * The patch is merged onto the existing authored question and the COMPLETE merged
 * result is validated by the shared validator inside the service, so a partial
 * edit can never leave an invalid question behind.
 *
 * `orderNumber` is intentionally NOT patchable: reordering is a separate,
 * permutation-validated operation. `marks` IS patchable and is re-validated.
 *
 * DELETE — remove one question. Archive-only semantics apply at the paper level
 * (an archived paper rejects this with 409); the row itself is a genuine delete,
 * which is safe because PracticeAttemptQuestion.practicePaperQuestionId is
 * `onDelete: SetNull`, so every historical snapshot survives untouched.
 */
const patchSchema = z
  .object({
    patch: z.record(z.unknown()),
  })
  .strict();

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { id, questionId } = await params;
    const question = await updateQuestionInPracticePaper({
      paperId: id,
      questionId,
      studentId: student.studentId,
      patch: parsed.data.patch,
      ipAddress: req.headers.get("x-forwarded-for") || undefined,
    });

    // B6.2: authoritative ordered list, so the editor can reconcile local state
    // after an edit instead of staying stale (B2).
    return NextResponse.json({
      success: true,
      question,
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
    console.error("PATCH /api/practice/papers/[id]/questions/[questionId] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update practice question" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id, questionId } = await params;
    const result = await removeQuestionFromPracticePaper(
      id,
      questionId,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

    // B6.2: authoritative ordered list after a removal, so the editor drops the
    // removed question locally and its next reorder sends current ids (B2).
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
    console.error("DELETE /api/practice/papers/[id]/questions/[questionId] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to remove practice question" },
      { status: 500 }
    );
  }
}
