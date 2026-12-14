import Link from "next/link";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminDashboardAtAGlance } from "@/lib/services/analytics.service";
import {
  Users,
  FileText,
  Upload,
  ArrowRight,
  TrendingUp,
  Percent,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { FeeReviewAlert } from "@/components/admin/fee-review-alert";
import { AdminDashboardAnalytics } from "@/components/admin/admin-dashboard-analytics";
import { PrintReport } from "@/components/admin/print-report";

export default async function AdminDashboardPage() {
  const session = await getAdminSession();
  const glance = await getAdminDashboardAtAGlance();

  const kpis = glance.kpis;

  return (
    <div className="institution space-y-6 sm:space-y-8">
      {/* Editorial Hero Header from ChatGPT Institution Style (keeping full Homework/Fees/WA console intact) */}
      <header className="inst-hero">
        <div>
          <span className="inst-kicker">Mindora · Administration</span>
          <h1>Academic Management Console</h1>
          <p>
            Welcome back, <strong>{session?.name}</strong> — Institutional academic metrics, homework tracking, fees &amp; intervention intelligence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link className="inst-action" href="/admin/exams/import">
            <Upload className="h-4 w-4" />
            <span>Import HTML Exam</span>
          </Link>
          <Link
            href="/admin/interventions"
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-white/20 bg-white/10 px-3.5 py-2.5 text-[13px] font-semibold text-white hover:bg-white/20 transition"
          >
            <span>Interventions</span>
          </Link>
          <PrintReport />
        </div>
      </header>

      {/* Institutional Quick Drill-Down Navigation Strip */}
      <div className="inst-tools">
        <Link href="/admin/analytics/mastery">
          <strong>Chapter Mastery</strong>
          <small>Question-level curriculum mastery</small>
        </Link>
        <Link href="/admin/analytics/attendance">
          <strong>Attendance Review</strong>
          <small>Cohort rates &amp; consecutive absences</small>
        </Link>
        <Link href="/admin/analytics/engagement">
          <strong>Learning Activity</strong>
          <small>Official vs practice participation</small>
        </Link>
        <Link href="/admin/homework">
          <strong>Homework &amp; 48h Tasks</strong>
          <small>Mixed MCQ/Subjective assignments</small>
        </Link>
      </div>

      <FeeReviewAlert />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardHeader className="p-4 sm:p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-bold text-ink-500 uppercase tracking-wider">
              Active Students
            </span>
            <Users className="h-4 w-4 text-brand-600" />
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-0">
            <div className="text-title-lg sm:text-display font-black text-ink-900 tabular-nums">
              {kpis.activeStudents}
            </div>
            <p className="text-body-sm text-ink-400 mt-0.5">Enrolled across Class 6–10</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 sm:p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-bold text-ink-500 uppercase tracking-wider">
              Batch Average
            </span>
            <Percent className="h-4 w-4 text-brand-600" />
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-0">
            <div className="text-title-lg sm:text-display font-black text-brand-700 tabular-nums">
              {kpis.averagePercentage ? `${kpis.averagePercentage}%` : "—"}
            </div>
            <p className="text-body-sm text-ink-400 mt-0.5">Official test mean</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 sm:p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-bold text-ink-500 uppercase tracking-wider">
              Pass Rate
            </span>
            <TrendingUp className="h-4 w-4 text-success-fg" />
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-0">
            <div className="text-title-lg sm:text-display font-black text-success-fg tabular-nums">
              {kpis.overallPassRate ? `${kpis.overallPassRate}%` : "—"}
            </div>
            <p className="text-body-sm text-ink-400 mt-0.5">Threshold: ≥80%</p>
          </CardContent>
        </Card>

        <Card className={kpis.needsAttentionCount > 0 ? "border-warning-border bg-warning-bg/20" : ""}>
          <CardHeader className="p-4 sm:p-5 pb-1 flex flex-row items-center justify-between">
            <span className="text-body-sm font-bold text-ink-500 uppercase tracking-wider">
              Needs Attention
            </span>
            <AlertTriangle className="h-4 w-4 text-warning-fg" />
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-0">
            <div className="text-title-lg sm:text-display font-black text-warning-fg tabular-nums">
              {kpis.needsAttentionCount}
            </div>
            <p className="text-body-sm text-ink-400 mt-0.5">Intervention alerts</p>
          </CardContent>
        </Card>
      </div>

      {/* School at a Glance Graphical Analytics */}
      <AdminDashboardAnalytics data={glance} />

      {/* Quick Action Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
        <Card className="hover:border-brand-200 transition-all">
          <CardHeader className="p-5 pb-2">
            <div className="h-10 w-10 rounded-control bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center font-bold mb-2">
              <Users className="h-5 w-5" />
            </div>
            <CardTitle className="text-body-md font-bold">Students & Academic Classes</CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            <p className="text-body-sm text-ink-500 leading-relaxed">
              Manage Class 6–10 enrollments, generate permanent Student IDs and roll numbers, perform academic promotions, and review rollback logs.
            </p>
            <Link
              href="/admin/students"
              className="inline-flex min-h-[44px] items-center text-body-sm font-bold text-brand-600 hover:text-brand-950"
            >
              Open Student Management <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card className="hover:border-brand-200 transition-all">
          <CardHeader className="p-5 pb-2">
            <div className="h-10 w-10 rounded-control bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center font-bold mb-2">
              <FileText className="h-5 w-5" />
            </div>
            <CardTitle className="text-body-md font-bold">Mindora HTML Exam Importer</CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            <p className="text-body-sm text-ink-500 leading-relaxed">
              Import prepared HTML question papers with machine-readable metadata, validate questions, check marks sum, and assign to students.
            </p>
            <Link
              href="/admin/exams/import"
              className="inline-flex min-h-[44px] items-center text-body-sm font-bold text-brand-600 hover:text-brand-950"
            >
              Import HTML Exam Paper <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card className="hover:border-brand-200 transition-all">
          <CardHeader className="p-5 pb-2">
            <div className="h-10 w-10 rounded-control bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center font-bold mb-2">
              <Wallet className="h-5 w-5" />
            </div>
            <CardTitle className="text-body-md font-bold">Fee Ledger &amp; UPI Verification</CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            <p className="text-body-sm text-ink-500 leading-relaxed">
              Configure per-student monthly fees, track 30th-of-month billing cycles, and verify submitted UPI payment receipts.
            </p>
            <Link
              href="/admin/fees"
              className="inline-flex min-h-[44px] items-center text-body-sm font-bold text-brand-600 hover:text-brand-950"
            >
              Open Fee Ledger <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
