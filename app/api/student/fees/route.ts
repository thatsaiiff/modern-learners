import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentFeeOverview } from "@/lib/services/fee.service";

export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const overview = await getStudentFeeOverview(student.studentId);
    return NextResponse.json({ success: true, overview });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/student/fees error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load fee overview" },
      { status: 500 }
    );
  }
}
