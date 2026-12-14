import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { replanSyllabusSchedule } from "@/lib/services/syllabus.service";

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ planId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { planId } = await params;
    let body: { examTargetDate?: string | null; dailyMinutes?: number } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const plan = await replanSyllabusSchedule(planId, student.studentId, body);
    return NextResponse.json({ success: true, plan });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/syllabus/[planId]/replan error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to replan schedule" },
      { status: 400 }
    );
  }
}
