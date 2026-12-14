import prisma from "@/lib/prisma";
import { Prisma, StudentStatus } from "@prisma/client";
import { ANALYTICS_THRESHOLDS, TrendDirection, AttentionSeverity } from "@/lib/analytics/constants";
import { determineGrade } from "./grading.service";
import { getEligibleResultWhereClause } from "./result-eligibility.service";

interface SnapshotData {
  customId?: string;
  type?: string;
  topic?: string;
  difficulty?: string;
}

export interface NeedsAttentionTrigger {
  code: string;
  title: string;
  detail: string;
  severity: AttentionSeverity;
}

export interface StudentAttentionProfile {
  studentId: string;
  name: string;
  studentCode: string;
  rollNumber: string;
  className: string;
  classNumber: number;
  averagePercentage: number;
  passRate: number;
  testsCount: number;
  triggers: NeedsAttentionTrigger[];
}

/**
 * Calculates trend direction from chronological percentage values
 */
export function calculateTrendDirection(percentages: number[]): TrendDirection {
  if (!percentages || percentages.length < ANALYTICS_THRESHOLDS.MINIMUM_EXAMS_FOR_TREND) {
    return "INSUFFICIENT_DATA";
  }

  // Look at last 3-5 exams
  const recent = percentages.slice(-4);
  let isStrictlyDeclining = true;
  let isStrictlyImproving = true;

  for (let i = 1; i < recent.length; i++) {
    if (recent[i] >= recent[i - 1]) isStrictlyDeclining = false;
    if (recent[i] <= recent[i - 1]) isStrictlyImproving = false;
  }

  if (isStrictlyImproving && recent[recent.length - 1] - recent[0] >= 5) {
    return "IMPROVING";
  }

  if (isStrictlyDeclining && recent[0] - recent[recent.length - 1] >= 5) {
    return "DECLINING";
  }

  const firstHalf = recent.slice(0, Math.floor(recent.length / 2));
  const secondHalf = recent.slice(Math.floor(recent.length / 2));
  const avg1 = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
  const avg2 = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;

  if (avg2 - avg1 >= 5) return "IMPROVING";
  if (avg1 - avg2 >= 5) return "DECLINING";

  return "STABLE";
}

/**
 * Admin Overview Analytics
 */
