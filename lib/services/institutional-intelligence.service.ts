import prisma from "@/lib/prisma";
import { FeePaymentStatus, Prisma, StudentStatus } from "@prisma/client";
import { ANALYTICS_THRESHOLDS } from "@/lib/analytics/constants";
import { getNeedsAttentionStudents } from "./analytics.service";
import { getEligibleResultWhereClause } from "./result-eligibility.service";
import { logAudit } from "./audit.service";

export type IntelligenceRange = "7d" | "30d" | "90d" | "month" | "prev_month" | "all";
export type InterventionStatus =
  | "NEW"
  | "UNDER_REVIEW"
  | "ACTION_PLANNED"
  | "PARENT_CONTACTED"
  | "MONITORING"
  | "RESOLVED"
  | "DISMISSED";

export type MasteryBand =
  | "INSUFFICIENT_DATA"
  | "CRITICAL"
  | "NEEDS_IMPROVEMENT"
  | "DEVELOPING"
  | "PROFICIENT"
  | "ADVANCED";

export interface IntelligenceFilters {
  range?: IntelligenceRange;
  classNumber?: number | null;
  subjectCode?: string | null;
  passingThreshold?: number;
}

const INTERVENTION_CASES_KEY = "ADMIN_INTERVENTION_CASES";
const IST_OFFSET_MS = 330 * 60 * 1000;

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function classifyMasteryBand(pct: number | null): MasteryBand {
  if (pct === null || Number.isNaN(pct)) return "INSUFFICIENT_DATA";
  if (pct < 40) return "CRITICAL";
  if (pct < 60) return "NEEDS_IMPROVEMENT";
  if (pct < 75) return "DEVELOPING";
  if (pct < 90) return "PROFICIENT";
  return "ADVANCED";
}

export function computePeriodDelta(
  current: number | null,
  previous: number | null
): { delta: number | null; direction: "UP" | "DOWN" | "FLAT" | "NO_BASELINE" } {
  if (current === null || previous === null) {
    return { delta: null, direction: "NO_BASELINE" };
  }
  const diff = Number((current - previous).toFixed(1));
  if (Math.abs(diff) < 0.1) return { delta: 0, direction: "FLAT" };
  return { delta: diff, direction: diff > 0 ? "UP" : "DOWN" };
}

export function computeScoreDistribution(percentages: number[]) {
  const bands = [
    { label: "0–19%", min: 0, max: 19.999, count: 0 },
    { label: "20–39%", min: 20, max: 39.999, count: 0 },
    { label: "40–59%", min: 40, max: 59.999, count: 0 },
    { label: "60–74%", min: 60, max: 74.999, count: 0 },
    { label: "75–89%", min: 75, max: 89.999, count: 0 },
    { label: "90–100%", min: 90, max: 1000, count: 0 },
  ];

  if (!percentages.length) {
    return {
      total: 0,
      mean: null as number | null,
      median: null as number | null,
      min: null as number | null,
      max: null as number | null,
      stdDev: null as number | null,
      bands: bands.map((b) => ({ label: b.label, count: 0, sharePct: 0 })),
    };
  }

  const sorted = [...percentages].sort((a, b) => a - b);
  let sum = 0;
  for (const val of sorted) {
    sum += val;
    const clamped = Math.max(0, val);
    const band = bands.find((b) => clamped >= b.min && clamped <= b.max);
    if (band) band.count += 1;
  }

  const mean = sum / sorted.length;
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const variance =
    sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length;

  return {
    total: sorted.length,
    mean: Number(mean.toFixed(1)),
    median: Number(median.toFixed(1)),
    min: Number(sorted[0].toFixed(1)),
    max: Number(sorted[sorted.length - 1].toFixed(1)),
    stdDev: Number(Math.sqrt(variance).toFixed(1)),
    bands: bands.map((b) => ({
      label: b.label,
      count: b.count,
      sharePct: Number(((b.count / sorted.length) * 100).toFixed(1)),
    })),
  };
}

