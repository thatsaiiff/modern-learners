"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  IndianRupee,
  Layers,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import type { StudentAttentionProfile } from "@/lib/services/analytics.service";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

export interface OverviewOverviewData {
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
  telemetrySummary?: {
    bySection: Array<{ section: string; minutes: number; events: number }>;
    recentEvents: Array<{
      id: string;
      studentName: string;
      studentCode: string;
      section: string;
      route: string;
      eventType: string;
      durationSeconds: number;
      createdAt: string;
    }>;
  } | null;
}

export interface AiUsageSummary {
  currentMonthSpendUsd: number;
  config: { monthlyBudgetUsd: number; dailyTutorLimit: number };
  budgetUtilizationPercent: number;
  totalEvaluationCalls: number;
  totalTutorMessages: number;
  totalTutorTokens: number;
  totalSyllabusPlans: number;
  omnirouteConfigured: boolean;
}

export interface IntelligencePayload {
  filters: {
    range: string;
    classNumber: number | null;
    subjectCode: string | null;
    passingThreshold: number;
    timezone: string;
  };
  availableClasses: Array<{ classNumber: number; name: string }>;
  availableSubjects: Array<{ code: string; name: string }>;
  overview: {
    activeStudents: number;
    retentionRatePct: number | null;
    meanScore: number | null;
    medianScore: number | null;
    scoreDeltaPp: number | null;
    passRate: number | null;
    passDeltaPp: number | null;
    participationRate: number | null;
    attendanceRate: number | null;
    hwCompletionPct: number | null;
    activeLearnersCount: number;
    verifiedInr: number;
    outstandingInr: number;
    collectionRatePct: number | null;
    interventionsOpenCount: number;
    sampleSizes: {
      results: number;
      assignments: number;
      attendance: number;
      homework: number;
    };
  };
  briefing: Array<{
    id: string;
    severity: "info" | "warning" | "critical" | "positive";
    title: string;
    detail: string;
    href: string;
    actionLabel: string;
  }>;
  distribution: {
    total: number;
    mean: number | null;
    median: number | null;
    min: number | null;
    max: number | null;
    stdDev: number | null;
    bands: Array<{ label: string; count: number; sharePct: number }>;
  };
  funnel: Array<{ stage: string; count: number; conversionPct: number | null }>;
  heatmap: {
    classes: string[];
    rows: Array<{
      topic: string;
      subjectName: string;
      overallPct: number | null;
      cells: Array<{
        className: string;
        masteryPct: number | null;
        band: string;
        questionsCount: number;
        studentsCount: number;
        examsCount: number;
      }>;
    }>;
  };
  questionAnalytics: Array<{
    key: string;
    questionText: string;
    subjectName: string;
    examTitle: string;
    topic: string;
    attempts: number;
    answered: number;
    skipped: number;
    correct: number;
    facilityIndex: number;
    facilityPct: number;
    skipRatePct: number;
    flaggedForReview: boolean;
  }>;
  attendance: {
    rate: number | null;
    totalRecords: number;
    lowAttendanceStudents: Array<{
      studentId: string;
      name: string;
      studentCode: string;
      className: string;
      totalSessions: number;
      rate: number;
      maxConsecutiveAbsent: number;
    }>;
  };
  finance: {
    verifiedInr: number;
    pendingVerificationInr: number;
    outstandingInr: number;
    billedInr: number;
    collectionRatePct: number | null;
    ageingBuckets: {
      notDue: { count: number; amount: number };
      days1to7: { count: number; amount: number };
      days8to15: { count: number; amount: number };
      days16to30: { count: number; amount: number };
      over30: { count: number; amount: number };
    };
  };
  interventions: Array<{
    studentId: string;
    name: string;
    studentCode: string;
    rollNumber: string;
    className: string;
    averagePercentage: number;
    passRate: number;
    testsCount: number;
    triggers: Array<{ code: string; title: string; detail: string; severity: string }>;
    workflowStatus: string;
    note: string | null;
    followUpDate: string | null;
  }>;
}

