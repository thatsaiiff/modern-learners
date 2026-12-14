import prisma from "@/lib/prisma";

export interface LandingAchievementItem {
  id: string;
  displayName: string;
  className: string;
  subjectName: string;
  examTitle: string;
  marksSummary: string;
  percentage: number;
  performanceLabel: string;
}

export interface LandingCohortRow {
  className: string;
  classNumber: number;
  enrolledCount: number;
  topicsCompleted: number;
  averageMarksPct: number | null;
  topMarksPct: number | null;
}

export interface LandingAnalyticsSummary {
  loadedFromDb: boolean;
  enrolledStudents: number;
  officialSubmissions: number;
  practiceSubmissions: number;
  syllabusTopicsCompleted: number;
  syllabusTopicsTotal: number;
  averageOfficialPct: number | null;
  highestOfficialPct: number | null;
  evaluatedCount: number;
  cohorts: LandingCohortRow[];
  achievements: LandingAchievementItem[];
}

function firstDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || "Student";
  // Keep concise cohort display name while protecting full privacy (e.g. "Md S." / first 2 short tokens if "Md ...")
  if (parts[0].toLowerCase() === "md" && parts[1]) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

export async function getLandingAnalyticsSummary(): Promise<LandingAnalyticsSummary> {
  try {
    const [
      enrolledStudents,
      officialSubmissions,
      practiceSubmissions,
      syllabusTopicsCompleted,
      syllabusTopicsTotal,
      officialAggregate,
      topOfficialResults,
      enrollments,
      completedByStudent,
      allOfficialResultsByClass,
    ] = await Promise.all([
      prisma.student.count({ where: { status: "ACTIVE" } }),
      prisma.examAttempt.count({
        where: { status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } },
      }),
      prisma.practiceAttempt.count({
        where: { status: "SUBMITTED" },
      }),
      prisma.syllabusTopic.count({ where: { status: "COMPLETED" } }),
      prisma.syllabusTopic.count(),
      prisma.result.aggregate({
        where: { isOfficial: true, status: "ACTIVE" },
        _avg: { percentage: true },
        _max: { percentage: true },
        _count: { _all: true },
      }),
      prisma.result.findMany({
        where: { isOfficial: true, status: "ACTIVE" },
        orderBy: [{ percentage: "desc" }, { createdAt: "desc" }],
        take: 4,
        select: {
          id: true,
          rawMarks: true,
          maximumMarks: true,
          percentage: true,
          performanceLabel: true,
          student: {
            select: {
              name: true,
              enrollments: {
                where: { status: "ACTIVE" },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { class: { select: { name: true } } },
              },
            },
          },
          exam: {
            select: {
              title: true,
              subject: { select: { name: true } },
              class: { select: { name: true } },
            },
          },
        },
      }),
      prisma.studentEnrollment.findMany({
        where: { status: "ACTIVE", student: { status: "ACTIVE" } },
        select: {
          studentId: true,
          class: { select: { classNumber: true, name: true } },
        },
      }),
      prisma.syllabusTopic.groupBy({
        by: ["studentId"],
        where: { status: "COMPLETED" },
        _count: { _all: true },
      }),
      prisma.result.findMany({
        where: { isOfficial: true, status: "ACTIVE" },
        select: {
          percentage: true,
          exam: { select: { class: { select: { classNumber: true } } } },
        },
      }),
    ]);

    const completedMap = new Map<string, number>();
    for (const row of completedByStudent) {
      completedMap.set(row.studentId, row._count._all);
    }

    const classStats = new Map<
      number,
      { className: string; studentIds: Set<string>; pcts: number[] }
    >();
    for (const en of enrollments) {
      const num = en.class.classNumber;
      if (!classStats.has(num)) {
        classStats.set(num, {
          className: en.class.name,
          studentIds: new Set<string>(),
          pcts: [],
        });
      }
      classStats.get(num)!.studentIds.add(en.studentId);
    }

    for (const r of allOfficialResultsByClass) {
      const num = r.exam.class.classNumber;
      const bucket = classStats.get(num);
      if (bucket) {
        bucket.pcts.push(r.percentage);
      }
    }

    const cohorts: LandingCohortRow[] = [...classStats.entries()]
      .sort(([a], [b]) => a - b)
      .map(([classNumber, info]) => {
        let topicsCompleted = 0;
        for (const sid of info.studentIds) {
          topicsCompleted += completedMap.get(sid) ?? 0;
        }
        const averageMarksPct =
          info.pcts.length > 0
            ? Number((info.pcts.reduce((s, v) => s + v, 0) / info.pcts.length).toFixed(1))
            : null;
        const topMarksPct =
          info.pcts.length > 0
            ? Number(Math.max(...info.pcts).toFixed(1))
            : null;
        return {
          classNumber,
          className: info.className,
          enrolledCount: info.studentIds.size,
          topicsCompleted,
          averageMarksPct,
          topMarksPct,
        };
      });

    const achievements: LandingAchievementItem[] = topOfficialResults.map((r) => ({
      id: r.id,
      displayName: firstDisplayName(r.student.name),
      className:
        r.student.enrollments[0]?.class.name ?? r.exam.class.name ?? "Student",
      subjectName: r.exam.subject.name,
      examTitle: r.exam.title,
      marksSummary: `${r.rawMarks}/${r.maximumMarks}`,
      percentage: Number(r.percentage.toFixed(1)),
      performanceLabel: r.performanceLabel,
    }));

    return {
      loadedFromDb: true,
      enrolledStudents,
      officialSubmissions,
      practiceSubmissions,
      syllabusTopicsCompleted,
      syllabusTopicsTotal,
      averageOfficialPct:
        officialAggregate._avg.percentage !== null
          ? Number(officialAggregate._avg.percentage.toFixed(1))
          : null,
      highestOfficialPct:
        officialAggregate._max.percentage !== null
          ? Number(officialAggregate._max.percentage.toFixed(1))
          : null,
      evaluatedCount: officialAggregate._count._all,
      cohorts,
      achievements,
    };
  } catch {
    return {
      loadedFromDb: false,
      enrolledStudents: 0,
      officialSubmissions: 0,
      practiceSubmissions: 0,
      syllabusTopicsCompleted: 0,
      syllabusTopicsTotal: 0,
      averageOfficialPct: null,
      highestOfficialPct: null,
      evaluatedCount: 0,
      cohorts: [],
      achievements: [],
    };
  }
}
