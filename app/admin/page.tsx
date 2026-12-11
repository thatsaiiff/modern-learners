import { PrintReport } from "@/components/admin/print-report";
import { ANALYTICS_THRESHOLDS } from "@/lib/analytics/constants";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Download,
  SlidersHorizontal,
  Upload,
  Users,
} from "lucide-react";
import { getAdminSession } from "@/lib/auth/session";
import {
  institutionReport,
  type Filters,
} from "@/lib/services/institution-report";

const percent = (n: number | null) => (n === null ? "—" : n.toFixed(1) + "%");
const bands = ["Below 20", "20–<40", "40–<60", "60–<80", "80–<90", "90–100"];

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  if (!(await getAdminSession())) redirect("/auth/admin-login");
  const filters = await searchParams;
  const r = await institutionReport(filters);
  const marked = r.attendance.reduce((sum, row) => sum + row._count, 0);
  const attended =
    marked - (r.attendance.find((row) => row.status === "ABSENT")?._count ?? 0);
  const delta =
    r.average !== null && r.previous !== null ? r.average - r.previous : null;
  const query = r.query;
  const cards = [
    {
      label: "Active students",
      value: r.roster,
      note: "Current roster · class filter",
      href: "/admin/students",
      Icon: Users,
    },
    {
      label: "Average score",
      value: percent(r.average),
      note:
        delta === null
          ? r.results.length + " official results"
          : (delta >= 0 ? "+" : "") + delta.toFixed(1) + " pp vs prior period",
      href: "#evidence",
      Icon: BookOpen,
    },
    {
      label: "Exam participation",
      value: percent(r.assigned ? (100 * r.submitted) / r.assigned : null),
      note: r.submitted + " submitted of " + r.assigned + " assigned",
      href: "#participation",
      Icon: ClipboardList,
    },
    {
      label: "Attendance",
      value: percent(marked ? (100 * attended) / marked : null),
      note: attended + " present or late / " + marked + " marked · class only",
      href: "/admin/analytics/attendance?" + query,
      Icon: CalendarDays,
    },
  ];
  const selection = new URLSearchParams(query);
  for (const key of ["bucket", "band"])
    if (typeof filters[key] === "string") selection.set(key, filters[key]);
  const pageCount = Math.max(1, Math.ceil(r.evidence.length / 10));
  const page = Math.max(
    1,
    Math.min(pageCount, parseInt(String(filters.page), 10) || 1),
  );
  const passed = r.results.filter((result) => result.passed).length;
  const students = new Map<
    string,
    { name: string; sum: number; count: number }
  >();
  for (const result of r.results) {
    const group = students.get(result.studentId) ?? {
      name: result.student.name,
      sum: 0,
      count: 0,
    };
    group.count++;
    group.sum += result.percentage;
    students.set(result.studentId, group);
  }
  const followup = [...students]
    .filter(
      ([, s]) =>
        s.sum / s.count < ANALYTICS_THRESHOLDS.LOW_OVERALL_AVERAGE_THRESHOLD,
    )
    .sort(([, a], [, b]) => a.sum / a.count - b.sum / b.count);
  return (
    <div className="institution">
      <header className="inst-hero">
        <div>
          <span className="inst-kicker">Modern Learners / Administration</span>
          <h1>Institutional overview</h1>
          <p>
            {r.custom
              ? "Academic performance and participation · " +
                query.get("from") +
                " to " +
                query.get("to")
              : "Academic performance and participation over the past " +
                r.days +
                " days."}
          </p>
        </div>
        <Link className="inst-action" href="/admin/exams/import">
          <Upload size={16} /> Import exam
        </Link>
      </header>
      <form className="inst-filters" action="/admin">
        <label>
          Period
          <select
            aria-label="Period"
            name="days"
            defaultValue={query.get("days") ?? "30"}
          >
            {[1, 7, 30, 90, 365].map((d) => (
              <option key={d} value={d}>
                {d === 1 ? "Today" : "Last " + d + " days"}
              </option>
            ))}
            <option value="custom">Custom dates</option>
          </select>
        </label>
        <label>
          Class
          <select aria-label="Class" name="class" defaultValue={r.classId}>
            <option value="">All classes</option>
            {r.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Subject
          <select
            aria-label="Subject"
            name="subject"
            defaultValue={r.subjectId}
          >
            <option value="">All subjects</option>
            {r.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <details open={r.custom || undefined}>
          <summary>Date range</summary>
          <div className="inst-range">
            <label>
              From
              <input
                type="date"
                name="from"
                defaultValue={query.get("from") ?? ""}
              />
            </label>
            <label>
              To
              <input
                type="date"
                name="to"
                defaultValue={query.get("to") ?? ""}
              />
            </label>
          </div>
          <small>Choose Custom dates for a range of up to 366 days.</small>
        </details>
        <button className="inst-action">
          <SlidersHorizontal size={15} />
          Apply filters
        </button>
        <Link href="/admin">Reset</Link>
      </form>
      {filters.days === "custom" && !r.custom && (
        <p role="status">
          Choose a valid start and end date through today, up to 366 days apart.
          Showing the last 30 days.
        </p>
      )}
      <section aria-label="Key indicators" className="inst-cards">
        {cards.map(({ label, value, note, href, Icon }) => (
          <Link key={label} href={href}>
            <Icon size={18} />
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </Link>
        ))}
      </section>
      <div className="inst-grid">
        <section className="inst-panel">
          <h2>Score trend</h2>
          <p>Mean official result by period starting date · IST</p>
          {r.results.length ? (
            <div className="inst-plot">
              {r.trend.map((b, i) => (
                <Link
                  key={b.date}
                  aria-label={"Results from " + b.date}
                  href={"/admin?" + query + "&bucket=" + i + "#evidence"}
                >
                  <b>{b.count ? Math.round(b.sum / b.count) + "%" : "—"}</b>
                  <div className="inst-track">
                    <i
                      style={{
                        height:
                          Math.max(
                            0,
                            Math.min(100, b.count ? b.sum / b.count : 0),
                          ) + "%",
                      }}
                    />
                  </div>
                  <small>{b.date}</small>
                  <small>n={b.count}</small>
                </Link>
              ))}
            </div>
          ) : (
            <p className="inst-empty">No graded results for these filters.</p>
          )}
        </section>
        <section className="inst-panel" id="participation">
          <h2>Exam participation</h2>
          <p>
            Eligible assignments created in this period. Retakes count once.
          </p>
          {[
            ["Assigned", r.assigned],
            ["Started", r.started],
            ["Submitted", r.submitted],
          ].map(([label, n]) => (
            <div className="inst-row" key={label}>
              <span>{label}</span>
              <strong>{n}</strong>
              <progress value={Number(n)} max={r.assigned || 1} />
            </div>
          ))}
          <Link href="/admin/exams">Manage exams ↗</Link>
        </section>
        <section className="inst-panel">
          <h2>Score distribution</h2>
          <p>Official results in each percentage band</p>
          {r.bands.map((n, i) => (
            <Link
              key={i}
              className="inst-row"
              href={"/admin?" + query + "&band=" + i + "#evidence"}
            >
              <span>{bands[i]}%</span>
              <strong>{n}</strong>
              <progress value={n} max={Math.max(1, ...r.bands)} />
            </Link>
          ))}
        </section>
        <section className="inst-panel">
          <h2>Chapter performance</h2>
          <p>Marks earned ÷ available on chapter-tagged exams</p>
          {r.chapters.length ? (
            r.chapters
              .sort((a, b) => a.earned / a.possible - b.earned / b.possible)
              .map((c) => (
                <div className="inst-row" key={c.name}>
                  <span>
                    {c.name} · {c.count} results
                  </span>
                  <strong>{percent((100 * c.earned) / c.possible)}</strong>
                </div>
              ))
          ) : (
            <p className="inst-empty">
              Chapter scores appear when an exam linked to a chapter has an
              official result.
            </p>
          )}
          <Link href={"/admin/analytics/mastery?" + query}>
            Explore question-level mastery ↗
          </Link>
        </section>
      </div>
      <div className="inst-grid">
        <section className="inst-panel">
          <h2>Student follow-up</h2>
          <p>
            {followup.length} assessed students averaged below{" "}
            {ANALYTICS_THRESHOLDS.LOW_OVERALL_AVERAGE_THRESHOLD}% in this
            selection. Open a profile to review their results.
          </p>
          {followup.slice(0, 6).map(([id, s]) => (
            <Link
              className="inst-record"
              key={id}
              href={"/admin/students/" + id}
            >
              <span>
                {s.name}
                <small>{s.count} official results</small>
              </span>
              <b>{percent(s.sum / s.count)}</b>
              <ArrowUpRight size={15} />
            </Link>
          ))}
          <Link href="/admin/interventions">Open intervention centre ↗</Link>
        </section>
        <section className="inst-panel">
          <h2>Period briefing</h2>
          <div className="inst-row">
            <span>Passed official results</span>
            <b>
              {passed} / {r.results.length} ·{" "}
              {percent(
                r.results.length ? (100 * passed) / r.results.length : null,
              )}
            </b>
          </div>
          <div className="inst-row">
            <span>Students assessed</span>
            <b>{students.size}</b>
          </div>
          <div className="inst-row">
            <span>Students joining in period · current class filter</span>
            <b>{r.joined}</b>
          </div>
          <div className="inst-row">
            <span>Students starting practice</span>
            <b>{r.practicingStudents}</b>
          </div>
          <div className="inst-row">
            <span>Practice attempts started</span>
            <b>{r.practice}</b>
          </div>
        </section>
      </div>
      <section className="inst-panel" id="evidence">
        <div className="inst-heading">
          <div>
            <h2>Result evidence</h2>
            <p>
              {r.evidence.length} eligible results · page {page} of {pageCount}
              {filters.bucket &&
                " · from " +
                  (r.trend[Number(filters.bucket)]?.date ?? "selected period")}
              {filters.band &&
                " · score " +
                  (bands[Number(filters.band)] ?? "selected band") +
                  "%"}
            </p>
          </div>
          <a
            className="inst-action"
            href={"/api/analytics/admin/export?" + selection}
          >
            <Download size={16} />
            Export CSV
          </a>
          <PrintReport />
        </div>
        {r.evidence
          .slice()
          .reverse()
          .slice((page - 1) * 10, page * 10)
          .map((x) => (
            <Link
              className="inst-record"
              key={x.id}
              href={"/admin/results/" + x.id}
            >
              <span>
                {x.exam.title}
                <small>
                  {x.exam.class.name} · {x.exam.subject.name}
                </small>
              </span>
              <b>{percent(x.percentage)}</b>
              <ArrowUpRight size={16} />
            </Link>
          ))}
        {!r.evidence.length && <p>No eligible results in this selection.</p>}
        <nav aria-label="Result pages" className="inst-pages">
          {page > 1 && (
            <Link
              href={"/admin?" + selection + "&page=" + (page - 1) + "#evidence"}
            >
              Previous
            </Link>
          )}
          {page < pageCount && (
            <Link
              href={"/admin?" + selection + "&page=" + (page + 1) + "#evidence"}
            >
              Next
            </Link>
          )}
          {(filters.bucket || filters.band) && (
            <Link href={"/admin?" + query + "#evidence"}>
              Clear chart selection
            </Link>
          )}
        </nav>
      </section>
      <section className="inst-panel">
        <h2>Admin workspace</h2>
        <div className="inst-tools">
          {[
            [
              "Student interventions",
              "Review evidence and record follow-ups",
              "interventions",
            ],
            [
              "Learning activity",
              "Daily participation and returning learners",
              "analytics/engagement?" + query,
            ],
            ["Evaluation queue", "Review pending answers", "evaluations"],
            [
              "Practice engagement",
              r.practice + " attempts started in this period",
              "practice",
            ],
            ["Student reports", "Open individual report cards", "reports"],
          ].map(([title, note, path]) => (
            <Link href={"/admin/" + path} key={path}>
              <b>{title} ↗</b>
              <small>{note}</small>
            </Link>
          ))}
        </div>
        <details>
          <summary>Finance and communications setup</summary>
          <p>
            Fee collection needs billed obligations and payment records. Parent
            messaging needs recipient consent, approved templates and a
            configured delivery provider.
          </p>
        </details>
      </section>
    </div>
  );
}