export function resolveDateWindows(range: IntelligenceRange, now: Date = new Date()) {
  if (range === "all") {
    return { currentStart: null as Date | null, currentEnd: null as Date | null, prevStart: null as Date | null, prevEnd: null as Date | null };
  }

  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();

  if (range === "month") {
    const start = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
    const prevStart = new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
    return { currentStart: start, currentEnd: now, prevStart, prevEnd: start };
  }

  if (range === "prev_month") {
    const start = new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
    const end = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
    const prevStart = new Date(Date.UTC(y, m - 2, 1) - IST_OFFSET_MS);
    return { currentStart: start, currentEnd: end, prevStart, prevEnd: start };
  }

  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const spanMs = days * 24 * 60 * 60 * 1000;
  const currentStart = new Date(now.getTime() - spanMs);
  const prevStart = new Date(currentStart.getTime() - spanMs);
  return { currentStart, currentEnd: now, prevStart, prevEnd: currentStart };
}

interface PersistedInterventionCase {
  status: InterventionStatus;
  note: string | null;
  followUpDate: string | null;
  updatedAt: string;
  updatedBy: string;
}

export async function updateInterventionCase(input: {
  studentId: string;
  status: InterventionStatus;
  note?: string;
  followUpDate?: string;
  actor: { userId: string; role: string };
}) {
  const row = await prisma.systemSetting
    .findUnique({ where: { key: INTERVENTION_CASES_KEY } })
    .catch(() => null);
  const current = ((row?.value ?? {}) as unknown as Record<string, PersistedInterventionCase>) || {};

  const updated: PersistedInterventionCase = {
    status: input.status,
    note: input.note?.trim() || current[input.studentId]?.note || null,
    followUpDate: input.followUpDate?.trim() || current[input.studentId]?.followUpDate || null,
    updatedAt: new Date().toISOString(),
    updatedBy: input.actor.userId,
  };

  const nextMap = { ...current, [input.studentId]: updated };
  await prisma.systemSetting.upsert({
    where: { key: INTERVENTION_CASES_KEY },
    update: { value: nextMap as unknown as Prisma.InputJsonValue },
    create: {
      key: INTERVENTION_CASES_KEY,
      value: nextMap as unknown as Prisma.InputJsonValue,
      description: "Admin intervention workflow state and notes per student",
    },
  });

  await logAudit({
    actorId: input.actor.userId,
    actorRole: input.actor.role,
    action: "INTERVENTION_STATUS_UPDATED",
    entityType: "Student",
    entityId: input.studentId,
    newValue: updated as unknown as Record<string, unknown>,
  });

  return updated;
}

