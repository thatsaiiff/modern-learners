import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { reportScope, type Filters } from "@/lib/services/institution-report";

export default async function Engagement({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  if (!(await getAdminSession())) redirect("/auth/admin-login");
  const { query, period, scope } = reportScope(await searchParams);
  const [official, practice] = await Promise.all([
    prisma.examAttempt.findMany({
      where: {
        startedAt: period,
        exam: scope,
        status: { in: ["IN_PROGRESS", "SUBMITTED", "AUTO_SUBMITTED"] },
      },
      select: { studentId: true, startedAt: true },
    }),
    prisma.practiceAttempt.findMany({
      where: { startedAt: period, practicePaper: scope },
      select: { studentId: true, startedAt: true },
    }),
  ]);
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const daily = new Map<
    string,
    { studentIds: Set<string>; official: number; practice: number }
  >();
  const learners = new Map<string, Set<string>>();
  function record(type: "official" | "practice", rows: typeof official) {
    for (const r of rows) {
      const day = calendar.format(r.startedAt);
      const bin = daily.get(day) ?? {
        studentIds: new Set<string>(),
        official: 0,
        practice: 0,
      };
      bin[type]++;
      bin.studentIds.add(r.studentId);
      daily.set(day, bin);
      const dates = learners.get(r.studentId) ?? new Set<string>();
      dates.add(day);
      learners.set(r.studentId, dates);
    }
  }
  record("official", official);
  record("practice", practice);
  const days = [...daily].sort(([a], [b]) => b.localeCompare(a));
  const max = Math.max(1, ...days.map(([, row]) => row.studentIds.size));
  return (
    <div className="institution">
      <header className="inst-hero">
        <div>
          <span className="inst-kicker">Engagement intelligence</span>
          <h1>Learning activity</h1>
          <p>
            {calendar.format(period.gte)} to {calendar.format(period.lte)} ·
            official and practice attempt starts
          </p>
        </div>
        <Link className="inst-action" href={"/admin?" + query}>
          Back to overview
        </Link>
      </header>
      <div className="inst-grid">
        <section className="inst-panel">
          <h2>Participation</h2>
          <div className="inst-row">
            <span>Distinct students</span>
            <b>{learners.size}</b>
          </div>
          <div className="inst-row">
            <span>Active on two or more days</span>
            <b>
              {[...learners.values()].filter((days) => days.size > 1).length}
            </b>
          </div>
        </section>
        <section className="inst-panel">
          <h2>Attempt starts</h2>
          <div className="inst-row">
            <span>Official exams</span>
            <b>{official.length}</b>
          </div>
          <div className="inst-row">
            <span>Practice papers</span>
            <b>{practice.length}</b>
          </div>
        </section>
      </div>
      <section className="inst-panel">
        <h2>Daily activity</h2>
        <p>
          Each student counts once per active day, including students who used
          both formats.
        </p>
        {days.map(([day, row]) => (
          <details key={day} className="inst-mastery">
            <summary>
              <strong>{day}</strong>
              <span>{row.studentIds.size} active</span>
            </summary>
            <div className="inst-row">
              <span>
                Official starts · {row.official} / Practice starts ·{" "}
                {row.practice}
              </span>
              <progress value={row.studentIds.size} max={max} />
            </div>
          </details>
        ))}
        {!days.length && <p>No attempt starts in this selection.</p>}
      </section>
    </div>
  );
}
