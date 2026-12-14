import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SyllabusTopicStatus } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { updateSyllabusTopic } from "@/lib/services/syllabus.service";

const patchTopicSchema = z.object({
  status: z.nativeEnum(SyllabusTopicStatus).optional(),
  currentStage: z.enum(["INQUIRE", "UNDERSTAND", "LEARN", "TEST", "REPEAT"]).optional(),
  studentNotes: z.string().max(2000).optional(),
  assignedDate: z.string().nullable().optional(),
  assignedTimeSlot: z.string().max(80).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { topicId } = await params;
    const topicRecord = await prisma.syllabusTopic.findUnique({
      where: { id: topicId },
      select: { id: true, studentId: true },
    });

    if (!topicRecord) {
      return NextResponse.json({ success: false, error: "Syllabus topic not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = patchTopicSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid update payload" },
        { status: 400 }
      );
    }

    const result = await updateSyllabusTopic(topicId, topicRecord.studentId, parsed.data);
    return NextResponse.json({ success: true, topic: result.topic });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/admin/syllabus/topics/[topicId] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update syllabus topic" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { topicId } = await params;
    const existing = await prisma.syllabusTopic.findUnique({
      where: { id: topicId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Syllabus topic not found." }, { status: 404 });
    }

    await prisma.syllabusTopic.delete({ where: { id: topicId } });
    return NextResponse.json({ success: true, deletedId: topicId });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("DELETE /api/admin/syllabus/topics/[topicId] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete syllabus topic" },
      { status: 400 }
    );
  }
}
