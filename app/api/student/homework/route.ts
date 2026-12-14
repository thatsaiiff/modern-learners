import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentHomeworkOverview } from "@/lib/services/homework.service";

export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const data = await getStudentHomeworkOverview(student.studentId);
    return NextResponse.json({ success: true, ...data });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/student/homework error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load homework assignments" },
      { status: 500 }
    );
  }
}
