"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  BarChart3,
  Users,
  AlertTriangle,
  Sparkles,
  BookOpen,
  ArrowRight,
  TrendingUp,
  Percent,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StudentAttentionProfile } from "@/lib/services/analytics.service";

interface AdminAnalyticsOverviewData {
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
  classBreakdown: Array<{
    classNumber: number;
    className: string;
    studentsCount: number;
    testsCount: number;
    averagePercentage: number | null;
    passRate: number | null;
  }>;
  subjectBreakdown: Array<{
    code: string;
    name: string;
    testsCount: number;
    averagePercentage: number | null;
    passRate: number | null;
  }>;
  recentOfficialResultsCount: number;
}

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminAnalyticsOverviewData | null>(null);
  const [attentionStudents, setAttentionStudents] = useState<StudentAttentionProfile[]>([]);
  const [aiUsage, setAiUsage] = useState<{
    currentMonthSpendUsd: number;
    config: { monthlyBudgetUsd: number; dailyTutorLimit: number };
    budgetUtilizationPercent: number;
    totalEvaluationCalls: number;
    totalTutorMessages: number;
    totalTutorTokens: number;
    totalSyllabusPlans: number;
    omnirouteConfigured: boolean;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /**
   * Load failure, surfaced rather than swallowed.
   *
   * This previously did `console.error(...)`, leaving `data` null — and the page
   * then rendered the zero-filled KPI fallback BELOW as if it were real. An admin
   * would read "0 students, 0 exams, 0% pass rate" as a genuine finding rather
   * than as a failed request, which is materially worse than an empty screen:
   * a fabricated zero is actionable in a way a real number is.
   */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    async function loadAnalytics() {
      try {
        setIsLoading(true);
        const [ovRes, attRes, aiRes] = await Promise.all([
          fetch("/api/analytics/admin/overview"),
          fetch("/api/analytics/admin/needs-attention"),
          fetch("/api/admin/ai-usage"),
        ]);

        const ovData = await ovRes.json();
        const attData = await attRes.json();
        let aiJson: { success?: boolean; data?: typeof aiUsage } = {};
        try {
          aiJson = await aiRes.json();
        } catch {
          aiJson = {};
        }

        if (!ovRes.ok || !ovData.success) {
          throw new Error(ovData.error || "Could not load the analytics overview.");
        }

        setLoadError(null);
        setData(ovData.data);
        // The needs-attention list is supplementary: a failure here must not blank
        // out the overview, which is the load-bearing part of this page.
        if (attData.success) setAttentionStudents(attData.students);
        if (aiJson.success && aiJson.data) setAiUsage(aiJson.data);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load analytics.");
      } finally {
        setIsLoading(false);
      }
    }
    loadAnalytics();
  }, [reloadNonce]);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingState label="Calculating academic analytics..." />
      </div>
    );
  }

  // Refuse to render the zero-filled fallback as though it were data.
  if (loadError || !data) {
    return (
      <ErrorState
        title="Could not load analytics"
        description={loadError || "The analytics overview did not return any data."}
        onRetry={() => {
          setIsLoading(true);
          setReloadNonce((n) => n + 1);
        }}
        retryLabel="Retry"
      />
    );
  }

  // `data` is guaranteed non-null by the error branch above, so these are read
  // directly. A `data?.kpis || { ...zeros }` fallback would reintroduce the exact
  // trap that was just removed: a future edit that reorders the guards would
  // quietly render zeros as real findings again.
  const kpis = data.kpis;
  const classBreakdown = data.classBreakdown;
  const subjectBreakdown = data.subjectBreakdown;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <BarChart3 className="h-6 w-6 mr-2 text-brand-600" />
            Performance Analytics & Intelligence
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Authoritative metrics aggregated across official examinations, subjects, topics and classes
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Batch Average
            </span>
            <Percent className="h-4 w-4 text-brand-600" />
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-display font-extrabold text-ink-900">
              {kpis.averagePercentage ? `${kpis.averagePercentage}%` : "—"}
            </div>
            <p className="text-body-sm text-ink-400 mt-1">Official test average</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Overall Pass Rate
            </span>
            <TrendingUp className="h-4 w-4 text-success-fg" />
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-display font-extrabold text-success-fg">
              {kpis.overallPassRate ? `${kpis.overallPassRate}%` : "—"}
            </div>
            <p className="text-body-sm text-ink-400 mt-1">Threshold: ≥80%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Outstanding (≥95%)
            </span>
            <Sparkles className="h-4 w-4 text-warning-fg" />
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-display font-extrabold text-warning-fg">
              {kpis.outstandingStudentsCount || 0}
            </div>
            <p className="text-body-sm text-ink-400 mt-1">OP / Outstanding tests</p>
          </CardContent>
        </Card>

        <Card className={attentionStudents.length > 0 ? "border-warning-border bg-warning-bg/20" : ""}>
          <CardHeader className="p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Needs Attention
            </span>
            <AlertTriangle className="h-4 w-4 text-warning-fg" />
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-display font-extrabold text-warning-fg">
              {attentionStudents.length}
            </div>
            <p className="text-body-sm text-ink-400 mt-1">Rule-triggered alerts</p>
          </CardContent>
        </Card>
      </div>

      {/* Needs Attention Section */}
      <div id="attention" className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-title-sm font-bold text-ink-900 flex items-center">
            <AlertTriangle className="h-5 w-5 mr-2 text-warning-fg" />
            Students Requiring Academic Attention ({attentionStudents.length})
          </h3>
          <span className="text-body-sm text-ink-500">Transparent Rule-Based Signals</span>
        </div>

        {attentionStudents.length === 0 ? (
          <Card className="p-8 text-center bg-success-bg/40 border-success-border text-ink-500">
            <Sparkles className="h-8 w-8 mx-auto text-success-fg mb-2" />
            <p className="font-bold text-body text-ink-900">No Attention Alerts Triggered</p>
            <p className="text-body-sm text-ink-500 mt-0.5">
              All active students are performing above the configured intervention thresholds.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {attentionStudents.map((stu) => (
              <Card key={stu.studentId} className="border-warning-border shadow-raised hover:border-warning-border transition">
                <CardHeader className="p-4 pb-2 border-b border-warning-border flex flex-row items-center justify-between">
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="font-bold text-body text-ink-900">{stu.name}</h4>
                      <Badge variant="info">Class {stu.classNumber}</Badge>
                    </div>
                    <span className="text-body-sm font-mono text-ink-500">
                      Roll: {stu.rollNumber} • {stu.studentCode}
                    </span>
                  </div>
                  <Link href={`/admin/students/${stu.studentId}`}>
                    <Button size="sm" variant="outline" className="text-body-sm h-8 px-2.5">
                      Profile <ArrowRight className="h-3 w-3 ml-1" />
                    </Button>
                  </Link>
                </CardHeader>
                <CardContent className="p-4 space-y-2.5">
                  <div className="text-body-sm font-semibold text-ink-500">
                    Average: <strong className="text-ink-900">{stu.averagePercentage}%</strong> • Pass Rate:{" "}
                    <strong className="text-ink-900">{stu.passRate}%</strong> ({stu.testsCount} tests)
                  </div>
                  <div className="space-y-1.5 pt-1">
                    {stu.triggers.map((trig, idx: number) => (
                      <div
                        key={idx}
                        className="p-2 rounded-base bg-warning-bg/80 border border-warning-border text-body-sm text-warning-fg flex items-start space-x-2"
                      >
                        <span className="h-1.5 w-1.5 rounded-pill bg-warning-fg shrink-0 mt-1.5" />
                        <div>
                          <strong className="block leading-tight">{trig.title}</strong>
                          <span className="text-ink-500 leading-tight">{trig.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Class and Subject Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Class Performance Table */}
        <Card>
          <CardHeader className="p-5 border-b border-ink-100 flex flex-row items-center justify-between">
            <CardTitle className="text-body-md font-bold flex items-center">
              <Users className="h-4 w-4 mr-2 text-brand-600" />
              Class-wise Academic Performance
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {/*
             * Scroll container. This was the only admin table without one,
             * so at 360px the overflow applied to the whole page rather than
             * the table — pushing the sidebar off-screen and breaking layout.
             */}
            <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th scope="col" className="px-4 py-3">Class</th>
                  <th scope="col" className="px-4 py-3">Students</th>
                  <th scope="col" className="px-4 py-3">Tests</th>
                  <th scope="col" className="px-4 py-3">Average %</th>
                  <th scope="col" className="px-4 py-3">Pass Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {classBreakdown.map((cls) => (
                  <tr key={cls.classNumber} className="hover:bg-surface-sunken transition">
                    <td className="px-4 py-3.5 font-bold text-ink-900">{cls.className}</td>
                    <td className="px-4 py-3.5 font-medium text-ink-700">{cls.studentsCount}</td>
                    <td className="px-4 py-3.5 font-medium text-ink-700">{cls.testsCount}</td>
                    <td className="px-4 py-3.5 font-bold text-brand-600">
                      {cls.averagePercentage !== null ? `${cls.averagePercentage}%` : "—"}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-ink-900">
                      {cls.passRate !== null ? `${cls.passRate}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </CardContent>
        </Card>

        {/* Subject Performance Breakdown */}
        <Card>
          <CardHeader className="p-5 border-b border-ink-100 flex flex-row items-center justify-between">
            <CardTitle className="text-body-md font-bold flex items-center">
              <BookOpen className="h-4 w-4 mr-2 text-brand-600" />
              Subject Performance Heatmap
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            {subjectBreakdown.map((sub) => (
              <div key={sub.code} className="space-y-1.5 text-body-sm">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-ink-900">{sub.name}</span>
                  <div className="space-x-3 text-ink-500">
                    <span>
                      Avg: <strong className="text-brand-600">{sub.averagePercentage !== null ? `${sub.averagePercentage}%` : "—"}</strong>
                    </span>
                    <span>
                      Pass: <strong className="text-success-fg">{sub.passRate !== null ? `${sub.passRate}%` : "—"}</strong>
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full bg-surface-sunken rounded-pill overflow-hidden">
                  <div
                    className="h-full bg-brand-600 rounded-pill transition-all"
                    style={{ width: `${sub.averagePercentage || 0}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* AI Cost Accounting & OmniRoute Quota Analytics (Phase AI-01K) */}
      {aiUsage && (
        <Card>
          <CardHeader className="p-5 border-b border-ink-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-body-md font-bold flex items-center">
              <Sparkles className="h-4 w-4 mr-2 text-brand-600" />
              OmniRoute AI Cost &amp; Quota Accounting
            </CardTitle>
            <Badge variant={aiUsage.omnirouteConfigured ? "success" : "warning"}>
              {aiUsage.omnirouteConfigured ? "OmniRoute Connected" : "OmniRoute Key Not Set"}
            </Badge>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-label font-semibold uppercase text-ink-500">Month AI Spend</p>
              <p className="text-title-lg font-extrabold text-ink-900 tabular-nums mt-1">
                ${aiUsage.currentMonthSpendUsd.toFixed(2)}
              </p>
              <p className="text-label text-ink-500">
                {aiUsage.budgetUtilizationPercent}% of ${aiUsage.config.monthlyBudgetUsd} budget
              </p>
            </div>
            <div>
              <p className="text-label font-semibold uppercase text-ink-500">AI Evaluations</p>
              <p className="text-title-lg font-extrabold text-brand-600 tabular-nums mt-1">
                {aiUsage.totalEvaluationCalls}
              </p>
              <p className="text-label text-ink-500">Subjective proposals</p>
            </div>
            <div>
              <p className="text-label font-semibold uppercase text-ink-500">AI Tutor Replies</p>
              <p className="text-title-lg font-extrabold text-ink-900 tabular-nums mt-1">
                {aiUsage.totalTutorMessages}
              </p>
              <p className="text-label text-ink-500">
                {aiUsage.totalTutorTokens.toLocaleString()} tokens used
              </p>
            </div>
            <div>
              <p className="text-label font-semibold uppercase text-ink-500">Syllabus Plans</p>
              <p className="text-title-lg font-extrabold text-success-fg tabular-nums mt-1">
                {aiUsage.totalSyllabusPlans}
              </p>
              <p className="text-label text-ink-500">
                Quota: {aiUsage.config.dailyTutorLimit}/day per student
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
