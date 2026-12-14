import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import {
  askStudentAiTutor,
  getStudentTutorHistory,
} from "@/lib/services/student-tutor.service";

export const maxDuration = 60;

export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const data = await getStudentTutorHistory(student.studentId);
    return NextResponse.json({ success: true, ...data });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/student/ai-tutor error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load tutor history" },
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
    const result = await askStudentAiTutor({
      studentId: student.studentId,
      classNumber: student.classNumber,
      studentName: student.name,
      question: String(body.question || ""),
      mode: body.mode === "DIRECT" ? "DIRECT" : "SOCRATIC",
      topicId: body.topicId || null,
      subjectHint: body.subjectHint || undefined,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/ai-tutor error:", err);
    const status = err.message?.includes("limit reached") ? 429 : 400;
    return NextResponse.json(
      { success: false, error: err.message || "Failed to answer question" },
      { status }
    );
  }
}
