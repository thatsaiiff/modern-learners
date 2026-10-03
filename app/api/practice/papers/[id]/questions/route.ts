import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  addQuestionToPracticePaper,
  getAuthoredQuestionViews,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import { questionAuthoringHttpStatus } from "@/lib/services/practice-question-http";

/**
 * POST — append a question to the authenticated student's own paper.
 *
 * The authored question is validated by the shared validator inside the service
 * (practice-question-validation.service). This boundary only shapes the HTTP
 * payload; it deliberately does NOT re-implement any question rule, so there is
 * exactly one source of truth for them.
 *
 * `answer` is accepted as `unknown` and passed through untouched: the authored
 * question shape is heterogeneous per type (boolean | number | value-object),
 * and the validator — not the transport — decides whether it is well formed.
 * Sending a wrong-typed value therefore produces a precise INVALID_QUESTION
 * message rather than a generic Zod error.
 *
 * `.strict()` rejects unknown keys, so a client cannot smuggle in ownership or
 * other server-controlled fields.
 */
const addSchema = z
  .object({
    question: z.record(z.unknown()),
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
    const parsed = addSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { id } = await params;
    const question = await addQuestionToPracticePaper({
      paperId: id,
      studentId: student.studentId,
      question: parsed.data.question,
      ipAddress: req.headers.get("x-forwarded-for") || undefined,
    });

    // B6.2: `questions` is the authoritative ordered list. The editor replaces
    // its local state with it, which is what stops the state going stale after an
    // add and sending a stale id permutation to the next reorder (B2).
    return NextResponse.json(
      { success: true, question, questions: await getAuthoredQuestionViews(id, student.studentId) },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof PracticeImportError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: questionAuthoringHttpStatus(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/papers/[id]/questions error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to add practice question" },
      { status: 500 }
    );
  }
}
