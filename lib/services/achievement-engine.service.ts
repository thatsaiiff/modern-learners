import prisma from "@/lib/prisma";
import {
  ACHIEVEMENT_CATALOG,
  LEGACY_BADGE_MAP,
  type TrophyDefinition,
  type TrophyTier,
} from "@/lib/achievements/catalog";
import { getEligibleResultWhereClause } from "./result-eligibility.service";
import { getStudentStudyMinutesMap } from "./telemetry.service";
import { subjectKey } from "./feed-curation";

export type TrophyProgressState = "earned" | "in_progress" | "locked" | "not_applicable";

export interface EvaluatedTrophy extends TrophyDefinition {
  state: TrophyProgressState;
  earned: boolean;
  earnedAt: string | null;
  currentValue: number | null;
  targetValue: number | null;
  progressPercent: number | null;
}

export interface NewlyUnlockedTrophy {
  id: string;
  name: string;
  tier: TrophyTier;
  assetPath: string;
  criterion: string;
}

function toIstDayKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function getIsoWeekKey(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function diffDays(aKey: string, bKey: string): number {
  const [ay, am, ad] = aKey.split("-").map(Number);
  const [by, bm, bd] = bKey.split("-").map(Number);
  const a = Date.UTC(ay, am - 1, ad);
  const b = Date.UTC(by, bm - 1, bd);
  return Math.round((b - a) / 86400000);
}

function computeStreakMetrics(dayKeysSet: Set<string>) {
  const sorted = [...dayKeysSet].sort();
  let longestStreak = 0;
  let cur = 0;
  let hadSevenDayComeback = false;

  for (let i = 0; i < sorted.length; i += 1) {
    if (i === 0) {
      cur = 1;
    } else {
      const gap = diffDays(sorted[i - 1], sorted[i]);
      if (gap === 1) cur += 1;
      else {
        if (gap >= 7) hadSevenDayComeback = true;
        cur = 1;
      }
    }
    if (cur > longestStreak) longestStreak = cur;
  }

  const weekCounts = new Map<string, number>();
  for (const key of sorted) {
    const wk = getIsoWeekKey(key);
    weekCounts.set(wk, (weekCounts.get(wk) ?? 0) + 1);
  }
  const activeWeeks3Days = [...weekCounts.values()].filter((c) => c >= 3).length;

  return {
    distinctStudyDays: sorted.length,
    longestStreak,
    activeWeeks3Days,
    hadSevenDayComeback,
  };
}

export async function evaluateStudentAchievements(
  studentId: string,
  options?: { persist?: boolean },
): Promise<{
  trophies: EvaluatedTrophy[];
  newlyUnlocked: NewlyUnlockedTrophy[];
  earnedCount: number;
  eligibleCount: number;
  studyMinutesTotal: number;
}> {
  const persist = options?.persist ?? true;

  const [
    student,
    existingBadges,
    results,
    homeworkRows,
    practiceAttempts,
    practiceAnswers,
    syllabusPlans,
    tutorMessages,
    learnInteractions,
    attendanceRows,
    studyMap,
  ] = await Promise.all([
    prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        enrollments: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { class: { select: { classNumber: true } } },
        },
      },
    }),
    prisma.studentLearnBadge.findMany({
      where: { studentId },
      orderBy: { earnedAt: "asc" },
    }),
    prisma.result.findMany({
      where: getEligibleResultWhereClause({ studentId }),
      include: {
        exam: {
          select: {
            id: true,
            classId: true,
            subject: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.homeworkAssignment.findMany({
      where: { studentId },
      orderBy: { assignedAt: "asc" },
      select: {
        id: true,
        subjectName: true,
        status: true,
        dueAt: true,
        completedAt: true,
        percentage: true,
      },
    }),
    prisma.practiceAttempt.findMany({
      where: { studentId, status: "SUBMITTED" },
      include: { result: { select: { percentage: true } } },
      orderBy: { submittedAt: "asc" },
    }),
    prisma.practiceAttemptAnswer.findMany({
      where: { attempt: { studentId, status: "SUBMITTED" } },
      include: {
        attemptQuestion: { select: { practicePaperQuestionId: true } },
      },
      orderBy: { answeredAt: "asc" },
    }),
    prisma.syllabusPlan.findMany({
      where: { studentId },
      include: {
        topics: {
          select: {
            id: true,
            status: true,
            studentNotes: true,
            completedAt: true,
          },
        },
      },
    }),
    prisma.studentTutorMessage.findMany({
      where: { studentId, role: "user" },
      select: { id: true, mode: true, topicId: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.studentLearnInteraction.findMany({
      where: { studentId },
      include: { content: { select: { language: true, subjectName: true } } },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId },
      include: { session: { select: { date: true } } },
      orderBy: { markedAt: "asc" },
    }),
    getStudentStudyMinutesMap(365),
  ]);

  const classNumber = student?.enrollments?.[0]?.class?.classNumber ?? 9;

  // Check onboarding preference setting explicitly
  const topicPref = await prisma.systemSetting.findUnique({
    where: { key: `learn:topics:${classNumber}:${studentId}` },
  });
  const onboardingDone =
    syllabusPlans.some((p) => p.topics.length > 0) ||
    (Array.isArray(topicPref?.value) && topicPref.value.length >= 3);

  // Aggregate distinct learning days from genuine academic activity only
  const learningDays = new Set<string>();
  const usedFeatures = new Set<string>();
  const distinctSubjects = new Set<string>();

  for (const r of results) {
    learningDays.add(toIstDayKey(r.createdAt));
    usedFeatures.add("exams");
    if (r.exam?.subject?.name) distinctSubjects.add(subjectKey(r.exam.subject.name));
  }

  let homeworkCompleted = 0;
  let homeworkOnTime = 0;
  let homeworkEarly24h = 0;
  let longestOnTimeStreak = 0;
  let curOnTimeStreak = 0;
  let homeworkScore90 = 0;
  let homeworkScore100 = 0;
  let hadPending = false;
  let anyPendingNow = false;

  for (const hw of homeworkRows) {
    if (hw.status === "PENDING") {
      hadPending = true;
      anyPendingNow = true;
      curOnTimeStreak = 0;
      continue;
    }
    if (hw.status === "EXPIRED") {
      hadPending = true;
      curOnTimeStreak = 0;
      continue;
    }
    if (hw.status === "COMPLETED") {
      hadPending = true;
      homeworkCompleted += 1;
      usedFeatures.add("homework");
      distinctSubjects.add(subjectKey(hw.subjectName));
      if (hw.completedAt) {
        learningDays.add(toIstDayKey(hw.completedAt));
        const leadMs = hw.dueAt.getTime() - hw.completedAt.getTime();
        if (leadMs >= 0) {
          homeworkOnTime += 1;
          curOnTimeStreak += 1;
          if (curOnTimeStreak > longestOnTimeStreak) longestOnTimeStreak = curOnTimeStreak;
          if (leadMs >= 24 * 60 * 60 * 1000) homeworkEarly24h += 1;
        } else {
          curOnTimeStreak = 0;
        }
      }
      if ((hw.percentage ?? 0) >= 90) homeworkScore90 += 1;
      if ((hw.percentage ?? 0) >= 100) homeworkScore100 += 1;
    }
  }
  const homeworkCleanSlate = hadPending && !anyPendingNow && homeworkCompleted > 0 ? 1 : 0;

  // Practice metrics
  const firstAttemptByQuestion = new Map<string, boolean>();
  const everCorrectQuestions = new Set<string>();
  const wrongThenRightQuestions = new Set<string>();
  const hadWrongQuestion = new Set<string>();
  let longestPracticeStreak = 0;
  let curPracticeStreak = 0;

  for (const ans of practiceAnswers) {
    const qId = ans.attemptQuestion?.practicePaperQuestionId ?? ans.id;
    const ok = Boolean(ans.isCorrect);
    if (!firstAttemptByQuestion.has(qId)) {
      firstAttemptByQuestion.set(qId, ok);
      if (ok) {
        curPracticeStreak += 1;
        if (curPracticeStreak > longestPracticeStreak) longestPracticeStreak = curPracticeStreak;
      } else {
        curPracticeStreak = 0;
      }
    }
    if (ok) {
      everCorrectQuestions.add(qId);
      if (hadWrongQuestion.has(qId)) wrongThenRightQuestions.add(qId);
    } else {
      hadWrongQuestion.add(qId);
    }
  }

  let practicePapers80 = 0;
  for (const att of practiceAttempts) {
    usedFeatures.add("practice");
    if (att.submittedAt) learningDays.add(toIstDayKey(att.submittedAt));
    if ((att.result?.percentage ?? 0) >= 80) practicePapers80 += 1;
  }

  const firstAttemptTotal = firstAttemptByQuestion.size;
  const firstAttemptCorrect = [...firstAttemptByQuestion.values()].filter(Boolean).length;
  const precision100Achieved =
    firstAttemptTotal >= 100 && (firstAttemptCorrect / firstAttemptTotal) * 100 >= 95;

  // Syllabus & Notes metrics
  let completedTopics = 0;
  let notesTopics = 0;
  let halfSubjectCount = 0;
  let fullSubjectCount = 0;
  const syllabusBySubject = new Map<string, { total: number; completed: number }>();

  for (const plan of syllabusPlans) {
    if (plan.topics.length > 0) usedFeatures.add("syllabus");
    distinctSubjects.add(subjectKey(plan.subjectName));
    const total = plan.topics.length;
    let done = 0;
    for (const t of plan.topics) {
      if (t.status === "COMPLETED") {
        completedTopics += 1;
        done += 1;
        if (t.completedAt) learningDays.add(toIstDayKey(t.completedAt));
      }
      if (t.studentNotes && t.studentNotes.trim().length >= 10) {
        notesTopics += 1;
      }
    }
    if (total > 0) {
      if (done / total >= 0.5) halfSubjectCount += 1;
      if (done === total) fullSubjectCount += 1;
      syllabusBySubject.set(subjectKey(plan.subjectName), { total, completed: done });
    }
  }

  // Tutor metrics
  const tutorQuestions = tutorMessages.length;
  const tutorSocratic = tutorMessages.filter((m) => m.mode === "SOCRATIC").length;
  const tutorTopics = new Set(tutorMessages.map((m) => m.topicId).filter(Boolean)).size;
  if (tutorQuestions > 0) usedFeatures.add("tutor");
  for (const m of tutorMessages) learningDays.add(toIstDayKey(m.createdAt));

  // Shorts metrics
  let shortsViewed = 0;
  let shortsChecked = 0;
  let shortsQuizCorrect = 0;
  let shortsSaved = 0;
  const shortsLangs = new Set<string>();
  for (const inter of learnInteractions) {
    if (inter.viewedCount > 0) {
      shortsViewed += 1;
      usedFeatures.add("shorts");
      shortsLangs.add(inter.content.language);
      distinctSubjects.add(subjectKey(inter.content.subjectName));
      if (inter.lastViewedAt) learningDays.add(toIstDayKey(inter.lastViewedAt));
    }
    if (inter.completedQuiz) {
      shortsChecked += 1;
      learningDays.add(toIstDayKey(inter.updatedAt));
      if (inter.quizCorrect) shortsQuizCorrect += 1;
    }
    if (inter.saved) shortsSaved += 1;
  }
  const bilingualCount =
    (shortsLangs.has("EN") ? 1 : 0) +
    (shortsLangs.has("HI") || shortsLangs.has("MIXED") ? 1 : 0);

  // Exams & Growth metrics
  const examsSubmitted = results.length;
  const examsPassed = results.filter((r) => r.passed).length;
  const highestExamPct = results.reduce((m, r) => Math.max(m, r.percentage), 0);
  const subjectsAbove90 = new Set(
    results
      .filter((r) => r.percentage >= 90 && r.exam?.subject?.name)
      .map((r) => subjectKey(r.exam!.subject!.name)),
  ).size;

  let consec90 = 0;
  let maxConsec90 = 0;
  let maxImprovePts = 0;
  let hadComebackPass = false;
  let hadFailed = false;
  let consecUp = 1;
  let maxConsecUp = examsSubmitted > 0 ? 1 : 0;
  let hadPersonalBestAfter3 = false;
  const monthAverages = new Map<string, number[]>();

  const resultsBySubject = new Map<string, number[]>();
  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    if (r.percentage >= 90) {
      consec90 += 1;
      if (consec90 > maxConsec90) maxConsec90 = consec90;
    } else {
      consec90 = 0;
    }
    if (!r.passed) hadFailed = true;
    else if (hadFailed) hadComebackPass = true;

    const sName = subjectKey(r.exam?.subject?.name || "General");
    const arr = resultsBySubject.get(sName) ?? [];
    arr.push(r.percentage);
    resultsBySubject.set(sName, arr);

    if (i > 0) {
      if (r.percentage > results[i - 1].percentage) {
        consecUp += 1;
        if (consecUp > maxConsecUp) maxConsecUp = consecUp;
      } else {
        consecUp = 1;
      }
      if (i >= 3) {
        const priorMax = Math.max(...results.slice(0, i).map((x) => x.percentage));
        if (r.percentage > priorMax) hadPersonalBestAfter3 = true;
      }
    }

    const ym = toIstDayKey(r.createdAt).slice(0, 7);
    const ymArr = monthAverages.get(ym) ?? [];
    ymArr.push(r.percentage);
    monthAverages.set(ym, ymArr);
  }

  for (const pcts of resultsBySubject.values()) {
    for (let i = 1; i < pcts.length; i += 1) {
      const diff = pcts[i] - pcts[i - 1];
      if (diff > maxImprovePts) maxImprovePts = diff;
    }
  }

  let window20Avg90 = false;
  if (results.length >= 20) {
    for (let i = 0; i <= results.length - 20; i += 1) {
      const avg =
        results.slice(i, i + 20).reduce((s, x) => s + x.percentage, 0) / 20;
      if (avg >= 90) {
        window20Avg90 = true;
        break;
      }
    }
  }

  let hasTransformation = false;
  if (results.length >= 6) {
    const firstHalfAvg =
      results.slice(0, 3).reduce((s, r) => s + r.percentage, 0) / 3;
    const latestAvg =
      results.slice(-3).reduce((s, r) => s + r.percentage, 0) / 3;
    if (firstHalfAvg < 50 && latestAvg >= 75) hasTransformation = true;
  }

  const orderedMonths = [...monthAverages.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  let monthsUpStreak = 1;
  let maxMonthsUpStreak = orderedMonths.length > 0 ? 1 : 0;
  for (let i = 1; i < orderedMonths.length; i += 1) {
    const prevAvg = orderedMonths[i - 1][1].reduce((s, v) => s + v, 0) / orderedMonths[i - 1][1].length;
    const curAvg = orderedMonths[i][1].reduce((s, v) => s + v, 0) / orderedMonths[i][1].length;
    if (curAvg > prevAvg) {
      monthsUpStreak += 1;
      if (monthsUpStreak > maxMonthsUpStreak) maxMonthsUpStreak = monthsUpStreak;
    } else {
      monthsUpStreak = 1;
    }
  }

  // Rank #1 exams count (when cohort >= 3)
  let examRank1Count = 0;
  if (results.length > 0) {
    const examIds = [...new Set(results.map((r) => r.examId))];
    const topResults = await prisma.result.groupBy({
      by: ["examId"],
      where: getEligibleResultWhereClause({ examId: { in: examIds } }),
      _max: { percentage: true },
      _count: { _all: true },
    });
    const maxByExam = new Map(
      topResults.map((row) => [
        row.examId,
        { maxPct: row._max.percentage ?? 0, count: row._count._all },
      ]),
    );
    for (const r of results) {
      const info = maxByExam.get(r.examId);
      if (info && info.count >= 3 && r.percentage >= info.maxPct) {
        examRank1Count += 1;
      }
    }
  }

  // Attendance streaks
  let attPresent = 0;
  let attStreak = 0;
  let maxAttStreak = 0;
  for (const row of attendanceRows) {
    if (row.status === "PRESENT" || row.status === "LATE") {
      attPresent += 1;
      attStreak += 1;
      if (attStreak > maxAttStreak) maxAttStreak = attStreak;
    } else if (row.status === "ABSENT") {
      attStreak = 0;
    }
  }

  const streaks = computeStreakMetrics(learningDays);
  const totalVerifiedActivities =
    examsSubmitted +
    homeworkCompleted +
    practiceAttempts.length +
    completedTopics +
    tutorQuestions +
    shortsChecked;

  // Map existing earned records including legacy badge mapping
  const persistedByKey = new Map<string, Date>();
  for (const b of existingBadges) {
    const mappedId = LEGACY_BADGE_MAP[b.badgeKey] ?? b.badgeKey;
    if (!persistedByKey.has(mappedId)) {
      persistedByKey.set(mappedId, b.earnedAt);
    }
  }

  // Mastered subject count (for badges 41..50)
  const masteredSubjectsSet = new Set<string>();
  for (const [subjKey, syl] of syllabusBySubject.entries()) {
    const subjPcts = resultsBySubject.get(subjKey) ?? [];
    if (syl.total > 0 && syl.completed === syl.total && subjPcts.length >= 3) {
      const avg = subjPcts.slice(-3).reduce((s, p) => s + p, 0) / 3;
      if (avg >= 85) masteredSubjectsSet.add(subjKey);
    }
  }

  // Evaluate base badges (Collections A..I and J 91..95)
  const evaluatedMap = new Map<string, EvaluatedTrophy>();

  function evaluateScalar(def: TrophyDefinition, cur: number, target: number): EvaluatedTrophy {
    const alreadyEarned = persistedByKey.has(def.id);
    const achieved = alreadyEarned || cur >= target;
    const progressPercent = Math.min(100, Math.round((Math.min(cur, target) / Math.max(1, target)) * 100));
    const state: TrophyProgressState = achieved
      ? "earned"
      : cur > 0
        ? "in_progress"
        : "locked";
    return {
      ...def,
      state,
      earned: achieved,
      earnedAt: persistedByKey.get(def.id)?.toISOString() ?? null,
      currentValue: cur,
      targetValue: target,
      progressPercent,
    };
  }

  for (const def of ACHIEVEMENT_CATALOG) {
    if (def.ordinal >= 96) continue; // Meta pass handles 96..100

    let ev: EvaluatedTrophy;
    switch (def.ruleKey) {
      case "verified_activities":
        ev = evaluateScalar(def, totalVerifiedActivities, def.threshold ?? 1);
        break;
      case "distinct_features":
        ev = evaluateScalar(def, usedFeatures.size, def.threshold ?? 5);
        break;
      case "syllabus_completed":
        ev = evaluateScalar(def, completedTopics, def.threshold ?? 1);
        break;
      case "exams_submitted":
        ev = evaluateScalar(def, examsSubmitted, def.threshold ?? 1);
        break;
      case "exams_passed":
        ev = evaluateScalar(def, examsPassed, def.threshold ?? 1);
        break;
      case "homework_completed":
        ev = evaluateScalar(def, homeworkCompleted, def.threshold ?? 1);
        break;
      case "homework_on_time":
        ev = evaluateScalar(def, homeworkOnTime, def.threshold ?? 5);
        break;
      case "homework_early":
        ev = evaluateScalar(def, homeworkEarly24h, def.threshold ?? 5);
        break;
      case "homework_on_time_streak":
        ev = evaluateScalar(def, longestOnTimeStreak, def.threshold ?? 20);
        break;
      case "homework_clean_slate":
        ev = evaluateScalar(def, homeworkCleanSlate, 1);
        break;
      case "homework_high_score_90":
        ev = evaluateScalar(def, homeworkScore90, def.threshold ?? 5);
        break;
      case "homework_high_score_100":
        ev = evaluateScalar(def, homeworkScore100, def.threshold ?? 5);
        break;
      case "tutor_questions":
        ev = evaluateScalar(def, tutorQuestions, def.threshold ?? 1);
        break;
      case "tutor_socratic":
        ev = evaluateScalar(def, tutorSocratic, def.threshold ?? 10);
        break;
      case "tutor_distinct_topics":
        ev = evaluateScalar(def, tutorTopics, def.threshold ?? 5);
        break;
      case "tutor_socratic_plus_notes":
        ev = evaluateScalar(def, tutorSocratic + notesTopics, def.threshold ?? 20);
        break;
      case "syllabus_notes":
        ev = evaluateScalar(def, notesTopics, def.threshold ?? 5);
        break;
      case "onboarding_completed":
        ev = evaluateScalar(def, onboardingDone ? 1 : 0, 1);
        break;
      case "shorts_checked":
        ev = evaluateScalar(def, shortsChecked, def.threshold ?? 1);
        break;
      case "shorts_viewed":
        ev = evaluateScalar(def, shortsViewed, def.threshold ?? 50);
        break;
      case "shorts_quiz_correct":
        ev = evaluateScalar(def, shortsQuizCorrect, def.threshold ?? 10);
        break;
      case "shorts_saved":
        ev = evaluateScalar(def, shortsSaved, def.threshold ?? 10);
        break;
      case "bilingual_shorts":
        ev = evaluateScalar(def, bilingualCount, 2);
        break;
      case "distinct_subjects":
        ev = evaluateScalar(def, distinctSubjects.size, def.threshold ?? 3);
        break;
      case "study_streak":
        ev = evaluateScalar(def, streaks.longestStreak, def.threshold ?? 3);
        break;
      case "distinct_study_days":
        ev = evaluateScalar(def, streaks.distinctStudyDays, def.threshold ?? 50);
        break;
      case "active_weeks":
        ev = evaluateScalar(def, streaks.activeWeeks3Days, def.threshold ?? 4);
        break;
      case "comeback_study":
        ev = evaluateScalar(def, streaks.hadSevenDayComeback ? 1 : 0, 1);
        break;
      case "exam_min_pct":
        ev = evaluateScalar(def, Math.round(highestExamPct), def.threshold ?? 60);
        break;
      case "subjects_above_90":
        ev = evaluateScalar(def, subjectsAbove90, def.threshold ?? 3);
        break;
      case "consecutive_exams_90":
        ev = evaluateScalar(def, maxConsec90, def.threshold ?? 5);
        break;
      case "window_20_avg_90":
        ev = evaluateScalar(def, window20Avg90 ? 20 : examsSubmitted, 20);
        if (!window20Avg90 && examsSubmitted >= 20) ev = { ...ev, earned: persistedByKey.has(def.id), state: persistedByKey.has(def.id) ? "earned" : "in_progress", progressPercent: 95 };
        break;
      case "subject_mastery": {
        const sKey = subjectKey(def.subjectScope || "");
        const syl = syllabusBySubject.get(sKey);
        if (!syl && !resultsBySubject.has(sKey)) {
          ev = {
            ...def,
            state: persistedByKey.has(def.id) ? "earned" : "not_applicable",
            earned: persistedByKey.has(def.id),
            earnedAt: persistedByKey.get(def.id)?.toISOString() ?? null,
            currentValue: null,
            targetValue: null,
            progressPercent: null,
          };
        } else {
          const mastered = masteredSubjectsSet.has(sKey);
          const examCount = (resultsBySubject.get(sKey) ?? []).length;
          ev = evaluateScalar(def, mastered ? 3 : Math.min(2, examCount), 3);
        }
        break;
      }
      case "mastered_subjects":
        ev = evaluateScalar(def, masteredSubjectsSet.size, def.threshold ?? 5);
        break;
      case "practice_correct":
        ev = evaluateScalar(def, everCorrectQuestions.size, def.threshold ?? 25);
        break;
      case "practice_streak":
        ev = evaluateScalar(def, longestPracticeStreak, def.threshold ?? 20);
        break;
      case "practice_precision_100":
        ev = evaluateScalar(
          def,
          precision100Achieved ? 100 : Math.min(99, firstAttemptTotal),
          100,
        );
        break;
      case "practice_papers_80":
        ev = evaluateScalar(def, practicePapers80, def.threshold ?? 5);
        break;
      case "practice_revised":
        ev = evaluateScalar(def, wrongThenRightQuestions.size, def.threshold ?? 25);
        break;
      case "syllabus_half_subject":
        ev = evaluateScalar(def, halfSubjectCount, 1);
        break;
      case "syllabus_full_subject":
        ev = evaluateScalar(def, fullSubjectCount, def.threshold ?? 1);
        break;
      case "exam_improve_any":
        ev = evaluateScalar(def, maxImprovePts > 0 ? 1 : 0, 1);
        break;
      case "exam_improve_pts":
        ev = evaluateScalar(def, Math.max(0, Math.round(maxImprovePts)), def.threshold ?? 10);
        break;
      case "exam_comeback":
        ev = evaluateScalar(def, hadComebackPass ? 1 : 0, 1);
        break;
      case "weak_topics_recovered":
        ev = evaluateScalar(def, 0, def.threshold ?? 5);
        break;
      case "personal_best_after_3":
        ev = evaluateScalar(def, hadPersonalBestAfter3 ? 1 : 0, 1);
        break;
      case "exam_consecutive_up":
        ev = evaluateScalar(def, maxConsecUp, def.threshold ?? 3);
        break;
      case "exam_transformation":
        ev = evaluateScalar(def, hasTransformation ? 1 : 0, 1);
        break;
      case "exam_3_months_up":
        ev = evaluateScalar(def, maxMonthsUpStreak, 3);
        break;
      case "attendance_streak":
        ev = evaluateScalar(def, maxAttStreak, def.threshold ?? 20);
        break;
      case "attendance_present":
        ev = evaluateScalar(def, attPresent, def.threshold ?? 30);
        break;
      case "leaderboard_top3":
        ev = evaluateScalar(def, persistedByKey.has(def.id) ? 1 : 0, 1);
        break;
      case "exam_rank_1":
        ev = evaluateScalar(def, examRank1Count, def.threshold ?? 1);
        break;
      default:
        ev = evaluateScalar(def, 0, def.threshold ?? 1);
    }

    evaluatedMap.set(def.id, ev);
  }

  // Meta trophies (96..100) fixed-point pass
  for (let pass = 0; pass < 3; pass += 1) {
    const earnedBaseIds = new Set(
      [...evaluatedMap.values()].filter((t) => t.earned).map((t) => t.id),
    );
    const coveredCollections = new Set(
      [...evaluatedMap.values()]
        .filter((t) => t.earned && t.collection !== "J")
        .map((t) => t.collection),
    );

    for (const def of ACHIEVEMENT_CATALOG.filter((d) => d.ordinal >= 96)) {
      const earnedExcludingSelf = [...earnedBaseIds].filter((id) => id !== def.id).length;
      if (def.id === "all_rounder") {
        evaluatedMap.set(def.id, evaluateScalar(def, coveredCollections.size, 9));
      } else if (def.id === "modern_learners_legend") {
        const hasAll99 = ACHIEVEMENT_CATALOG.filter((x) => x.ordinal < 100).every((x) =>
          earnedBaseIds.has(x.id),
        );
        evaluatedMap.set(def.id, evaluateScalar(def, hasAll99 ? 99 : earnedExcludingSelf, 99));
      } else {
        evaluatedMap.set(def.id, evaluateScalar(def, earnedExcludingSelf, def.threshold ?? 25));
      }
    }
  }

  const trophies = ACHIEVEMENT_CATALOG.map((def) => evaluatedMap.get(def.id)!);
  const newlyUnlocked: NewlyUnlockedTrophy[] = [];

  if (persist) {
    const nowIso = new Date().toISOString();
    const toPersist = trophies.filter((t) => t.earned && !persistedByKey.has(t.id));
    for (const item of toPersist) {
      await prisma.studentLearnBadge
        .upsert({
          where: {
            studentId_badgeKey: {
              studentId,
              badgeKey: item.id,
            },
          },
          create: {
            studentId,
            badgeKey: item.id,
            title: item.name,
            description: item.criterion,
          },
          update: {},
        })
        .catch(() => {});

      item.earnedAt = nowIso;
      newlyUnlocked.push({
        id: item.id,
        name: item.name,
        tier: item.tier,
        assetPath: item.assetPath,
        criterion: item.criterion,
      });
    }
  }

  const earnedCount = trophies.filter((t) => t.earned).length;
  const eligibleCount = trophies.filter((t) => t.state !== "not_applicable").length;

  return {
    trophies,
    newlyUnlocked,
    earnedCount,
    eligibleCount,
    studyMinutesTotal: studyMap.get(studentId) ?? 0,
  };
}
