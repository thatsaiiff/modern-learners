import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentStudyMinutesMap, recordStudentTelemetry } from "@/lib/services/telemetry.service";
import prisma from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw = await req.text();
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const route = String(body.route || "/student");
    const section = String(body.section || "home");
    const rawType = String(body.eventType || "HEARTBEAT").toUpperCase();
    const eventType =
      rawType === "OPEN" ||
      rawType === "CLOSE" ||
      rawType === "QUIZ" ||
      rawType === "REEL"
        ? rawType
        : "HEARTBEAT";
    const durationSeconds = Number(body.durationSeconds || 0);

    await recordStudentTelemetry({
      studentId: session.studentId,
      route,
      section,
      eventType,
      durationSeconds,
      metaJson: typeof body.meta === "object" && body.meta ? (body.meta as Record<string, unknown>) : undefined,
    });

    // Check time-based & streak achievement badges lazily
    const unlocked: string[] = [];
    const [studyMap, distinctDays] = await Promise.all([
      getStudentStudyMinutesMap(365),
      prisma.studentActivityLog.findMany({
        where: { studentId: session.studentId },
        distinct: ["dayKey"],
        select: { dayKey: true },
        take: 10,
      }),
    ]);

    const totalMinutes = studyMap.get(session.studentId) ?? 0;
    if (totalMinutes >= 120) {
      await prisma.studentLearnBadge.upsert({
        where: { studentId_badgeKey: { studentId: session.studentId, badgeKey: "DEEP_LEARNER_120" } },
        create: {
          studentId: session.studentId,
          badgeKey: "DEEP_LEARNER_120",
          title: "Hyper-Focus Pro",
          description: "Invested 120+ active minutes mastering syllabus topics.",
        },
        update: {},
      });
      unlocked.push("DEEP_LEARNER_120");
    }

    if (distinctDays.length >= 5) {
      await prisma.studentLearnBadge.upsert({
        where: { studentId_badgeKey: { studentId: session.studentId, badgeKey: "STREAK_ARCHITECT" } },
        create: {
          studentId: session.studentId,
          badgeKey: "STREAK_ARCHITECT",
          title: "Obsidian Streak",
          description: "Logged active learning across 5 separate study days.",
        },
        update: {},
      });
      unlocked.push("STREAK_ARCHITECT");
    }

    return NextResponse.json({ success: true, totalMinutes, unlocked });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
