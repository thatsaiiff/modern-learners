import prisma from "@/lib/prisma";
import { getEligibleResultWhereClause } from "./result-eligibility.service";

const DAY = 86400000;
export type Filters = Record<string, string | string[] | undefined>;

export function scoreBand(score: number) {
  return score >= 90 ? 5 : Math.max(0, Math.min(4, Math.floor(score / 20)));
}

export function reportScope(filters: Filters, now = new Date()) {
  let days = ["1", "7", "30", "90", "365"].includes(String(filters.days))
    ? Number(filters.days)
    : 30;
  const classId = typeof filters.class === "string" ? filters.class : "";
  const subjectId = typeof filters.subject === "string" ? filters.subject : "";
  const scope = {
    ...(classId && { classId }),
    ...(subjectId && { subjectId }),
  };
  const offset = 5.5 * 3600000;
  let start = new Date(
    Math.floor((+now + offset) / DAY) * DAY - offset - (days - 1) * DAY,
  );
  let end = now;
  let custom = false;
  if (
    filters.days === "custom" &&
    typeof filters.from === "string" &&
    typeof filters.to === "string"
  ) {
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
    const from = new Date(filters.from + "T00:00:00+05:30");
    const to = new Date(filters.to + "T00:00:00+05:30");
    const length = (+to - +from) / DAY + 1;
    if (
      dateOnly.test(filters.from) &&
      dateOnly.test(filters.to) &&
      length >= 1 &&
      length <= 366 &&
      +to <= +now
    ) {
      start = from;
      end = new Date(Math.min(+now, +to + DAY - 1));
      days = length;
      custom = true;
    }
  }
  const query = new URLSearchParams({
    days: custom ? "custom" : String(days),
    class: classId,
    subject: subjectId,
  });
  if (custom) {
    query.set("from", String(filters.from));
    query.set("to", String(filters.to));
  }
  const period = { gte: start, lte: end };
  const prior = { gte: new Date(+start - days * DAY), lt: start };
  const eligible = getEligibleResultWhereClause({
    exam: scope,
    maximumMarks: { gt: 0 },
    attempt: { status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } },
  });
  return {
    days,
    classId,
    subjectId,
    scope,
    start,
    prior,
    eligible,
    period,
    query,
    custom,
  };
}

export async function institutionReport(filters: Filters) {
  const {
    days,
    classId,
    subjectId,
    scope,
    start,
    prior,
    eligible,
    period,
    query,
    custom,
  } = reportScope(filters);
  const assignments = { exam: scope, isEligible: true, assignedAt: period };
  const [
    classes,
    subjects,
    results,
    previous,
    assigned,
    started,
    submitted,
    attendance,
    practice,
    roster,
    joined,
  ] = await Promise.all([
    prisma.class.findMany({
      select: { id: true, name: true },
      orderBy: { classNumber: "asc" },
    }),
    prisma.subject.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.result.findMany({
      where: { ...eligible, createdAt: period },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        studentId: true,
        student: { select: { name: true } },
        createdAt: true,
        percentage: true,
        passed: true,
        rawMarks: true,
        maximumMarks: true,
        exam: {
          select: {
            title: true,
            subject: { select: { name: true } },
            class: { select: { name: true } },
            chapter: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.result.aggregate({
      where: { ...eligible, createdAt: prior },
      _avg: { percentage: true },
    }),
    prisma.examAssignment.count({ where: assignments }),
    prisma.examAssignment.count({
      where: {
        ...assignments,
        attempts: {
          some: {
            status: { in: ["IN_PROGRESS", "SUBMITTED", "AUTO_SUBMITTED"] },
          },
        },
      },
    }),
    prisma.examAssignment.count({
      where: {
        ...assignments,
        attempts: { some: { status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } } },
      },
    }),
    prisma.attendanceRecord.groupBy({
      by: ["status"],
      where: { session: { ...(classId && { classId }), date: period } },
      _count: true,
    }),
    prisma.practiceAttempt.groupBy({
      by: ["studentId"],
      where: { startedAt: period, practicePaper: scope },
      _count: true,
    }),
    prisma.student.count({
      where: {
        status: "ACTIVE",
        ...(classId && {
          enrollments: { some: { classId, status: "ACTIVE" } },
        }),
      },
    }),
    prisma.student.count({
      where: {
        joinedAt: period,
        ...(classId && {
          enrollments: { some: { classId, status: "ACTIVE" } },
        }),
      },
    }),
  ]);
  const trend = Array.from({ length: Math.min(days, 10) }, (_, index) => ({
    date: new Date(
      +start + Math.ceil((index * days) / Math.min(days, 10)) * DAY,
    ).toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
    }),
    sum: 0,
    count: 0,
  }));
  const bands = [0, 0, 0, 0, 0, 0];
  const chapters = new Map<
    string,
    { name: string; earned: number; possible: number; count: number }
  >();
  const evidence = [];
  for (const r of results) {
    const bucketIndex = Math.floor(
      (Math.floor((+r.createdAt - +start) / DAY) * trend.length) / days,
    );
    const bandIndex = scoreBand(r.percentage);
    const bucket = trend[bucketIndex];
    bucket.sum += r.percentage;
    bucket.count++;
    bands[bandIndex]++;
    if (
      (!filters.bucket || filters.bucket === String(bucketIndex)) &&
      (!filters.band || filters.band === String(bandIndex))
    )
      evidence.push(r);
    const chapter = r.exam.chapter;
    if (chapter) {
      const group = chapters.get(chapter.id) ?? {
        name: [r.exam.class.name, r.exam.subject.name, chapter.name].join(
          " · ",
        ),
        earned: 0,
        possible: 0,
        count: 0,
      };
      group.earned += r.rawMarks;
      group.possible += r.maximumMarks;
      group.count++;
      chapters.set(chapter.id, group);
    }
  }
  const average = results.length
    ? results.reduce((sum, r) => sum + r.percentage, 0) / results.length
    : null;
  return {
    days,
    classId,
    subjectId,
    classes,
    subjects,
    results,
    average,
    evidence,
    query,
    custom,
    previous: previous._avg.percentage,
    trend,
    bands,
    chapters: [...chapters.values()],
    assigned,
    started,
    submitted,
    attendance,
    practice: practice.reduce((n, row) => n + row._count, 0),
    practicingStudents: practice.length,
    roster,
    joined,
  };
}
