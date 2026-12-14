"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "./v3-ui";

interface AdminHomeworkStudentOption {
  id: string;
  studentCode: string;
  name: string;
  classNumber: number | null;
  rollNumber: string | null;
  monthlyFeeAmount: number | null;
  isMathsOnly: boolean;
}

interface AdminHomeworkRow {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  classNumber: number | null;
  isMathsOnly: boolean;
  title: string;
  subjectName: string;
  topicTitle: string | null;
  triggerType: string;
  assignedDayKey: string;
  status: "PENDING" | "COMPLETED" | "EXPIRED";
  totalQuestions: number;
  score: number | null;
  maxMarks: number;
  percentage: number | null;
  assignedAt: string;
  dueAt: string;
  completedAt: string | null;
  aiModel: string | null;
}

interface DashboardPayload {
  dayKey: string;
  istHour: number;
  adminAssignedToday: boolean;
  summary: {
    totalAssignments: number;
    completedCount: number;
    pendingCount: number;
    expiredCount: number;
    completionRate: number;
    mathsOnlyStudentsCount: number;
  };
  students: AdminHomeworkStudentOption[];
  assignments: AdminHomeworkRow[];
}

export function AdminHomeworkView() {
  const toast = useToast();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [isRunning9Pm, setIsRunning9Pm] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);

  const [targetMode, setTargetMode] = useState<"STUDENT" | "SELECTED" | "CLASS" | "ALL">("ALL");
  const [studentId, setStudentId] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [classNumber, setClassNumber] = useState("8");
  const [subjectName, setSubjectName] = useState("Mathematics");
  const [topicTitle, setTopicTitle] = useState("Linear Equations & Word Problems");
  const [title, setTitle] = useState("");
  const [mcqCount, setMcqCount] = useState("3");
  const [subjectiveCount, setSubjectiveCount] = useState("2");
  const [particularQuestion, setParticularQuestion] = useState("");
  const [dueHours, setDueHours] = useState("48");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (classFilter !== "ALL") params.set("classNumber", classFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/admin/homework?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load homework console");
      }
      setData(json);
      if (!studentId && json.students?.[0]?.id) {
        setStudentId(json.students[0].id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [classFilter, statusFilter, search, studentId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRun9PmAutoAssign = async () => {
    setIsRunning9Pm(true);
    try {
      const res = await fetch("/api/admin/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "auto_9pm", force: true }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to run 9 PM auto-assign");
      }
      toast.success(
        `9 PM Syllabus Auto-Assign complete: ${json.assignedCount} student homework assignments created.`
      );
      await loadDashboard();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsRunning9Pm(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const mcq = Math.max(0, parseInt(mcqCount, 10) || 0);
    const sub = Math.max(0, parseInt(subjectiveCount, 10) || 0);
    if (mcq + sub < 1) {
      toast.error("Please include at least 1 MCQ or Subjective question.");
      return;
    }
    if (targetMode === "SELECTED" && selectedStudentIds.length === 0) {
      toast.error("Select at least one student from the checklist.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign",
          targetMode,
          studentId: targetMode === "STUDENT" ? studentId : undefined,
          studentIds: targetMode === "SELECTED" ? selectedStudentIds : undefined,
          classNumber: targetMode === "CLASS" ? parseInt(classNumber, 10) : undefined,
          subjectName: subjectName.trim(),
          topicTitle: topicTitle.trim(),
          title: title.trim() || undefined,
          mcqCount: mcq,
          subjectiveCount: sub,
          particularQuestion: particularQuestion.trim() || undefined,
          dueHours: parseInt(dueHours, 10) || 48,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to assign homework");
      }
      toast.success(`Assigned AI mixed homework (${mcq} MCQ + ${sub} Subjective) to ${json.createdCount} student(s).`);
      setIsAssignOpen(false);
      setTitle("");
      setParticularQuestion("");
      await loadDashboard();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/homework/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to delete homework");
      }
      toast.success("Homework assignment removed");
      await loadDashboard();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  if (isLoading && !data) {
    return <LoadingState label="Loading homework assignments & AI scheduler..." />;
  }

  if (error) {
    return <ErrorState title="Could not load homework console" description={error} onRetry={loadDashboard} />;
  }

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-429 / 2-736) */}
      <AdminPageHeader
        title="Homework"
        subtitle="48-hour AI homework tracker, syllabus drills, 9 PM auto-scheduler and ₹1,000 Maths routing."
        primaryAction={
          <button
            type="button"
            onClick={() => setIsAssignOpen(true)}
            className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Assign AI homework</span>
          </button>
        }
        secondaryAction={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={isRunning9Pm}
              onClick={handleRun9PmAutoAssign}
              className="ml-adm-btn-secondary inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 px-3.5 text-[13px]"
            >
              <Zap className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
              <span>{isRunning9Pm ? "Running..." : "Run 9 PM scheduler"}</span>
            </button>
            <button
              type="button"
              onClick={loadDashboard}
              aria-label="Refresh homework"
              className="ml-adm-btn-secondary inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-3"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        }
      />

      {/* 4-Card KPI Row */}
      {data && (
        <AdminKpiGrid
          items={[
            {
              label: "Active (48h)",
              value: data.summary.totalAssignments,
              sublabel: `${data.summary.completionRate}% completion rate`,
              icon: <Sparkles className="h-4 w-4" />,
            },
            {
              label: "Pending",
              value: data.summary.pendingCount,
              sublabel: `${data.summary.expiredCount} expired past 48h`,
              accent: "gold",
              icon: <Clock className="h-4 w-4" />,
            },
            {
              label: "Completed",
              value: data.summary.completedCount,
              sublabel: `Today ${data.dayKey} · IST ${data.istHour}:00`,
              accent: "success",
              icon: <CheckCircle2 className="h-4 w-4" />,
            },
            {
              label: "Maths-only track",
              value: data.summary.mathsOnlyStudentsCount,
              sublabel: "₹1,000 fee auto-routed",
              icon: <Users className="h-4 w-4" />,
            },
          ]}
        />
      )}

      {/* Status Underline Tabs */}
      <AdminTabs
        activeId={statusFilter}
        onChange={setStatusFilter}
        tabs={[
          { id: "ALL", label: "All", count: data?.summary.totalAssignments },
          { id: "PENDING", label: "Pending", count: data?.summary.pendingCount },
          { id: "COMPLETED", label: "Completed", count: data?.summary.completedCount },
          { id: "EXPIRED", label: "Expired", count: data?.summary.expiredCount },
        ]}
      />

      {/* Filter Toolbar + Mobile Sheet */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search student, subject or homework..."
        selects={[
          {
            id: "class",
            label: "Class",
            value: classFilter,
            onChange: setClassFilter,
            options: [
              { value: "ALL", label: "All classes" },
              { value: "6", label: "Class 6" },
              { value: "7", label: "Class 7" },
              { value: "8", label: "Class 8" },
              { value: "9", label: "Class 9" },
              { value: "10", label: "Class 10" },
            ],
          },
        ]}
        summaryText={`${classFilter === "ALL" ? "All classes" : `Class ${classFilter}`} · ${statusFilter === "ALL" ? "All statuses" : statusFilter.toLowerCase()} (${data?.assignments.length ?? 0})`}
        onReset={() => {
          setSearch("");
          setClassFilter("ALL");
          setStatusFilter("ALL");
        }}
      />

      {/* Assignments Table (Desktop) & Stacked Cards (Mobile) */}
      <div className="ml-adm-card overflow-hidden">
        {!data || data.assignments.length === 0 ? (
          <div className="p-10 text-center text-[13px] text-[var(--adm-muted)]">
            No homework assignments match this view yet.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Homework &amp; Topic</th>
                    <th scope="col" className="px-4 py-3">Source</th>
                    <th scope="col" className="px-4 py-3">Due Window</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.assignments.map((row) => (
                    <tr key={row.id} className="ml-adm-row">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[var(--adm-ink)]">{row.studentName}</p>
                        <p className="text-[11px] text-[var(--adm-muted)] font-mono">
                          {row.studentCode}
                          {row.classNumber ? ` · Class ${row.classNumber}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 max-w-xs">
                        <p className="font-medium text-[var(--adm-ink)] truncate">{row.title}</p>
                        <p className="text-[11px] text-[var(--adm-muted)] truncate">
                          {row.subjectName}
                          {row.topicTitle ? ` · ${row.topicTitle}` : ""}
                          {row.isMathsOnly ? " · ₹1,000 Maths only" : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)]">
                        {row.triggerType.replace(/_/g, " ")}
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] tabular-nums whitespace-nowrap">
                        {new Date(row.dueAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        <AdminStatusPill
                          tone={
                            row.status === "COMPLETED"
                              ? "success"
                              : row.status === "EXPIRED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {row.status === "COMPLETED"
                            ? `${row.score}/${row.maxMarks} (${row.percentage}%)`
                            : row.status === "EXPIRED"
                              ? "Expired"
                              : "Pending"}
                        </AdminStatusPill>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminRecordActionMenu
                          contextTitle={row.title}
                          contextSubtitle={`${row.studentName} · ${row.subjectName}`}
                          actions={[
                            {
                              id: "delete",
                              label: "Delete assignment...",
                              destructive: true,
                              confirmLabel: "Confirm delete homework",
                              onClick: () => void handleDelete(row.id),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Record Cards (< md, zero overflow) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {data.assignments.map((row) => (
                <div key={row.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[var(--adm-ink)] truncate">
                        {row.studentName}
                      </p>
                      <p className="text-[11px] text-[var(--adm-muted)]">
                        {row.subjectName} · Class {row.classNumber ?? "—"}
                      </p>
                    </div>
                    <AdminStatusPill
                      tone={
                        row.status === "COMPLETED"
                          ? "success"
                          : row.status === "EXPIRED"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {row.status === "COMPLETED"
                        ? `${row.percentage}%`
                        : row.status === "EXPIRED"
                          ? "Expired"
                          : "Pending"}
                    </AdminStatusPill>
                  </div>

                  <p className="text-[13px] font-medium text-[var(--adm-ink)] leading-snug">
                    {row.title}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-[var(--adm-muted)] pt-1">
                    <span className="tabular-nums">
                      Due{" "}
                      {new Date(row.dueAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <AdminRecordActionMenu
                      contextTitle={row.title}
                      contextSubtitle={row.studentName}
                      actions={[
                        {
                          id: "delete",
                          label: "Delete assignment...",
                          destructive: true,
                          confirmLabel: "Confirm delete homework",
                          onClick: () => void handleDelete(row.id),
                        },
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Assign AI Homework Modal */}
      <Modal
        isOpen={isAssignOpen}
        onClose={() => setIsAssignOpen(false)}
        title="Assign AI Homework (48-Hour Window)"
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(["ALL", "CLASS", "SELECTED", "STUDENT"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setTargetMode(m)}
                className={`py-2 px-2.5 rounded-control border text-caption font-bold ${
                  targetMode === m ? "ml-by-pill-active" : "ml-by-row text-ink-600"
                }`}
              >
                {m === "ALL"
                  ? "All Students"
                  : m === "CLASS"
                  ? "By Class"
                  : m === "SELECTED"
                  ? `Select (${selectedStudentIds.length})`
                  : "One Student"}
              </button>
            ))}
          </div>

          {targetMode === "SELECTED" && data && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-label font-semibold text-ink-700">
                <span>Select Multiple Students ({selectedStudentIds.length} picked)</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedStudentIds(
                      selectedStudentIds.length === data.students.length
                        ? []
                        : data.students.map((s) => s.id)
                    )
                  }
                  className="text-caption underline text-ink-500 hover:text-ink-900"
                >
                  {selectedStudentIds.length === data.students.length ? "Clear all" : "Select all"}
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto rounded-control border border-ink-200 bg-surface-sunken p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {data.students.map((s) => {
                  const checked = selectedStudentIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`flex items-center gap-2 rounded-base px-2.5 py-1.5 text-caption cursor-pointer border ${
                        checked ? "border-warning-fg bg-warning-bg/20 font-bold" : "border-transparent hover:bg-surface-raised"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedStudentIds((prev) =>
                            e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                          );
                        }}
                      />
                      <span className="truncate text-ink-900">
                        {s.name} {s.classNumber ? `(C${s.classNumber})` : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {targetMode === "CLASS" && (
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Select Class
              </label>
              <select
                value={classNumber}
                onChange={(e) => setClassNumber(e.target.value)}
                className="w-full h-10 rounded-control border border-ink-200 bg-surface-raised px-3 text-body-sm text-ink-900"
              >
                {[6, 7, 8, 9, 10].map((c) => (
                  <option key={c} value={c}>
                    Class {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          {targetMode === "STUDENT" && data && (
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Select Enrolled Student
              </label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full h-10 rounded-control border border-ink-200 bg-surface-raised px-3 text-body-sm text-ink-900"
              >
                {data.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.studentCode}
                    {s.classNumber ? ` · Class ${s.classNumber}` : ""}
                    {s.isMathsOnly ? " · ₹1000 Maths Only" : ""})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Subject Name
              </label>
              <Input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Mathematics / Physics / Chemistry"
                required
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Completion Window (Hours)
              </label>
              <Input
                type="number"
                min={12}
                max={168}
                value={dueHours}
                onChange={(e) => setDueHours(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Topic / Chapter
              </label>
              <Input
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="e.g. Heat & Temperature Conversions"
                required
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                No. of MCQs (0-10)
              </label>
              <Input
                type="number"
                min={0}
                max={10}
                value={mcqCount}
                onChange={(e) => setMcqCount(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                No. of Subjective (0-6)
              </label>
              <Input
                type="number"
                min={0}
                max={6}
                value={subjectiveCount}
                onChange={(e) => setSubjectiveCount(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-label font-semibold text-ink-700 mb-1">
              Particular Question (Optional — included &amp; AI graded)
            </label>
            <textarea
              rows={2}
              value={particularQuestion}
              onChange={(e) => setParticularQuestion(e.target.value)}
              placeholder="e.g. Derive v = u + at graphically and explain one daily-life application..."
              className="w-full rounded-control border border-ink-200 bg-surface-raised p-2.5 text-caption text-ink-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-label font-semibold text-ink-700 mb-1">
              Custom Title (Optional)
            </label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-generated if left blank"
            />
          </div>

          <p className="text-caption text-ink-500">
            Note: Students on the ₹1,000 Maths-only fee track automatically receive Mathematics AI MCQs tailored to their class.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="ml-by-btn">
              {isSubmitting ? "Generating & Assigning..." : "Assign AI Homework"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
