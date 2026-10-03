import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import {
  getResultDetails,
  correctResultMarks,
  voidResult,
  restoreResult,
} from "@/lib/services/grading.service";

/**
 * SECURITY (B6): collapse the result-existence oracle.
 *
 * `getResultDetails` throws `"Result not found."` for an unknown id and
 * `"Unauthorized access to result."` for someone else's. Both were returned
 * verbatim with a 400, so a signed-in student could tell the two apart and use
 * that to confirm which result UUIDs are real — an enumeration oracle over other
 * students' academic records.
 *
 * Both are now answered identically — 404 with one neutral message — so the
 * response reveals nothing about whether the id exists. This matches how the
 * Practice equivalents already behave (practice-attempt.service maps
 * ATTEMPT_NOT_FOUND and FORBIDDEN to distinct codes, which is correct for a
 * route that is already scoped to the caller's own records).
 *
 * An ADMIN is unaffected: `getResultDetails` short-circuits the ownership check
 * for them, so a genuinely missing row is still reported as not-found, and any
 * other error keeps its real message.
 */
const RESULT_MISSING = "Result not found.";
const RESULT_FORBIDDEN = "Unauthorized access to result.";

function isResultLookupDenial(message: string): boolean {
  return message === RESULT_MISSING || message === RESULT_FORBIDDEN;
}

const resultActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CORRECT"),
    rawMarks: z.number().min(0, "Marks must be non-negative"),
    reason: z.string().min(3, "A justification reason of at least 3 characters is required"),
  }),
  z.object({
    action: z.literal("VOID"),
    reason: z.string().min(3, "A justification reason of at least 3 characters is required"),
  }),
  z.object({
    action: z.literal("RESTORE"),
    reason: z.string().min(3, "A justification reason of at least 3 characters is required"),
  }),
]);

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    const student = await getStudentSession();

    if (!admin && !student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const data = await getResultDetails(id, {
      studentId: student?.studentId,
      isAdmin: !!admin,
    });

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error: unknown) {
    const err = error as Error;

    if (isResultLookupDenial(err.message)) {
      // Deliberately identical for "no such result" and "not your result".
      return NextResponse.json(
        { success: false, error: "Result not found." },
        { status: 404 }
      );
    }

    console.error("GET /api/results/:id error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch result details" },
      { status: 400 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const parsed = resultActionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const ipAddress = req.headers.get("x-forwarded-for") || undefined;
    let result;

    if (parsed.data.action === "CORRECT") {
      result = await correctResultMarks(
        {
          resultId: id,
          rawMarks: parsed.data.rawMarks,
          reason: parsed.data.reason,
        },
        { userId: admin.userId, role: admin.role },
        ipAddress
      );
    } else if (parsed.data.action === "VOID") {
      result = await voidResult(
        {
          resultId: id,
          reason: parsed.data.reason,
        },
        { userId: admin.userId, role: admin.role },
        ipAddress
      );
    } else {
      result = await restoreResult(
        {
          resultId: id,
          reason: parsed.data.reason,
        },
        { userId: admin.userId, role: admin.role },
        ipAddress
      );
    }

    return NextResponse.json({
      success: true,
      message:
        parsed.data.action === "CORRECT"
          ? "Exam marks corrected successfully."
          : parsed.data.action === "VOID"
          ? "Exam result voided successfully."
          : "Exam result restored successfully.",
      result,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/results/:id error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update result" },
      { status: 400 }
    );
  }
}
