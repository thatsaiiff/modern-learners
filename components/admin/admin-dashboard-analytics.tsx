"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Flame,
  Scale,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { AdminDashboardAtAGlance } from "@/lib/services/analytics.service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FlipCard } from "@/components/ui/flip-card";

interface AdminDashboardAnalyticsProps {
  data: AdminDashboardAtAGlance;
}

export function AdminDashboardAnalytics({ data }: AdminDashboardAnalyticsProps) {
  const [selectedExamIndex, setSelectedExamIndex] = useState<number>(
    data.examTrends.length > 0 ? data.examTrends.length - 1 : -1
  );
  const [selectedSubjectIdx, setSelectedSubjectIdx] = useState<number>(0);

  const trends = data.examTrends;
  const subjectsData = data.mostTestedSubjects;

  const subjectShortPrefix = (subjectName: string) => {
    const lower = subjectName.toLowerCase();
    if (lower.includes("phys")) return "PHY";
    if (lower.includes("chem")) return "CHEM";
    if (lower.includes("math")) return "MATH";
    if (lower.includes("bio")) return "BIO";
    if (lower.includes("comp") || lower.includes("java")) return "COMP";
    if (lower.includes("eng")) return "ENG";
    if (lower.includes("hist")) return "HIST";
    if (lower.includes("geo")) return "GEO";
    return subjectName.replace(/[^a-z]/gi, "").slice(0, 4).toUpperCase() || "SUB";
  };

  // Sequential test codes per subject: PHY1, PHY2, CHEM1, MATH1
  const subjectCounters = new Map<string, number>();
  const codedTrends = trends.map((exam) => {
    const prefix = subjectShortPrefix(exam.subjectName);
    const nextNum = (subjectCounters.get(prefix) ?? 0) + 1;
    subjectCounters.set(prefix, nextNum);
    return {
      ...exam,
      shortCode: `${prefix}${nextNum}`,
    };
  });

  const activeExam =
    selectedExamIndex >= 0 && selectedExamIndex < codedTrends.length
      ? codedTrends[selectedExamIndex]
      : codedTrends[codedTrends.length - 1] ?? null;

  const backlogItems = [
    {
      label: "Pending AI Evals",
      count: data.backlog.pendingAiCount,
      href: "/admin/evaluations",
      icon: Sparkles,
      tone: data.backlog.pendingAiCount > 0 ? "warning" : "success",
    },
    {
      label: "Pending Reviews",
      count: data.backlog.pendingReviewCount,
      href: "/admin/evaluations",
      icon: ClipboardCheck,
      tone: data.backlog.pendingReviewCount > 0 ? "warning" : "success",
    },
    {
      label: "Open Appeals",
      count: data.backlog.pendingAppealsCount,
      href: "/admin/appeals",
      icon: Scale,
      tone: data.backlog.pendingAppealsCount > 0 ? "danger" : "success",
    },
    {
      label: "Fee Dues",
      count: data.backlog.dueFeesCount,
      href: "/admin/fees",
      icon: Wallet,
      tone: data.backlog.dueFeesCount > 0 ? "warning" : "success",
    },
    {
      label: "Fee Receipts to Verify",
      count: data.backlog.submittedFeesCount,
      href: "/admin/fees",
      icon: Award,
      tone: data.backlog.submittedFeesCount > 0 ? "info" : "default",
    },
  ] as const;

  // Non-overlapping Donut / Pie & Bar chart geometry
  const piePalette = ["#f59e0b", "#10b981", "#0ea5e9", "#f43f5e", "#14b8a6", "#64748b"];
  const pieSubjects = subjectsData.filter((s) => (s.averagePercentage ?? 0) > 0 || s.attemptsCount > 0);
  const safeSubjectIdx = pieSubjects.length > 0 ? Math.min(selectedSubjectIdx, pieSubjects.length - 1) : -1;
  const activeSubjectSlice = safeSubjectIdx >= 0 ? pieSubjects[safeSubjectIdx] : null;
  const totalSubjectWeight = pieSubjects.reduce(
    (sum, s) => sum + Math.max(1, s.attemptsCount || 0),
    0
  );

  const avgPassOverall =
    trends.length > 0
      ? Number((trends.reduce((s, e) => s + e.passRate, 0) / trends.length).toFixed(1))
      : 0;

  const chartW = 540;
  const chartH = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 24;
  const padBottom = 34;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const slotW = codedTrends.length > 0 ? plotW / codedTrends.length : plotW;
  const barW = Math.min(34, Math.max(16, slotW * 0.52));

  const yForPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + plotH - (clamped / 100) * plotH;
  };

  return (
    <div className="space-y-6">
      {/* Actionable Queue Summary */}
      <section aria-labelledby="queue-summary-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 id="queue-summary-heading" className="text-title-sm font-extrabold text-ink-900">
            Actionable Queue Summary
          </h3>
          <span className="text-label font-semibold text-ink-500">Live operational backlog</span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {backlogItems.map((item) => {
            const Icon = item.icon;
            const toneClass =
              item.tone === "warning"
                ? "border-warning-border bg-warning-bg text-warning-fg"
                : item.tone === "danger"
                ? "border-danger-border bg-danger-bg text-danger-fg"
                : item.tone === "info"
                ? "border-info-border bg-info-bg text-info-fg"
                : item.tone === "success"
                ? "border-success-border bg-success-bg text-success-fg"
                : "border-ink-200 bg-surface-sunken text-ink-700";

            return (
              <Link key={item.label} href={item.href} className="block min-h-[44px]">
                <Card variant="interactive" className="h-full">
                  <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-control border ${toneClass}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="text-title-lg font-black tabular-nums text-ink-900">
                        {item.count}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-body-sm font-semibold text-ink-700">{item.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-500" aria-hidden="true" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Non-Overlapping KPI Dashboard: Pie Charts + Short-Code Exam Scores */}
      <Card>
        <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-brand-600" aria-hidden="true" />
                Subject &amp; Test Performance Overview
              </CardTitle>
              <CardDescription>
                Non-overlapping subject breakdown pie charts &amp; test-code averages (PHY1, CHEM1, MATH1)
              </CardDescription>
            </div>
          </div>

          {codedTrends.length > 0 && (() => {
            const latest = codedTrends[codedTrends.length - 1];
            const prev = codedTrends.length > 1 ? codedTrends[codedTrends.length - 2] : null;
            const delta = prev ? Number((latest.averagePercentage - prev.averagePercentage).toFixed(1)) : 0;
            const avgBatch = Number(
              (codedTrends.reduce((s, e) => s + e.averagePercentage, 0) / codedTrends.length).toFixed(1)
            );
            const totalGraded = codedTrends.reduce((s, e) => s + e.attemptsCount, 0);
            return (
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <FlipCard
                  ariaLabel="Flip Batch Mean KPI card for calculation formula"
                  front={
                    <div className="h-full rounded-control bg-surface-sunken px-3 py-2 border border-ink-100">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Batch Mean · Tap</p>
                      <p className="font-numeric text-title-sm font-extrabold tabular-nums text-ink-900">{avgBatch}%</p>
                    </div>
                  }
                  back={
                    <div className="h-full rounded-control bg-surface-raised px-3 py-2 border border-ink-200 flex flex-col justify-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Formula</p>
                      <p className="text-[11px] font-semibold text-ink-700 leading-tight">Mean % across {codedTrends.length} conducted exams</p>
                    </div>
                  }
                />
                <FlipCard
                  ariaLabel="Flip Mean Pass Rate KPI card for calculation formula"
                  front={
                    <div className="h-full rounded-control bg-surface-sunken px-3 py-2 border border-ink-100">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Mean Pass Rate · Tap</p>
                      <p className="font-numeric text-title-sm font-extrabold tabular-nums text-success-fg">{avgPassOverall}%</p>
                    </div>
                  }
                  back={
                    <div className="h-full rounded-control bg-surface-raised px-3 py-2 border border-ink-200 flex flex-col justify-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-success-fg">Threshold</p>
                      <p className="text-[11px] font-semibold text-ink-700 leading-tight">Share scoring ≥ exam pass mark</p>
                    </div>
                  }
                />
                <FlipCard
                  ariaLabel="Flip Graded Scripts KPI card for calculation details"
                  front={
                    <div className="h-full rounded-control bg-surface-sunken px-3 py-2 border border-ink-100">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Graded Scripts · Tap</p>
                      <p className="font-numeric text-title-sm font-extrabold tabular-nums text-ink-900">{totalGraded}</p>
                    </div>
                  }
                  back={
                    <div className="h-full rounded-control bg-surface-raised px-3 py-2 border border-ink-200 flex flex-col justify-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Sample Size</p>
                      <p className="text-[11px] font-semibold text-ink-700 leading-tight">Official eligible student submissions</p>
                    </div>
                  }
                />
                <FlipCard
                  ariaLabel="Flip Latest Delta KPI card for comparison details"
                  front={
                    <div className="h-full rounded-control bg-surface-sunken px-3 py-2 border border-ink-100">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Latest Delta · Tap</p>
                      <p className={`font-numeric text-title-sm font-extrabold tabular-nums ${delta >= 0 ? "text-success-fg" : "text-danger-fg"}`}>
                        {delta >= 0 ? `+${delta}%` : `${delta}%`}
                      </p>
                    </div>
                  }
                  back={
                    <div className="h-full rounded-control bg-surface-raised px-3 py-2 border border-ink-200 flex flex-col justify-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Sequence Shift</p>
                      <p className="text-[11px] font-semibold text-ink-700 leading-tight">{latest.shortCode} vs prior conducted test</p>
                    </div>
                  }
                />
              </div>
            );
          })()}

          {activeExam && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-control border border-ink-200 bg-surface-sunken px-3 py-2 text-body-sm">
              <Badge variant="outline" size="sm" className="font-numeric font-extrabold">
                {activeExam.shortCode}
              </Badge>
              <span className="font-bold text-ink-900">{activeExam.subjectName}</span>
              <span className="text-ink-500">·</span>
              <span className="font-numeric font-bold tabular-nums text-brand-700">
                Avg {activeExam.averagePercentage}%
              </span>
              <span className="font-numeric font-bold tabular-nums text-success-fg">
                Pass {activeExam.passRate}%
              </span>
              <span className="text-ink-500 truncate max-w-xs">({activeExam.title})</span>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          {codedTrends.length === 0 && pieSubjects.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-6 w-6 text-ink-400" aria-hidden="true" />}
              title="No exam data yet"
              description="Once students complete official assessments, subject pie charts and test code scores appear here."
            />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              {/* Left: Non-Overlapping Pie / Donut Charts (Subject Scores + Pass Split) */}
              <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
                {pieSubjects.length > 0 && (() => {
                  const R = 52;
                  const C = 2 * Math.PI * R;
                  let runningOffset = 0;
                  return (
                    <div className="rounded-control border border-ink-100 bg-surface-sunken p-4 flex flex-col gap-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-body-sm font-bold text-ink-900">Subject Scores Pie</h4>
                        <span className="text-label font-semibold text-ink-500">Subject &amp; Score</span>
                      </div>
                      <div className="flex flex-col sm:flex-row items-center gap-4">
                        <svg viewBox="0 0 140 140" className="w-32 h-32 shrink-0" role="img" aria-label="Subject score distribution pie chart">
                          <circle cx="70" cy="70" r={R} fill="none" stroke="currentColor" strokeWidth="18" className="text-ink-200/40" />
                          <g transform="rotate(-90 70 70)">
                            {pieSubjects.map((sub, i) => {
                              const weight = Math.max(1, sub.attemptsCount || 0) / Math.max(1, totalSubjectWeight);
                              const segLen = Math.max(4, weight * C - 3);
                              const dashOffset = -runningOffset;
                              runningOffset += weight * C;
                              const isSel = i === safeSubjectIdx;
                              return (
                                <circle
                                  key={sub.code}
                                  cx="70"
                                  cy="70"
                                  r={R}
                                  fill="none"
                                  stroke={piePalette[i % piePalette.length]}
                                  strokeWidth={isSel ? 21 : 17}
                                  strokeDasharray={`${segLen} ${C}`}
                                  strokeDashoffset={dashOffset}
                                  onClick={() => setSelectedSubjectIdx(i)}
                                  onMouseEnter={() => setSelectedSubjectIdx(i)}
                                  className="cursor-pointer transition-all duration-200"
                                />
                              );
                            })}
                          </g>
                          <text x="70" y="66" textAnchor="middle" fill="currentColor" className="text-ink-900 font-numeric text-title-sm font-black">
                            {activeSubjectSlice?.averagePercentage !== null && activeSubjectSlice?.averagePercentage !== undefined
                              ? `${activeSubjectSlice.averagePercentage}%`
                              : "—"}
                          </text>
                          <text x="70" y="82" textAnchor="middle" fill="currentColor" className="text-ink-500 text-[9px] font-bold">
                            {activeSubjectSlice ? subjectShortPrefix(activeSubjectSlice.name) : "AVG"}
                          </text>
                        </svg>

                        <ul className="w-full space-y-1.5">
                          {pieSubjects.map((sub, i) => {
                            const isSel = i === safeSubjectIdx;
                            return (
                              <li key={sub.code}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedSubjectIdx(i)}
                                  className={`w-full flex items-center justify-between gap-2 rounded-base px-2.5 py-1.5 text-left transition ${
                                    isSel ? "bg-surface-raised border border-ink-200" : "hover:bg-surface-raised/60"
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="h-2.5 w-2.5 rounded-pill shrink-0"
                                      style={{ backgroundColor: piePalette[i % piePalette.length] }}
                                    />
                                    <span className="text-caption font-bold text-ink-900 truncate">{sub.name}</span>
                                  </span>
                                  <span className="font-numeric text-caption font-extrabold tabular-nums text-ink-900 shrink-0">
                                    {sub.averagePercentage !== null ? `${sub.averagePercentage}%` : "—"}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </div>
                  );
                })()}

                {/* Second Pie: Batch Pass vs Needs Support Split */}
                {codedTrends.length > 0 && (() => {
                  const R = 42;
                  const C = 2 * Math.PI * R;
                  const passLen = (avgPassOverall / 100) * C;
                  return (
                    <div className="rounded-control border border-ink-100 bg-surface-sunken p-4 flex items-center gap-4">
                      <svg viewBox="0 0 110 110" className="w-24 h-24 shrink-0" role="img" aria-label="Overall pass rate pie chart">
                        <circle cx="55" cy="55" r={R} fill="none" stroke="#f43f5e" strokeWidth="14" strokeOpacity="0.28" />
                        <g transform="rotate(-90 55 55)">
                          <circle
                            cx="55"
                            cy="55"
                            r={R}
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="14"
                            strokeLinecap="round"
                            strokeDasharray={`${passLen} ${C}`}
                          />
                        </g>
                        <text x="55" y="53" textAnchor="middle" fill="currentColor" className="text-ink-900 font-numeric text-body font-black">
                          {avgPassOverall}%
                        </text>
                        <text x="55" y="67" textAnchor="middle" fill="currentColor" className="text-ink-500 text-[9px] font-bold">
                          PASS
                        </text>
                      </svg>
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-body-sm font-bold text-ink-900">Batch Pass Ratio</p>
                        <p className="text-caption text-emerald-500 font-bold tabular-nums">
                          Passed: {avgPassOverall}%
                        </p>
                        <p className="text-caption text-rose-400 font-bold tabular-nums">
                          Below Threshold: {Number((100 - avgPassOverall).toFixed(1))}%
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Right: Non-Overlapping Test Code Score Bars (PHY1, PHY2, CHEM1, MATH1) */}
              {codedTrends.length > 0 && (
                <div className="xl:col-span-7 rounded-control border border-ink-100 bg-surface-sunken p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-body-sm font-bold text-ink-900">Exam Scores by Test Code</h4>
                    <span className="text-label font-semibold text-ink-500">Tap any bar for details</span>
                  </div>
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${chartW} ${chartH}`}
                      role="img"
                      aria-label="Exam scores by short test code"
                      className="min-w-[380px] w-full h-auto"
                    >
                      {[0, 25, 50, 75, 100].map((tick) => {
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
                              x={padLeft - 6}
                              y={y + 4}
                              textAnchor="end"
                              fill="currentColor"
                              className="text-ink-500 font-numeric text-[10px]"
                            >
                              {tick}%
                            </text>
                          </g>
                        );
                      })}

                      {codedTrends.map((exam, idx) => {
                        const cx = padLeft + idx * slotW + slotW / 2;
                        const bx = cx - barW / 2;
                        const by = yForPct(exam.averagePercentage);
                        const bh = Math.max(4, padTop + plotH - by);
                        const isSelected = activeExam?.examId === exam.examId;

                        return (
                          <g
                            key={exam.examId}
                            tabIndex={0}
                            role="button"
                            aria-label={`${exam.shortCode} ${exam.subjectName}: average ${exam.averagePercentage}%`}
                            onClick={() => setSelectedExamIndex(idx)}
                            onMouseEnter={() => setSelectedExamIndex(idx)}
                            onFocus={() => setSelectedExamIndex(idx)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedExamIndex(idx);
                              }
                            }}
                            className="cursor-pointer outline-none"
                          >
                            <text
                              x={cx}
                              y={Math.max(12, by - 6)}
                              textAnchor="middle"
                              fill="currentColor"
                              className={`font-numeric text-[10px] font-extrabold ${
                                isSelected ? "text-amber-400" : "text-ink-600"
                              }`}
                            >
                              {Math.round(exam.averagePercentage)}%
                            </text>
                            <rect
                              x={bx}
                              y={by}
                              width={barW}
                              height={bh}
                              rx={7}
                              fill={isSelected ? "#facc15" : "currentColor"}
                              className={
                                isSelected
                                  ? "transition-colors duration-fast"
                                  : "text-ink-500/70 hover:text-ink-800 transition-colors duration-fast"
                              }
                            />
                            <text
                              x={cx}
                              y={chartH - 10}
                              textAnchor="middle"
                              fill="currentColor"
                              className={`font-numeric text-[11px] font-extrabold ${
                                isSelected ? "text-ink-900" : "text-ink-600"
                              }`}
                            >
                              {exam.shortCode}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Best / Top Performers & Needs Attention / Underperformers */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-success-fg" aria-hidden="true" />
                  Best / Top Performers
                </CardTitle>
                <CardDescription>Highest official average scores across active enrollments</CardDescription>
              </div>
              <Link
                href="/admin/leaderboard"
                className="inline-flex min-h-[44px] items-center text-body-sm font-bold text-brand-600 hover:text-brand-700"
              >
                Leaderboard <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {data.topPerformers.length === 0 ? (
              <EmptyState
                icon={<Award className="h-6 w-6 text-ink-400" aria-hidden="true" />}
                title="No official rankings yet"
                description="Top performers appear once official student results are recorded."
              />
            ) : (
              <ul className="space-y-2.5">
                {data.topPerformers.map((student, idx) => (
                  <li
                    key={student.studentId}
                    className="flex items-center justify-between gap-3 rounded-control border border-ink-200 bg-surface-sunken px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border border-success-border bg-success-bg font-numeric text-label font-extrabold tabular-nums text-success-fg">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-body font-bold text-ink-900">{student.name}</p>
                        <p className="truncate text-label font-semibold text-ink-500">
                          <span className="font-numeric">{student.studentCode}</span> · {student.className} ·{" "}
                          <span className="tabular-nums">{student.testsCount}</span> test
                          {student.testsCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-numeric text-title-sm font-extrabold tabular-nums text-success-fg">
                      {student.averagePercentage}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-warning-fg" aria-hidden="true" />
                  Needs Attention / Underperformers
                </CardTitle>
                <CardDescription>Students flagged for intervention or below threshold</CardDescription>
              </div>
              <Link
                href="/admin/analytics"
                className="inline-flex min-h-[44px] items-center text-body-sm font-bold text-brand-600 hover:text-brand-700"
              >
                Full analytics <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {data.underperformers.length === 0 ? (
              <EmptyState
                icon={<AlertTriangle className="h-6 w-6 text-success-fg" aria-hidden="true" />}
                title="No students flagged"
                description="All active students are currently above attention thresholds."
              />
            ) : (
              <ul className="space-y-2.5">
                {data.underperformers.map((student) => (
                  <li
                    key={student.studentId}
                    className="flex items-center justify-between gap-3 rounded-control border border-warning-border bg-warning-bg/40 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-body font-bold text-ink-900">{student.name}</p>
                        {student.topTrigger && (
                          <Badge variant="warning" size="sm">
                            {student.topTrigger}
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-label font-semibold text-ink-500">
                        <span className="font-numeric">{student.studentCode}</span> · {student.className} · Pass{" "}
                        <span className="tabular-nums">{student.passRate}%</span>
                      </p>
                    </div>
                    <span className="shrink-0 font-numeric text-title-sm font-extrabold tabular-nums text-danger-fg">
                      {student.averagePercentage}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Hardest Topics & Most Tested Subjects */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
            <CardTitle className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-danger-fg" aria-hidden="true" />
              Hardest Topics
            </CardTitle>
            <CardDescription>Topics with the lowest student answer accuracy</CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {data.hardestTopics.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-6 w-6 text-ink-400" aria-hidden="true" />}
                title="No topic accuracy data yet"
                description="Topic accuracy metrics populate as students submit graded questions."
              />
            ) : (
              <ul className="space-y-3">
                {data.hardestTopics.map((topic) => {
                  const pct = Math.max(0, Math.min(100, topic.accuracy));
                  const barTone =
                    pct < 50 ? "bg-danger-fg" : pct < 75 ? "bg-warning-fg" : "bg-success-fg";
                  const textTone =
                    pct < 50 ? "text-danger-fg" : pct < 75 ? "text-warning-fg" : "text-success-fg";

                  return (
                    <li key={`${topic.subjectName}-${topic.topic}`} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-body-sm font-bold text-ink-900">{topic.topic}</p>
                          <p className="text-label text-ink-500">
                            {topic.subjectName} ·{" "}
                            <span className="tabular-nums">
                              {topic.correctCount}/{topic.totalQuestions}
                            </span>{" "}
                            correct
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

        <Card>
          <CardHeader className="border-b border-ink-100 p-4 sm:p-5">
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-brand-600" aria-hidden="true" />
              Most Tested Subjects
            </CardTitle>
            <CardDescription>Exam volume, student attempts, and subject pass rates</CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {data.mostTestedSubjects.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-6 w-6 text-ink-400" aria-hidden="true" />}
                title="No subject testing data yet"
                description="Subject breakdown appears once exams are created and attempted."
              />
            ) : (
              <ul className="space-y-3">
                {data.mostTestedSubjects.map((subject) => {
                  const avg = subject.averagePercentage ?? 0;
                  return (
                    <li
                      key={subject.code}
                      className="rounded-control border border-ink-200 bg-surface-sunken p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-body font-bold text-ink-900">{subject.name}</p>
                        <p className="font-numeric text-body font-extrabold tabular-nums text-brand-700 shrink-0">
                          {subject.averagePercentage !== null ? `${subject.averagePercentage}%` : "—"}
                        </p>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-pill bg-surface-raised">
                        <div
                          className="h-full rounded-pill bg-brand-600"
                          style={{ width: `${Math.max(4, Math.min(100, avg))}%` }}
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
    </div>
  );
}