export async function getInstitutionalIntelligence(filters: IntelligenceFilters = {}) {
  const range: IntelligenceRange = filters.range || "all";
  const passingThreshold =
    typeof filters.passingThreshold === "number" && filters.passingThreshold > 0 && filters.passingThreshold <= 100
      ? filters.passingThreshold
      : ANALYTICS_THRESHOLDS.DEFAULT_PASSING_PERCENTAGE;

  const { currentStart, currentEnd, prevStart, prevEnd } = resolveDateWindows(range);

  const examRelationFilter: Prisma.ExamWhereInput = {
    ...(filters.classNumber ? { class: { classNumber: filters.classNumber } } : {}),
    ...(filters.subjectCode ? { subject: { code: filters.subjectCode.toUpperCase() } } : {}),
  };

  const resultDateFilter: Prisma.ResultWhereInput = {
    ...getEligibleResultWhereClause(),
    ...(Object.keys(examRelationFilter).length ? { exam: examRelationFilter } : {}),
    ...(currentStart || currentEnd
      ? {
          createdAt: {
            ...(currentStart ? { gte: currentStart } : {}),
            ...(currentEnd ? { lte: currentEnd } : {}),
          },
        }
      : {}),
  };

  const prevResultDateFilter: Prisma.ResultWhereInput | null =
    prevStart && prevEnd
      ? {
          ...getEligibleResultWhereClause(),
          ...(Object.keys(examRelationFilter).length ? { exam: examRelationFilter } : {}),
          createdAt: { gte: prevStart, lt: prevEnd },
        }
      : null;

  const [
    totalStudents,
    activeStudents,
    results,
    prevResults,
    assignments,
    attempts,
    attendanceRecords,
    feePayments,
    homeworkAssignments,
    tutorLogs,
    attentionProfiles,
    interventionRow,
    classes,
    subjects,
  ] = await Promise.all([
    prisma.student.count(),
    prisma.student.count({
      where: {
        status: StudentStatus.ACTIVE,
        ...(filters.classNumber
          ? { enrollments: { some: { status: "ACTIVE", class: { classNumber: filters.classNumber } } } }
          : {}),
      },
    }),
    prisma.result.findMany({
      where: resultDateFilter,
      include: {
        student: { select: { id: true, name: true, studentCode: true } },
        exam: {
          include: {
            class: true,
            subject: true,
            chapter: true,
          },
        },
        attempt: {
          include: {
            attemptQuestions: true,
            attemptAnswers: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prevResultDateFilter
      ? prisma.result.findMany({
          where: prevResultDateFilter,
          select: { percentage: true, passed: true },
        })
      : Promise.resolve([]),
    prisma.examAssignment.findMany({
      where: {
        isEligible: true,
        ...(Object.keys(examRelationFilter).length ? { exam: examRelationFilter } : {}),
        ...(currentStart || currentEnd
          ? {
              assignedAt: {
                ...(currentStart ? { gte: currentStart } : {}),
                ...(currentEnd ? { lte: currentEnd } : {}),
              },
            }
          : {}),
      },
      select: { id: true, status: true, studentId: true, examId: true },
    }),
    prisma.examAttempt.findMany({
      where: {
        ...(Object.keys(examRelationFilter).length ? { exam: examRelationFilter } : {}),
        ...(currentStart || currentEnd
          ? {
              startedAt: {
                ...(currentStart ? { gte: currentStart } : {}),
                ...(currentEnd ? { lte: currentEnd } : {}),
              },
            }
          : {}),
      },
      select: { id: true, status: true, studentId: true },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        ...(filters.classNumber ? { session: { class: { classNumber: filters.classNumber } } } : {}),
        ...(currentStart || currentEnd
          ? {
              markedAt: {
                ...(currentStart ? { gte: currentStart } : {}),
                ...(currentEnd ? { lte: currentEnd } : {}),
              },
            }
          : {}),
      },
      include: {
        student: { select: { id: true, name: true, studentCode: true } },
        session: { select: { id: true, date: true, class: { select: { name: true, classNumber: true } } } },
      },
      orderBy: [{ session: { date: "asc" } }, { markedAt: "asc" }],
    }),
    prisma.feePayment.findMany({
      where: {
        ...(filters.classNumber
          ? { student: { enrollments: { some: { status: "ACTIVE", class: { classNumber: filters.classNumber } } } } }
          : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            studentCode: true,
            enrollments: { where: { status: "ACTIVE" }, include: { class: true }, take: 1 },
          },
        },
      },
    }),
    prisma.homeworkAssignment.findMany({
      where: {
        ...(filters.classNumber
          ? { student: { enrollments: { some: { status: "ACTIVE", class: { classNumber: filters.classNumber } } } } }
          : {}),
        ...(filters.subjectCode ? { subjectName: { contains: filters.subjectCode, mode: "insensitive" } } : {}),
        ...(currentStart || currentEnd
          ? {
              assignedAt: {
                ...(currentStart ? { gte: currentStart } : {}),
                ...(currentEnd ? { lte: currentEnd } : {}),
              },
            }
          : {}),
      },
      select: { studentId: true, status: true, subjectName: true, assignedAt: true },
    }),
    prisma.studentTutorMessage.findMany({
      where: {
        role: "user",
        ...(currentStart || currentEnd
          ? {
              createdAt: {
                ...(currentStart ? { gte: currentStart } : {}),
                ...(currentEnd ? { lte: currentEnd } : {}),
              },
            }
          : {}),
      },
      select: { studentId: true, createdAt: true },
    }),
    getNeedsAttentionStudents(),
    prisma.systemSetting.findUnique({ where: { key: INTERVENTION_CASES_KEY } }).catch(() => null),
    prisma.class.findMany({ where: { isActive: true }, orderBy: { classNumber: "asc" } }),
    prisma.subject.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);

  // 1. Score distribution & primary KPIs (passing threshold configurable)
  const percentages = results.map((r) => r.percentage);
  const distribution = computeScoreDistribution(percentages);
  const passedWithThreshold = results.filter((r) => r.percentage >= passingThreshold).length;
  const passRate =
    results.length > 0 ? Number(((passedWithThreshold / results.length) * 100).toFixed(1)) : null;

  const prevPcts = prevResults.map((r) => r.percentage);
  const prevMean =
    prevPcts.length > 0 ? Number((prevPcts.reduce((a, b) => a + b, 0) / prevPcts.length).toFixed(1)) : null;
  const prevPassRate =
    prevResults.length > 0
      ? Number(((prevResults.filter((r) => r.percentage >= passingThreshold).length / prevResults.length) * 100).toFixed(1))
      : null;

  // 2. Participation Funnel
  const assignedCount = assignments.length;
  const startedCount = attempts.filter((a) => a.status !== "NOT_STARTED").length;
  const submittedCount = attempts.filter(
    (a) => a.status === "SUBMITTED" || a.status === "AUTO_SUBMITTED"
  ).length;
  const publishedCount = results.length;
  const passedCount = passedWithThreshold;
  const participationRate =
    assignedCount > 0 ? Number(((submittedCount / assignedCount) * 100).toFixed(1)) : null;

  const funnel = [
    { stage: "Eligible Assigned", count: assignedCount, conversionPct: assignedCount > 0 ? 100 : null },
    {
      stage: "Started Exam",
      count: startedCount,
      conversionPct: assignedCount > 0 ? Number(((startedCount / assignedCount) * 100).toFixed(1)) : null,
    },
    {
      stage: "Submitted",
      count: submittedCount,
      conversionPct: assignedCount > 0 ? Number(((submittedCount / assignedCount) * 100).toFixed(1)) : null,
    },
    {
      stage: "Published Official",
      count: publishedCount,
      conversionPct: submittedCount > 0 ? Number(((publishedCount / submittedCount) * 100).toFixed(1)) : null,
    },
    {
      stage: `Passed (≥${passingThreshold}%)`,
      count: passedCount,
      conversionPct: publishedCount > 0 ? Number(((passedCount / publishedCount) * 100).toFixed(1)) : null,
    },
  ];

  // 3. Chapter / Topic Mastery Heatmap (topics x classes) & Question Facility Index
  const classNamesOrder = classes.map((c) => c.name);
  const heatmapMap = new Map<
    string,
    {
      topic: string;
      subjectName: string;
      byClass: Map<
        string,
        { earned: number; max: number; questions: number; exams: Set<string>; students: Set<string> }
      >;
    }
  >();

  const questionStatsMap = new Map<
    string,
    {
      key: string;
      questionText: string;
      subjectName: string;
      examTitle: string;
      topic: string;
      attempts: number;
      answered: number;
      skipped: number;
      correct: number;
      earnedMarks: number;
      maxMarks: number;
    }
  >();

  for (const r of results) {
    const clsName = r.exam.class.name;
    const ansMap = new Map(r.attempt.attemptAnswers.map((a) => [a.questionId, a]));

    for (const aq of r.attempt.attemptQuestions) {
      const snap = (aq.questionSnapshot ?? {}) as Record<string, unknown>;
      const qKey = aq.questionId || String(snap.customId || "") || aq.id;
      const topic =
        String(snap.topic || r.exam.chapter?.name || "").trim() || `${r.exam.subject.name} General`;
      const maxM = Math.max(1, Number(snap.marks || snap.defaultMarks || 1));
      const ans = ansMap.get(qKey) || ansMap.get(aq.id) || ansMap.get(aq.examQuestionId);
      const earned = ans ? Number(ans.marksAwarded || 0) : 0;

      // Heatmap aggregate
      const rowKey = `${r.exam.subject.name}::${topic}`;
      const topicRow = heatmapMap.get(rowKey) ?? {
        topic,
        subjectName: r.exam.subject.name,
        byClass: new Map(),
      };
      const cell = topicRow.byClass.get(clsName) ?? {
        earned: 0,
        max: 0,
        questions: 0,
        exams: new Set<string>(),
        students: new Set<string>(),
      };
      cell.earned += earned;
      cell.max += maxM;
      cell.questions += 1;
      cell.exams.add(r.examId);
      cell.students.add(r.studentId);
      topicRow.byClass.set(clsName, cell);
      heatmapMap.set(rowKey, topicRow);

      // Question facility aggregate
      const qIdKey = `${r.examId}::${qKey}`;
      const qEntry = questionStatsMap.get(qIdKey) ?? {
        key: qIdKey,
        questionText: String(snap.questionText || "Question").replace(/<[^>]+>/g, " ").slice(0, 120),
        subjectName: r.exam.subject.name,
        examTitle: r.exam.title,
        topic,
        attempts: 0,
        answered: 0,
        skipped: 0,
        correct: 0,
        earnedMarks: 0,
        maxMarks: 0,
      };
      qEntry.attempts += 1;
      const hasAnswer = Boolean(
        ans &&
          ((Array.isArray(ans.selectedOptions) && ans.selectedOptions.length > 0) ||
            (typeof ans.answerText === "string" && ans.answerText.trim().length > 0) ||
            ans.numericAnswer !== null)
      );
      if (hasAnswer) qEntry.answered += 1;
      else qEntry.skipped += 1;
      if (ans?.isCorrect) qEntry.correct += 1;
      qEntry.earnedMarks += earned;
      qEntry.maxMarks += maxM;
      questionStatsMap.set(qIdKey, qEntry);
    }
  }

  const heatmapRows = Array.from(heatmapMap.values())
    .map((row) => {
      const cells = classNamesOrder.map((clsName) => {
        const c = row.byClass.get(clsName);
        if (!c || c.max <= 0) {
          return {
            className: clsName,
            masteryPct: null as number | null,
            band: "INSUFFICIENT_DATA" as MasteryBand,
            questionsCount: 0,
            studentsCount: 0,
            examsCount: 0,
          };
        }
        const pct = Number(Math.min(100, (c.earned / c.max) * 100).toFixed(1));
        return {
          className: clsName,
          masteryPct: pct,
          band: classifyMasteryBand(pct),
          questionsCount: c.questions,
          studentsCount: c.students.size,
          examsCount: c.exams.size,
        };
      });
      const assessedCells = cells.filter((c) => c.masteryPct !== null);
      const overallPct =
        assessedCells.length > 0
          ? Number(
              (
                assessedCells.reduce((acc, c) => acc + (c.masteryPct || 0), 0) /
                assessedCells.length
              ).toFixed(1)
            )
          : null;
      return {
        topic: row.topic,
        subjectName: row.subjectName,
        overallPct,
        cells,
      };
    })
    .sort((a, b) => (a.overallPct ?? 999) - (b.overallPct ?? 999))
    .slice(0, 14);

  const questionAnalytics = Array.from(questionStatsMap.values())
    .map((q) => {
      const facilityIndex = q.maxMarks > 0 ? Number((q.earnedMarks / q.maxMarks).toFixed(2)) : 0;
      const skipRatePct = q.attempts > 0 ? Number(((q.skipped / q.attempts) * 100).toFixed(1)) : 0;
      const flaggedForReview = q.attempts >= 2 && (facilityIndex < 0.35 || skipRatePct >= 40);
      return {
        ...q,
        facilityIndex,
        facilityPct: Math.round(facilityIndex * 100),
        skipRatePct,
        flaggedForReview,
      };
    })
    .sort((a, b) => a.facilityIndex - b.facilityIndex)
    .slice(0, 20);

  // 4. Attendance Intelligence (unrecorded != absent)
  const attTotal = attendanceRecords.length;
  const attPresentOrLate = attendanceRecords.filter(
    (r) => r.status === "PRESENT" || r.status === "LATE"
  ).length;
  const attendanceRate = attTotal > 0 ? Number(((attPresentOrLate / attTotal) * 100).toFixed(1)) : null;

  const attByStudent = new Map<
    string,
    { name: string; studentCode: string; className: string; records: string[] }
  >();
  for (const r of attendanceRecords) {
    const entry = attByStudent.get(r.studentId) ?? {
      name: r.student.name,
      studentCode: r.student.studentCode,
      className: r.session.class.name,
      records: [],
    };
    entry.records.push(r.status);
    attByStudent.set(r.studentId, entry);
  }
  const lowAttendanceStudents = Array.from(attByStudent.entries())
    .map(([studentId, st]) => {
      const total = st.records.length;
      const ok = st.records.filter((x) => x === "PRESENT" || x === "LATE").length;
      const rate = total > 0 ? Number(((ok / total) * 100).toFixed(1)) : 100;
      let maxConsecutiveAbsent = 0;
      let streak = 0;
      for (const s of st.records) {
        if (s === "ABSENT") {
          streak += 1;
          maxConsecutiveAbsent = Math.max(maxConsecutiveAbsent, streak);
        } else streak = 0;
      }
      return { studentId, ...st, totalSessions: total, rate, maxConsecutiveAbsent };
    })
    .filter((s) => (s.totalSessions >= 2 && s.rate < 75) || s.maxConsecutiveAbsent >= 3)
    .sort((a, b) => a.rate - b.rate);

  // 5. Financial Ageing & Revenue Intelligence (actual records in INR paise-safe arithmetic)
  const nowMs = Date.now();
  let verifiedInr = 0;
  let pendingVerificationInr = 0;
  let outstandingInr = 0;
  const ageingBuckets = {
    notDue: { count: 0, amount: 0 },
    days1to7: { count: 0, amount: 0 },
    days8to15: { count: 0, amount: 0 },
    days16to30: { count: 0, amount: 0 },
    over30: { count: 0, amount: 0 },
  };
  for (const fp of feePayments) {
    const amt = Math.round(fp.amount || 0);
    if (fp.status === FeePaymentStatus.VERIFIED) {
      verifiedInr += amt;
    } else if (fp.status === FeePaymentStatus.SUBMITTED) {
      pendingVerificationInr += amt;
      outstandingInr += amt;
    } else if (fp.status === FeePaymentStatus.PENDING) {
      outstandingInr += amt;
      const daysOverdue = Math.floor((nowMs - fp.dueDate.getTime()) / (24 * 60 * 60 * 1000));
      if (daysOverdue <= 0) {
        ageingBuckets.notDue.count += 1;
        ageingBuckets.notDue.amount += amt;
      } else if (daysOverdue <= 7) {
        ageingBuckets.days1to7.count += 1;
        ageingBuckets.days1to7.amount += amt;
      } else if (daysOverdue <= 15) {
        ageingBuckets.days8to15.count += 1;
        ageingBuckets.days8to15.amount += amt;
      } else if (daysOverdue <= 30) {
        ageingBuckets.days16to30.count += 1;
        ageingBuckets.days16to30.amount += amt;
      } else {
        ageingBuckets.over30.count += 1;
        ageingBuckets.over30.amount += amt;
      }
    }
  }
  const billedInr = verifiedInr + outstandingInr;
  const collectionRatePct = billedInr > 0 ? Number(((verifiedInr / billedInr) * 100).toFixed(1)) : null;

  // 6. Homework & Engagement Summary
  const hwTotal = homeworkAssignments.length;
  const hwCompleted = homeworkAssignments.filter((h) => h.status === "COMPLETED").length;
  const hwCompletionPct = hwTotal > 0 ? Number(((hwCompleted / hwTotal) * 100).toFixed(1)) : null;
  const activeLearnerIds = new Set<string>([
    ...attempts.map((a) => a.studentId),
    ...tutorLogs.map((t) => t.studentId),
  ]);

  // 7. Intervention Lifecycle Queue
  const savedCases = ((interventionRow?.value ?? {}) as unknown as Record<string, PersistedInterventionCase>) || {};
  const interventions = attentionProfiles
    .filter((p) => !filters.classNumber || p.classNumber === filters.classNumber)
    .map((p) => {
      const saved = savedCases[p.studentId];
      return {
        ...p,
        workflowStatus: (saved?.status ?? "NEW") as InterventionStatus,
        note: saved?.note ?? null,
        followUpDate: saved?.followUpDate ?? null,
        updatedAt: saved?.updatedAt ?? null,
      };
    });

  // 8. Deterministic Server-Side Daily Intelligence Briefing (Zero external PII / fake numbers)
  const scoreDelta = computePeriodDelta(distribution.mean, prevMean);
  const passDelta = computePeriodDelta(passRate, prevPassRate);
  const briefing: Array<{
    id: string;
    severity: "info" | "warning" | "critical" | "positive";
    title: string;
    detail: string;
    href: string;
    actionLabel: string;
  }> = [];

  if (distribution.mean !== null) {
    briefing.push({
      id: "score-summary",
      severity: scoreDelta.direction === "DOWN" ? "warning" : "positive",
      title: `Official Mean ${distribution.mean}% (Median ${distribution.median ?? "—"}%)`,
      detail:
        scoreDelta.delta !== null
          ? `${scoreDelta.delta >= 0 ? "+" : ""}${scoreDelta.delta} pp vs prior comparable window across ${results.length} graded scripts.`
          : `Aggregated from ${results.length} eligible official result(s); Pass Rate ${passRate ?? "—"}% at ≥${passingThreshold}% threshold.`,
      href: "/admin/results",
      actionLabel: "Inspect Results",
    });
  }
  const criticalRow = heatmapRows.find((h) => h.overallPct !== null && h.overallPct < 60);
  if (criticalRow) {
    briefing.push({
      id: "chapter-gap",
      severity: "critical",
      title: `Chapter Gap: ${criticalRow.topic} (${criticalRow.subjectName}) at ${criticalRow.overallPct}%`,
      detail: `Mastery falls in the ${classifyMasteryBand(criticalRow.overallPct).replace(/_/g, " ").toLowerCase()} band. Recommend targeted Socratic revision or mixed homework assignment.`,
      href: "/admin/homework",
      actionLabel: "Assign Revision HW",
    });
  }
  if (interventions.filter((i) => i.workflowStatus === "NEW").length > 0) {
    const newCount = interventions.filter((i) => i.workflowStatus === "NEW").length;
    briefing.push({
      id: "interventions-open",
      severity: "warning",
      title: `${newCount} Unreviewed Student Intervention Alert${newCount === 1 ? "" : "s"}`,
      detail: `Rule-based triggers identified learners with repeated low scores, weak topics, or missed exams.`,
      href: "/admin/analytics",
      actionLabel: "Review Cases",
    });
  }
  if (outstandingInr > 0) {
    briefing.push({
      id: "finance-outstanding",
      severity: ageingBuckets.over30.count > 0 ? "critical" : "info",
      title: `${formatInr(outstandingInr)} Outstanding Fees (${collectionRatePct ?? 0}% Collected)`,
      detail: `${formatInr(pendingVerificationInr)} submitted awaiting verification · ${ageingBuckets.over30.count} overdue 30+ days.`,
      href: "/admin/fees",
      actionLabel: "Open Fee Ledger",
    });
  }

  return {
    filters: {
      range,
      classNumber: filters.classNumber ?? null,
      subjectCode: filters.subjectCode ?? null,
      passingThreshold,
      timezone: "Asia/Kolkata",
    },
    availableClasses: classes.map((c) => ({ classNumber: c.classNumber, name: c.name })),
    availableSubjects: subjects.map((s) => ({ code: s.code, name: s.name })),
    overview: {
      activeStudents,
      retentionRatePct: totalStudents > 0 ? Number(((activeStudents / totalStudents) * 100).toFixed(1)) : null,
      meanScore: distribution.mean,
      medianScore: distribution.median,
      scoreDeltaPp: scoreDelta.delta,
      passRate,
      passDeltaPp: passDelta.delta,
      participationRate,
      attendanceRate,
      hwCompletionPct,
      activeLearnersCount: activeLearnerIds.size,
      verifiedInr,
      outstandingInr,
      collectionRatePct,
      interventionsOpenCount: interventions.filter(
        (i) => i.workflowStatus !== "RESOLVED" && i.workflowStatus !== "DISMISSED"
      ).length,
      sampleSizes: {
        results: results.length,
        assignments: assignedCount,
        attendance: attTotal,
        homework: hwTotal,
      },
    },
    briefing,
    distribution,
    funnel,
    heatmap: {
      classes: classNamesOrder,
      rows: heatmapRows,
    },
    questionAnalytics,
    attendance: {
      rate: attendanceRate,
      totalRecords: attTotal,
      lowAttendanceStudents,
    },
    finance: {
      verifiedInr,
      pendingVerificationInr,
      outstandingInr,
      billedInr,
      collectionRatePct,
      ageingBuckets,
    },
    interventions,
  };
}
