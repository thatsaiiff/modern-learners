import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PracticeVisibility } from "@prisma/client";
import { getStudentSession } from "@/lib/auth/session";
import {
  updatePracticePaperVisibility,
  practiceVisibilityErrorStatus,
  PracticeVisibilityError,
} from "@/lib/services/practice-visibility.service";

/**
 * PATCH /api/practice/papers/[id]/visibility
 *
 * Student sets a paper to PRIVATE or SHARED_CLASS.
 *
 * `PUBLIC_ACADEMY` is deliberately not in the accepted set. The enum value exists
 * in the schema, but there is no public practice sharing in this product, and a
 * public practice paper is a public exam paper. Omitting it from the Zod enum
 * means the request is rejected before it reaches the service, so there is no
 * code path that can even express it.
 *
 * Ownership is taken from the verified session, never from the body.
 */

const bodySchema = z.object({
  visibility: z.enum([PracticeVisibility.PRIVATE, PracticeVisibility.SHARED_CLASS]),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: paperId } = await params;
    if (!paperId || paperId.trim().length === 0) {
      return NextResponse.json({ success: false, error: "Practice paper not found" }, { status: 404 });
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Visibility must be PRIVATE or SHARED_CLASS" },
        { status: 400 }
      );
    }

    const result = await updatePracticePaperVisibility(
      paperId,
      student.studentId,
      parsed.data.visibility,
      req.headers.get("x-forwarded-for")
    );

    return NextResponse.json({ success: true, paper: result });
  } catch (err) {
    if (err instanceof PracticeVisibilityError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: practiceVisibilityErrorStatus(err.code) }
      );
    }
    // Never surface a raw database message.
    console.error("PATCH /api/practice/papers/:id/visibility error:", err);
    return NextResponse.json(
      { success: false, error: "Could not update practice paper visibility" },
      { status: 500 }
    );
  }
}
