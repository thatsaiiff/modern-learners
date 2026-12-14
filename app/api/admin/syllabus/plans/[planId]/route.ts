import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SyllabusTopicStatus } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import {
  addTopicToSyllabusPlan,
  deleteSyllabusPlan,
  replanSyllabusSchedule,
} from "@/lib/services/syllabus.service";

const postPlanActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_topic"),
    title: z.string().min(1, "Topic title is required").max(200),
    unitName: z.string().max(120).optional().nullable(),
    estimatedMinutes: z.number().int().min(15).max(180).optional(),
    status: z.nativeEnum(SyllabusTopicStatus).optional(),
    assignedDate: z.string().optional().nullable(),
    assignedTimeSlot: z.string().max(80).optional().nullable(),
    studentNotes: z.string().max(2000).optional().nullable(),
  }),
  z.object({
    action: z.literal("replan"),
    examTargetDate: z.string().optional().nullable(),
    dailyMinutes: z.number().int().min(30).max(360).optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ planId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { planId } = await params;
    const body = await req.json();
    const parsed = postPlanActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid request payload" },
        { status: 400 }
      );
    }

    if (parsed.data.action === "add_topic") {
      const topic = await addTopicToSyllabusPlan(planId, parsed.data);
      return NextResponse.json({ success: true, topic });
    }

    const planRecord = await prisma.syllabusPlan.findUnique({
      where: { id: planId },
      select: { studentId: true },
    });
    if (!planRecord) {
      return NextResponse.json({ success: false, error: "Syllabus plan not found." }, { status: 404 });
    }

    const plan = await replanSyllabusSchedule(planId, planRecord.studentId, {
      examTargetDate: parsed.data.examTargetDate,
      dailyMinutes: parsed.data.dailyMinutes,
    });
    return NextResponse.json({ success: true, plan });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/syllabus/plans/[planId] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update syllabus plan" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ planId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { planId } = await params;
    const result = await deleteSyllabusPlan(planId);
    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("DELETE /api/admin/syllabus/plans/[planId] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete syllabus plan" },
      { status: 400 }
    );
  }
}
