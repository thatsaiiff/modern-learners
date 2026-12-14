import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { submitStudentHomework } from "@/lib/services/homework.service";

const submitSchema = z.object({
  answers: z.record(z.string(), z.string()),
  images: z.record(z.string(), z.string()).optional(),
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
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid answers payload" },
        { status: 400 }
      );
    }

    const result = await submitStudentHomework(
      id,
      student.studentId,
      parsed.data.answers,
      parsed.data.images
    );
    return NextResponse.json({ success: true, result });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/homework/[id]/submit error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to submit homework" },
      { status: 400 }
    );
  }
}