export async function getAdminAnalyticsOverview(sessionId?: string) {
  // Resolve active session
  let targetSessionId = sessionId;
  if (!targetSessionId) {
    const active = await prisma.academicSession.findFirst({ where: { isActive: true } });
    targetSessionId = active?.id;
  }

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    totalStudents,
    activeStudents,
    totalExams,
    upcomingExamsCount,
    testsThisMonthCount,
    officialResults,
    classes,
    subjects,
  ] = await Promise.all([
    prisma.student.count(),
    prisma.student.count({ where: { status: StudentStatus.ACTIVE } }),
    prisma.exam.count(),
    prisma.exam.count({
      where: {
        startAt: { gt: now },
        status: { in: ["ACTIVE", "PUBLISHED"] },
      },
    }),
    prisma.result.count({
      where: getEligibleResultWhereClause({
        createdAt: { gte: startOfMonth },
      }),
    }),
    prisma.result.findMany({
      where: getEligibleResultWhereClause(
        targetSessionId
          ? {
              student: {
                enrollments: {
                  some: { academicSessionId: targetSessionId, status: "ACTIVE" },
                },
              },
            }
          : undefined
      ),
      include: {
        exam: { include: { class: true, subject: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.class.findMany({
      where: { isActive: true },
      orderBy: { classNumber: "asc" },
      include: {
        enrollments: {
          where: {
            status: "ACTIVE",
            ...(targetSessionId ? { academicSessionId: targetSessionId } : {}),
          },
        },
      },
    }),
    prisma.subject.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);

  // Aggregate mean percentage and pass rate
  let totalPctSum = 0;
  let passedCount = 0;
  let outstandingStudentsCount = 0;

  for (const r of officialResults) {
    totalPctSum += r.percentage;
    if (r.passed) passedCount++;
    if (r.percentage >= ANALYTICS_THRESHOLDS.OUTSTANDING_PERCENTAGE_THRESHOLD) {
      outstandingStudentsCount++;
    }
  }

  const totalResultsCount = officialResults.length;
  const averagePercentage =
    totalResultsCount > 0 ? parseFloat((totalPctSum / totalResultsCount).toFixed(1)) : 0;
  const overallPassRate =
    totalResultsCount > 0 ? parseFloat(((passedCount / totalResultsCount) * 100).toFixed(1)) : 0;

  // Class Breakdown
  const classBreakdown = classes.map((cls) => {
    const classResults = officialResults.filter((r) => r.exam.class.classNumber === cls.classNumber);
    const clsCount = classResults.length;
    const clsPctSum = classResults.reduce((sum, r) => sum + r.percentage, 0);
    const clsPassed = classResults.filter((r) => r.passed).length;

    return {
      classNumber: cls.classNumber,
      className: cls.name,
      studentsCount: cls.enrollments.length,
      testsCount: clsCount,
      averagePercentage: clsCount > 0 ? parseFloat((clsPctSum / clsCount).toFixed(1)) : null,
      passRate: clsCount > 0 ? parseFloat(((clsPassed / clsCount) * 100).toFixed(1)) : null,
    };
  });

  // Subject Breakdown
  const subjectBreakdown = subjects.map((sub) => {
    const subResults = officialResults.filter((r) => r.exam.subject.code === sub.code);
    const subCount = subResults.length;
    const subPctSum = subResults.reduce((sum, r) => sum + r.percentage, 0);
    const subPassed = subResults.filter((r) => r.passed).length;

    return {
      code: sub.code,
      name: sub.name,
      testsCount: subCount,
      averagePercentage: subCount > 0 ? parseFloat((subPctSum / subCount).toFixed(1)) : null,
      passRate: subCount > 0 ? parseFloat(((subPassed / subCount) * 100).toFixed(1)) : null,
    };
  });

  // Needs Attention List Count
  const attentionStudents = await getNeedsAttentionStudents({ sessionId: targetSessionId });

  return {
    kpis: {
      totalStudents,
      activeStudents,
      examsConducted: totalExams,
      upcomingExams: upcomingExamsCount,
      testsThisMonth: testsThisMonthCount,
      averagePercentage,
      overallPassRate,
      outstandingStudentsCount,
      needsAttentionCount: attentionStudents.length,
    },
    classBreakdown,
    subjectBreakdown,
    recentOfficialResultsCount: totalResultsCount,
  };
}

/**
 * Student Personal Analytics
 */
export async function getStudentAnalytics(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        include: { class: true, academicSession: true },
      },
      results: {
        where: getEligibleResultWhereClause(),
        include: {
          exam: {
            include: { subject: true, class: true, chapter: true },
          },
          attempt: {
            include: {
              attemptQuestions: true,
              attemptAnswers: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  const results = student.results;
  const testsCount = results.length;

  if (testsCount === 0) {
    const activeEnr = student.enrollments[0];
    return {
      studentInfo: {
        id: student.id,
        name: student.name,
        studentCode: student.studentCode,
        rollNumber: activeEnr?.rollNumber || "N/A",
        className: activeEnr?.class?.name || "N/A",
        classNumber: activeEnr?.class?.classNumber || 8,
      },
      summary: {
        overallAverage: null,
        passRate: null,
        testsAttempted: 0,
        testsPassed: 0,
        testsFailed: 0,
        highestScore: null,
        lowestScore: null,
        currentGrade: "N/A",
        trendDirection: "INSUFFICIENT_DATA" as TrendDirection,
      },
      performanceTrend: [],
      subjectPerformance: [],
      topicPerformance: [],
      difficultyPerformance: [],
      weakTopics: [],
      needsAttentionAlerts: [],
    };
  }

  // Summary Metrics
  let totalPctSum = 0;
  let passedCount = 0;
  let highest = -1;
  let lowest = 999;
  const percentages = results.map((r) => r.percentage);

  for (const r of results) {
    totalPctSum += r.percentage;
    if (r.passed) passedCount++;
    if (r.percentage > highest) highest = r.percentage;
    if (r.percentage < lowest) lowest = r.percentage;
  }

  const overallAverage = parseFloat((totalPctSum / testsCount).toFixed(1));
  const passRate = parseFloat(((passedCount / testsCount) * 100).toFixed(1));
  const trendDirection = calculateTrendDirection(percentages);
  const { grade: currentGrade } = determineGrade(overallAverage, []);

  // Performance Trend Data Points
  const performanceTrend = results.map((r) => ({
    resultId: r.id,
    date: r.createdAt.toISOString(),
    examTitle: r.exam.title,
    subjectName: r.exam.subject.name,
    percentage: r.percentage,
    rawMarks: r.rawMarks,
    maximumMarks: r.maximumMarks,
    grade: r.grade,
    passed: r.passed,
  }));

  // Subject Performance Breakdown
  const subjectMap: Record<
    string,
    { name: string; code: string; scores: number[]; passed: number }
  > = {};

  for (const r of results) {
    const sCode = r.exam.subject.code;
    if (!subjectMap[sCode]) {
      subjectMap[sCode] = {
        name: r.exam.subject.name,
        code: sCode,
        scores: [],
        passed: 0,
      };
    }
    subjectMap[sCode].scores.push(r.percentage);
    if (r.passed) subjectMap[sCode].passed++;
  }

  const subjectPerformance = Object.values(subjectMap).map((sub) => {
    const count = sub.scores.length;
    const avg = parseFloat((sub.scores.reduce((a, b) => a + b, 0) / count).toFixed(1));
    const sPassRate = parseFloat(((sub.passed / count) * 100).toFixed(1));
    return {
      code: sub.code,
      name: sub.name,
      testCount: count,
      average: avg,
      passRate: sPassRate,
      highest: Math.max(...sub.scores),
      lowest: Math.min(...sub.scores),
    };
  });

  // Topic & Difficulty Aggregations from Snapshots
  const topicMap: Record<
    string,
    { topic: string; subjectName: string; total: number; correct: number }
  > = {};
  const diffMap: Record<string, { total: number; correct: number }> = {
    EASY: { total: 0, correct: 0 },
    MEDIUM: { total: 0, correct: 0 },
    HARD: { total: 0, correct: 0 },
  };

  for (const r of results) {
    const answerMap = new Map(r.attempt.attemptAnswers.map((a) => [a.questionId, a]));

    for (const aq of r.attempt.attemptQuestions) {
      const snap = aq.questionSnapshot as unknown as SnapshotData;
      const qKey = aq.questionId || snap?.customId || aq.id;
      const ans = answerMap.get(qKey) || answerMap.get(aq.id);
      const isCorrect = !!ans?.isCorrect;

      // Topic stats
      if (snap?.topic && typeof snap.topic === "string" && snap.topic.trim()) {
        const t = snap.topic.trim();
        if (!topicMap[t]) {
          topicMap[t] = { topic: t, subjectName: r.exam.subject.name, total: 0, correct: 0 };
        }
        topicMap[t].total++;
        if (isCorrect) topicMap[t].correct++;
      }

      // Difficulty stats
      const diff = (snap?.difficulty?.toUpperCase() || "MEDIUM") as "EASY" | "MEDIUM" | "HARD";
      if (diffMap[diff]) {
        diffMap[diff].total++;
        if (isCorrect) diffMap[diff].correct++;
      }
    }
  }

  const topicPerformance = Object.values(topicMap).map((t) => {
    const acc = parseFloat(((t.correct / Math.max(1, t.total)) * 100).toFixed(1));
    return {
      topic: t.topic,
      subjectName: t.subjectName,
      totalQuestions: t.total,
      correct: t.correct,
      incorrect: t.total - t.correct,
      accuracy: acc,
      status:
        acc >= ANALYTICS_THRESHOLDS.WEAK_TOPIC_ACCURACY_THRESHOLD ? "STRONG" : "NEEDS_IMPROVEMENT",
    };
  });

  const weakTopics = topicPerformance.filter(
    (t) => t.accuracy < ANALYTICS_THRESHOLDS.WEAK_TOPIC_ACCURACY_THRESHOLD
  );

  const difficultyPerformance = Object.entries(diffMap).map(([diff, stats]) => ({
    difficulty: diff,
    totalQuestions: stats.total,
    correct: stats.correct,
    accuracy: stats.total > 0 ? parseFloat(((stats.correct / stats.total) * 100).toFixed(1)) : null,
  }));

  // Needs-Attention Alerts specifically for this student
  const needsAttentionAlerts: NeedsAttentionTrigger[] = [];

  // Check Rule 1: Repeated Failures
  const lastExams = results.slice(-ANALYTICS_THRESHOLDS.REPEATED_FAILURES_THRESHOLD);
  if (
    lastExams.length >= ANALYTICS_THRESHOLDS.REPEATED_FAILURES_THRESHOLD &&
    lastExams.every((r) => !r.passed)
  ) {
    needsAttentionAlerts.push({
      code: "REPEATED_FAILURES",
      title: "Repeated Test Failures",
      detail: `Failed the last ${lastExams.length} consecutive examinations (${lastExams.map((e) => e.exam.title).join(", ")}).`,
      severity: "HIGH",
    });
  }

  // Check Rule 2: Declining Trend
  if (trendDirection === "DECLINING") {
    needsAttentionAlerts.push({
      code: "DECLINING_TREND",
      title: "Declining Performance Trend",
      detail: `Scores have shown a sustained downward trend across the last ${Math.min(4, testsCount)} exams.`,
      severity: "MEDIUM",
    });
  }

  // Check Rule 3: Low Subject Averages
  for (const sub of subjectPerformance) {
    if (sub.average < ANALYTICS_THRESHOLDS.LOW_SUBJECT_AVERAGE_THRESHOLD) {
      needsAttentionAlerts.push({
        code: "LOW_SUBJECT_AVERAGE",
        title: `Low ${sub.name} Average`,
        detail: `${sub.name} average is ${sub.average}% across ${sub.testCount} tests (below ${ANALYTICS_THRESHOLDS.LOW_SUBJECT_AVERAGE_THRESHOLD}% threshold).`,
        severity: "HIGH",
      });
    }
  }

  // Check Rule 4: Critical Weak Topics
  for (const wt of weakTopics) {
    if (wt.totalQuestions >= 3 && wt.accuracy < ANALYTICS_THRESHOLDS.CRITICAL_WEAK_TOPIC_THRESHOLD) {
      needsAttentionAlerts.push({
        code: "CRITICAL_WEAK_TOPIC",
        title: `Low Topic Accuracy: ${wt.topic}`,
        detail: `Accuracy in topic '${wt.topic}' (${wt.subjectName}) is ${wt.accuracy}% across ${wt.totalQuestions} questions.`,
        severity: "MEDIUM",
      });
    }
  }

  const activeEnr = student.enrollments[0];

  return {
    studentInfo: {
      id: student.id,
      name: student.name,
      studentCode: student.studentCode,
      rollNumber: activeEnr?.rollNumber || "N/A",
      className: activeEnr?.class?.name || "N/A",
      classNumber: activeEnr?.class?.classNumber || 8,
    },
    summary: {
      overallAverage,
      passRate,
      testsAttempted: testsCount,
      testsPassed: passedCount,
      testsFailed: testsCount - passedCount,
      highestScore: highest,
      lowestScore: lowest,
      currentGrade,
      trendDirection,
    },
    performanceTrend,
    subjectPerformance,
    topicPerformance,
    difficultyPerformance,
    weakTopics,
    needsAttentionAlerts,
  };
}

/**
 * Transparent Rule-Based Needs-Attention Engine for Admin
 */
export async function getNeedsAttentionStudents(filters?: {
  classNumber?: number;
  sessionId?: string;
}): Promise<StudentAttentionProfile[]> {
  const whereStudent: Prisma.StudentWhereInput = {
    status: StudentStatus.ACTIVE,
  };

  if (filters?.classNumber || filters?.sessionId) {
    whereStudent.enrollments = {
      some: {
        status: "ACTIVE",
        ...(filters.classNumber ? { class: { classNumber: filters.classNumber } } : {}),
        ...(filters.sessionId ? { academicSessionId: filters.sessionId } : {}),
      },
    };
  }

  const activeStudents = await prisma.student.findMany({
    where: whereStudent,
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        include: { class: true, academicSession: true },
      },
      results: {
        where: getEligibleResultWhereClause(),
        include: {
          exam: { include: { subject: true, class: true } },
          attempt: {
            include: {
              attemptQuestions: true,
              attemptAnswers: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      examAssignments: {
        where: { status: "EXPIRED" },
      },
    },
  });

  const flaggedStudents: StudentAttentionProfile[] = [];

  for (const stu of activeStudents) {
    const results = stu.results;
    const testsCount = results.length;
    const triggers: NeedsAttentionTrigger[] = [];

    const activeEnr = stu.enrollments[0];
    const className = activeEnr?.class?.name || "Class 8";
    const classNumber = activeEnr?.class?.classNumber || 8;
    const rollNumber = activeEnr?.rollNumber || "N/A";

    // 1. Check Missed Assignments
    if (stu.examAssignments.length >= ANALYTICS_THRESHOLDS.MISSED_ASSIGNMENTS_THRESHOLD) {
      triggers.push({
        code: "MISSED_EXAMS",
        title: "Multiple Missed Exams",
        detail: `Missed ${stu.examAssignments.length} assigned examinations without starting.`,
        severity: "MEDIUM",
      });
    }

    if (testsCount > 0) {
      const percentages = results.map((r) => r.percentage);
      const avg = parseFloat(
        (percentages.reduce((a, b) => a + b, 0) / testsCount).toFixed(1)
      );
      const passedCount = results.filter((r) => r.passed).length;
      const passRate = parseFloat(((passedCount / testsCount) * 100).toFixed(1));
      const trend = calculateTrendDirection(percentages);

      // 2. Check Repeated Failures (last 2 exams)
      const lastExams = results.slice(-ANALYTICS_THRESHOLDS.REPEATED_FAILURES_THRESHOLD);
      if (
        lastExams.length >= ANALYTICS_THRESHOLDS.REPEATED_FAILURES_THRESHOLD &&
        lastExams.every((r) => !r.passed)
      ) {
        triggers.push({
          code: "REPEATED_FAILURES",
          title: "Repeated Test Failures",
          detail: `Failed last ${lastExams.length} consecutive exams (${lastExams.map((e) => e.exam.title).join(", ")}).`,
          severity: "HIGH",
        });
      }

      // 3. Check Declining Trend
      if (trend === "DECLINING") {
        triggers.push({
          code: "DECLINING_TREND",
          title: "Declining Performance Trend",
          detail: `Performance has consistently dropped over the last ${Math.min(4, testsCount)} tests.`,
          severity: "MEDIUM",
        });
      }

      // 4. Check Low Overall Average
      if (avg < ANALYTICS_THRESHOLDS.LOW_OVERALL_AVERAGE_THRESHOLD) {
        triggers.push({
          code: "LOW_OVERALL_AVERAGE",
          title: "Low Overall Average",
          detail: `Overall average is ${avg}% across ${testsCount} tests (below ${ANALYTICS_THRESHOLDS.LOW_OVERALL_AVERAGE_THRESHOLD}%).`,
          severity: "HIGH",
        });
      }

      // 5. Check Subject-wise averages
      const subScores: Record<string, { name: string; scores: number[] }> = {};
      for (const r of results) {
        const c = r.exam.subject.code;
        if (!subScores[c]) subScores[c] = { name: r.exam.subject.name, scores: [] };
        subScores[c].scores.push(r.percentage);
      }

      for (const sub of Object.values(subScores)) {
        if (sub.scores.length >= 2) {
          const sAvg = sub.scores.reduce((a, b) => a + b, 0) / sub.scores.length;
          if (sAvg < ANALYTICS_THRESHOLDS.LOW_SUBJECT_AVERAGE_THRESHOLD) {
            triggers.push({
              code: "LOW_SUBJECT_AVERAGE",
              title: `Low ${sub.name} Average`,
              detail: `${sub.name} average is ${sAvg.toFixed(1)}% over ${sub.scores.length} exams.`,
              severity: "HIGH",
            });
          }
        }
      }

      // 6. Check Topic Accuracy
      const topicStats: Record<string, { name: string; total: number; correct: number }> = {};
      for (const r of results) {
        const answerMap = new Map(r.attempt.attemptAnswers.map((a) => [a.questionId, a]));
        for (const aq of r.attempt.attemptQuestions) {
          const snap = aq.questionSnapshot as unknown as SnapshotData;
          if (snap?.topic) {
            const t = snap.topic.trim();
            if (!topicStats[t]) topicStats[t] = { name: t, total: 0, correct: 0 };
            topicStats[t].total++;
            const qKey = aq.questionId || snap?.customId || aq.id;
            const ans = answerMap.get(qKey) || answerMap.get(aq.id);
            if (ans?.isCorrect) topicStats[t].correct++;
          }
        }
      }

      for (const t of Object.values(topicStats)) {
        if (t.total >= 3) {
          const acc = (t.correct / t.total) * 100;
          if (acc < ANALYTICS_THRESHOLDS.CRITICAL_WEAK_TOPIC_THRESHOLD) {
            triggers.push({
              code: "CRITICAL_TOPIC",
              title: `Critical Weak Topic: ${t.name}`,
              detail: `Accuracy in '${t.name}' is ${acc.toFixed(1)}% (${t.correct}/${t.total} correct).`,
              severity: "MEDIUM",
            });
          }
        }
      }

      if (triggers.length > 0) {
        flaggedStudents.push({
          studentId: stu.id,
          name: stu.name,
          studentCode: stu.studentCode,
          rollNumber,
          className,
          classNumber,
          averagePercentage: avg,
          passRate,
          testsCount,
          triggers,
        });
      }
    } else if (triggers.length > 0) {
      flaggedStudents.push({
        studentId: stu.id,
        name: stu.name,
        studentCode: stu.studentCode,
        rollNumber,
        className,
        classNumber,
        averagePercentage: 0,
        passRate: 0,
        testsCount: 0,
        triggers,
      });
    }
  }

  return flaggedStudents;
}

export interface AdminDashboardAtAGlance {
  kpis: {
    totalStudents: number;
    activeStudents: number;
    examsConducted: number;
    upcomingExams: number;
    testsThisMonth: number;
    averagePercentage: number;
    overallPassRate: number;
    outstandingStudentsCount: number;
    needsAttentionCount: number;
  };
  examTrends: Array<{
    examId: string;
    title: string;
    subjectName: string;
    className: string;
    attemptsCount: number;
    averagePercentage: number;
    passRate: number;
    date: string;
  }>;
  topPerformers: Array<{
    studentId: string;
    name: string;
    studentCode: string;
    className: string;
    averagePercentage: number;
    testsCount: number;
  }>;
  underperformers: Array<{
    studentId: string;
    name: string;
    studentCode: string;
    className: string;
    averagePercentage: number;
    passRate: number;
    testsCount: number;
    topTrigger: string | null;
  }>;
  hardestTopics: Array<{
    topic: string;
    subjectName: string;
    totalQuestions: number;
    correctCount: number;
    accuracy: number;
  }>;
  mostTestedSubjects: Array<{
    code: string;
    name: string;
    examsCount: number;
    attemptsCount: number;
    averagePercentage: number | null;
    passRate: number | null;
  }>;
  backlog: {
    pendingAiCount: number;
    pendingReviewCount: number;
    pendingAppealsCount: number;
    dueFeesCount: number;
    submittedFeesCount: number;
  };
}

export interface StudentDashboardAnalytics {
  recentTrend: Array<{
    resultId: string;
    examId: string;
    examTitle: string;
    subjectName: string;
    percentage: number;
    passed: boolean;
    isOfficial: boolean;
    date: string;
  }>;
  subjectMastery: Array<{
    subjectCode: string;
    subjectName: string;
    averagePercentage: number;
    testsCount: number;
    passRate: number;
  }>;
  attendance: {
    present: number;
    absent: number;
    late: number;
    total: number;
    rate: number;
  };
  pendingFeeCycle: {
    hasDueFee: boolean;
    billingMonth: string | null;
    dueDate: string | null;
    isLate: boolean;
  } | null;
}

/**
 * Rich graphical summary for the Admin "School at a Glance" dashboard.
 */
export async function getAdminDashboardAtAGlance(
  sessionId?: string
): Promise<AdminDashboardAtAGlance> {
  const [
    overview,
    attentionStudents,
    officialResults,
    examsWithSubject,
    pendingAiCount,
    pendingReviewCount,
    pendingAppealsCount,
  ] = await Promise.all([
    getAdminAnalyticsOverview(sessionId),
    getNeedsAttentionStudents({ sessionId }),
    prisma.result.findMany({
      where: getEligibleResultWhereClause(),
      include: {
        student: {
          select: {
            id: true,
            name: true,
            studentCode: true,
            enrollments: {
              where: { status: "ACTIVE" },
              take: 1,
              include: { class: { select: { name: true } } },
            },
          },
        },
        exam: {
          select: {
            id: true,
            title: true,
            createdAt: true,
            startAt: true,
            class: { select: { name: true } },
            subject: { select: { code: true, name: true } },
          },
        },
        attempt: {
          select: {
            attemptQuestions: {
              select: { id: true, examQuestionId: true, questionId: true, questionSnapshot: true },
            },
            attemptAnswers: {
              select: { questionId: true, isCorrect: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.exam.findMany({
      select: { id: true, subject: { select: { code: true } } },
    }),
    prisma.subjectiveSubmission.count({
      where: {
        attempt: { status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } },
        aiEvaluations: { none: {} },
        teacherReviews: { none: { action: { in: ["APPROVED", "MODIFIED"] } } },
      },
    }),
    prisma.subjectiveSubmission.count({
      where: {
        attempt: { status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } },
        teacherReviews: { none: { action: { in: ["APPROVED", "MODIFIED"] } } },
      },
    }),
    prisma.evaluationAppeal.count({ where: { status: "PENDING" } }),
  ]);

  let dueFeesCount = 0;
  let submittedFeesCount = 0;
  const prismaAny = prisma as unknown as {
    feePayment?: {
      count?: (args: unknown) => Promise<number>;
    };
  };
  if (typeof prismaAny.feePayment?.count === "function") {
    try {
      [dueFeesCount, submittedFeesCount] = await Promise.all([
        prismaAny.feePayment.count({ where: { status: { in: ["PENDING", "REJECTED"] } } }),
        prismaAny.feePayment.count({ where: { status: "SUBMITTED" } }),
      ]);
    } catch {
      // Fee schema not yet migrated in target DB
    }
  }

  // 1. Exam Trends (last 8 exams with official results, chronological)
  const byExam = new Map<
    string,
    {
      examId: string;
      title: string;
      subjectName: string;
      className: string;
      pctSum: number;
      passed: number;
      count: number;
      dateMs: number;
    }
  >();

  // 2. Top Performers & Hardest Topics
  const byStudent = new Map<
    string,
    {
      studentId: string;
      name: string;
      studentCode: string;
      className: string;
      pctSum: number;
      count: number;
    }
  >();
  const topicAgg = new Map<
    string,
    { topic: string; subjectName: string; totalQuestions: number; correctCount: number }
  >();

  for (const r of officialResults) {
    const examDate = r.exam.startAt ?? r.exam.createdAt;
    const examEntry = byExam.get(r.exam.id) ?? {
      examId: r.exam.id,
      title: r.exam.title,
      subjectName: r.exam.subject.name,
      className: r.exam.class.name,
      pctSum: 0,
      passed: 0,
      count: 0,
      dateMs: examDate.getTime(),
    };
    examEntry.pctSum += r.percentage;
    if (r.passed) examEntry.passed += 1;
    examEntry.count += 1;
    byExam.set(r.exam.id, examEntry);

    const stuEntry = byStudent.get(r.student.id) ?? {
      studentId: r.student.id,
      name: r.student.name,
      studentCode: r.student.studentCode,
      className: r.student.enrollments[0]?.class?.name ?? r.exam.class.name,
      pctSum: 0,
      count: 0,
    };
    stuEntry.pctSum += r.percentage;
    stuEntry.count += 1;
    byStudent.set(r.student.id, stuEntry);

    const ansMap = new Map(r.attempt.attemptAnswers.map((a) => [a.questionId, a]));
    for (const aq of r.attempt.attemptQuestions) {
      const snap = aq.questionSnapshot as unknown as SnapshotData | null;
      const topic = snap?.topic?.trim();
      if (!topic) continue;
      const key = `${r.exam.subject.name}::${topic}`;
      const agg = topicAgg.get(key) ?? {
        topic,
        subjectName: r.exam.subject.name,
        totalQuestions: 0,
        correctCount: 0,
      };
      agg.totalQuestions += 1;
      const qKey = aq.questionId || snap?.customId || aq.id;
      const ans = ansMap.get(qKey) || ansMap.get(aq.id) || ansMap.get(aq.examQuestionId);
      if (ans?.isCorrect) agg.correctCount += 1;
      topicAgg.set(key, agg);
    }
  }

  const examTrends = Array.from(byExam.values())
    .sort((a, b) => b.dateMs - a.dateMs)
    .slice(0, 8)
    .reverse()
    .map((e) => ({
      examId: e.examId,
      title: e.title,
      subjectName: e.subjectName,
      className: e.className,
      attemptsCount: e.count,
      averagePercentage: parseFloat((e.pctSum / e.count).toFixed(1)),
      passRate: parseFloat(((e.passed / e.count) * 100).toFixed(1)),
      date: new Date(e.dateMs).toISOString(),
    }));

  const topPerformers = Array.from(byStudent.values())
    .map((s) => ({
      studentId: s.studentId,
      name: s.name,
      studentCode: s.studentCode,
      className: s.className,
      averagePercentage: parseFloat((s.pctSum / s.count).toFixed(1)),
      testsCount: s.count,
    }))
    .sort((a, b) =>
      b.averagePercentage !== a.averagePercentage
        ? b.averagePercentage - a.averagePercentage
        : b.testsCount - a.testsCount
    )
    .slice(0, 5);

  const underperformers = [...attentionStudents]
    .sort((a, b) => a.averagePercentage - b.averagePercentage)
    .slice(0, 5)
    .map((s) => ({
      studentId: s.studentId,
      name: s.name,
      studentCode: s.studentCode,
      className: s.className,
      averagePercentage: s.averagePercentage,
      passRate: s.passRate,
      testsCount: s.testsCount,
      topTrigger: s.triggers[0]?.title ?? null,
    }));

  const hardestTopics = Array.from(topicAgg.values())
    .filter((t) => t.totalQuestions >= 2)
    .map((t) => ({
      ...t,
      accuracy: parseFloat(((t.correctCount / t.totalQuestions) * 100).toFixed(1)),
    }))
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 6);

  const examCountBySubject = new Map<string, number>();
  for (const ex of examsWithSubject) {
    examCountBySubject.set(
      ex.subject.code,
      (examCountBySubject.get(ex.subject.code) ?? 0) + 1
    );
  }

  const mostTestedSubjects = overview.subjectBreakdown
    .map((sub) => ({
      code: sub.code,
      name: sub.name,
      examsCount: examCountBySubject.get(sub.code) ?? 0,
      attemptsCount: sub.testsCount,
      averagePercentage: sub.averagePercentage,
      passRate: sub.passRate,
    }))
    .sort((a, b) =>
      b.attemptsCount !== a.attemptsCount
        ? b.attemptsCount - a.attemptsCount
        : b.examsCount - a.examsCount
    )
    .slice(0, 6);

  return {
    kpis: overview.kpis,
    examTrends,
    topPerformers,
    underperformers,
    hardestTopics,
    mostTestedSubjects,
    backlog: {
      pendingAiCount,
      pendingReviewCount,
      pendingAppealsCount,
      dueFeesCount,
      submittedFeesCount,
    },
  };
}

/**
 * Student Dashboard graphical analytics summary (never leaks raw fee amounts).
 */
export async function getStudentDashboardAnalytics(
  studentId: string
): Promise<StudentDashboardAnalytics> {
  const [activeResults, attendanceRecords] = await Promise.all([
    prisma.result.findMany({
      where: {
        studentId,
        status: "ACTIVE",
      },
      include: {
        exam: {
          select: {
            id: true,
            title: true,
            subject: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId },
      select: { status: true },
    }),
  ]);

  const recentTrend = activeResults
    .slice(0, 8)
    .reverse()
    .map((r) => ({
      resultId: r.id,
      examId: r.exam.id,
      examTitle: r.exam.title,
      subjectName: r.exam.subject.name,
      percentage: r.percentage,
      passed: r.passed,
      isOfficial: r.isOfficial,
      date: r.createdAt.toISOString(),
    }));

  const officialBySubject = new Map<
    string,
    { subjectCode: string; subjectName: string; pctSum: number; passed: number; count: number }
  >();
  for (const r of activeResults) {
    if (!r.isOfficial) continue;
    const key = r.exam.subject.code;
    const entry = officialBySubject.get(key) ?? {
      subjectCode: r.exam.subject.code,
      subjectName: r.exam.subject.name,
      pctSum: 0,
      passed: 0,
      count: 0,
    };
    entry.pctSum += r.percentage;
    if (r.passed) entry.passed += 1;
    entry.count += 1;
    officialBySubject.set(key, entry);
  }

  const subjectMastery = Array.from(officialBySubject.values())
    .map((s) => ({
      subjectCode: s.subjectCode,
      subjectName: s.subjectName,
      averagePercentage: parseFloat((s.pctSum / s.count).toFixed(1)),
      testsCount: s.count,
      passRate: parseFloat(((s.passed / s.count) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.averagePercentage - a.averagePercentage);

  let present = 0;
  let absent = 0;
  let late = 0;
  for (const rec of attendanceRecords) {
    if (rec.status === "PRESENT") present += 1;
    else if (rec.status === "ABSENT") absent += 1;
    else if (rec.status === "LATE") late += 1;
  }
  const totalAttendance = present + absent + late;
  const attendanceRate =
    totalAttendance > 0
      ? parseFloat((((present + late) / totalAttendance) * 100).toFixed(1))
      : 0;

  let pendingFeeCycle: StudentDashboardAnalytics["pendingFeeCycle"] = null;
  const prismaAny = prisma as unknown as {
    feePayment?: {
      findFirst?: (args: unknown) => Promise<{
        billingMonth: string;
        dueDate: Date;
        status: string;
      } | null>;
    };
  };
  if (typeof prismaAny.feePayment?.findFirst === "function") {
    try {
      const pending = await prismaAny.feePayment.findFirst({
        where: { studentId, status: { in: ["PENDING", "REJECTED"] } },
        orderBy: { dueDate: "asc" },
        select: { billingMonth: true, dueDate: true, status: true },
      });
      if (pending) {
        pendingFeeCycle = {
          hasDueFee: true,
          billingMonth: pending.billingMonth,
          dueDate: pending.dueDate.toISOString(),
          isLate: pending.dueDate.getTime() < Date.now(),
        };
      }
    } catch {
      // Fee table not yet migrated
    }
  }

  return {
    recentTrend,
    subjectMastery,
    attendance: {
      present,
      absent,
      late,
      total: totalAttendance,
      rate: attendanceRate,
    },
    pendingFeeCycle,
  };
}
