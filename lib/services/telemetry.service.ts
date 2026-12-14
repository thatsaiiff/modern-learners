import prisma from "@/lib/prisma";
import { getIstDayKey } from "./learn-feed.service";

export interface TelemetryEventInput {
  studentId: string;
  route: string;
  section: string;
  eventType: "OPEN" | "HEARTBEAT" | "CLOSE" | "QUIZ" | "REEL";
  durationSeconds?: number;
  metaJson?: Record<string, unknown>;
}

const MAX_HEARTBEAT_SECONDS = 120;

export async function recordStudentTelemetry(input: TelemetryEventInput) {
  const safeDuration = Math.max(
    0,
    Math.min(MAX_HEARTBEAT_SECONDS, Math.round(input.durationSeconds ?? 0)),
  );
  const dayKey = getIstDayKey();

  return prisma.studentActivityLog.create({
    data: {
      studentId: input.studentId,
      route: input.route.slice(0, 160),
      section: input.section.slice(0, 60),
      eventType: input.eventType,
      durationSeconds: safeDuration,
      dayKey,
      metaJson: (input.metaJson ?? undefined) as object | undefined,
    },
  });
}

/**
 * Returns total active study minutes per studentId from Neon first-party telemetry.
 */
export async function getStudentStudyMinutesMap(days = 30): Promise<Map<string, number>> {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.studentActivityLog.groupBy({
    by: ["studentId"],
    where: { createdAt: { gte: cutoff } },
    _sum: { durationSeconds: true },
  });

  const map = new Map<string, number>();
  for (const row of rows) {
    const secs = row._sum.durationSeconds ?? 0;
    map.set(row.studentId, Math.round(secs / 60));
  }
  return map;
}

export async function getAdminTelemetrySummary(days = 14) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const [bySection, recentEvents] = await Promise.all([
    prisma.studentActivityLog.groupBy({
      by: ["section"],
      where: { createdAt: { gte: cutoff } },
      _sum: { durationSeconds: true },
      _count: { _all: true },
    }),
    prisma.studentActivityLog.findMany({
      where: { createdAt: { gte: cutoff } },
      include: { student: { select: { name: true, studentCode: true } } },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);

  return {
    bySection: bySection
      .map((row) => ({
        section: row.section,
        minutes: Math.round((row._sum.durationSeconds ?? 0) / 60),
        events: row._count._all,
      }))
      .sort((a, b) => b.minutes - a.minutes),
    recentEvents: recentEvents.map((e) => ({
      id: e.id,
      studentName: e.student.name,
      studentCode: e.student.studentCode,
      section: e.section,
      route: e.route,
      eventType: e.eventType,
      durationSeconds: e.durationSeconds,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
