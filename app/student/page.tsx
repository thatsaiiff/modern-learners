import React from "react";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentAssignedExams } from "@/lib/services/exam-assignment.service";
import {
  getStudentDashboardAnalytics,
  type StudentDashboardAnalytics,
} from "@/lib/services/analytics.service";
import { getStudentHomeworkOverview } from "@/lib/services/homework.service";
import { getStudentSyllabusOverview } from "@/lib/services/syllabus.service";
import { getStudentLearnFeed } from "@/lib/services/learn-feed.service";
import { ACHIEVEMENT_CATALOG } from "@/lib/achievements/catalog";
import { StudentHomeFeed } from "@/components/student/student-home-feed";

function getIstGreeting(date: Date): string {
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(date);
  const hour = Number.parseInt(hourStr, 10) || 12;
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function StudentDashboardPage() {
  const session = await getStudentSession();

  const emptyAnalytics: StudentDashboardAnalytics = {
    recentTrend: [],
    subjectMastery: [],
    attendance: { present: 0, absent: 0, late: 0, total: 0, rate: 0 },
    pendingFeeCycle: null,
  };

  const [assignedData, analytics, homeworkOverview, syllabusOverview, learnData] = session
    ? await Promise.all([
        getStudentAssignedExams(session.studentId),
        getStudentDashboardAnalytics(session.studentId),
        getStudentHomeworkOverview(session.studentId).catch(() => null),
        getStudentSyllabusOverview(session.studentId).catch(() => null),
        getStudentLearnFeed({
          studentId: session.studentId,
          classNumber: session.classNumber ?? 9,
          tab: "for_you",
          languageFilter: "all",
        }).catch(() => null),
      ])
    : [
        { available: [], upcoming: [], completed: [], expired: [] },
        emptyAnalytics,
        null,
        null,
        null,
      ];

  const firstName =
    (session?.name ?? "Student").trim().split(/\s+/)[0] || "Student";
  const greetingText = getIstGreeting(new Date());

  const pendingHomework = (homeworkOverview?.assignments ?? []).filter(
    (a) => a.status === "PENDING",
  );
  const pendingHwCount = pendingHomework.length;
  const nearestDueHours =
    pendingHomework.length > 0
      ? Math.max(
          0,
          Math.min(
            48,
            Math.round(
              (new Date(pendingHomework[0].dueAt).getTime() - Date.now()) /
                (60 * 60 * 1000),
            ),
          ),
        )
      : 0;

  const attendance = analytics.attendance;
  const feeCycle = analytics.pendingFeeCycle;
  const trend = analytics.recentTrend;
  const latestResult = trend.length > 0 ? trend[trend.length - 1] : null;
  const sylStats = syllabusOverview?.stats;

  const combinedHomeFeed = [
    ...(learnData?.feed ?? []),
    ...(learnData?.discoveryFeed ?? []),
  ].slice(0, 75);

  return (
    <StudentHomeFeed
      firstName={firstName}
      greetingText={greetingText}
      classNumber={session?.classNumber ?? 9}
      pendingHwCount={pendingHwCount}
      nearestDueHours={nearestDueHours}
      attendanceRate={attendance.rate}
      attendancePresent={attendance.present}
      attendanceTotal={attendance.total}
      latestScorePct={latestResult?.percentage ?? null}
      earnedBadgesCount={learnData?.badges?.length ?? 0}
      totalBadgesCount={ACHIEVEMENT_CATALOG.length}
      hasDueFee={Boolean(feeCycle?.hasDueFee)}
      isFeeLate={Boolean(feeCycle?.isLate)}
      openExams={assignedData.available}
      upcomingCount={assignedData.upcoming.length}
      completedExamCount={assignedData.completed.length}
      syllabusPct={sylStats?.completionRate ?? 0}
      completedTopics={sylStats?.completedCount ?? 0}
      totalTopics={sylStats?.totalTopics ?? 0}
      key={JSON.stringify([learnData?.setup?.selected, combinedHomeFeed.slice(0, 12).map((c) => c.id)])}
      feedState={!learnData ? "unavailable" : learnData.enabled ? "ready" : "paused"}
      setup={learnData?.setup ?? null}
      studyPosts={learnData?.studyPosts ?? []}
      suggestions={learnData?.suggestions ?? []}
      availableSubjects={learnData?.availableSubjects ?? []}
      initialFeed={combinedHomeFeed}
    />
  );
}
