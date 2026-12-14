import { getAdminSession } from "@/lib/auth/session";
import { institutionReport } from "@/lib/services/institution-report";

function field(value: string | number) {
  const safe =
    typeof value === "string" && /^\s*[=+@-]|^[\t\r\n]/.test(value)
      ? "'" + value
      : String(value);
  return '"' + safe.replaceAll('"', '""') + '"';
}
export async function GET(request: Request) {
  if (!(await getAdminSession())) return new Response(null, { status: 401 });
  const report = await institutionReport(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const rows = [
    [
      "Recorded (UTC)",
      "Exam",
      "Class",
      "Subject",
      "Earned",
      "Available",
      "Percentage",
    ],
    ...report.evidence.map((r) => [
      r.createdAt.toISOString(),
      r.exam.title,
      r.exam.class.name,
      r.exam.subject.name,
      r.rawMarks,
      r.maximumMarks,
      r.percentage,
    ]),
  ];
  return new Response(
    "\uFEFF" + rows.map((row) => row.map(field).join(",")).join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="modern-learners-results.csv"',
        "Cache-Control": "private, no-store",
      },
    },
  );
}
