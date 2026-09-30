import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  updatePracticePaperMetadata,
  archivePracticePaper,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";

/**
 * Mirrors the ceiling in practice-paper.service (MAX_DURATION_MINUTES). Declared
 * here as well so an absurd value is rejected at the boundary with a 400 rather
 * than reaching the service. The service re-validates regardless — it is the
 * boundary other callers use.
 */
const MAX_DURATION_MINUTES = 600;

/**
 * Editable paper metadata.
 *
 * `.strict()` is deliberate: an unknown key is a client bug, and silently
 * ignoring it would let a caller believe they had changed something (for example
 * `visibility` or `totalMarks`) that is deliberately not editable here.
 *
 * `null` explicitly clears an optional field; omitting a key leaves it unchanged.
 */
const updateSchema = z
  .object({
    title: z.string().min(1, "Title is required").max(200, "Title must be 200 characters or fewer").optional(),
    description: z.string().max(2000, "Description must be 2000 characters or fewer").nullable().optional(),
    instructions: z.string().max(4000, "Instructions must be 4000 characters or fewer").nullable().optional(),
    chapter: z.string().max(200, "Chapter must be 200 characters or fewer").nullable().optional(),
    topic: z.string().max(200, "Topic must be 200 characters or fewer").nullable().optional(),
    durationMinutes: z
      .number()
      .int("Duration must be a whole number of minutes")
      .positive("Duration must be greater than 0")
      .max(MAX_DURATION_MINUTES, `Duration must be ${MAX_DURATION_MINUTES} minutes or fewer`)
      .optional(),
  })
  .strict();

function statusForPracticeError(error: PracticeImportError): number {
  switch (error.code) {
    case "FORBIDDEN":
      return 403;
    case "PAPER_NOT_FOUND":
      return 404;
    // Editing an archived paper is a state conflict, not a malformed request.
    case "PAPER_ARCHIVED":
      return 409;
    case "INVALID_METADATA":
    case "UNSUPPORTED":
    case "EMPTY_PAPER":
    case "INVALID_PAPER":
    default:
      return 400;
  }
}

/**
 * PATCH — edit paper metadata (title, description, instructions, chapter, topic,
 * durationMinutes).
 *
 * The owner is taken from the authenticated session and never from the body, and
 * ownership is enforced inside the service, so no caller can bypass it.
 *
 * Deliberately NOT implemented here: question edits, reorder, duplication, and
 * visibility changes. They are separate commits, and mixing them in would make
 * this endpoint a much larger blast radius.
 *
 * No GET is provided: `GET /api/practice/papers` already returns every editable
 * field for the student's own papers, so a single-paper read would duplicate an
 * existing path for no gain.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { id } = await params;
    const { title, description, instructions, chapter, topic, durationMinutes } = parsed.data;

    const paper = await updatePracticePaperMetadata({
      paperId: id,
      studentId: student.studentId,
      title,
      description,
      instructions,
      chapter,
      topic,
      durationMinutes,
      ipAddress: req.headers.get("x-forwarded-for") || undefined,
    });

    return NextResponse.json({ success: true, paper });
  } catch (error: unknown) {
    if (error instanceof PracticeImportError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: statusForPracticeError(error) }
      );
    }

    const err = error as Error;
    console.error("PATCH /api/practice/papers/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update practice paper" },
      { status: 500 }
    );
  }
}

/**
 * DELETE — archive the paper. This is NOT a hard delete.
 *
 * Archiving preserves the paper, its questions, and therefore every historical
 * attempt snapshot and result. `PracticePaper` cascades to questions only on a
 * real DELETE, which is exactly what must not happen here.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const paper = await archivePracticePaper(
      id,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({ success: true, paper });
  } catch (error: unknown) {
    if (error instanceof PracticeImportError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: statusForPracticeError(error) }
      );
    }

    const err = error as Error;
    console.error("DELETE /api/practice/papers/[id] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to archive practice paper" },
      { status: 500 }
    );
  }
}
