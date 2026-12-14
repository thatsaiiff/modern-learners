import prisma from "@/lib/prisma";
import { Prisma, StudentStatus } from "@prisma/client";
import { getEligibleResultWhereClause } from "./result-eligibility.service";
import { getStudentHomeworkMetricsMap } from "./homework.service";
import { getStudentStudyMinutesMap } from "./telemetry.service";
import { ACHIEVEMENT_CATALOG, LEGACY_BADGE_MAP } from "@/lib/achievements/catalog";

export type LeaderboardType = "PASS_RATE" | "TOTAL_MARKS" | "AVERAGE_PERCENTAGE" | "BSC";

export interface LeaderboardFilterQuery {
  type?: LeaderboardType;
  classNumber?: number;
  subjectCode?: string;
  academicSessionId?: string;
  startDate?: string | Date;
  endDate?: string | Date;
  minTests?: number;
}

export interface LeaderboardPrivacySettings {
  enabled: boolean;
  showName: boolean;
  showRollNumber: boolean;
  showMarks: boolean;
  showPassRate: boolean;
  showClass: boolean;
}

export interface PeerTestResultSummary {
  resultId: string;
  examId: string;
  examTitle: string;
  subjectName: string;
  rawMarks: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  publishedAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  studentId: string;
  studentCode: string;
  name: string;
  rollNumber: string;
  className: string;
  classNumber: number;
  eligibleTestsCount: number;
  passRate: number | null;
  totalMarks: number;
  averagePercentage: number | null;
  primaryValue: number;
  isSelf: boolean;
  homeworkAssignedCount?: number;
  homeworkCompletedCount?: number;
  homeworkCompletionRate?: number;
  individualTestResults?: PeerTestResultSummary[];
  canViewIndividualTests?: boolean;
  bscScore?: number;
  studyMinutes?: number;
  attendanceRate?: number | null;
  practiceSessionsDone?: number;
  improvementPercent?: number | null;
  trophiesEarnedCount?: number;
  trophies?: Array<{ id: string; title: string; tier: string; assetPath: string }>;
}

export interface LeaderboardAwards {
  bscTop: LeaderboardEntry | null;
  academicLeader: LeaderboardEntry | null;
  topPerformer: LeaderboardEntry | null;
  topInTotalMarks: LeaderboardEntry | null;
  topImprover: LeaderboardEntry | null;
}

/**
 * Computes weighted Balance Score Card (BSC) composite score (0-100):
 * - 35% Exam average percentage
 * - 20% Homework completion rate
 * - 15% Attendance rate
 * - 15% Practice sessions done (10 sessions = 100%)
 * - 15% Active study time spent in Modern Learners (180 mins / 3h = 100%)
 */
export function computeBscScore(input: {
  examAvgPct: number;
  homeworkCompletionRate: number;
  attendanceRate: number | null;
  practiceSessionsDone: number;
  studyMinutes: number;
}): number {
  const examPart = Math.max(0, Math.min(100, input.examAvgPct)) * 0.35;
  const hwPart = Math.max(0, Math.min(100, input.homeworkCompletionRate)) * 0.2;
  const attPart = Math.max(0, Math.min(100, input.attendanceRate ?? 0)) * 0.15;
  const practiceNorm = Math.min(100, Math.max(0, input.practiceSessionsDone) * 10);
  const practicePart = practiceNorm * 0.15;
  const studyNorm = Math.min(100, Math.max(0, (input.studyMinutes / 180) * 100));
  const studyPart = studyNorm * 0.15;

  return Math.round((examPart + hwPart + attPart + practicePart + studyPart) * 10) / 10;
}

/**
 * Computes percentage-point score improvement between earlier tests and the latest test.
 * Requires at least 2 chronological percentages and returns null when non-positive.
 */
export function computeImprovementPercent(chronologicalPercentages: number[]): number | null {
  if (chronologicalPercentages.length < 2) return null;
  const prior = chronologicalPercentages.slice(0, -1);
  const priorAvg = prior.reduce((sum, pct) => sum + pct, 0) / prior.length;
  const latest = chronologicalPercentages[chronologicalPercentages.length - 1];
  const delta = Math.round((latest - priorAvg) * 10) / 10;
  return delta > 0 ? delta : null;
}

