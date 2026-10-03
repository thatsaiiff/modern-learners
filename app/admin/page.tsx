import Link from "next/link";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminAnalyticsOverview } from "@/lib/services/analytics.service";
import {
  Users,
  FileText,
  Upload,
  ArrowRight,
  TrendingUp,
  Percent,
  AlertTriangle,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function AdminDashboardPage() {
  const session = await getAdminSession();
  const analytics = await getAdminAnalyticsOverview();

  const kpis = analytics?.kpis || {
    totalStudents: 0,
    activeStudents: 0,
    examsConducted: 0,
    upcomingExams: 0,
    testsThisMonth: 0,
    averagePercentage: 0,
    overallPassRate: 0,
    outstandingStudentsCount: 0,
    needsAttentionCount: 0,
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title sm:text-title-lg font-black text-ink-900 tracking-tight leading-tight">
            Academic Management Console
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-0.5">
            Welcome back, <strong className="text-ink-900">{session?.name}</strong> • Saif Classes
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <Link href="/admin/exams/import">
            <Button size="sm" className="space-x-1.5 bg-brand-600 hover:bg-brand-700">
              <Upload className="h-4 w-4" />
              <span>Upload HTML Exam</span>
            </Button>
          </Link>
          <Link href="/admin/students">
            <Button size="sm" variant="outline" className="space-x-1.5">
              <Users className="h-4 w-4 text-brand-600" />
              <span>Students</span>
            </Button>
          </Link>
        </div>
      </div>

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

      {/* Quick Action Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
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
              className="inline-flex items-center text-body-sm font-bold text-brand-600 hover:text-brand-950"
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
            <CardTitle className="text-body-md font-bold">Modern Learners HTML Exam Importer</CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            <p className="text-body-sm text-ink-500 leading-relaxed">
              Import prepared HTML question papers with machine-readable metadata, validate questions, check marks sum, and assign to students.
            </p>
            <Link
              href="/admin/exams/import"
              className="inline-flex items-center text-body-sm font-bold text-brand-600 hover:text-brand-950"
            >
              Import HTML Exam Paper <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