const formatInrClient = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(n));

const heatmapCellStyle = (band: string): React.CSSProperties => {
  switch (band) {
    case "CRITICAL":
      return {
        background: "var(--adm-danger-bg)",
        color: "var(--adm-danger-fg)",
        borderColor: "var(--adm-danger-border)",
      };
    case "NEEDS_IMPROVEMENT":
    case "DEVELOPING":
      return {
        background: "var(--adm-gold-soft)",
        color: "var(--adm-gold)",
        borderColor: "var(--adm-gold-border)",
      };
    case "PROFICIENT":
    case "ADVANCED":
      return {
        background: "var(--adm-success-bg)",
        color: "var(--adm-success-fg)",
        borderColor: "var(--adm-success-border)",
      };
    default:
      return {
        background: "var(--adm-bg)",
        color: "var(--adm-muted)",
        borderColor: "var(--adm-border)",
      };
  }
};

type AnalyticsWorkspaceTab = "overview" | "learning" | "activity" | "finance";

export function InstitutionalIntelligenceView({
  overviewData,
  attentionStudents = [],
  aiUsage = null,
}: {
  overviewData?: OverviewOverviewData;
  attentionStudents?: StudentAttentionProfile[];
  aiUsage?: AiUsageSummary | null;
}) {
  const toast = useToast();
  const [workspaceTab, setWorkspaceTab] = useState<AnalyticsWorkspaceTab>("overview");
  const [range, setRange] = useState("all");
  const [classNumber, setClassNumber] = useState("");
  const [subjectCode, setSubjectCode] = useState("ALL");
  const [passingThreshold, setPassingThreshold] = useState("80");
  const [data, setData] = useState<IntelligencePayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedCell, setSelectedCell] = useState<{
    topic: string;
    subjectName: string;
    className: string;
    masteryPct: number | null;
    band: string;
    questionsCount: number;
    studentsCount: number;
    examsCount: number;
  } | null>(null);
  const [showQuestionAudit, setShowQuestionAudit] = useState(false);
  const [showDiagnosticLogs, setShowDiagnosticLogs] = useState(false);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("range")) setRange(sp.get("range")!);
    if (sp.get("class")) setClassNumber(sp.get("class")!);
    if (sp.get("subject")) setSubjectCode(sp.get("subject")!);
    if (sp.get("pass")) setPassingThreshold(sp.get("pass")!);
  }, []);

  const loadIntelligence = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        range,
        passingThreshold,
        ...(classNumber ? { classNumber } : {}),
        ...(subjectCode !== "ALL" ? { subjectCode } : {}),
      });
      if (typeof window !== "undefined") {
        const urlQs = new URLSearchParams();
        if (range !== "all") urlQs.set("range", range);
        if (classNumber) urlQs.set("class", classNumber);
        if (subjectCode !== "ALL") urlQs.set("subject", subjectCode);
        if (passingThreshold !== "80") urlQs.set("pass", passingThreshold);
        const search = urlQs.toString();
        window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
      }

      const res = await fetch(`/api/analytics/admin/intelligence?${qs.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setData(json.data);
      }
    } finally {
      setLoading(false);
    }
  }, [range, classNumber, subjectCode, passingThreshold]);

  useEffect(() => {
    void loadIntelligence();
  }, [loadIntelligence]);

  async function handleInterventionUpdate(studentId: string, status: string) {
    setSavingStudentId(studentId);
    try {
      const res = await fetch("/api/analytics/admin/intelligence", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, status }),
      });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Update failed");
      toast.success(`Intervention marked ${status.replace(/_/g, " ")}`);
      void loadIntelligence();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save status");
    } finally {
      setSavingStudentId(null);
    }
  }

  const kpis = overviewData?.kpis;
  const meanPct = data?.overview.meanScore ?? kpis?.averagePercentage ?? null;
  const medianPct = data?.overview.medianScore ?? null;
  const passPct = data?.overview.passRate ?? kpis?.overallPassRate ?? null;
  const needsAttentionCount = data?.interventions.length ?? attentionStudents.length;

  const telemetrySections = overviewData?.telemetrySummary?.bySection ?? [];
  const maxSectionMinutes = Math.max(
    1,
    ...telemetrySections.map((s) => s.minutes),
  );
  const recentTelemetry = overviewData?.telemetrySummary?.recentEvents ?? [];

  return (
    <div className="space-y-5">
      {/* Global Filter Bar (Figma 27-1996 / 27-2225) */}
      <AdminFilterToolbar
        selects={[
          {
            id: "range",
            label: "Date range",
            value: range,
            onChange: setRange,
            options: [
              { value: "all", label: "All time" },
              { value: "7d", label: "Last 7 days" },
              { value: "30d", label: "Last 30 days" },
              { value: "90d", label: "Last 90 days" },
              { value: "month", label: "Current month" },
              { value: "prev_month", label: "Previous month" },
            ],
          },
          {
            id: "class",
            label: "Class",
            value: classNumber,
            onChange: setClassNumber,
            options: [
              { value: "", label: "All classes" },
              ...(data?.availableClasses ?? []).map((c) => ({
                value: String(c.classNumber),
                label: c.name,
              })),
            ],
          },
          {
            id: "subject",
            label: "Subject",
            value: subjectCode,
            onChange: setSubjectCode,
            options: [
              { value: "ALL", label: "All subjects" },
              ...(data?.availableSubjects ?? []).map((s) => ({
                value: s.code,
                label: s.name,
              })),
            ],
          },
          {
            id: "threshold",
            label: "Threshold",
            value: passingThreshold,
            onChange: setPassingThreshold,
            options: [
              { value: "80", label: "Pass ≥ 80%" },
              { value: "75", label: "Pass ≥ 75%" },
              { value: "60", label: "Pass ≥ 60%" },
            ],
          },
        ]}
        summaryText={`${range === "all" ? "All time" : range} · ${classNumber ? `Class ${classNumber}` : "All classes"} · Pass ≥ ${passingThreshold}%`}
        onReset={() => {
          setRange("all");
          setClassNumber("");
          setSubjectCode("ALL");
          setPassingThreshold("80");
        }}
      />

      {/* Four Focused Analytics Workspaces (V4) */}
      <AdminTabs
        activeId={workspaceTab}
        onChange={(id) => setWorkspaceTab(id as AnalyticsWorkspaceTab)}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "learning", label: "Learning" },
          { id: "activity", label: "Activity" },
          { id: "finance", label: "Finance" },
        ]}
      />

      {loading && !data ? (
        <div className="ml-adm-card p-8 text-center text-[13px] text-[var(--adm-muted)]">
          Aggregating verified institutional telemetry...
        </div>
      ) : (
        <>
          {/* WORKSPACE 1: OVERVIEW (Figma 27-1996 / 27-2225) */}
          {workspaceTab === "overview" && (
            <div className="space-y-5">
              <AdminKpiGrid
                columns={4}
                items={[
                  {
                    label: "Batch average",
                    value: meanPct !== null ? `${meanPct}%` : "—",
                    sublabel: `${data?.overview.sampleSizes.results ?? 0} official scripts`,
                  },
                  {
                    label: "Pass rate",
                    value: passPct !== null ? `${passPct}%` : "—",
                    sublabel: `Threshold ≥ ${passingThreshold}%`,
                    accent: "success",
                  },
                  {
                    label: "Outstanding",
                    value: kpis?.outstandingStudentsCount ?? 0,
                    sublabel: "Scores ≥ 95%",
                    accent: "gold",
                  },
                  {
                    label: "Needs attention",
                    value: needsAttentionCount,
                    sublabel: "Rule-based alerts",
                    accent: needsAttentionCount > 0 ? "danger" : "default",
                  },
                ]}
              />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Academic Performance Bars */}
                <div className="ml-adm-card p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Academic performance
                    </h2>
                    <span className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                      n = {data?.overview.sampleSizes.results ?? 0} scripts
                    </span>
                  </div>

                  <div className="space-y-3">
                    {[
                      {
                        label: "Mean",
                        pct: meanPct ?? 0,
                        display: meanPct !== null ? `${meanPct}%` : "—",
                        color: "var(--adm-gold)",
                      },
                      {
                        label: "Median",
                        pct: medianPct ?? 0,
                        display: medianPct !== null ? `${medianPct}%` : "—",
                        color: "var(--adm-gold)",
                      },
                      {
                        label: "Pass rate",
                        pct: passPct ?? 0,
                        display: passPct !== null ? `${passPct}%` : "—",
                        color: "var(--adm-success-fg)",
                      },
                    ].map((bar) => (
                      <div key={bar.label} className="space-y-1">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="text-[var(--adm-muted)]">{bar.label}</span>
                          <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                            {bar.display}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[var(--adm-bg)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(100, Math.max(0, bar.pct))}%`,
                              background: bar.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {overviewData && overviewData.classBreakdown.length > 0 && (
                    <div className="border-t border-[var(--adm-divider)] pt-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--adm-muted)]">
                        Class breakdown
                      </p>
                      {overviewData.classBreakdown.map((cls) => (
                        <div
                          key={cls.classNumber}
                          className="flex items-center justify-between text-[12px]"
                        >
                          <span className="text-[var(--adm-ink)] font-medium">
                            {cls.className}{" "}
                            <span className="text-[var(--adm-muted)]">({cls.studentsCount})</span>
                          </span>
                          <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                            {cls.averagePercentage !== null ? `${cls.averagePercentage}% avg` : "—"}{" "}
                            · {cls.passRate !== null ? `${cls.passRate}% pass` : "—"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Daily Intelligence Briefing */}
                <div className="ml-adm-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Daily intelligence briefing
                    </h2>
                    <Sparkles className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                  </div>

                  {!data || data.briefing.length === 0 ? (
                    <p className="text-[13px] text-[var(--adm-muted)] py-6 text-center">
                      No notable alerts in the current filter window.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.briefing.map((b) => (
                        <div
                          key={b.id}
                          className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center gap-2">
                            {b.severity === "critical" ? (
                              <AlertTriangle
                                className="h-4 w-4 text-[var(--adm-danger-fg)] shrink-0"
                                aria-hidden="true"
                              />
                            ) : b.severity === "warning" ? (
                              <TrendingDown
                                className="h-4 w-4 text-[var(--adm-gold)] shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <TrendingUp
                                className="h-4 w-4 text-[var(--adm-success-fg)] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <p className="text-[13px] font-semibold text-[var(--adm-ink)]">
                              {b.title}
                            </p>
                          </div>
                          <p className="text-[12px] text-[var(--adm-muted)]">{b.detail}</p>
                          <Link
                            href={b.href}
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                          >
                            <span>{b.actionLabel}</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Students Requiring Review */}
              <div className="ml-adm-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
                  <div>
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Students requiring review ({needsAttentionCount})
                    </h2>
                    <p className="text-[11px] text-[var(--adm-muted)]">
                      Transparent rule-based academic signals
                    </p>
                  </div>
                  <Link
                    href="/admin/interventions"
                    className="text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                  >
                    Open intervention centre →
                  </Link>
                </div>

                {(data?.interventions ?? []).length === 0 && attentionStudents.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-1.5">
                    <CheckCircle2
                      className="h-7 w-7 mx-auto text-[var(--adm-success-fg)]"
                      aria-hidden="true"
                    />
                    <p className="text-[14px] font-semibold text-[var(--adm-ink)]">
                      No open attention triggers
                    </p>
                    <p className="text-[12px] text-[var(--adm-muted)]">
                      All active students meet configured thresholds.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--adm-divider)]">
                    {(data?.interventions ?? []).map((stu) => (
                      <div
                        key={stu.studentId}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/admin/students/${stu.studentId}`}
                              className="text-[14px] font-semibold text-[var(--adm-ink)] hover:text-[var(--adm-gold)]"
                            >
                              {stu.name}
                            </Link>
                            <AdminStatusPill>{stu.className}</AdminStatusPill>
                            <span className="text-[11px] font-mono text-[var(--adm-muted)] tabular-nums">
                              Avg {stu.averagePercentage}% · Pass {stu.passRate}%
                            </span>
                          </div>
                          <p className="text-[12px] text-[var(--adm-muted)]">
                            {stu.triggers.map((t) => t.title).join(" · ")}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={stu.workflowStatus}
                            disabled={savingStudentId === stu.studentId}
                            onChange={(e) =>
                              void handleInterventionUpdate(stu.studentId, e.target.value)
                            }
                            aria-label={`Intervention status for ${stu.name}`}
                            className="h-10 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-2.5 text-[12px] font-semibold text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
                          >
                            <option value="NEW">New</option>
                            <option value="UNDER_REVIEW">Under review</option>
                            <option value="ACTION_PLANNED">Action planned</option>
                            <option value="PARENT_CONTACTED">Parent contacted</option>
                            <option value="MONITORING">Monitoring</option>
                            <option value="RESOLVED">Resolved</option>
                            <option value="DISMISSED">Dismissed</option>
                          </select>
                          <Link
                            href={`/admin/students/${stu.studentId}`}
                            className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-3 text-[12px]"
                          >
                            Profile
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WORKSPACE 2: LEARNING INTELLIGENCE (Figma 27-2330 / 27-2542) */}
          {workspaceTab === "learning" && data && (
            <div className="space-y-5">
              <AdminKpiGrid
                columns={2}
                items={[
                  {
                    label: "Participation rate",
                    value:
                      data.overview.participationRate !== null
                        ? `${data.overview.participationRate}%`
                        : "—",
                    sublabel: `${data.overview.sampleSizes.assignments} eligible assignments`,
                  },
                  {
                    label: "Mean / median",
                    value:
                      data.overview.meanScore !== null ? `${data.overview.meanScore}%` : "—",
                    sublabel: `Median ${data.overview.medianScore ?? "—"}%`,
                    accent: "gold",
                  },
                ]}
              />

              {/* Score Distribution Bands */}
              <div className="ml-adm-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Score distribution
                    </h2>
                    <p className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                      Min {data.distribution.min ?? "—"}% · Max {data.distribution.max ?? "—"}% ·
                      StdDev {data.distribution.stdDev ?? "—"}%
                    </p>
                  </div>
                  <AdminStatusPill>{data.distribution.total} scripts</AdminStatusPill>
                </div>

                {data.distribution.total === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="h-6 w-6 text-[var(--adm-muted)]" />}
                    title="No graded scores in filter window"
                    description="Widen the date range or class filter to inspect score bands."
                  />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                    {data.distribution.bands.map((band) => (
                      <div
                        key={band.label}
                        className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3 text-center space-y-1"
                      >
                        <p className="text-[11px] font-semibold text-[var(--adm-muted)]">
                          {band.label}
                        </p>
                        <p className="text-[20px] font-bold text-[var(--adm-ink)] tabular-nums">
                          {band.count}
                        </p>
                        <p className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                          {band.sharePct}%
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Chapter / Topic Mastery Heatmap */}
              <div className="ml-adm-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Chapter mastery heatmap
                    </h2>
                    <p className="text-[11px] text-[var(--adm-muted)]">
                      Click any assessed cell to inspect chapter evidence
                    </p>
                  </div>
                  <Layers className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                </div>

                {selectedCell && (
                  <div className="rounded-[10px] border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] p-3 text-[12px] flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--adm-ink)]">
                      {selectedCell.topic} ({selectedCell.subjectName} · {selectedCell.className}) —{" "}
                      {selectedCell.masteryPct !== null ? `${selectedCell.masteryPct}%` : "Insufficient data"}
                    </span>
                    <span className="text-[var(--adm-muted)] tabular-nums">
                      {selectedCell.studentsCount} students · {selectedCell.questionsCount} questions ·{" "}
                      {selectedCell.examsCount} exams
                    </span>
                  </div>
                )}

                {data.heatmap.rows.length === 0 ? (
                  <EmptyState
                    icon={<Layers className="h-6 w-6 text-[var(--adm-muted)]" />}
                    title="No topic mastery records yet"
                    description="Tagged topic questions from official assessments appear here."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[var(--adm-divider)] text-[var(--adm-muted)] uppercase text-[10px]">
                        <tr>
                          <th scope="col" className="py-2 pr-3 font-semibold">
                            Chapter / Topic
                          </th>
                          <th scope="col" className="py-2 px-2 font-semibold">
                            Subject
                          </th>
                          {data.heatmap.classes.map((cls) => (
                            <th
                              scope="col"
                              key={cls}
                              className="py-2 px-2 text-center font-semibold whitespace-nowrap"
                            >
                              {cls}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--adm-divider)]">
                        {data.heatmap.rows.map((row) => (
                          <tr key={`${row.subjectName}-${row.topic}`}>
                            <td className="py-2 pr-3 font-semibold text-[var(--adm-ink)] max-w-[200px] truncate">
                              {row.topic}
                            </td>
                            <td className="py-2 px-2 text-[var(--adm-muted)] whitespace-nowrap">
                              {row.subjectName}
                            </td>
                            {row.cells.map((cell) => (
                              <td key={cell.className} className="py-1.5 px-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedCell({
                                      ...cell,
                                      topic: row.topic,
                                      subjectName: row.subjectName,
                                    })
                                  }
                                  style={heatmapCellStyle(cell.band)}
                                  className="w-full rounded-[8px] border px-2 py-1.5 font-semibold tabular-nums"
                                >
                                  {cell.masteryPct !== null ? `${cell.masteryPct}%` : "—"}
                                </button>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Funnel & Question Quality */}
              <div className="ml-adm-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Participation &amp; question quality
                    </h2>
                    <p className="text-[11px] text-[var(--adm-muted)]">
                      Conversion funnel and hardest facility items
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowQuestionAudit((v) => !v)}
                    className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-3 text-[12px]"
                  >
                    {showQuestionAudit ? "Hide question analysis" : "→ View question analysis"}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {data.funnel.map((st) => (
                    <div
                      key={st.stage}
                      className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3 space-y-1"
                    >
                      <p className="text-[11px] font-semibold text-[var(--adm-muted)]">
                        {st.stage}
                      </p>
                      <p className="text-[20px] font-bold text-[var(--adm-ink)] tabular-nums">
                        {st.count}
                      </p>
                      <p className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                        {st.conversionPct !== null ? `${st.conversionPct}% conv.` : "—"}
                      </p>
                    </div>
                  ))}
                </div>

                {showQuestionAudit && (
                  <div className="border-t border-[var(--adm-divider)] pt-3 overflow-x-auto">
                    {data.questionAnalytics.length === 0 ? (
                      <p className="text-[13px] text-[var(--adm-muted)]">
                        No question-level telemetry in this window.
                      </p>
                    ) : (
                      <table className="w-full text-left text-[12px]">
                        <thead className="ml-adm-table-head text-[10px] uppercase">
                          <tr>
                            <th scope="col" className="py-2 pr-3">Question</th>
                            <th scope="col" className="py-2 px-2">Attempts</th>
                            <th scope="col" className="py-2 px-2">Facility</th>
                            <th scope="col" className="py-2 px-2">Skip %</th>
                            <th scope="col" className="py-2 px-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--adm-divider)]">
                          {data.questionAnalytics.map((q) => (
                            <tr key={q.key}>
                              <td className="py-2.5 pr-3 max-w-sm">
                                <p className="font-semibold text-[var(--adm-ink)] truncate">
                                  {q.questionText}
                                </p>
                                <p className="text-[11px] text-[var(--adm-muted)] truncate">
                                  {q.subjectName} · {q.topic}
                                </p>
                              </td>
                              <td className="py-2.5 px-2 tabular-nums">{q.attempts}</td>
                              <td className="py-2.5 px-2 font-semibold tabular-nums">
                                {q.facilityPct}%
                              </td>
                              <td className="py-2.5 px-2 tabular-nums">{q.skipRatePct}%</td>
                              <td className="py-2.5 px-2">
                                <AdminStatusPill tone={q.flaggedForReview ? "gold" : "success"}>
                                  {q.flaggedForReview ? "Review" : "Normal"}
                                </AdminStatusPill>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WORKSPACE 3: ENGAGEMENT & AI ACTIVITY (Figma 27-2630 / 27-2873) */}
          {workspaceTab === "activity" && (
            <div className="space-y-5">
              {aiUsage && (
                <AdminKpiGrid
                  columns={4}
                  items={[
                    {
                      label: "AI spend",
                      value: `$${aiUsage.currentMonthSpendUsd.toFixed(2)}`,
                      sublabel: `${aiUsage.budgetUtilizationPercent}% of $${aiUsage.config.monthlyBudgetUsd} budget`,
                    },
                    {
                      label: "AI evaluations",
                      value: aiUsage.totalEvaluationCalls,
                      sublabel: "Subjective proposals",
                      accent: "gold",
                    },
                    {
                      label: "Tutor replies",
                      value: aiUsage.totalTutorMessages,
                      sublabel: `${aiUsage.totalTutorTokens.toLocaleString()} tokens`,
                    },
                    {
                      label: "Syllabus plans",
                      value: aiUsage.totalSyllabusPlans,
                      sublabel: `${aiUsage.config.dailyTutorLimit}/day per student`,
                      accent: "success",
                    },
                  ]}
                />
              )}

              {/* Engagement Dwell-Time Bars (14d) */}
              <div className="ml-adm-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                      Engagement · last 14 days
                    </h2>
                    <p className="text-[11px] text-[var(--adm-muted)]">
                      Active student dwell time across portal sections
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDiagnosticLogs((v) => !v)}
                    className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-3 text-[12px]"
                  >
                    {showDiagnosticLogs
                      ? "Hide session logs"
                      : `Inspect session logs (${recentTelemetry.length})`}
                  </button>
                </div>

                {telemetrySections.length === 0 ? (
                  <p className="text-[13px] text-[var(--adm-muted)] py-6 text-center">
                    Telemetry logs populate automatically as students open Home, Shorts, Homework, and Syllabus.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {telemetrySections.slice(0, 8).map((sec, idx) => {
                      const pct = Math.max(4, Math.round((sec.minutes / maxSectionMinutes) * 100));
                      return (
                        <div key={sec.section} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-medium text-[var(--adm-ink)]">
                              {sec.section}{" "}
                              <span className="text-[var(--adm-muted)]">
                                ({sec.events} interactions)
                              </span>
                            </span>
                            <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                              {sec.minutes}m
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[var(--adm-bg)] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                background:
                                  idx === 0 ? "var(--adm-gold)" : "var(--adm-muted)",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Raw Diagnostic Telemetry (collapsed by default per V4 guideline) */}
                {showDiagnosticLogs && (
                  <div className="border-t border-[var(--adm-divider)] pt-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--adm-muted)]">
                      Diagnostic session events (OPEN / CLOSE / HEARTBEAT)
                    </p>
                    {recentTelemetry.length === 0 ? (
                      <p className="text-[12px] text-[var(--adm-muted)]">No recent events logged.</p>
                    ) : (
                      <div className="max-h-64 overflow-y-auto divide-y divide-[var(--adm-divider)] rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)]">
                        {recentTelemetry.slice(0, 20).map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2 text-[12px]"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-semibold text-[var(--adm-ink)]">
                                {ev.studentName}
                              </span>{" "}
                              <span className="text-[var(--adm-muted)]">
                                · {ev.section} ({ev.eventType})
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-[var(--adm-muted)] tabular-nums">
                              {ev.durationSeconds > 0 ? `+${ev.durationSeconds}s · ` : ""}
                              {new Date(ev.createdAt).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WORKSPACE 4: ATTENDANCE & FINANCE (Figma 27-2993 / 27-3187) */}
          {workspaceTab === "finance" && data && (
            <div className="space-y-5">
              <AdminKpiGrid
                columns={2}
                items={[
                  {
                    label: "Attendance rate",
                    value:
                      data.attendance.rate !== null ? `${data.attendance.rate}%` : "—",
                    sublabel: `${data.attendance.totalRecords} marked sessions`,
                  },
                  {
                    label: "Verified collections",
                    value: formatInrClient(data.finance.verifiedInr),
                    sublabel: `Pending ${formatInrClient(data.finance.pendingVerificationInr)} · Due ${formatInrClient(data.finance.outstandingInr)}`,
                    accent: "success",
                  },
                ]}
              />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="ml-adm-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                      <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                        Attendance intelligence
                      </h2>
                    </div>
                    <Link
                      href="/admin/attendance"
                      className="text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                    >
                      Open attendance →
                    </Link>
                  </div>

                  {data.attendance.lowAttendanceStudents.length === 0 ? (
                    <p className="text-[13px] text-[var(--adm-muted)] py-4">
                      No students below 75% attendance or with 3+ consecutive absences.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.attendance.lowAttendanceStudents.map((s) => (
                        <div
                          key={s.studentId}
                          className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-[var(--adm-ink)] truncate">
                              {s.name}
                            </p>
                            <p className="text-[11px] text-[var(--adm-muted)]">
                              {s.className} · Max absence streak: {s.maxConsecutiveAbsent}
                            </p>
                          </div>
                          <AdminStatusPill tone="gold">
                            {s.rate}% ({s.totalSessions}d)
                          </AdminStatusPill>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="ml-adm-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <IndianRupee
                        className="h-4 w-4 text-[var(--adm-success-fg)]"
                        aria-hidden="true"
                      />
                      <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                        INR fee ageing &amp; ledger
                      </h2>
                    </div>
                    <div className="flex items-center gap-3">
                      <a
                        href="/api/reports/export/csv?type=fees"
                        download
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--adm-muted)] hover:text-[var(--adm-ink)]"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>CSV</span>
                      </a>
                      <Link
                        href="/admin/fees"
                        className="text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                      >
                        Open fee ledger →
                      </Link>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {[
                      { label: "Not due / current", b: data.finance.ageingBuckets.notDue },
                      { label: "1–7 days overdue", b: data.finance.ageingBuckets.days1to7 },
                      { label: "8–15 days overdue", b: data.finance.ageingBuckets.days8to15 },
                      { label: "16–30 days overdue", b: data.finance.ageingBuckets.days16to30 },
                      { label: "Over 30 days", b: data.finance.ageingBuckets.over30 },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3.5 py-2.5 text-[12px]"
                      >
                        <span className="text-[var(--adm-muted)]">
                          {row.label} ({row.b.count})
                        </span>
                        <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                          {formatInrClient(row.b.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
