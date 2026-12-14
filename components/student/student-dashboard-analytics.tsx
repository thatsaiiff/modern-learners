"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ListChecks,
  NotebookPen,
  Printer,
  Sparkles,
  TrendingUp,
  Trophy,
  Wallet,
} from "lucide-react";
import type { StudentDashboardAnalytics } from "@/lib/services/analytics.service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

interface StudentDashboardAnalyticsProps {
  analytics: StudentDashboardAnalytics;
  openExamsCount: number;
}

export function StudentDashboardAnalyticsView({
  analytics,
  openExamsCount,
}: StudentDashboardAnalyticsProps) {
  const trend = analytics.recentTrend;
  const [selectedIndex, setSelectedIndex] = useState<number>(
    trend.length > 0 ? trend.length - 1 : -1
  );

  const activePoint =
    selectedIndex >= 0 && selectedIndex < trend.length
      ? trend[selectedIndex]
      : trend[trend.length - 1] ?? null;

  const attendanceRate = analytics.attendance.rate;
  const attendanceVariant =
    analytics.attendance.total === 0
      ? "default"
      : attendanceRate >= 85
      ? "success"
      : attendanceRate >= 75
      ? "warning"
      : "danger";

  const feeCycle = analytics.pendingFeeCycle;

  // SVG chart dimensions
  const chartW = 540;
  const chartH = 200;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const yForPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + plotH - (clamped / 100) * plotH;
  };

  const xForIndex = (idx: number) => {
    if (trend.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (trend.length - 1)) * plotW;
  };

  const linePoints = trend
    .map((item, idx) => `${xForIndex(idx).toFixed(1)},${yForPct(item.percentage).toFixed(1)}`)
    .join(" ");

  const featureLinks = [
    {
      label: "Exams",
      subtitle: openExamsCount > 0 ? `${openExamsCount} open now` : "Assigned tests",
      href: "#open-exams",
      icon: BookOpen,
    },
    {
      label: "Practice",
      subtitle: "Self-paced drills",
      href: "/practice",
      icon: NotebookPen,
    },
    {
      label: "Syllabus",
      subtitle: "Topic tracker",
      href: "/student/syllabus",
      icon: ListChecks,
    },
    {
      label: "AI Tutor",
      subtitle: "Step-by-step help",
      href: "/student/tutor",
      icon: Sparkles,
    },
    {
      label: "Attendance",
      subtitle: analytics.attendance.total > 0 ? `${attendanceRate}% present` : "Class register",
      href: "/student/attendance",
      icon: CalendarCheck2,
    },
    {
      label: "Performance",
      subtitle: "Deep analytics",
      href: "/student/performance",
      icon: BarChart3,
    },
    {
      label: "Results",
      subtitle: "Marks & reviews",
      href: "/student/results",
      icon: Award,
    },
    {
      label: "Leaderboard",
      subtitle: "Class standings",
      href: "/student/leaderboard",
      icon: Trophy,
    },
    {
      label: "Report Card",
      subtitle: "Printable summary",
      href: "/student/report-card",
      icon: Printer,
    },
    {
      label: "Fees",
      subtitle: feeCycle?.hasDueFee ? "Payment due" : "Status & receipts",
      href: "/student/fees",
      icon: Wallet,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Attendance & Fee Due Summary Pills */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link href="/student/attendance" className="block min-h-[44px]">
          <Card variant="interactive" className="h-full">
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-brand-200 bg-brand-50 text-brand-700">
                  <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
                    Attendance
                  </p>
                  <p className="truncate text-body font-bold text-ink-900">
                    {analytics.attendance.total > 0 ? (
                      <>
                        <span className="font-numeric tabular-nums">{attendanceRate}%</span>{" "}
                        <span className="text-body-sm font-normal text-ink-500 tabular-nums">
                          ({analytics.attendance.present}/{analytics.attendance.total} present
                          {analytics.attendance.late > 0 ? `, ${analytics.attendance.late} late` : ""})
                        </span>
                      </>
                    ) : (
                      "No attendance marked yet"
                    )}
                  </p>
                </div>
              </div>
              <Badge variant={attendanceVariant} size="sm">
                {analytics.attendance.total === 0 ? "Register" : `${attendanceRate}%`}
              </Badge>
            </CardContent>
          </Card>
        </Link>

        <Link href="/student/fees" className="block min-h-[44px]">
          <Card variant="interactive" className="h-full">
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control border ${
                    feeCycle?.hasDueFee
                      ? feeCycle.isLate
                        ? "border-danger-border bg-danger-bg text-danger-fg"
                        : "border-warning-border bg-warning-bg text-warning-fg"
                      : "border-success-border bg-success-bg text-success-fg"
                  }`}
                >
                  <Wallet className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
                    Monthly Fees
                  </p>
                  <p className="truncate text-body font-bold text-ink-900">
                    {feeCycle?.hasDueFee
                      ? `Cycle ${feeCycle.billingMonth ?? "Upcoming"} · Amount hidden until UPI`
                      : "No pending fee due"}
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  feeCycle?.hasDueFee ? (feeCycle.isLate ? "danger" : "warning") : "success"
                }
                size="sm"
              >
                {feeCycle?.hasDueFee ? (feeCycle.isLate ? "Overdue • Pay" : "Due • Pay") : "Up to date"}
              </Badge>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Recent Score Trend SVG Chart & Subject Mastery Bars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  Recent Score Trend
                </CardTitle>
                <CardDescription>
                  Your latest exam scores across official and provisional submissions
                </CardDescription>
              </div>
              <Link
                href="/student/performance"
                className="inline-flex min-h-[44px] items-center text-body-sm font-bold text-brand-600 hover:text-brand-700"
              >
                Details <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {activePoint && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-control border border-ink-200 bg-surface-sunken px-3 py-2 text-body-sm">
                <div className="min-w-0">
                  <span className="font-bold text-ink-900">{activePoint.examTitle}</span>
                  <span className="text-ink-500"> · {activePoint.subjectName}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={activePoint.isOfficial ? "success" : "warning"} size="sm">
                    {activePoint.isOfficial ? "Official" : "Provisional"}
                  </Badge>
                  <span className="font-numeric font-extrabold tabular-nums text-brand-700">
                    {activePoint.percentage}%
                  </span>
                  <Link
                    href={`/student/results/${activePoint.resultId}`}
                    className="font-bold text-brand-600 hover:text-brand-700"
                  >
                    View
                  </Link>
                </div>
              </div>
            )}
          </CardHeader>

          <CardContent className="p-4 sm:p-5">
            {trend.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="h-6 w-6 text-ink-400" aria-hidden="true" />}
                title="No exam results yet"
                description="Your score trajectory will appear here once you complete your first exam."
              />
            ) : (
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  role="img"
                  aria-label="Recent exam score percentage trend"
                  className="min-w-[360px] w-full h-auto"
                >
                  {[0, 50, 100].map((tick) => {
                    const y = yForPct(tick);
                    return (
                      <g key={tick}>
                        <line
                          x1={padLeft}
                          x2={chartW - padRight}
                          y1={y}
                          y2={y}
                          stroke="currentColor"
                          strokeDasharray={tick === 0 ? undefined : "4 4"}
                          className="text-ink-200"
                        />
                        <text
                          x={padLeft - 8}
                          y={y + 4}
                          textAnchor="end"
                          fill="currentColor"
                          className="text-ink-500 font-numeric text-label"
                        >
                          {tick}%
                        </text>
                      </g>
                    );
                  })}

                  {trend.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={linePoints}
                      className="text-brand-600"
                    />
                  )}

                  {trend.map((item, idx) => {
                    const cx = xForIndex(idx);
                    const cy = yForPct(item.percentage);
                    const isSelected = activePoint?.resultId === item.resultId;
                    const shortTitle =
                      item.examTitle.length > 10
                        ? `${item.examTitle.slice(0, 9)}…`
                        : item.examTitle;

                    return (
                      <g
                        key={item.resultId}
                        tabIndex={0}
                        role="button"
                        aria-label={`${item.examTitle}: ${item.percentage}%`}
                        onClick={() => setSelectedIndex(idx)}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onFocus={() => setSelectedIndex(idx)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedIndex(idx);
                          }
                        }}
                        className="cursor-pointer outline-none"
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? 7 : 5}
                          fill="currentColor"
                          className={isSelected ? "text-brand-700" : "text-brand-500"}
                        />
                        <text
                          x={cx}
                          y={chartH - 10}
                          textAnchor="middle"
                          fill="currentColor"
                          className="text-ink-500 text-label font-semibold"
                        >
                          {shortTitle}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-brand-600" aria-hidden="true" />
              Subject Mastery
            </CardTitle>
            <CardDescription>Average score and pass rate by subject</CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {analytics.subjectMastery.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-6 w-6 text-ink-400" aria-hidden="true" />}
                title="No subject mastery data yet"
                description="Complete exams across subjects to track your subject-wise mastery."
              />
            ) : (
              <ul className="space-y-3">
                {analytics.subjectMastery.map((subj) => {
                  const pct = Math.max(0, Math.min(100, subj.averagePercentage));
                  const barTone =
                    pct >= 80 ? "bg-success-fg" : pct >= 60 ? "bg-brand-600" : "bg-warning-fg";
                  const textTone =
                    pct >= 80 ? "text-success-fg" : pct >= 60 ? "text-brand-700" : "text-warning-fg";

                  return (
                    <li key={subj.subjectCode} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-body-sm font-bold text-ink-900">
                            {subj.subjectName}
                          </p>
                          <p className="text-label text-ink-500 tabular-nums">
                            {subj.testsCount} test{subj.testsCount === 1 ? "" : "s"} · Pass{" "}
                            {subj.passRate}%
                          </p>
                        </div>
                        <span className={`shrink-0 font-numeric text-body font-extrabold tabular-nums ${textTone}`}>
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-pill bg-surface-sunken">
                        <div
                          className={`h-full rounded-pill ${barTone}`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* All Features Hub */}
      <section aria-labelledby="all-features-hub" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="all-features-hub" className="text-title-sm font-extrabold text-ink-900">
            All Features Hub
          </h2>
          <span className="text-label font-semibold text-ink-500">Everything in your portal</span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {featureLinks.map((feature) => {
            const Icon = feature.icon;
            return (
              <Link key={feature.label} href={feature.href} className="block min-h-[44px]">
                <Card variant="interactive" className="h-full">
                  <CardContent className="flex h-full flex-col justify-between gap-2.5 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-brand-200 bg-brand-50 text-brand-700">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-body font-bold text-ink-900">{feature.label}</p>
                      <p className="truncate text-label text-ink-500">{feature.subtitle}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
