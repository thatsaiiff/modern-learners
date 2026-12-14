import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { HomeworkStatus } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import {
  assignAdminManualHomework,
  getAdminHomeworkDashboard,
  runAfter9PmAutoAssign,
} from "@/lib/services/homework.service";

const postHomeworkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    targetMode: z.enum(["STUDENT", "SELECTED", "CLASS", "ALL"]),
    studentId: z.string().optional(),
    studentIds: z.array(z.string()).optional(),
    classNumber: z.number().int().min(6).max(10).optional(),
    subjectName: z.string().min(1, "Subject is required").max(80),
    topicTitle: z.string().min(2, "Topic is required").max(180),
    title: z.string().max(200).optional(),
    questionCount: z.number().int().min(1).max(12).optional(),
    mcqCount: z.number().int().min(0).max(10).optional(),
    subjectiveCount: z.number().int().min(0).max(6).optional(),
    particularQuestion: z.string().max(600).optional(),
    dueHours: z.number().int().min(12).max(168).optional(),
  }),
  z.object({
    action: z.literal("auto_9pm"),
    force: z.boolean().optional(),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const classRaw = searchParams.get("classNumber");
    const classNumber = classRaw ? parseInt(classRaw, 10) : undefined;
    const statusParam = searchParams.get("status") as HomeworkStatus | null;
    const search = searchParams.get("search") || undefined;

    const dashboard = await getAdminHomeworkDashboard({
      classNumber: classNumber && !Number.isNaN(classNumber) ? classNumber : undefined,
      status:
        statusParam && Object.values(HomeworkStatus).includes(statusParam)
          ? statusParam
          : undefined,
      search,
    });

    return NextResponse.json({ success: true, ...dashboard });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/admin/homework error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load homework console" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = postHomeworkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid request payload" },
        { status: 400 }
      );
    }

    if (parsed.data.action === "auto_9pm") {
      const outcome = await runAfter9PmAutoAssign({
        force: parsed.data.force ?? true,
      });
      return NextResponse.json({ success: true, ...outcome });
    }

    const created = await assignAdminManualHomework({
      adminUserId: admin.userId,
      targetMode: parsed.data.targetMode,
      studentId: parsed.data.studentId,
      studentIds: parsed.data.studentIds,
      classNumber: parsed.data.classNumber,
      subjectName: parsed.data.subjectName,
      topicTitle: parsed.data.topicTitle,
      title: parsed.data.title,
      questionCount: parsed.data.questionCount,
      mcqCount: parsed.data.mcqCount,
      subjectiveCount: parsed.data.subjectiveCount,
      particularQuestion: parsed.data.particularQuestion,
      dueHours: parsed.data.dueHours,
    });

    return NextResponse.json({ success: true, ...created });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/homework error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to assign homework" },
      { status: 400 }
    );
  }
}
