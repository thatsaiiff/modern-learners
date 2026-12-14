import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentHomeworkOverview } from "@/lib/services/homework.service";
import { getStudentAssignedExams } from "@/lib/services/exam-assignment.service";
import { getStudentDashboardAnalytics } from "@/lib/services/analytics.service";
import { getStudentSyllabusOverview } from "@/lib/services/syllabus.service";
import { listPracticePapersForStudent } from "@/lib/services/practice-paper.service";

export interface StudentSearchItem {
  id: string;
  title: string;
  subtitle: string;
  category: "Results" | "Homework" | "Examinations" | "Syllabus" | "Practice" | "Learning tools";
  icon: "result" | "homework" | "exam" | "syllabus" | "practice" | "tutor" | "tool";
  href: string;
  keywords: string;
  priority: number;
}

export async function GET() {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [homeworkOverview, assignedExams, analytics, syllabusOverview, practicePapers] =
    await Promise.all([
      getStudentHomeworkOverview(session.studentId).catch(() => null),
      getStudentAssignedExams(session.studentId).catch(() => null),
      getStudentDashboardAnalytics(session.studentId).catch(() => null),
      getStudentSyllabusOverview(session.studentId).catch(() => null),
      listPracticePapersForStudent(session.studentId).catch(() => []),
    ]);

  const items: StudentSearchItem[] = [];

  // 1. Recent Results (most recent first)
  const recentTrend = analytics?.recentTrend ?? [];
  for (let i = recentTrend.length - 1; i >= 0; i -= 1) {
    const r = recentTrend[i];
    items.push({
      id: `result-${r.resultId}`,
      title: `${r.subjectName} — ${r.examTitle}`,
      subtitle: `Results · ${r.percentage}% (${r.isOfficial ? "Official" : "Provisional"})`,
      category: "Results",
      icon: "result",
      href: `/student/results/${r.resultId}`,
      keywords: `${r.subjectName} ${r.examTitle} result score marks ${r.percentage}`,
      priority: i === recentTrend.length - 1 ? 10 : 25,
    });
  }

  // 2. Homework Assignments (Pending first, then recent completed)
  const assignments = homeworkOverview?.assignments ?? [];
  const pendingHw = assignments.filter((a) => a.status === "PENDING");
  const otherHw = assignments.filter((a) => a.status !== "PENDING").slice(0, 6);
  for (const hw of [...pendingHw, ...otherHw]) {
    items.push({
      id: `hw-${hw.id}`,
      title: hw.title,
      subtitle: `${hw.subjectName} · Homework${hw.status === "PENDING" ? " · Pending" : ""}`,
      category: "Homework",
      icon: "homework",
      href: "/student/homework",
      keywords: `${hw.title} ${hw.subjectName} ${hw.topicTitle ?? ""} homework assignment`,
      priority: hw.status === "PENDING" ? 12 : 40,
    });
  }

  // 3. Assigned Examinations (Open first, then upcoming & completed)
  const openExams = assignedExams?.available ?? [];
  const upcomingExams = assignedExams?.upcoming ?? [];
  for (const exam of [...openExams, ...upcomingExams]) {
    items.push({
      id: `exam-${exam.examId}`,
      title: exam.title,
      subtitle: `${exam.subjectName} · Examination (${exam.durationMinutes} min)`,
      category: "Examinations",
      icon: "exam",
      href: `/student/exams/${exam.examId}`,
      keywords: `${exam.title} ${exam.subjectName} ${exam.chapterName ?? ""} exam test`,
      priority: 15,
    });
  }

  // 4. Syllabus Chapters
  const plans = syllabusOverview?.plans ?? [];
  for (const plan of plans) {
    for (const topic of plan.topics.slice(0, 20)) {
      items.push({
        id: `syl-${topic.id}`,
        title: topic.title,
        subtitle: `${plan.subjectName} · Syllabus (${topic.status.replace(/_/g, " ").toLowerCase()})`,
        category: "Syllabus",
        icon: "syllabus",
        href: "/student/syllabus",
        keywords: `${topic.title} ${plan.subjectName} syllabus chapter topic`,
        priority: 22,
      });
    }
  }

  // 5. Practice Studio Papers
  for (const paper of (practicePapers ?? []).slice(0, 12)) {
    items.push({
      id: `prac-${paper.id}`,
      title: paper.title,
      subtitle: `${paper.subjectName} · Practice Studio`,
      category: "Practice",
      icon: "practice",
      href: `/practice/${paper.id}`,
      keywords: `${paper.title} ${paper.subjectName} practice paper`,
      priority: 30,
    });
  }

  // 6. Core Navigation & Learning Tools
  const coreTools: StudentSearchItem[] = [
    {
      id: "tool-learn",
      title: "Shorts",
      subtitle: "Learning tools · Continuous syllabus-mapped videos & concept quizzes",
      category: "Learning tools",
      icon: "exam",
      href: "/student/learn",
      keywords: "shorts reels modern learn videos syllabus physics java maths hindi english",
      priority: 16,
    },
    {
      id: "tool-tutor",
      title: "AI Tutor",
      subtitle: "Learning tools · Step-by-step & Socratic mentor",
      category: "Learning tools",
      icon: "tutor",
      href: "/student/tutor",
      keywords: "ai tutor doubt mentor socratic java physics maths",
      priority: 18,
    },
    {
      id: "tool-practice",
      title: "Practice Studio",
      subtitle: "Learning tools · Create or import practice papers",
      category: "Learning tools",
      icon: "practice",
      href: "/practice",
      keywords: "practice studio generate import html paper",
      priority: 24,
    },
    {
      id: "tool-syllabus",
      title: "Syllabus & Study Planner",
      subtitle: "Learning tools · Track chapters and study timeline",
      category: "Learning tools",
      icon: "syllabus",
      href: "/student/syllabus",
      keywords: "syllabus study planner topics revision feynman",
      priority: 26,
    },
    {
      id: "tool-homework",
      title: "Homework",
      subtitle: "Learning tools · Pending & completed assignments",
      category: "Learning tools",
      icon: "homework",
      href: "/student/homework",
      keywords: "homework assignments pending due 48h",
      priority: 28,
    },
    {
      id: "tool-performance",
      title: "Performance Analytics",
      subtitle: "Progress · Subject mastery and score trend",
      category: "Learning tools",
      icon: "result",
      href: "/student/performance",
      keywords: "performance analytics score trend mastery chart",
      priority: 32,
    },
    {
      id: "tool-attendance",
      title: "Attendance",
      subtitle: "Progress · Daily check-in and register",
      category: "Learning tools",
      icon: "tool",
      href: "/student/attendance",
      keywords: "attendance present check in absent register",
      priority: 34,
    },
    {
      id: "tool-leaderboard",
      title: "Leaderboard",
      subtitle: "Progress · School and class standings",
      category: "Learning tools",
      icon: "tool",
      href: "/student/leaderboard",
      keywords: "leaderboard rank standings top scorer",
      priority: 36,
    },
    {
      id: "tool-results",
      title: "All Results",
      subtitle: "Progress · Official marks and graded scripts",
      category: "Learning tools",
      icon: "result",
      href: "/student/results",
      keywords: "results marks scorecard graded evaluation",
      priority: 38,
    },
    {
      id: "tool-fees",
      title: "Monthly Fees & Receipts",
      subtitle: "Account · View due cycle and UPI receipts",
      category: "Learning tools",
      icon: "tool",
      href: "/student/fees",
      keywords: "fees monthly upi payment receipt due",
      priority: 42,
    },
    {
      id: "tool-report-card",
      title: "Report Card",
      subtitle: "Account · Printable academic summary",
      category: "Learning tools",
      icon: "tool",
      href: "/student/report-card",
      keywords: "report card print academic transcript",
      priority: 44,
    },
    {
      id: "tool-profile",
      title: "Profile & Settings",
      subtitle: "Account · Photo, PIN, phone and email",
      category: "Learning tools",
      icon: "tool",
      href: "/student/profile",
      keywords: "profile settings pin change photo email phone",
      priority: 46,
    },
  ];

  items.push(...coreTools);
  items.sort((a, b) => a.priority - b.priority);

  return NextResponse.json({ items });
}
