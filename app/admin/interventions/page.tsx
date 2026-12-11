import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth/session";
import { getNeedsAttentionStudents } from "@/lib/services/analytics.service";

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
  const { studentId, eventId, status, note, followUp } = update.parse(
    Object.fromEntries(form),
  );
  await prisma.student.findUniqueOrThrow({
    where: { id: studentId },
    select: { id: true },
  });
  await prisma.auditLog.createMany({
    data: [
      {
        id: eventId,
        actorId: session.userId,
        actorRole: session.role,
        action: event,
        entityType: "Student",
        entityId: studentId,
        newValue: { status, note, followUp, author: session.name },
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
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return (
    <div className="institution">
      <header className="inst-hero">
        <div>
          <span className="inst-kicker">Student intelligence</span>
          <h1>Intervention centre</h1>
          <p>Review signals, record the action taken and schedule follow-up.</p>
        </div>
        <Link className="inst-action" href="/admin">
          Overview
        </Link>
      </header>
      <section className="inst-panel">
        <h2>Student follow-ups</h2>
        {!students.length && (
          <p>No students currently have a signal or follow-up record.</p>
        )}
        {students.map((student) => {
          const evidence = alerts.find((a) => a.studentId === student.id);
          const events = history
            .filter((e) => e.entityId === student.id)
            .map((e) => ({
              ...e,
              detail: e.newValue as {
                status: string;
                note: string;
                followUp: string;
                author: string;
              },
            }));
          return (
            <details className="inst-mastery" key={student.id}>
              <summary>
                <strong>{student.name}</strong>
                <span>{events[0]?.detail.status ?? "New"}</span>
              </summary>
              {evidence?.triggers.map((t) => (
                <p key={t.code + t.title}>
                  <b>{t.title}</b> · {t.detail}
                </p>
              ))}
              <Link href={"/admin/students/" + student.id}>
                View student profile ↗
              </Link>
              <form action={saveFollowUp} className="inst-filters">
                <input type="hidden" name="studentId" value={student.id} />
                <input type="hidden" name="eventId" value={randomUUID()} />
                <label>
                  Status
                  <select
                    aria-label="Status"
                    name="status"
                    defaultValue={events[0]?.detail.status}
                  >
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Follow-up date
                  <input type="date" name="followUp" />
                </label>
                <label>
                  Action or reason
                  <input name="note" required maxLength={500} />
                </label>
                <button className="inst-action">Save follow-up</button>
              </form>
              {events.map((e) => (
                <p key={e.id}>
                  <strong>{e.detail.status}</strong> · {e.detail.note}
                  <small>
                    {" "}
                    · {e.detail.author} ·{" "}
                    {e.createdAt.toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                    {e.detail.followUp && " · Follow up " + e.detail.followUp}
                  </small>
                </p>
              ))}
            </details>
          );
        })}
      </section>
    </div>
  );
}
