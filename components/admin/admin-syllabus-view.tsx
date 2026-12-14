"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileText,
  ImagePlus,
  Layers,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import type {
  AdminSyllabusRosterResponse,
  AdminSyllabusRosterStudent,
  SyllabusOverviewStats,
} from "@/lib/services/syllabus.service";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
} from "./v3-ui";

type TopicStatus =
  | "NOT_STARTED"
  | "UNDERSTAND"
  | "LEARN"
  | "TEST"
  | "REPEAT"
  | "COMPLETED"
  | "HIGHLY_DOUBTFUL"
  | "NEEDS_IMPROVEMENT"
  | "NOT_UNDERSTOOD";

type UltrStage = "INQUIRE" | "UNDERSTAND" | "LEARN" | "TEST" | "REPEAT";

interface SyllabusTopicRow {
  id: string;
  planId: string;
  unitName: string | null;
  title: string;
  orderIndex: number;
  status: TopicStatus;
  currentStage: string;
  assignedDate: string | null;
  assignedTimeSlot: string | null;
  estimatedMinutes: number;
  studentNotes: string | null;
  youtubeQuery: string | null;
  socraticPrompt: string | null;
  completedAt: string | null;
}

interface SyllabusPlanRow {
  id: string;
  title: string;
  subjectName: string;
  examTargetDate: string | null;
  dailyMinutes: number;
  topics: SyllabusTopicRow[];
}

interface SelectedStudentDetail {
  student: {
    id: string;
    studentCode: string;
    name: string;
    status: string;
    classNumber: number | null;
    className: string | null;
    rollNumber: string | null;
  };
  plans: SyllabusPlanRow[];
  stats: SyllabusOverviewStats;
}

const ULTR_STAGES: UltrStage[] = ["INQUIRE", "UNDERSTAND", "LEARN", "TEST", "REPEAT"];

const TOPIC_STATUS_OPTIONS: Array<{ value: TopicStatus; label: string }> = [
  { value: "NOT_STARTED", label: "Not Started" },
  { value: "UNDERSTAND", label: "Understand" },
  { value: "LEARN", label: "Learn" },
  { value: "TEST", label: "Test" },
  { value: "REPEAT", label: "Repeat" },
  { value: "COMPLETED", label: "Completed" },
  { value: "NEEDS_IMPROVEMENT", label: "Needs Improvement" },
  { value: "HIGHLY_DOUBTFUL", label: "Highly Doubtful" },
  { value: "NOT_UNDERSTOOD", label: "Not Understood" },
];

