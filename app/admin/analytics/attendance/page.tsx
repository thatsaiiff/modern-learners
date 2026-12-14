import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { reportScope, type Filters } from "@/lib/services/institution-report";

export default async function AttendanceAnalytics({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  if (!(await getAdminSession())) redirect("/auth/admin-login");
  const { period, classId, query } = reportScope(await searchParams);
  const sessions = await prisma.attendanceSession.findMany({
    where: { date: period, ...(classId && { classId }) },
    orderBy: [{ date: "desc" }, { startTime: "desc" }],
    select: {
      id: true,
      date: true,
      title: true,
      class: { select: { name: true } },
      records: {
        select: { status: true, student: { select: { id: true, name: true } } },
      },
    },
  });
  const attendance = new Map<
    string,
    { name: string; present: number; total: number }
  >();
  const classes = new Map<string, { present: number; total: number }>();
  const totals = { PRESENT: 0, LATE: 0, ABSENT: 0 };
  const rates = sessions.map((s) => {
    const group = classes.get(s.class.name) ?? { present: 0, total: 0 };
    let present = 0;
    for (const rec of s.records) {
      totals[rec.status]++;
      const row = attendance.get(rec.student.id) ?? {
        name: rec.student.name,
        present: 0,
        total: 0,
      };
      row.total++;
      if (rec.status !== "ABSENT") {
        row.present++;
        present++;
      }
      attendance.set(rec.student.id, row);
    }
    group.present += present;
    group.total += s.records.length;
    classes.set(s.class.name, group);
    return {
      id: s.id,
      title: s.title || s.class.name,
      date: s.date,
      present,
      total: s.records.length,
    };
  });
  const date = (v: Date) =>
    v.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const rate = (p: number, n: number) =>
    n ? ((100 * p) / n).toFixed(1) + "%" : "—";
  const low = [...attendance]
    .filter(([, s]) => s.present / s.total < 0.75)
    .sort(([, a], [, b]) => a.present / a.total - b.present / b.total);
  return (
    <div className="institution">
      <header className="inst-hero">
        <div>
          <span className="inst-kicker">Attendance intelligence</span>
          <h1>Attendance review</h1>
          <p>
            {date(period.gte)} – {date(period.lte)} · present and late count as
            attended.
          </p>
        </div>
        <Link href={"/admin?" + query} className="inst-action">
          Back to overview
        </Link>
      </header>
      <div className="inst-grid">
        <section className="inst-panel">
          <h2>Marked attendance</h2>
          <p>
            Only recorded attendance enters the denominator. Subject filters
            apply to exams only.
          </p>
          {Object.entries(totals).map(([status, count]) => (
            <div key={status} className="inst-row">
              <span>{status.toLowerCase()}</span>
              <b>{count}</b>
            </div>
          ))}
        </section>
        <section className="inst-panel">
          <h2>Class comparison</h2>
          {[...classes].map(([name, c]) => (
            <div key={name} className="inst-row">
              <span>{name}</span>
              <b>{rate(c.present, c.total)}</b>
              <small>
                {c.present} / {c.total}
              </small>
              <progress max={c.total || 1} value={c.present} />
            </div>
          ))}
          {!classes.size && <p>No sessions in this period.</p>}
        </section>
      </div>
      <section className="inst-panel">
        <h2>Below 75% attendance</h2>
        <p>
          {low.length} students need a closer look. Each profile links to their
          history.
        </p>
        {low.map(([id, s]) => (
          <Link className="inst-record" key={id} href={"/admin/students/" + id}>
            <span>{s.name}</span>
            <b>{rate(s.present, s.total)}</b>
            <small>
              {s.present} / {s.total} marked sessions
            </small>
          </Link>
        ))}
      </section>
      <section className="inst-panel">
        <h2>Session register</h2>
        {rates.map((s) => (
          <Link
            className="inst-record"
            href={"/admin/attendance/" + s.id}
            key={s.id}
          >
            <span>
              {s.title}
              <small>{date(s.date)}</small>
            </span>
            <b>{rate(s.present, s.total)}</b>
            <small>{s.total} marked</small>
          </Link>
        ))}
        {!rates.length && (
          <p>No sessions match the selected period and class.</p>
        )}
        <Link href="/admin/attendance">Manage attendance ↗</Link>
      </section>
    </div>
  );
}
