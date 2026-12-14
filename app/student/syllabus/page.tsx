"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Clock,
  MoreHorizontal,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";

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
}

interface SyllabusPlanRow {
  id: string;
  title: string;
  subjectName: string;
  examTargetDate: string | null;
  dailyMinutes: number;
  topics: SyllabusTopicRow[];
}

interface SyllabusStats {
  totalTopics: number;
  completedCount: number;
  leftCount: number;
  completionRate: number;
  highlyDoubtfulCount: number;
  needsImprovementCount: number;
  notUnderstoodCount: number;
  inProgressCount: number;
  nextScheduledTopic: {
    id: string;
    title: string;
    subjectName: string;
    assignedDate: string | null;
    assignedTimeSlot: string | null;
    currentStage: string;
  } | null;
}

const ULTR_STAGES = ["INQUIRE", "UNDERSTAND", "LEARN", "TEST", "REPEAT"] as const;

const COMPREHENSION_OPTIONS: Array<{ value: TopicStatus; label: string }> = [
  { value: "NOT_STARTED", label: "Not started (Queued)" },
  { value: "COMPLETED", label: "Understood completely" },
  { value: "NEEDS_IMPROVEMENT", label: "Needs improvement" },
  { value: "HIGHLY_DOUBTFUL", label: "I have several doubts" },
  { value: "NOT_UNDERSTOOD", label: "Not understood" },
];

function formatDateParts(iso: string | null): { day: string; month: string; compact: string } {
  if (!iso) return { day: "—", month: "TBD", compact: "TBD" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: "—", month: "TBD", compact: "TBD" };
  const day = d.toLocaleDateString("en-GB", { day: "numeric" });
  const month = d.toLocaleDateString("en-GB", { month: "short" }).toUpperCase();
  return { day, month, compact: `${day} ${month}` };
}