export async function getLeaderboardPrivacySettings(): Promise<LeaderboardPrivacySettings> {
  const [enabledSetting, privacySetting] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: "LEADERBOARD_ENABLED" } }),
    prisma.systemSetting.findUnique({ where: { key: "LEADERBOARD_PRIVACY" } }),
  ]);

  const enabled = enabledSetting ? (enabledSetting.value as boolean) : true;
  const privacy = (privacySetting?.value as Record<string, boolean>) || {
    showName: true,
    showRollNumber: true,
    showMarks: true,
    showPassRate: true,
    showClass: true,
  };

  return {
    enabled,
    showName: privacy.showName ?? true,
    showRollNumber: privacy.showRollNumber ?? true,
    showMarks: privacy.showMarks ?? true,
    showPassRate: privacy.showPassRate ?? true,
    showClass: privacy.showClass ?? true,
  };
}

export async function updateLeaderboardSettings(settings: Partial<LeaderboardPrivacySettings>) {
  const current = await getLeaderboardPrivacySettings();
  const updated = { ...current, ...settings };

  await Promise.all([
    prisma.systemSetting.upsert({
      where: { key: "LEADERBOARD_ENABLED" },
      update: { value: updated.enabled },
      create: { key: "LEADERBOARD_ENABLED", value: updated.enabled, description: "Leaderboard active status" },
    }),
    prisma.systemSetting.upsert({
      where: { key: "LEADERBOARD_PRIVACY" },
      update: {
        value: {
          showName: updated.showName,
          showRollNumber: updated.showRollNumber,
          showMarks: updated.showMarks,
          showPassRate: updated.showPassRate,
          showClass: updated.showClass,
        },
      },
      create: {
        key: "LEADERBOARD_PRIVACY",
        value: {
          showName: updated.showName,
          showRollNumber: updated.showRollNumber,
          showMarks: updated.showMarks,
          showPassRate: updated.showPassRate,
          showClass: updated.showClass,
        },
        description: "Leaderboard display settings",
      },
    }),
  ]);

  return updated;
}

/**
 * Computes deterministic leaderboards with competition ranking (1224) and privacy masking
 */
