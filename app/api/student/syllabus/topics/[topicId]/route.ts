import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { deleteSyllabusTopic, updateSyllabusTopic } from "@/lib/services/syllabus.service";
import { SyllabusTopicStatus } from "@prisma/client";

const VALID_STATUSES = new Set<string>(Object.values(SyllabusTopicStatus));

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { topicId } = await params;
    const body = await req.json();

    if (body.status !== undefined && !VALID_STATUSES.has(body.status)) {
      return NextResponse.json(
        { success: false, error: "Invalid topic status value." },
        { status: 422 }
      );
    }

    const updated = await updateSyllabusTopic(topicId, student.studentId, {
      status: body.status,
      currentStage: body.currentStage,
      studentNotes: body.studentNotes,
      assignedDate: body.assignedDate,
      assignedTimeSlot: body.assignedTimeSlot,
    });

    return NextResponse.json({ success: true, ...updated });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/student/syllabus/topics/[topicId] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update topic" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const { topicId } = await params;
    const deleted = await deleteSyllabusTopic(topicId, student.studentId);
    return NextResponse.json({ success: true, ...deleted });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("DELETE /api/student/syllabus/topics/[topicId] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete topic" },
      { status: 400 }
    );
  }
}
