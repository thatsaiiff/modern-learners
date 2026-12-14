import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth/session";
import { getNeedsAttentionStudents } from "@/lib/services/analytics.service";
import {
  AdminInterventionsView,
  type InterventionCase,
} from "@/components/admin/admin-interventions-view";

const statuses = [
  "Under review",
  "Action planned",
  "Parent contacted",
  "Monitoring",
  "Resolved",
  "Dismissed",
] as const;
const event = "INTERVENTION_FOLLOW_UP";
const update = z.object({
  studentId: z.string().uuid(),
  eventId: z.string().uuid(),
  status: z.enum(statuses),
  note: z.string().trim().min(1).max(500),
  followUp: z.union([z.literal(""), z.string().date()]),
});

async function saveFollowUp(form: FormData) {
  "use server";
  const session = await getAdminSession();
  if (!session) redirect("/auth/admin-login");
  const parsed = update.parse({
    studentId: form.get("studentId"),
    eventId: form.get("eventId") || randomUUID(),
    status: form.get("status"),
    note: form.get("note"),
    followUp: form.get("followUp") ?? "",
  });
  await prisma.student.findUniqueOrThrow({
    where: { id: parsed.studentId },
    select: { id: true },
  });
  await prisma.auditLog.createMany({
    data: [
      {
        id: parsed.eventId,
        actorId: session.userId,
        actorRole: session.role,
        action: event,
        entityType: "Student",
        entityId: parsed.studentId,
        newValue: {
          status: parsed.status,
          note: parsed.note,
          followUp: parsed.followUp,
          author: session.name,
        },
      },
    ],
    skipDuplicates: true,
  });
  revalidatePath("/admin/interventions");
}

export default async function InterventionPage() {
  if (!(await getAdminSession())) redirect("/auth/admin-login");

  const [alerts, history] = await Promise.all([
    getNeedsAttentionStudents(),
    prisma.auditLog.findMany({
      where: { action: event, entityType: "Student" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { entityId: true, newValue: true, createdAt: true, id: true },
    }),
  ]);

  const ids = [
    ...new Set([
      ...alerts.map((a) => a.studentId),
      ...history.flatMap((e) => (e.entityId ? [e.entityId] : [])),
    ]),
  ];

  const students = await prisma.student.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      studentCode: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        select: { rollNumber: true, class: { select: { name: true } } },
      },
    },
    orderBy: { name: "asc" },
  });

  const cases: InterventionCase[] = students.map((student) => {
    const evidence = alerts.find((a) => a.studentId === student.id);
    const events = history
      .filter((e) => e.entityId === student.id)
      .map((e) => {
        const detail = e.newValue as {
          status: string;
          note: string;
          followUp: string;
          author: string;
        };
        return {
          id: e.id,
          status: detail.status,
          note: detail.note,
          followUp: detail.followUp,
          author: detail.author,
          createdAtIso: e.createdAt.toISOString(),
        };
      });

    return {
      studentId: student.id,
      name: student.name,
      studentCode: student.studentCode,
      className:
        student.enrollments[0]?.class.name ??
        (evidence?.classNumber ? `Class ${evidence.classNumber}` : "Student"),
      rollNumber: student.enrollments[0]?.rollNumber ?? "",
      averagePercentage: evidence?.averagePercentage ?? null,
      triggers: (evidence?.triggers ?? []).map((t) => ({
        code: t.code,
        title: t.title,
        detail: t.detail,
      })),
      latestStatus: events[0]?.status ?? "New",
      latestFollowUp: events[0]?.followUp ?? "",
      events,
    };
  });

  return <AdminInterventionsView cases={cases} onSaveFollowUp={saveFollowUp} />;
}