function formatLongDate(iso: string | null): string {
  if (!iso) return "No target date set";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "No target date set";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function statusDisplayLabel(status: TopicStatus): string {
  switch (status) {
    case "COMPLETED":
      return "Completed";
    case "NEEDS_IMPROVEMENT":
      return "Needs improvement";
    case "HIGHLY_DOUBTFUL":
      return "Several doubts";
    case "NOT_UNDERSTOOD":
      return "Not understood";
    case "UNDERSTAND":
    case "LEARN":
    case "TEST":
    case "REPEAT":
      return status.charAt(0) + status.slice(1).toLowerCase();
    default:
      return "Queued";
  }
}

export default function StudentSyllabusPage() {
  const toast = useToast();
  const [plans, setPlans] = useState<SyllabusPlanRow[]>([]);
  const [stats, setStats] = useState<SyllabusStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<
    "ALL" | "QUEUED" | "COMPLETED" | "NEEDS_REVIEW"
  >("ALL");

  // Modals (Add Syllabus + Plan Options)
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [planOptionsFor, setPlanOptionsFor] = useState<SyllabusPlanRow | null>(null);

  // Add Syllabus form state
  const [title, setTitle] = useState("");
  const [subjectName, setSubjectName] = useState("Mathematics");
  const [examTargetDate, setExamTargetDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [dailyMinutes, setDailyMinutes] = useState("60");
  const [syllabusText, setSyllabusText] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);

  const [updatingTopicId, setUpdatingTopicId] = useState<string | null>(null);
  const [replanningId, setReplanningId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadSyllabus = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/student/syllabus");
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load syllabus tracker.");
      }
      const fetchedPlans: SyllabusPlanRow[] = json.plans ?? [];
      setPlans(fetchedPlans);
      setStats(json.stats ?? null);
      setSelectedPlanId((prev) =>
        prev && fetchedPlans.some((p) => p.id === prev) ? prev : fetchedPlans[0]?.id ?? ""
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load syllabus tracker.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSyllabus();
  }, [loadSyllabus]);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageFile && !syllabusText.trim()) {
      toast.error("Provide syllabus image or topics", "Upload a syllabus photo or enter chapter names.");
      return;
    }

    try {
      setCreating(true);
      const formData = new FormData();
      if (title.trim()) formData.append("title", title.trim());
      formData.append("subjectName", subjectName.trim() || "Mathematics");
      if (examTargetDate) formData.append("examTargetDate", examTargetDate);
      formData.append("dailyMinutes", dailyMinutes || "60");
      if (syllabusText.trim()) formData.append("syllabusText", syllabusText.trim());
      if (imageFile) formData.append("image", imageFile);

      const res = await fetch("/api/student/syllabus", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Syllabus upload failed", json.error || "Please try again.");
        return;
      }

      const mergedMsg = json.plan?.mergedIntoExisting
        ? `Merged ${json.plan?.addedCount ?? 0} new topic(s) into ${subjectName} (${json.plan?.skippedDuplicates ?? 0} duplicate(s) merged cleanly).`
        : `Scheduled ${json.plan?.topics?.length ?? 0} topics with days, dates & study slots.`;
      toast.success("Study plan aligned", mergedMsg);
      setTitle("");
      setSyllabusText("");
      setImageFile(null);
      setIsAddOpen(false);
      if (json.plan?.id) setSelectedPlanId(json.plan.id);
      await loadSyllabus();
    } catch {
      toast.error("Upload failed", "Network error while creating your syllabus plan.");
    } finally {
      setCreating(false);
    }
  };

  const handleTopicPatch = async (
    topicId: string,
    patch: { status?: TopicStatus; currentStage?: string; studentNotes?: string }
  ) => {
    try {
      setUpdatingTopicId(topicId);
      const res = await fetch(`/api/student/syllabus/topics/${topicId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Update failed", json.error || "Could not save topic progress.");
        return;
      }
      if (patch.status === "COMPLETED") {
        toast.success("Completed", "Topic marked complete & synced to homework/practice.");
      } else if (patch.studentNotes !== undefined) {
        toast.success("Reflection saved", "Your Feynman summary is stored on this chapter.");
      } else if (patch.status) {
        toast.success("Progress updated");
      }
      await loadSyllabus();
    } catch {
      toast.error("Update failed", "Network error while saving topic.");
    } finally {
      setUpdatingTopicId(null);
    }
  };

  const handleDeleteTopic = async (topicId: string, topicTitle: string) => {
    try {
      setUpdatingTopicId(topicId);
      const res = await fetch(`/api/student/syllabus/topics/${topicId}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Delete failed", json.error || "Could not remove topic.");
        return;
      }
      if (expandedTopicId === topicId) setExpandedTopicId(null);
      toast.success("Topic deleted", `"${topicTitle}" removed from your study timeline.`);
      await loadSyllabus();
    } catch {
      toast.error("Delete failed", "Network error while removing topic.");
    } finally {
      setUpdatingTopicId(null);
    }
  };

  const handleReplan = async (plan: SyllabusPlanRow) => {
    try {
      setReplanningId(plan.id);
      const res = await fetch(`/api/student/syllabus/${plan.id}/replan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examTargetDate: plan.examTargetDate,
          dailyMinutes: plan.dailyMinutes || 60,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Re-align failed", json.error || "Could not reschedule remaining dates.");
        return;
      }
      setPlanOptionsFor(null);
      toast.success("Timeline realigned", "Prioritized doubtful topics earlier while preserving completed work.");
      await loadSyllabus();
    } catch {
      toast.error("Re-align failed", "Network error while rescheduling.");
    } finally {
      setReplanningId(null);
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoadingState label="Loading your Study Planner..." />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load Study Planner"
        description={error}
        onRetry={() => void loadSyllabus()}
        retryLabel="Retry"
      />
    );
  }

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0] ?? null;
  const planTopics = activePlan?.topics ?? [];
  const planCompleted = planTopics.filter((t) => t.status === "COMPLETED").length;
  const planPct = planTopics.length ? Math.round((planCompleted / planTopics.length) * 100) : 0;

  const filteredTopics = planTopics.filter((t) => {
    if (timelineFilter === "ALL") return true;
    if (timelineFilter === "COMPLETED") return t.status === "COMPLETED";
    if (timelineFilter === "QUEUED") {
      return !["COMPLETED", "HIGHLY_DOUBTFUL", "NEEDS_IMPROVEMENT", "NOT_UNDERSTOOD"].includes(t.status);
    }
    return ["HIGHLY_DOUBTFUL", "NEEDS_IMPROVEMENT", "NOT_UNDERSTOOD"].includes(t.status);
  });

  const heroTopic =
    planTopics.find((t) => t.status !== "COMPLETED") ??
    (stats?.nextScheduledTopic
      ? {
          id: stats.nextScheduledTopic.id,
          title: stats.nextScheduledTopic.title,
          assignedDate: stats.nextScheduledTopic.assignedDate,
          assignedTimeSlot: stats.nextScheduledTopic.assignedTimeSlot,
          estimatedMinutes: 45,
        }
      : null);

  const heroDate = formatDateParts(heroTopic?.assignedDate ?? null);

  return (
    <div className="ml-planner mx-auto max-w-[1000px] pb-20 space-y-6">
      {/* Intro Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[var(--planner-accent)]">
            MINDORA
          </p>
          <h1 className="font-serif text-[34px] sm:text-[38px] font-medium leading-[1.1] tracking-[-0.03em] text-[var(--planner-ink)] mt-1">
            Study planner.
          </h1>
          <p className="text-[13px] text-[var(--planner-muted)] mt-1">
            Small steps. Stronger understanding.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="ml-planner-btn-secondary inline-flex items-center gap-1.5 rounded-[12px] px-4 py-2.5 text-[13px] font-semibold min-h-[44px]"
        >
          <Plus className="h-4 w-4" />
          <span>Add syllabus</span>
        </button>
      </div>

      {/* Main Two-Column Study Planner Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.35fr] gap-5 items-start">
        {/* Left Column: Hero Next Session + Study Rhythm */}
        <section className="space-y-4">
          <div className="ml-planner-hero rounded-[20px] p-5 sm:p-6 relative overflow-hidden">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 -top-10 font-serif text-[190px] leading-none text-white/[0.045]"
            >
              ◇
            </span>
            <div className="flex items-center justify-between gap-2 relative">
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#d4c4af]">
                NEXT STUDY SESSION
              </span>
              <span className="text-[12px] font-semibold text-[#d4c4af]">
                {heroTopic ? heroDate.compact : "ALL DONE"}
              </span>
            </div>

            <h2 className="font-serif text-[26px] sm:text-[29px] font-medium leading-tight text-[#fffaf2] mt-3 relative">
              {heroTopic ? heroTopic.title : "All caught up"}
            </h2>
            <p className="text-[12px] text-[#d4c4af] mt-1.5 relative">
              {heroTopic
                ? `${activePlan?.subjectName ?? stats?.nextScheduledTopic?.subjectName ?? "Syllabus"} · ${
                    heroTopic.assignedTimeSlot || "5:00–5:45 PM"
                  } · ${heroTopic.estimatedMinutes ?? 45} min`
                : "Upload your next subject syllabus or review completed concepts."}
            </p>

            {heroTopic ? (
              <div className="mt-5 flex flex-wrap items-center gap-2.5 relative">
                <button
                  type="button"
                  onClick={() => {
                    setTimelineFilter("ALL");
                    setExpandedTopicId(heroTopic.id);
                    const el = document.getElementById(`topic-${heroTopic.id}`);
                    el?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  className="inline-flex items-center gap-2 rounded-[12px] bg-[#e8d2b4] px-4 py-2.5 min-h-[44px] text-[13px] font-bold text-[#302b39] hover:brightness-95 transition"
                >
                  <span>Start learning</span>
                  <span aria-hidden="true">→</span>
                </button>
                <Link
                  href={`/student/tutor?topicId=${heroTopic.id}&subject=${encodeURIComponent(
                    activePlan?.subjectName ?? ""
                  )}`}
                  className="inline-flex items-center gap-1.5 rounded-[12px] border border-white/20 px-3.5 py-2.5 min-h-[44px] text-[12px] font-semibold text-[#fffaf2] hover:bg-white/10 transition"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#d6af7d]" />
                  <span>Ask AI Tutor</span>
                </Link>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-[12px] bg-[#e8d2b4] px-4 py-2.5 min-h-[44px] text-[13px] font-bold text-[#302b39]"
              >
                <Plus className="h-4 w-4" />
                <span>Add next syllabus</span>
              </button>
            )}
          </div>

          {/* Your Study Rhythm + Multi-Plan Selector */}
          <div className="ml-planner-card rounded-[18px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold tracking-[0.16em] uppercase text-[var(--planner-accent)]">
                  YOUR STUDY RHYTHM
                </p>
                <h3 className="text-[16px] font-bold text-[var(--planner-ink)] mt-1">
                  {activePlan?.dailyMinutes ?? 60} minutes a day
                </h3>
              </div>
              <Clock className="h-6 w-6 text-[var(--planner-muted)]" aria-hidden="true" />
            </div>
            <p className="text-[12px] text-[var(--planner-muted)]">
              Exam target · {formatLongDate(activePlan?.examTargetDate ?? null)}
            </p>

            {plans.length > 1 && (
              <div className="pt-2 border-t border-[var(--planner-line)] flex flex-wrap gap-1.5">
                {plans.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlanId(p.id);
                      setExpandedTopicId(null);
                    }}
                    className={`rounded-full px-3 py-1.5 text-[12px] font-semibold border transition ${
                      p.id === activePlan?.id
                        ? "ml-planner-pill-active"
                        : "ml-planner-pill"
                    }`}
                  >
                    {p.subjectName}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Active Syllabus Progress + Expandable Timeline */}
        <section className="space-y-4">
          {!activePlan ? (
            <div className="ml-planner-card rounded-[18px] p-8 text-center space-y-3">
              <p className="font-serif text-[22px] text-[var(--planner-ink)]">No study syllabus yet</p>
              <p className="text-[13px] text-[var(--planner-muted)] max-w-md mx-auto">
                Add your first subject syllabus or upload a textbook index photo to generate scheduled study days and Socratic prompts.
              </p>
              <button
                type="button"
                onClick={() => setIsAddOpen(true)}
                className="ml-planner-btn-primary inline-flex items-center gap-2 rounded-[12px] px-4 py-2.5 text-[13px] font-semibold min-h-[44px]"
              >
                <Plus className="h-4 w-4" />
                <span>Add syllabus</span>
              </button>
            </div>
          ) : (
            <>
              <div className="ml-planner-card rounded-[18px] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.16em] uppercase text-[var(--planner-accent)]">
                      ACTIVE SYLLABUS
                    </p>
                    <h2 className="font-serif text-[22px] font-medium text-[var(--planner-ink)] mt-0.5">
                      {activePlan.subjectName}
                      {activePlan.title && activePlan.title !== activePlan.subjectName ? (
                        <span className="text-[13px] font-sans font-normal text-[var(--planner-muted)] ml-2">
                          · {activePlan.title}
                        </span>
                      ) : null}
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Plan options"
                    onClick={() => setPlanOptionsFor(activePlan)}
                    className="ml-planner-icon-btn inline-flex items-center justify-center rounded-[12px] min-h-[44px] min-w-[44px]"
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 mt-3 text-[12px]">
                  <span className="text-[var(--planner-muted)]">
                    {planCompleted} of {planTopics.length} topics completed
                  </span>
                  <strong className="font-numeric text-[14px] text-[var(--planner-ink)]">{planPct}%</strong>
                </div>

                <div className="h-[6px] w-full rounded-full bg-[var(--planner-line)] mt-2.5 mb-2 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--planner-accent)] transition-all duration-300"
                    style={{ width: `${planPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[var(--planner-muted)]">
                  Track comprehension at your own pace · Auto-syncs with AI Homework
                </p>
              </div>

              {/* Study Timeline Header & Pills */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[18px] font-bold tracking-tight text-[var(--planner-ink)]">
                    Study timeline
                  </h2>
                  <span className="text-[12px] text-[var(--planner-muted)]">
                    {filteredTopics.length} topic{filteredTopics.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {(
                    [
                      { id: "ALL", label: "All topics" },
                      { id: "QUEUED", label: "Queued" },
                      { id: "COMPLETED", label: "Completed" },
                      { id: "NEEDS_REVIEW", label: "Needs review" },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setTimelineFilter(pill.id)}
                      className={`whitespace-nowrap rounded-full px-3.5 py-2 text-[12px] font-semibold min-h-[40px] border transition ${
                        timelineFilter === pill.id ? "ml-planner-pill-active" : "ml-planner-pill"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {/* Expandable Topic Rows (Progressive Disclosure) */}
                {filteredTopics.length === 0 ? (
                  <p className="ml-planner-card rounded-[15px] p-5 text-[13px] text-[var(--planner-muted)] text-center">
                    No chapters in this filter.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {filteredTopics.map((topic) => {
                      const isOpen = expandedTopicId === topic.id;
                      const isNext = heroTopic?.id === topic.id;
                      const d = formatDateParts(topic.assignedDate);
                      const noteValue = noteDrafts[topic.id] ?? topic.studentNotes ?? "";
                      const activeStageIdx = Math.max(
                        0,
                        ULTR_STAGES.indexOf(topic.currentStage as (typeof ULTR_STAGES)[number])
                      );
                      const ytHref = `https://www.youtube.com/results?search_query=${encodeURIComponent(
                        topic.youtubeQuery || `ICSE ${activePlan.subjectName} ${topic.title}`
                      )}`;

                      return (
                        <article
                          key={topic.id}
                          id={`topic-${topic.id}`}
                          className={`ml-planner-topic rounded-[15px] border transition ${
                            isNext ? "ml-planner-topic-today" : ""
                          }`}
                        >
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setExpandedTopicId(isOpen ? null : topic.id)}
                            className="w-full flex items-center gap-3.5 text-left p-3.5"
                          >
                            <span className="ml-planner-date w-[46px] shrink-0 rounded-[10px] py-1.5 text-center">
                              <b className="block text-[20px] leading-[1.05] font-bold">{d.day}</b>
                              <span className="block text-[10px] uppercase tracking-wider">{d.month}</span>
                            </span>

                            <span className="flex-1 min-w-0">
                              <b className="block text-[15px] font-semibold text-[var(--planner-ink)] truncate">
                                {topic.title}
                              </b>
                              <span className="block text-[12px] text-[var(--planner-muted)] mt-0.5 truncate">
                                {statusDisplayLabel(topic.status)} · {topic.assignedTimeSlot || "5:00 PM"} ·{" "}
                                {topic.estimatedMinutes} min
                              </span>
                            </span>

                            <ChevronRight
                              className={`h-4 w-4 text-[var(--planner-muted)] shrink-0 transition-transform duration-200 ${
                                isOpen ? "rotate-90" : ""
                              }`}
                            />
                          </button>

                          {isOpen && (
                            <div className="px-4 pb-4 space-y-4 ml-ios-page-enter">
                              {/* Think Like Socrates Box */}
                              <div className="ml-planner-prompt rounded-[12px] p-3.5">
                                <p className="text-[10px] font-bold tracking-[0.16em] uppercase text-[var(--planner-accent)] mb-1">
                                  THINK LIKE SOCRATES
                                </p>
                                <p className="text-[13px] italic leading-relaxed text-[var(--planner-ink)]">
                                  {topic.socraticPrompt ||
                                    `Why does ${topic.title} hold, and what changes if a boundary assumption changes?`}
                                </p>
                              </div>

                              {/* 5-Stage Learning Journey */}
                              <div>
                                <p className="text-[10px] font-bold tracking-[0.16em] uppercase text-[var(--planner-muted)] mb-2">
                                  LEARNING JOURNEY
                                </p>
                                <div className="grid grid-cols-5 gap-1">
                                  {ULTR_STAGES.map((st, idx) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={updatingTopicId === topic.id}
                                      onClick={() => void handleTopicPatch(topic.id, { currentStage: st })}
                                      className={`py-2 text-[10px] border-b-[3px] text-center transition ${
                                        activeStageIdx === idx
                                          ? "border-[var(--planner-accent)] text-[var(--planner-ink)] font-bold"
                                          : "border-[var(--planner-line)] text-[var(--planner-muted)] hover:text-[var(--planner-ink)]"
                                      }`}
                                    >
                                      {st.charAt(0) + st.slice(1).toLowerCase()}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Primary Actions: Ask AI Tutor + Revision */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <Link
                                  href={`/student/tutor?topicId=${topic.id}&subject=${encodeURIComponent(
                                    activePlan.subjectName
                                  )}`}
                                  className="ml-planner-btn-primary ml-agentic-pulse inline-flex items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 min-h-[44px] text-[13px] font-semibold"
                                >
                                  <Sparkles className="h-4 w-4 text-[#d6af7d]" />
                                  <span>Ask AI tutor</span>
                                </Link>
                                <a
                                  href={ytHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-planner-btn-secondary inline-flex items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 min-h-[44px] text-[13px] font-semibold"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                  <span>Revision</span>
                                </a>
                              </div>

                              {/* Single Comprehension Selector */}
                              <div>
                                <label
                                  htmlFor={`comp-${topic.id}`}
                                  className="block text-[12px] font-semibold text-[var(--planner-ink)] mb-1.5"
                                >
                                  How well did you understand this chapter?
                                </label>
                                <select
                                  id={`comp-${topic.id}`}
                                  value={
                                    COMPREHENSION_OPTIONS.some((o) => o.value === topic.status)
                                      ? topic.status
                                      : "NOT_STARTED"
                                  }
                                  disabled={updatingTopicId === topic.id}
                                  onChange={(e) =>
                                    void handleTopicPatch(topic.id, {
                                      status: e.target.value as TopicStatus,
                                    })
                                  }
                                  className="ml-planner-input w-full rounded-[10px] px-3 py-2.5 min-h-[44px] text-[13px]"
                                >
                                  {COMPREHENSION_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Feynman Reflection + Secondary Delete */}
                              <div>
                                <label
                                  htmlFor={`feynman-${topic.id}`}
                                  className="block text-[12px] font-semibold text-[var(--planner-ink)] mb-1.5"
                                >
                                  Feynman summary or doubt
                                </label>
                                <textarea
                                  id={`feynman-${topic.id}`}
                                  rows={2}
                                  value={noteValue}
                                  onChange={(e) =>
                                    setNoteDrafts((prev) => ({ ...prev, [topic.id]: e.target.value }))
                                  }
                                  placeholder="Explain what you learned in simple words…"
                                  className="ml-planner-input w-full rounded-[10px] p-3 text-[13px]"
                                />
                                <div className="mt-2.5 flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    disabled={updatingTopicId === topic.id}
                                    onClick={() =>
                                      void handleTopicPatch(topic.id, { studentNotes: noteValue })
                                    }
                                    className="ml-planner-btn-secondary inline-flex items-center justify-center rounded-[12px] px-4 py-2 text-[12px] font-semibold min-h-[40px]"
                                  >
                                    Save reflection
                                  </button>

                                  <button
                                    type="button"
                                    disabled={updatingTopicId === topic.id}
                                    onClick={() => void handleDeleteTopic(topic.id, topic.title)}
                                    className="inline-flex items-center gap-1 rounded-[10px] px-2.5 py-2 text-[12px] text-[var(--planner-muted)] hover:text-rose-500 transition min-h-[40px]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete topic</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Add Syllabus Modal (Real OmniRoute Vision OCR + Duplicate-Free Merge) */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Add a syllabus"
        description="Upload a syllabus photo (OCR extracted automatically) or paste chapters one per line. Duplicate subjects merge cleanly."
      >
        <form onSubmit={handleCreatePlan} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-semibold mb-1">Subject</label>
            <input
              type="text"
              required
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="e.g. Mathematics, Physics"
              className="ml-planner-input w-full rounded-[10px] px-3 py-2.5 min-h-[44px] text-[13px]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold mb-1">Plan title (optional)</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Half-yearly exam"
                className="ml-planner-input w-full rounded-[10px] px-3 py-2.5 min-h-[44px] text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Target exam date</label>
              <input
                type="date"
                value={examTargetDate}
                onChange={(e) => setExamTargetDate(e.target.value)}
                className="ml-planner-input w-full rounded-[10px] px-3 py-2.5 min-h-[44px] text-[13px]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-semibold mb-1">Daily study budget (minutes)</label>
            <input
              type="number"
              min={15}
              max={480}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(e.target.value)}
              className="ml-planner-input w-full rounded-[10px] px-3 py-2.5 min-h-[44px] text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold mb-1">
              Upload syllabus image (AI OCR · optional)
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
              className="ml-planner-input w-full rounded-[10px] px-3 py-2 text-[12px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold mb-1">Topics — one per line</label>
            <textarea
              rows={4}
              value={syllabusText}
              onChange={(e) => setSyllabusText(e.target.value)}
              placeholder={"Rectilinear figures\nMensuration\nCo-ordinate geometry"}
              className="ml-planner-input w-full rounded-[10px] p-3 text-[13px]"
            />
          </div>
          <Button type="submit" isLoading={creating} loadingLabel="Scheduling..." className="w-full">
            Create &amp; merge study plan
          </Button>
        </form>
      </Modal>

      {/* Plan Options Modal (•••) */}
      <Modal
        isOpen={Boolean(planOptionsFor)}
        onClose={() => setPlanOptionsFor(null)}
        title="Plan options"
        description="Re-align remaining topics automatically, prioritizing any flagged doubtful chapters."
      >
        {planOptionsFor && (
          <div className="space-y-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              isLoading={replanningId === planOptionsFor.id}
              onClick={() => void handleReplan(planOptionsFor)}
            >
              Re-align remaining dates
            </Button>
            <p className="text-[12px] text-[var(--planner-muted)]">
              Preserves completed chapters and adjusts upcoming slots for {planOptionsFor.subjectName}.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
