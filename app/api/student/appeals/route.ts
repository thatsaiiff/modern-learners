import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { createEvaluationAppeal, listStudentAppeals } from "@/lib/services/appeal.service";

const createAppealSchema = z.object({
  resultId: z.string().min(1, "Result ID is required"),
  submissionId: z.string().min(1).optional().nullable(),
  examQuestionId: z.string().min(1).optional().nullable(),
  questionNumber: z.number().int().positive().optional().nullable(),
  reason: z.string().min(5, "Please explain your appeal in at least 5 characters").max(2000),
});

export async function GET(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const resultId = new URL(req.url).searchParams.get("resultId") || undefined;
    const appeals = await listStudentAppeals(student.studentId, resultId);
    return NextResponse.json({ success: true, appeals });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load appeals" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = createAppealSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const appeal = await createEvaluationAppeal(
      parsed.data,
      student.studentId,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      message: "Appeal submitted to faculty for review.",
      appeal,
    });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json(
      { success: false, error: err.message || "Failed to submit appeal" },
      { status: 400 }
    );
  }
}
