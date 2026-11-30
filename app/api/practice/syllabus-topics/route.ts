import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getCompletedSyllabusTopicsForPractice } from "@/lib/services/practice-ai-generator.service";

export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const topics = await getCompletedSyllabusTopicsForPractice(student.studentId);
    return NextResponse.json({ success: true, topics });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/practice/syllabus-topics error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Could not load completed syllabus topics." },
      { status: 500 }
    );
  }
}