export async function getLeaderboard(
  filters: LeaderboardFilterQuery,
  actor?: { studentId?: string; isAdmin?: boolean }
) {
  const leaderboardType = filters.type || "AVERAGE_PERCENTAGE";
  const minTests = filters.minTests ?? (leaderboardType === "BSC" ? 0 : 1);

  // Resolve active session if none provided
  let sessionId = filters.academicSessionId;
  if (!sessionId) {
    const active = await prisma.academicSession.findFirst({ where: { isActive: true } });
    sessionId = active?.id;
  }

  const privacySettings = await getLeaderboardPrivacySettings();

  if (!privacySettings.enabled && !actor?.isAdmin) {
    return {
      enabled: false,
      message: "Leaderboards are currently disabled by the administrator.",
      entries: [],
      myPosition: null,
      privacySettings,
    };
  }

  // Find enrolled active students matching filters
  const studentWhere: Prisma.StudentWhereInput = {
    status: StudentStatus.ACTIVE,
  };

  if (filters.classNumber || sessionId) {
    studentWhere.enrollments = {
      some: {
        status: "ACTIVE",
        ...(filters.classNumber ? { class: { classNumber: filters.classNumber } } : {}),
        ...(sessionId ? { academicSessionId: sessionId } : {}),
      },
    };
  }

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (filters.startDate) dateFilter.gte = new Date(filters.startDate);
  if (filters.endDate) dateFilter.lte = new Date(filters.endDate);

  const [students, homeworkMap, actorEnrollment, studyMinutesMap, attendanceGroups, practiceGroups, allEarnedBadges] = await Promise.all([
    prisma.student.findMany({
      where: studentWhere,
      include: {
        enrollments: {
          where: {
            status: "ACTIVE",
            ...(sessionId ? { academicSessionId: sessionId } : {}),
          },
          include: { class: true },
        },
        results: {
          where: getEligibleResultWhereClause({
            ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {}),
            ...(filters.subjectCode ? { exam: { subject: { code: filters.subjectCode.toUpperCase() } } } : {}),
            ...(filters.classNumber ? { exam: { class: { classNumber: filters.classNumber } } } : {}),
          }),
          include: {
            exam: {
              include: {
                subject: { select: { name: true, code: true } },
              },
            },
            attempt: true,
          },
          orderBy: { createdAt: "desc" },
        },
        examAssignments: {
          where: {
            ...(filters.subjectCode ? { exam: { subject: { code: filters.subjectCode.toUpperCase() } } } : {}),
            ...(filters.classNumber ? { exam: { class: { classNumber: filters.classNumber } } } : {}),
          },
        },
      },
    }),
    getStudentHomeworkMetricsMap(),
    actor?.studentId
      ? prisma.studentEnrollment.findFirst({
          where: { studentId: actor.studentId, status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          select: { class: { select: { classNumber: true } } },
        })
      : Promise.resolve(null),
    getStudentStudyMinutesMap(30),
    prisma.attendanceRecord.groupBy({
      by: ["studentId", "status"],
      _count: { _all: true },
    }),
    prisma.practiceAttempt.groupBy({
      by: ["studentId"],
      where: { status: "SUBMITTED" },
      _count: { _all: true },
    }),
    typeof (prisma as unknown as { studentLearnBadge?: { findMany?: (...args: never[]) => Promise<unknown> } }).studentLearnBadge?.findMany === "function"
      ? prisma.studentLearnBadge.findMany({
          orderBy: { earnedAt: "desc" },
          select: { studentId: true, badgeKey: true, title: true },
        }).catch(() => [])
      : Promise.resolve([]),
  ]);

  const catalogById = new Map(ACHIEVEMENT_CATALOG.map((c) => [c.id, c]));
  const trophiesByStudent = new Map<
    string,
    Array<{ id: string; title: string; tier: string; assetPath: string }>
  >();
  for (const row of allEarnedBadges as Array<{ studentId: string; badgeKey: string; title: string }>) {
    const canonicalId = LEGACY_BADGE_MAP[row.badgeKey] ?? row.badgeKey;
    const def = catalogById.get(canonicalId);
    const arr = trophiesByStudent.get(row.studentId) ?? [];
    if (!arr.some((x) => x.id === canonicalId)) {
      arr.push({
        id: canonicalId,
        title: def?.name ?? row.title,
        tier: def?.tier ?? "Bronze",
        assetPath: def?.assetPath ?? "/achievements/v1/first_steps.svg",
      });
    }
    trophiesByStudent.set(row.studentId, arr);
  }

  const attendanceMap = new Map<string, { present: number; total: number }>();
  for (const row of attendanceGroups) {
    const existing = attendanceMap.get(row.studentId) ?? { present: 0, total: 0 };
    existing.total += row._count._all;
    if (row.status === "PRESENT" || row.status === "LATE") {
      existing.present += row._count._all;
    }
    attendanceMap.set(row.studentId, existing);
  }

  const practiceCountMap = new Map<string, number>();
  for (const row of practiceGroups) {
    practiceCountMap.set(row.studentId, row._count._all);
  }

  const actorClassNumber = actorEnrollment?.class?.classNumber ?? null;

  const rawEntries = [];

  for (const stu of students) {
    const officialResults = stu.results;
    const eligibleTestsCount = officialResults.length;

    if (eligibleTestsCount < minTests) {
      continue;
    }

    let totalMarks = 0;
    let totalPercentage = 0;
    let passedCount = 0;
    let latestSubmissionDate = new Date(0);

    for (const r of officialResults) {
      totalMarks += r.rawMarks;
      totalPercentage += r.percentage;
      if (r.passed) passedCount++;
      if (r.createdAt > latestSubmissionDate) {
        latestSubmissionDate = r.createdAt;
      }
    }

    const passRate = eligibleTestsCount > 0 ? parseFloat(((passedCount / eligibleTestsCount) * 100).toFixed(1)) : 0;
    const avgPct = eligibleTestsCount > 0 ? parseFloat((totalPercentage / eligibleTestsCount).toFixed(1)) : 0;

    const activeEnr = stu.enrollments[0];
    const hwStats = homeworkMap.get(stu.id) ?? {
      assignedCount: 0,
      completedCount: 0,
      completionRate: 0,
    };
    const attStats = attendanceMap.get(stu.id);
    const attendanceRate =
      attStats && attStats.total > 0
        ? parseFloat(((attStats.present / attStats.total) * 100).toFixed(1))
        : null;
    const practiceSessionsDone = practiceCountMap.get(stu.id) ?? 0;
    const studyMinutes = studyMinutesMap.get(stu.id) ?? 0;
    const bscScore = computeBscScore({
      examAvgPct: avgPct,
      homeworkCompletionRate: hwStats.completionRate,
      attendanceRate,
      practiceSessionsDone,
      studyMinutes,
    });
    // officialResults is ordered createdAt DESC; reverse for chronological delta
    const chronologicalPcts = [...officialResults].reverse().map((r) => r.percentage);
    const improvementPercent = computeImprovementPercent(chronologicalPcts);

    let primaryValue = 0;
    if (leaderboardType === "BSC") {
      primaryValue = bscScore;
    } else if (leaderboardType === "PASS_RATE") {
      primaryValue = passRate;
    } else if (leaderboardType === "TOTAL_MARKS") {
      primaryValue = parseFloat(totalMarks.toFixed(1));
    } else {
      primaryValue = avgPct;
    }
    const testSummaries: PeerTestResultSummary[] = officialResults.map((r) => ({
      resultId: r.id,
      examId: r.examId,
      examTitle: r.exam.title,
      subjectName:
        (r.exam as { subject?: { name?: string } }).subject?.name || "Assessment",
      rawMarks: r.rawMarks,
      totalMarks: r.exam.totalMarks,
      percentage: r.percentage,
      passed: r.passed,
      publishedAt: r.createdAt.toISOString(),
    }));

    rawEntries.push({
      studentId: stu.id,
      studentCode: stu.studentCode,
      name: stu.name,
      rollNumber: activeEnr?.rollNumber || "N/A",
      className: activeEnr?.class?.name || "Class 8",
      classNumber: activeEnr?.class?.classNumber || 8,
      eligibleTestsCount,
      passRate,
      totalMarks: parseFloat(totalMarks.toFixed(1)),
      averagePercentage: avgPct,
      primaryValue,
      latestSubmissionDate,
      isSelf: actor?.studentId === stu.id,
      homeworkAssignedCount: hwStats.assignedCount,
      homeworkCompletedCount: hwStats.completedCount,
      homeworkCompletionRate: hwStats.completionRate,
      individualTestResults: testSummaries,
      bscScore,
      studyMinutes,
      attendanceRate,
      practiceSessionsDone,
      improvementPercent,
      trophiesEarnedCount: (trophiesByStudent.get(stu.id) ?? []).length,
      trophies: trophiesByStudent.get(stu.id) ?? [],
    });
  }

  // Deterministic Sorting: Primary Value desc -> Eligible Tests desc -> Latest Date desc -> Student Code asc
  rawEntries.sort((a, b) => {
    if (b.primaryValue !== a.primaryValue) {
      return b.primaryValue - a.primaryValue;
    }
    if (b.eligibleTestsCount !== a.eligibleTestsCount) {
      return b.eligibleTestsCount - a.eligibleTestsCount;
    }
    if (b.latestSubmissionDate.getTime() !== a.latestSubmissionDate.getTime()) {
      return b.latestSubmissionDate.getTime() - a.latestSubmissionDate.getTime();
    }
    return a.studentCode.localeCompare(b.studentCode);
  });

  // Calculate Competition Ranks (1224)
  const rankedEntries: LeaderboardEntry[] = [];
  for (let i = 0; i < rawEntries.length; i++) {
    const entry = rawEntries[i];
    let rank = i + 1;

    if (i > 0 && entry.primaryValue === rawEntries[i - 1].primaryValue) {
      rank = rankedEntries[i - 1].rank;
    }

    rankedEntries.push({
      rank,
      studentId: entry.studentId,
      studentCode: entry.studentCode,
      name: entry.name,
      rollNumber: entry.rollNumber,
      className: entry.className,
      classNumber: entry.classNumber,
      eligibleTestsCount: entry.eligibleTestsCount,
      passRate: entry.passRate,
      totalMarks: entry.totalMarks,
      averagePercentage: entry.averagePercentage,
      primaryValue: entry.primaryValue,
      isSelf: entry.isSelf,
      homeworkAssignedCount: entry.homeworkAssignedCount,
      homeworkCompletedCount: entry.homeworkCompletedCount,
      homeworkCompletionRate: entry.homeworkCompletionRate,
      individualTestResults: entry.individualTestResults,
      bscScore: entry.bscScore,
      studyMinutes: entry.studyMinutes,
      attendanceRate: entry.attendanceRate,
      practiceSessionsDone: entry.practiceSessionsDone,
      improvementPercent: entry.improvementPercent,
      trophiesEarnedCount: entry.trophiesEarnedCount,
      trophies: entry.trophies,
    });
  }

  // Apply Privacy Masking + Same-Class Test Results Visibility for Students
  const isPrivileged = !!actor?.isAdmin;
  const maskedEntries = rankedEntries.map((entry) => {
    const sameClassPeer =
      actorClassNumber !== null && entry.classNumber === actorClassNumber;
    const canViewIndividualTests = isPrivileged || entry.isSelf || sameClassPeer;

    if (isPrivileged || entry.isSelf) {
      return {
        ...entry,
        canViewIndividualTests: true,
      };
    }

    return {
      ...entry,
      name: privacySettings.showName ? entry.name : `Student #${entry.rank}`,
      rollNumber: privacySettings.showRollNumber ? entry.rollNumber : "••-••••-•••",
      className: privacySettings.showClass ? entry.className : "Class ••",
      totalMarks: privacySettings.showMarks ? entry.totalMarks : 0,
      passRate: privacySettings.showPassRate ? entry.passRate : null,
      averagePercentage: entry.averagePercentage,
      canViewIndividualTests,
      individualTestResults: canViewIndividualTests ? entry.individualTestResults : undefined,
    };
  });

  // Always expose the Overall School Leader across ALL classes cleanly
  let overallLeader: LeaderboardEntry | null = null;
  if (!filters.classNumber) {
    overallLeader = maskedEntries[0] ?? null;
  } else {
    const allStudentsWithResults = await prisma.student.findMany({
      where: { status: StudentStatus.ACTIVE },
      select: {
        id: true,
        studentCode: true,
        name: true,
        enrollments: {
          where: { status: "ACTIVE" },
          take: 1,
          orderBy: { createdAt: "desc" },
          select: {
            rollNumber: true,
            class: { select: { name: true, classNumber: true } },
          },
        },
        results: {
          where: getEligibleResultWhereClause({
            ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {}),
            ...(filters.subjectCode
              ? { exam: { subject: { code: filters.subjectCode.toUpperCase() } } }
              : {}),
          }),
          select: { rawMarks: true, percentage: true, passed: true, createdAt: true },
        },
      },
    });

    const overallCandidates = allStudentsWithResults
      .filter((s) => s.results.length >= minTests)
      .map((s) => {
        const count = s.results.length;
        const marks = s.results.reduce((acc, r) => acc + r.rawMarks, 0);
        const avgPct = parseFloat(
          (s.results.reduce((acc, r) => acc + r.percentage, 0) / count).toFixed(1)
        );
        const passRate = parseFloat(
          ((s.results.filter((r) => r.passed).length / count) * 100).toFixed(1)
        );
        const hw = homeworkMap.get(s.id) ?? {
          assignedCount: 0,
          completedCount: 0,
          completionRate: 0,
        };
        const attStats = attendanceMap.get(s.id);
        const attendanceRate =
          attStats && attStats.total > 0
            ? parseFloat(((attStats.present / attStats.total) * 100).toFixed(1))
            : null;
        const practiceSessionsDone = practiceCountMap.get(s.id) ?? 0;
        const studyMinutes = studyMinutesMap.get(s.id) ?? 0;
        const bscScore = computeBscScore({
          examAvgPct: avgPct,
          homeworkCompletionRate: hw.completionRate,
          attendanceRate,
          practiceSessionsDone,
          studyMinutes,
        });
        const chronologicalPcts = [...s.results]
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((r) => r.percentage);
        const improvementPercent = computeImprovementPercent(chronologicalPcts);
        const primaryValue =
          leaderboardType === "BSC"
            ? bscScore
            : leaderboardType === "PASS_RATE"
            ? passRate
            : leaderboardType === "TOTAL_MARKS"
            ? parseFloat(marks.toFixed(1))
            : avgPct;
        const enr = s.enrollments[0];
        return {
          rank: 1,
          studentId: s.id,
          studentCode: s.studentCode,
          name: privacySettings.showName || isPrivileged ? s.name : "Student #1",
          rollNumber:
            privacySettings.showRollNumber || isPrivileged
              ? enr?.rollNumber || "N/A"
              : "••-••••-•••",
          className:
            privacySettings.showClass || isPrivileged
              ? enr?.class?.name || "Class 8"
              : "Class ••",
          classNumber: enr?.class?.classNumber ?? 8,
          eligibleTestsCount: count,
          passRate: privacySettings.showPassRate || isPrivileged ? passRate : null,
          totalMarks:
            privacySettings.showMarks || isPrivileged
              ? parseFloat(marks.toFixed(1))
              : 0,
          averagePercentage: avgPct,
          primaryValue,
          isSelf: actor?.studentId === s.id,
          homeworkAssignedCount: hw.assignedCount,
          homeworkCompletedCount: hw.completedCount,
          homeworkCompletionRate: hw.completionRate,
          bscScore,
          studyMinutes,
          attendanceRate,
          practiceSessionsDone,
          improvementPercent,
        } satisfies LeaderboardEntry;
      })
      .sort((a, b) =>
        b.primaryValue !== a.primaryValue
          ? b.primaryValue - a.primaryValue
          : b.eligibleTestsCount - a.eligibleTestsCount
      );

    overallLeader = overallCandidates[0] ?? null;
  }

  const myPosition = maskedEntries.find((e) => e.isSelf) || null;

  // Compute special school-wide / filtered awards
  const withTests = maskedEntries.filter((e) => e.eligibleTestsCount >= 1);
  const bscSorted = [...maskedEntries].sort((a, b) => (b.bscScore ?? 0) - (a.bscScore ?? 0));
  const bscTop = bscSorted[0] ?? null;
  const academicLeader =
    [...withTests].sort(
      (a, b) =>
        (b.averagePercentage ?? 0) - (a.averagePercentage ?? 0) ||
        b.eligibleTestsCount - a.eligibleTestsCount,
    )[0] ?? null;
  const topPerformer =
    [...withTests].sort(
      (a, b) =>
        (b.passRate ?? 0) - (a.passRate ?? 0) ||
        (b.averagePercentage ?? 0) - (a.averagePercentage ?? 0) ||
        b.eligibleTestsCount - a.eligibleTestsCount,
    )[0] ?? null;
  const topInTotalMarks =
    [...withTests].sort(
      (a, b) =>
        b.totalMarks - a.totalMarks ||
        (b.averagePercentage ?? 0) - (a.averagePercentage ?? 0),
    )[0] ?? null;
  const topImprover =
    [...maskedEntries]
      .filter((e) => (e.improvementPercent ?? 0) > 0 && e.eligibleTestsCount >= 2)
      .sort((a, b) => (b.improvementPercent ?? 0) - (a.improvementPercent ?? 0))[0] ?? null;

  // Auto-grant Balance Titan badge if actor is in Top 3 of BSC
  if (actor?.studentId && leaderboardType === "BSC" && !filters.classNumber) {
    const isTop3Bsc = bscSorted.slice(0, 3).some((e) => e.studentId === actor.studentId);
    if (isTop3Bsc) {
      prisma.studentLearnBadge
        .upsert({
          where: {
            studentId_badgeKey: {
              studentId: actor.studentId,
              badgeKey: "BSC_ELITE_CONTENDER",
            },
          },
          update: {},
          create: {
            studentId: actor.studentId,
            badgeKey: "BSC_ELITE_CONTENDER",
            title: "Balance Titan",
            description: "Achieved Top 3 standing on the overall Balance Score Card (BSC).",
          },
        })
        .catch(() => {});
    }
  }

  const awards: LeaderboardAwards = {
    bscTop,
    academicLeader,
    topPerformer,
    topInTotalMarks,
    topImprover,
  };

  return {
    enabled: true,
    type: leaderboardType,
    totalParticipants: maskedEntries.length,
    entries: maskedEntries,
    myPosition,
    overallLeader,
    awards,
    actorClassNumber,
    privacySettings,
  };
}