function statusBadgeMeta(status: TopicStatus): {
  label: string;
  variant: "success" | "danger" | "warning" | "info" | "outline";
} {
  switch (status) {
    case "COMPLETED":
      return { label: "Completed", variant: "success" };
    case "HIGHLY_DOUBTFUL":
      return { label: "Highly Doubtful", variant: "danger" };
    case "NOT_UNDERSTOOD":
      return { label: "Not Understood", variant: "danger" };
    case "NEEDS_IMPROVEMENT":
      return { label: "Needs Improvement", variant: "warning" };
    case "UNDERSTAND":
    case "LEARN":
    case "TEST":
    case "REPEAT":
      return { label: status.charAt(0) + status.slice(1).toLowerCase(), variant: "info" };
    default:
      return { label: "Not Started", variant: "outline" };
  }
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "Unscheduled";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

export function AdminSyllabusView({ initialStudentId }: { initialStudentId?: string | null }) {
  const toast = useToast();
  const [roster, setRoster] = useState<AdminSyllabusRosterResponse | null>(null);
  const [isLoadingRoster, setIsLoadingRoster] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [attentionOnly, setAttentionOnly] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    initialStudentId || null
  );
  const [mobileShowPlan, setMobileShowPlan] = useState<boolean>(Boolean(initialStudentId));
  const [detail, setDetail] = useState<SelectedStudentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [busyTopicId, setBusyTopicId] = useState<string | null>(null);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [editingNoteTopic, setEditingNoteTopic] = useState<{
    id: string;
    title: string;
    note: string;
  } | null>(null);

  // Assign New Syllabus Plan Modal
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [planTitle, setPlanTitle] = useState("");
  const [subjectName, setSubjectName] = useState("Physics");
  const [examTargetDate, setExamTargetDate] = useState("");
  const [dailyMinutes, setDailyMinutes] = useState("60");
  const [syllabusText, setSyllabusText] = useState("");
  const [syllabusImage, setSyllabusImage] = useState<File | null>(null);
  const [isCreatingPlan, setIsCreatingPlan] = useState(false);

  // Add Topic to Plan Modal
  const [addTopicPlan, setAddTopicPlan] = useState<{ id: string; title: string } | null>(null);
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [newTopicUnit, setNewTopicUnit] = useState("Core Syllabus");
  const [newTopicMinutes, setNewTopicMinutes] = useState("45");
  const [newTopicStatus, setNewTopicStatus] = useState<TopicStatus>("NOT_STARTED");
  const [isAddingTopic, setIsAddingTopic] = useState(false);

  const loadRoster = useCallback(async () => {
    setIsLoadingRoster(true);
    setRosterError(null);
    try {
      const res = await fetch("/api/admin/syllabus");
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load student syllabus roster");
      }
      setRoster({ students: json.students, summary: json.summary });

      setSelectedStudentId((prev) => {
        if (prev && json.students.some((s: AdminSyllabusRosterStudent) => s.id === prev)) {
          return prev;
        }
        return json.students[0]?.id ?? null;
      });
    } catch (err) {
      setRosterError((err as Error).message);
    } finally {
      setIsLoadingRoster(false);
    }
  }, []);

  const loadStudentDetail = useCallback(async (studentId: string) => {
    setIsLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/admin/syllabus?studentId=${encodeURIComponent(studentId)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load student syllabus");
      }
      setDetail({
        student: json.student,
        plans: json.plans,
        stats: json.stats,
      });
    } catch (err) {
      setDetailError((err as Error).message);
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (selectedStudentId) {
      loadStudentDetail(selectedStudentId);
    } else {
      setDetail(null);
    }
  }, [selectedStudentId, loadStudentDetail]);

  const filteredStudents = useMemo(() => {
    if (!roster) return [];
    const q = search.trim().toLowerCase();
    return roster.students.filter((s) => {
      if (classFilter !== "ALL" && String(s.classNumber ?? "") !== classFilter) {
        return false;
      }
      if (attentionOnly && s.flaggedCount === 0 && s.planCount > 0) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        (s.rollNumber ?? "").toLowerCase().includes(q) ||
        s.subjects.some((subj) => subj.toLowerCase().includes(q))
      );
    });
  }, [roster, search, classFilter, attentionOnly]);

  const refreshAll = async () => {
    await Promise.all([
      loadRoster(),
      selectedStudentId ? loadStudentDetail(selectedStudentId) : Promise.resolve(),
    ]);
  };

  const [sendingReminders, setSendingReminders] = useState(false);
  const handleSendMissingSyllabusReminders = async () => {
    setSendingReminders(true);
    try {
      const res = await fetch("/api/admin/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "MISSING_SYLLABUS", force: true }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not queue syllabus reminders.");
      }
      toast.success(
        `Queued missing-syllabus reminders for ${json.queued} student(s)${
          json.whatsappGatewayConfigured ? " (WhatsApp + Email)." : " — manage WhatsApp links in Students."
        }`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to queue reminders");
    } finally {
      setSendingReminders(false);
    }
  };

  const handleUpdateTopic = async (
    topicId: string,
    patch: {
      status?: TopicStatus;
      currentStage?: UltrStage;
      studentNotes?: string;
    }
  ) => {
    setBusyTopicId(topicId);
    try {
      const res = await fetch(`/api/admin/syllabus/topics/${topicId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update topic");
      }
      toast.success("Topic updated");
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyTopicId(null);
    }
  };

  const handleDeleteTopic = async (topicId: string) => {
    setBusyTopicId(topicId);
    try {
      const res = await fetch(`/api/admin/syllabus/topics/${topicId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to remove topic");
      }
      toast.success("Topic removed from plan");
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyTopicId(null);
    }
  };

  const handleReplan = async (plan: SyllabusPlanRow) => {
    setBusyPlanId(plan.id);
    try {
      const res = await fetch(`/api/admin/syllabus/plans/${plan.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "replan",
          examTargetDate: plan.examTargetDate,
          dailyMinutes: plan.dailyMinutes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to replan schedule");
      }
      toast.success("Study schedule replanned around priority topics");
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    setBusyPlanId(planId);
    try {
      const res = await fetch(`/api/admin/syllabus/plans/${planId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to delete syllabus plan");
      }
      toast.success("Syllabus plan deleted");
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleCreatePlanForStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) return;
    if (!syllabusImage && !syllabusText.trim()) {
      toast.error("Paste syllabus topics or upload a syllabus image.");
      return;
    }

    setIsCreatingPlan(true);
    try {
      const formData = new FormData();
      formData.set("studentId", selectedStudentId);
      if (planTitle.trim()) formData.set("title", planTitle.trim());
      if (subjectName.trim()) formData.set("subjectName", subjectName.trim());
      if (examTargetDate) formData.set("examTargetDate", examTargetDate);
      formData.set("dailyMinutes", dailyMinutes || "60");
      if (syllabusText.trim()) formData.set("syllabusText", syllabusText.trim());
      if (syllabusImage) formData.set("image", syllabusImage);

      const res = await fetch("/api/admin/syllabus", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to assign syllabus plan");
      }
      toast.success(`Syllabus plan created with ${json.plan?.topics?.length ?? 0} topics`);
      setIsAssignModalOpen(false);
      setPlanTitle("");
      setSyllabusText("");
      setSyllabusImage(null);
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsCreatingPlan(false);
    }
  };

  const handleAddTopicToPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addTopicPlan || !newTopicTitle.trim()) return;

    setIsAddingTopic(true);
    try {
      const res = await fetch(`/api/admin/syllabus/plans/${addTopicPlan.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_topic",
          title: newTopicTitle.trim(),
          unitName: newTopicUnit.trim() || "Core Syllabus",
          estimatedMinutes: Math.max(15, Math.min(180, parseInt(newTopicMinutes, 10) || 45)),
          status: newTopicStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to add topic");
      }
      toast.success("Topic added to syllabus plan");
      setAddTopicPlan(null);
      setNewTopicTitle("");
      setNewTopicStatus("NOT_STARTED");
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsAddingTopic(false);
    }
  };

  if (isLoadingRoster && !roster) {
    return <LoadingState label="Loading enrolled students & syllabus progress..." />;
  }

  if (rosterError) {
    return (
      <ErrorState
        title="Could not load syllabus tracker"
        description={rosterError}
        onRetry={loadRoster}
      />
    );
  }

  const showRosterOnMobile = !mobileShowPlan;
  const showDetailOnMobile = mobileShowPlan;

  return (
    <div className="space-y-5">
      {/* Header (hidden on mobile when inspecting a single student's plan so dedicated plan header sits on top) */}
      <div className={showDetailOnMobile ? "hidden lg:block" : "block"}>
        <AdminPageHeader
          title="Syllabus tracker"
          subtitle="Monitor chapter completion, flagged doubts and study progress across enrolled students."
          primaryAction={
            selectedStudentId ? (
              <button
                type="button"
                onClick={() => setIsAssignModalOpen(true)}
                className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New goal</span>
              </button>
            ) : null
          }
          secondaryAction={
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={sendingReminders}
                onClick={() => void handleSendMissingSyllabusReminders()}
                className="ml-adm-btn-secondary inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center px-3.5 text-[13px]"
              >
                {sendingReminders ? "Queuing..." : "Remind missing"}
              </button>
              <button
                type="button"
                onClick={() => void refreshAll()}
                aria-label="Refresh syllabus"
                className="ml-adm-btn-secondary inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-3 text-[13px] gap-1.5"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          }
        />
      </div>

      {/* KPI Row (Figma 2-2 & 2-321) */}
      {roster && (
        <div className={showDetailOnMobile ? "hidden lg:block" : "block"}>
          <AdminKpiGrid
            items={[
              {
                label: "Assigned students",
                value: `${roster.summary.studentsWithPlans} / ${roster.summary.totalStudents}`,
                sublabel: "Enrolled with plans",
                icon: <Users className="h-4 w-4" />,
              },
              {
                label: "Chapters logged",
                value: `${roster.summary.completedTopics} / ${roster.summary.totalTopics}`,
                sublabel: "Completed across plans",
                icon: <CheckCircle2 className="h-4 w-4" />,
              },
              {
                label: "Avg completion",
                value: `${roster.summary.averageCompletionRate}%`,
                sublabel: "Active study plans",
                accent: "gold",
                icon: <Compass className="h-4 w-4" />,
              },
              {
                label: "Needs attention",
                value: roster.summary.flaggedTopics,
                sublabel: "Flagged / doubtful topics",
                accent: roster.summary.flaggedTopics > 0 ? "danger" : "default",
                icon: <AlertTriangle className="h-4 w-4" />,
              },
            ]}
          />
        </div>
      )}

      {/* Shared Toolbar + Mobile Filter Sheet */}
      <div className={showDetailOnMobile ? "hidden lg:block" : "block"}>
        <AdminFilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search student, ID, roll or subject..."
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
            {
              id: "status",
              label: "Focus filter",
              value: attentionOnly ? "ATTENTION" : "ALL",
              onChange: (v) => setAttentionOnly(v === "ATTENTION"),
              options: [
                { value: "ALL", label: "All students" },
                { value: "ATTENTION", label: "Needs attention only" },
              ],
            },
          ]}
          summaryText={`${classFilter === "ALL" ? "All classes" : `Class ${classFilter}`} · ${attentionOnly ? "Attention only" : "All students"} (${filteredStudents.length})`}
          onReset={() => {
            setSearch("");
            setClassFilter("ALL");
            setAttentionOnly(false);
          }}
        />
      </div>

      {/* Master-Detail Workspace (Desktop split; Mobile dedicated list -> plan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Student Roster */}
        <section
          className={`lg:col-span-4 ml-adm-card overflow-hidden ${
            showRosterOnMobile ? "block" : "hidden lg:block"
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
            <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
              Students ({filteredStudents.length})
            </h2>
            <span className="text-[11px] font-medium text-[var(--adm-muted)]">
              Select to inspect
            </span>
          </div>

          <div className="max-h-[640px] overflow-y-auto divide-y divide-[var(--adm-divider)]">
            {filteredStudents.length === 0 ? (
              <div className="p-6 text-center text-[13px] text-[var(--adm-muted)]">
                No enrolled students match this filter.
              </div>
            ) : (
              filteredStudents.map((s) => {
                const isSelected = s.id === selectedStudentId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(s.id);
                      setMobileShowPlan(true);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected
                        ? "bg-[var(--adm-gold-soft)] border-l-2 border-l-[var(--adm-gold)]"
                        : "hover:bg-[var(--adm-elevated)]/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[var(--adm-ink)] truncate">
                          {s.name}
                        </p>
                        <p className="text-[11px] text-[var(--adm-muted)] font-mono truncate mt-0.5">
                          {s.studentCode}
                          {s.classNumber ? ` · Class ${s.classNumber}` : ""}
                          {s.rollNumber ? ` · ${s.rollNumber}` : ""}
                        </p>
                      </div>
                      <AdminStatusPill tone={s.totalTopics > 0 ? "gold" : "neutral"}>
                        <span className="tabular-nums">
                          {s.totalTopics > 0 ? `${s.completionRate}%` : "No plan"}
                        </span>
                      </AdminStatusPill>
                    </div>

                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-[var(--adm-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--adm-gold)] ml-adm-progress-fill"
                        style={{ width: `${Math.min(100, s.completionRate)}%` }}
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--adm-muted)]">
                      <span className="tabular-nums">
                        {s.planCount} {s.planCount === 1 ? "plan" : "plans"} · {s.completedCount}/
                        {s.totalTopics} chapters
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--adm-gold)] lg:hidden">
                        <span>Open plan</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      {s.flaggedCount > 0 && (
                        <span className="hidden lg:inline-flex">
                          <AdminStatusPill tone="danger">{s.flaggedCount} flagged</AdminStatusPill>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Individual Student Syllabus Detail (Mobile Dedicated View 2-3593 + Desktop Split) */}
        <div
          className={`lg:col-span-8 space-y-4 ${
            showDetailOnMobile ? "block" : "hidden lg:block"
          }`}
        >
          {/* Dedicated Mobile Back Bar */}
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileShowPlan(false)}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--adm-gold)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to syllabus</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAssignModalOpen(true)}
              className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New goal</span>
            </button>
          </div>

          {!selectedStudentId ? (
            <EmptyState
              icon={<BookOpen className="h-6 w-6" />}
              title="Select an Enrolled Student"
              description="Choose any student on the left to inspect or update their individual syllabus plans and chapter progress."
            />
          ) : isLoadingDetail && !detail ? (
            <LoadingState label="Loading individual syllabus tracker..." />
          ) : detailError ? (
            <ErrorState
              title="Could not load student syllabus"
              description={detailError}
              onRetry={() => loadStudentDetail(selectedStudentId)}
            />
          ) : detail ? (
            <>
              {/* Student Profile & Readiness Card */}
              <div className="ml-adm-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[18px] font-bold text-[var(--adm-ink)]">
                        {detail.student.name}
                      </h2>
                      <AdminStatusPill>{detail.student.studentCode}</AdminStatusPill>
                      {detail.student.classNumber && (
                        <AdminStatusPill tone="gold">Class {detail.student.classNumber}</AdminStatusPill>
                      )}
                      {detail.student.rollNumber && (
                        <AdminStatusPill>Roll {detail.student.rollNumber}</AdminStatusPill>
                      )}
                    </div>
                    <p className="text-[12px] text-[var(--adm-muted)] mt-1 tabular-nums">
                      {detail.stats.completedCount} of {detail.stats.totalTopics} chapters completed ·{" "}
                      {detail.stats.inProgressCount} in progress · {detail.stats.leftCount} remaining
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/students/${detail.student.id}`}
                      className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-3 text-[12px]"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Profile</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setIsAssignModalOpen(true)}
                      className="ml-adm-btn-primary hidden sm:inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Assign plan</span>
                    </button>
                  </div>
                </div>

                {/* Overall Progress Bar (350ms smooth fill) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px] font-medium">
                    <span className="text-[var(--adm-muted)]">Overall syllabus completion</span>
                    <span className="font-bold text-[var(--adm-gold)] tabular-nums">
                      {detail.stats.completionRate}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--adm-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--adm-gold)] ml-adm-progress-fill"
                      style={{ width: `${Math.min(100, detail.stats.completionRate)}%` }}
                    />
                  </div>
                </div>

                {(detail.stats.notUnderstoodCount > 0 ||
                  detail.stats.highlyDoubtfulCount > 0 ||
                  detail.stats.needsImprovementCount > 0 ||
                  detail.stats.nextScheduledTopic) && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {detail.stats.notUnderstoodCount > 0 && (
                      <AdminStatusPill tone="danger">
                        Not understood: {detail.stats.notUnderstoodCount}
                      </AdminStatusPill>
                    )}
                    {detail.stats.highlyDoubtfulCount > 0 && (
                      <AdminStatusPill tone="danger">
                        Highly doubtful: {detail.stats.highlyDoubtfulCount}
                      </AdminStatusPill>
                    )}
                    {detail.stats.needsImprovementCount > 0 && (
                      <AdminStatusPill tone="warning">
                        Needs improvement: {detail.stats.needsImprovementCount}
                      </AdminStatusPill>
                    )}
                    {detail.stats.nextScheduledTopic && (
                      <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-2.5 py-1 text-[11px] text-[var(--adm-muted)]">
                        <CalendarClock className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
                        Next: <strong className="text-[var(--adm-ink)]">{detail.stats.nextScheduledTopic.title}</strong>{" "}
                        ({formatDateShort(detail.stats.nextScheduledTopic.assignedDate)})
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Plans List */}
              {detail.plans.length === 0 ? (
                <EmptyState
                  icon={<Layers className="h-6 w-6" />}
                  title="No Syllabus Plans Assigned Yet"
                  description={`${detail.student.name} has no syllabus plan yet. Create a plan to start tracking chapters.`}
                  action={
                    <button
                      type="button"
                      onClick={() => setIsAssignModalOpen(true)}
                      className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Assign first syllabus plan</span>
                    </button>
                  }
                />
              ) : (
                detail.plans.map((plan) => {
                  const completedInPlan = plan.topics.filter(
                    (t) => t.status === "COMPLETED",
                  ).length;
                  const pct =
                    plan.topics.length > 0
                      ? Math.round((completedInPlan / plan.topics.length) * 100)
                      : 0;
                  const isPlanBusy = busyPlanId === plan.id;

                  return (
                    <section key={plan.id} className="ml-adm-card overflow-hidden">
                      <div className="border-b border-[var(--adm-divider)] bg-[var(--adm-elevated)]/60 p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <AdminStatusPill tone="gold">{plan.subjectName}</AdminStatusPill>
                              <h3 className="text-[15px] font-bold text-[var(--adm-ink)]">
                                {plan.title}
                              </h3>
                            </div>
                            <p className="text-[12px] text-[var(--adm-muted)] mt-1 tabular-nums">
                              {completedInPlan}/{plan.topics.length} completed ({pct}%) ·{" "}
                              {plan.dailyMinutes} min/day
                              {plan.examTargetDate
                                ? ` · Target ${formatDateShort(plan.examTargetDate)}`
                                : ""}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isPlanBusy}
                              onClick={() =>
                                setAddTopicPlan({ id: plan.id, title: plan.title })
                              }
                              className="ml-adm-btn-primary hidden sm:inline-flex min-h-[44px] items-center gap-1 px-3 text-[12px]"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Add chapter</span>
                            </button>
                            <AdminRecordActionMenu
                              contextTitle={plan.title}
                              contextSubtitle={`${plan.subjectName} · ${plan.topics.length} chapters`}
                              actions={[
                                {
                                  id: "add",
                                  label: "Add chapter",
                                  onClick: () =>
                                    setAddTopicPlan({ id: plan.id, title: plan.title }),
                                },
                                {
                                  id: "replan",
                                  label: "Replan study schedule",
                                  onClick: () => void handleReplan(plan),
                                },
                                {
                                  id: "delete",
                                  label: "Delete plan...",
                                  destructive: true,
                                  confirmLabel: "Confirm delete plan",
                                  onClick: () => void handleDeletePlan(plan.id),
                                },
                              ]}
                            />
                          </div>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-[var(--adm-canvas)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--adm-gold)] ml-adm-progress-fill"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="divide-y divide-[var(--adm-divider)]">
                        {plan.topics.map((topic, idx) => {
                          const badge = statusBadgeMeta(topic.status);
                          const isBusy = busyTopicId === topic.id;
                          const pillTone =
                            badge.variant === "success"
                              ? "success"
                              : badge.variant === "danger"
                                ? "danger"
                                : badge.variant === "warning"
                                  ? "warning"
                                  : badge.variant === "info"
                                    ? "gold"
                                    : "neutral";

                          return (
                            <div
                              key={topic.id}
                              className="p-4 flex flex-col gap-3 hover:bg-[var(--adm-elevated)]/40 transition-colors"
                            >
                              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                <div className="space-y-1.5 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[11px] font-mono text-[var(--adm-muted)]">
                                      #{idx + 1}
                                    </span>
                                    {topic.unitName && (
                                      <AdminStatusPill>{topic.unitName}</AdminStatusPill>
                                    )}
                                    <AdminStatusPill tone={pillTone}>{badge.label}</AdminStatusPill>
                                  </div>

                                  <p className="text-[14px] font-semibold text-[var(--adm-ink)]">
                                    {topic.title}
                                  </p>

                                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--adm-muted)] pt-0.5">
                                    <span>Target: {formatDateShort(topic.assignedDate)}</span>
                                    <span>Duration: {topic.estimatedMinutes} min</span>
                                    <span>Stage: {topic.currentStage}</span>
                                  </div>

                                  {topic.studentNotes && (
                                    <p className="text-[12px] text-[var(--adm-muted)] rounded-[8px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-3 py-2">
                                      <strong className="text-[var(--adm-ink)]">Remarks:</strong>{" "}
                                      {topic.studentNotes}
                                    </p>
                                  )}
                                </div>

                                {/* Compact Controls */}
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <select
                                    aria-label={`Status for ${topic.title}`}
                                    value={topic.status}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      void handleUpdateTopic(topic.id, {
                                        status: e.target.value as TopicStatus,
                                      })
                                    }
                                    className="h-11 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-2.5 text-[12px] font-medium text-[var(--adm-ink)]"
                                  >
                                    {TOPIC_STATUS_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>

                                  <select
                                    aria-label={`ULTR Stage for ${topic.title}`}
                                    value={topic.currentStage}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      void handleUpdateTopic(topic.id, {
                                        currentStage: e.target.value as UltrStage,
                                      })
                                    }
                                    className="h-11 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-2.5 text-[12px] font-medium text-[var(--adm-ink)]"
                                  >
                                    {ULTR_STAGES.map((st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    ))}
                                  </select>

                                  <AdminRecordActionMenu
                                    contextTitle={topic.title}
                                    contextSubtitle={plan.subjectName}
                                    actions={[
                                      ...(topic.status !== "COMPLETED"
                                        ? [
                                            {
                                              id: "complete",
                                              label: "Mark completed",
                                              onClick: () =>
                                                void handleUpdateTopic(topic.id, {
                                                  status: "COMPLETED",
                                                  currentStage: "REPEAT",
                                                }),
                                            },
                                          ]
                                        : []),
                                      {
                                        id: "note",
                                        label: "Edit teacher remarks",
                                        onClick: () =>
                                          setEditingNoteTopic({
                                            id: topic.id,
                                            title: topic.title,
                                            note: topic.studentNotes || "",
                                          }),
                                      },
                                      {
                                        id: "delete-topic",
                                        label: "Delete chapter...",
                                        destructive: true,
                                        confirmLabel: "Confirm delete chapter",
                                        onClick: () => void handleDeleteTopic(topic.id),
                                      },
                                    ]}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Assign Syllabus Plan Modal */}
      <Modal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        title={`Assign Syllabus Plan${detail ? ` — ${detail.student.name}` : ""}`}
      >
        <form onSubmit={handleCreatePlanForStudent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Subject Name
              </label>
              <Input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="e.g. Physics, Mathematics"
                required
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Plan Title
              </label>
              <Input
                value={planTitle}
                onChange={(e) => setPlanTitle(e.target.value)}
                placeholder="e.g. Term 1 ICSE Heat & Optics"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Exam Target Date (Optional)
              </label>
              <Input
                type="date"
                value={examTargetDate}
                onChange={(e) => setExamTargetDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Daily Study Minutes
              </label>
              <Input
                type="number"
                min={30}
                max={360}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-label font-semibold text-ink-700 mb-1">
              Paste Syllabus Chapters / Topics (one per line)
            </label>
            <textarea
              rows={6}
              value={syllabusText}
              onChange={(e) => setSyllabusText(e.target.value)}
              placeholder={"Unit 1: Heat\n1. Units of Heat and Temperature\n2. Celsius to Kelvin Conversion\n3. Modes of Heat Transfer & Thermos Flask"}
              className="w-full rounded-control border border-ink-200 bg-surface-base p-3 text-body-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label className="block text-label font-semibold text-ink-700 mb-1">
              Or Upload Syllabus Image (Optional)
            </label>
            <label className="flex items-center justify-center gap-2 border border-dashed border-ink-300 rounded-control p-3 text-body-sm text-ink-600 cursor-pointer hover:bg-surface-sunken/60 transition">
              <ImagePlus className="h-4 w-4 text-brand-600" />
              <span>{syllabusImage ? syllabusImage.name : "Choose JPEG / PNG / WebP image"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => setSyllabusImage(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAssignModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isCreatingPlan}
              className="bg-brand-600 hover:bg-brand-700"
            >
              {isCreatingPlan ? "Creating Plan..." : "Create & Schedule Plan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Topic Modal */}
      <Modal
        isOpen={Boolean(addTopicPlan)}
        onClose={() => setAddTopicPlan(null)}
        title={`Add Topic — ${addTopicPlan?.title ?? ""}`}
      >
        <form onSubmit={handleAddTopicToPlan} className="space-y-4">
          <div>
            <label className="block text-label font-semibold text-ink-700 mb-1">
              Topic Title
            </label>
            <Input
              value={newTopicTitle}
              onChange={(e) => setNewTopicTitle(e.target.value)}
              placeholder="e.g. Thermos Flask & Radiation Applications"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Unit / Chapter
              </label>
              <Input
                value={newTopicUnit}
                onChange={(e) => setNewTopicUnit(e.target.value)}
                placeholder="Core Syllabus"
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Est. Minutes
              </label>
              <Input
                type="number"
                min={15}
                max={180}
                value={newTopicMinutes}
                onChange={(e) => setNewTopicMinutes(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-label font-semibold text-ink-700 mb-1">
                Initial Status
              </label>
              <select
                value={newTopicStatus}
                onChange={(e) => setNewTopicStatus(e.target.value as TopicStatus)}
                className="w-full h-10 rounded-control border border-ink-200 bg-surface-base px-2.5 text-body-sm text-ink-900"
              >
                {TOPIC_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddTopicPlan(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isAddingTopic}
              className="bg-brand-600 hover:bg-brand-700"
            >
              {isAddingTopic ? "Adding..." : "Add Topic"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Topic Note Modal */}
      <Modal
        isOpen={Boolean(editingNoteTopic)}
        onClose={() => setEditingNoteTopic(null)}
        title={`Topic Remarks — ${editingNoteTopic?.title ?? ""}`}
      >
        {editingNoteTopic && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleUpdateTopic(editingNoteTopic.id, {
                studentNotes: editingNoteTopic.note,
              });
              setEditingNoteTopic(null);
            }}
            className="space-y-4"
          >
            <textarea
              rows={4}
              value={editingNoteTopic.note}
              onChange={(e) =>
                setEditingNoteTopic((prev) =>
                  prev ? { ...prev, note: e.target.value } : null
                )
              }
              placeholder="Add revision notes, parent feedback, or doubt-clearing remarks..."
              className="w-full rounded-control border border-ink-200 bg-surface-base p-3 text-body-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingNoteTopic(null)}
              >
                Cancel
              </Button>
              <Button type="submit" className="bg-brand-600 hover:bg-brand-700">
                Save Notes
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
