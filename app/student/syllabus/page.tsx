"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Compass,
  HelpCircle,
  ImagePlus,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Target,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
      return { label: "Queued", variant: "outline" };
  }
}

function formatDayDate(iso: string | null): string {
  if (!iso) return "Unscheduled";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unscheduled";
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export default function StudentSyllabusPage() {
  const toast = useToast();
  const [plans, setPlans] = useState<SyllabusPlanRow[]>([]);
  const [stats, setStats] = useState<SyllabusStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Upload / Create form state
  const [title, setTitle] = useState("");
  const [subjectName, setSubjectName] = useState("Physics");
  const [examTargetDate, setExamTargetDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [dailyMinutes, setDailyMinutes] = useState("60");
  const [syllabusText, setSyllabusText] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);

  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "LEFT" | "HIGHLY_DOUBTFUL" | "NEEDS_IMPROVEMENT" | "NOT_UNDERSTOOD"
  >("ALL");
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
      setPlans(json.plans ?? []);
      setStats(json.stats ?? null);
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
      toast.error("Provide syllabus image or topics", "Upload a photo of your syllabus or paste topics below.");
      return;
    }

    try {
      setCreating(true);
      const formData = new FormData();
      if (title.trim()) formData.append("title", title.trim());
      formData.append("subjectName", subjectName);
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

      toast.success(
        "Study plan aligned",
        `Scheduled ${json.plan?.topics?.length ?? 0} topics with assigned days, dates & times.`
      );
      setTitle("");
      setSyllabusText("");
      setImageFile(null);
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
        toast.success(
          "Completed just now",
          "This topic is now synced to Practice for ICSE examination questions."
        );
      }
      await loadSyllabus();
    } catch {
      toast.error("Update failed", "Network error while updating topic.");
    } finally {
      setUpdatingTopicId(null);
    }
  };

  const handleReplan = async (planId: string) => {
    try {
      setReplanningId(planId);
      const res = await fetch(`/api/student/syllabus/${planId}/replan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examTargetDate: examTargetDate || null,
          dailyMinutes: parseInt(dailyMinutes, 10) || 60,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Replan failed", json.error || "Could not reschedule topics.");
        return;
      }
      toast.success("Schedule updated", "Prioritized Doubtful & Not Understood topics earliest.");
      await loadSyllabus();
    } catch {
      toast.error("Replan failed", "Network error while rescheduling.");
    } finally {
      setReplanningId(null);
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoadingState label="Loading your Syllabus Mastery Tracker..." />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load Syllabus Tracker"
        description={error}
        onRetry={() => void loadSyllabus()}
        retryLabel="Retry"
      />
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-label font-bold uppercase tracking-wider text-brand-600">
            Socratic ULTR Mastery System
          </p>
          <h1 className="text-title-lg sm:text-display font-extrabold tracking-tight text-ink-900 mt-0.5">
            Syllabus Tracker &amp; Planner
          </h1>
          <p className="text-body-sm text-ink-500 mt-1 max-w-2xl">
            Inquire → Understand → Learn → Test → Repeat. Upload your syllabus image or topic list to auto-schedule days, dates &amp; study slots and isolate doubtful topics before exam day.
          </p>
        </div>

        <Link href="/student/tutor">
          <Button variant="primary" size="md">
            <Sparkles className="h-4 w-4 mr-1.5" />
            Ask AI Tutor
          </Button>
        </Link>
      </header>

      {/* Readiness KPIs */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-label font-bold uppercase tracking-wider text-ink-500">
                Completion Rate
              </p>
              <p className="text-title-lg font-extrabold text-brand-600 tabular-nums mt-1">
                {stats.completionRate}%
              </p>
              <p className="text-label text-ink-500 mt-0.5">
                {stats.completedCount} / {stats.totalTopics} topics done
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-label font-bold uppercase tracking-wider text-ink-500">
                Topics Left
              </p>
              <p className="text-title-lg font-extrabold text-ink-900 tabular-nums mt-1">
                {stats.leftCount}
              </p>
              <p className="text-label text-ink-500 mt-0.5">Remaining to master</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-label font-bold uppercase tracking-wider text-danger-fg">
                Highly Doubtful
              </p>
              <p className="text-title-lg font-extrabold text-danger-fg tabular-nums mt-1">
                {stats.highlyDoubtfulCount}
              </p>
              <p className="text-label text-ink-500 mt-0.5">Priority Socratic review</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-label font-bold uppercase tracking-wider text-warning-fg">
                Needs Improvement
              </p>
              <p className="text-title-lg font-extrabold text-warning-fg tabular-nums mt-1">
                {stats.needsImprovementCount}
              </p>
              <p className="text-label text-ink-500 mt-0.5">Repeat &amp; practice</p>
            </CardContent>
          </Card>

          <Card className="col-span-2 lg:col-span-1">
            <CardContent className="p-4">
              <p className="text-label font-bold uppercase tracking-wider text-danger-fg">
                Not Understood
              </p>
              <p className="text-title-lg font-extrabold text-danger-fg tabular-nums mt-1">
                {stats.notUnderstoodCount}
              </p>
              <p className="text-label text-ink-500 mt-0.5">Watch video + Ask Tutor</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Next Scheduled Session Banner */}
      {stats?.nextScheduledTopic && (
        <Card className="border-brand-200">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-control bg-brand-50 flex items-center justify-center shrink-0">
                <CalendarClock className="h-5 w-5 text-brand-600" />
              </div>
              <div>
                <p className="text-label font-bold uppercase tracking-wider text-brand-600">
                  Next Assigned Study Slot • {formatDayDate(stats.nextScheduledTopic.assignedDate)} •{" "}
                  {stats.nextScheduledTopic.assignedTimeSlot}
                </p>
                <p className="text-body font-bold text-ink-900 mt-0.5">
                  {stats.nextScheduledTopic.title}{" "}
                  <span className="text-ink-500 font-semibold">
                    ({stats.nextScheduledTopic.subjectName})
                  </span>
                </p>
              </div>
            </div>
            <Link
              href={`/student/tutor?topicId=${stats.nextScheduledTopic.id}&subject=${encodeURIComponent(
                stats.nextScheduledTopic.subjectName
              )}`}
            >
              <Button variant="secondary" size="sm">
                Start Socratic Session
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Upload / Align Syllabus Card */}
      <Card>
        <CardHeader className="p-5 pb-3 border-b border-ink-100">
          <CardTitle className="flex items-center gap-2 text-body-md font-bold">
            <ImagePlus className="h-5 w-5 text-brand-600" />
            Upload Syllabus Image or Outline
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={handleCreatePlan} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-label font-bold text-ink-700 mb-1">
                  Subject
                </label>
                <select
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  className="h-11 w-full rounded-control border px-3 text-body-sm font-semibold"
                >
                  <option value="Mathematics">Mathematics</option>
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Biology">Biology</option>
                  <option value="Computer Applications">Computer Applications (BlueJ/Java)</option>
                </select>
              </div>

              <div>
                <label className="block text-label font-bold text-ink-700 mb-1">
                  Plan Title (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Half-Yearly Term 1"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-11 w-full rounded-control border px-3 text-body-sm"
                />
              </div>

              <div>
                <label className="block text-label font-bold text-ink-700 mb-1">
                  Target Exam Date
                </label>
                <input
                  type="date"
                  value={examTargetDate}
                  onChange={(e) => setExamTargetDate(e.target.value)}
                  className="h-11 w-full rounded-control border px-3 text-body-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-label font-bold text-ink-700 mb-1">
                  Daily Study Budget (mins)
                </label>
                <input
                  type="number"
                  min={30}
                  max={360}
                  step={15}
                  value={dailyMinutes}
                  onChange={(e) => setDailyMinutes(e.target.value)}
                  className="h-11 w-full rounded-control border px-3 text-body-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-label font-bold text-ink-700">
                  1. Upload Syllabus Image (JPG, PNG, WebP — OmniRoute Vision OCR)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-control border p-2.5 text-body-sm"
                />
                {imageFile && (
                  <p className="text-label font-semibold text-success-fg">
                    Selected: {imageFile.name}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-label font-bold text-ink-700">
                  2. Or Paste Chapters &amp; Topics (One per line)
                </label>
                <textarea
                  rows={3}
                  placeholder={"Unit 1: Motion\nNewton's Laws of Motion\nConservation of Momentum\nWork, Power & Energy"}
                  value={syllabusText}
                  onChange={(e) => setSyllabusText(e.target.value)}
                  className="w-full rounded-control border p-3 text-body-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-label text-ink-500">
                Process: <strong className="text-ink-900">Inquire (Socratic) → Understand → Learn → Test → Repeat</strong>
              </p>
              <Button type="submit" variant="primary" isLoading={creating} loadingLabel="Aligning Syllabus">
                <Target className="h-4 w-4 mr-1.5" />
                Generate Study Plan &amp; Schedule
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Filter Pills */}
      {plans.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "ALL", label: "All Topics" },
              { key: "LEFT", label: `Topics Left (${stats?.leftCount ?? 0})` },
              { key: "HIGHLY_DOUBTFUL", label: `Highly Doubtful (${stats?.highlyDoubtfulCount ?? 0})` },
              { key: "NEEDS_IMPROVEMENT", label: `Needs Improvement (${stats?.needsImprovementCount ?? 0})` },
              { key: "NOT_UNDERSTOOD", label: `Not Understood (${stats?.notUnderstoodCount ?? 0})` },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`min-h-11 px-3.5 rounded-control text-body-sm font-bold transition ${
                statusFilter === f.key ? "ml-nav-active" : "ml-nav-link border border-ink-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Plans & Topic Checklist */}
      {plans.map((plan) => {
        const visibleTopics = plan.topics.filter((t) => {
          if (statusFilter === "ALL") return true;
          if (statusFilter === "LEFT") return t.status !== "COMPLETED";
          return t.status === statusFilter;
        });

        const doneInPlan = plan.topics.filter((t) => t.status === "COMPLETED").length;
        const pct =
          plan.topics.length > 0 ? Math.round((doneInPlan / plan.topics.length) * 100) : 0;

        return (
          <Card key={plan.id}>
            <CardHeader className="p-5 pb-3 border-b border-ink-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-title-sm font-extrabold text-ink-900">
                    {plan.title}
                  </CardTitle>
                  <Badge variant="info">{plan.subjectName}</Badge>
                  <Badge variant={pct === 100 ? "success" : "outline"}>{pct}% Complete</Badge>
                </div>
                <p className="text-body-sm text-ink-500 mt-1">
                  {plan.topics.length} topics • {plan.dailyMinutes} mins/day
                  {plan.examTargetDate ? ` • Exam Target: ${formatDayDate(plan.examTargetDate)}` : ""}
                </p>
              </div>

              <Button
                variant="outline"
                size="sm"
                isLoading={replanningId === plan.id}
                onClick={() => void handleReplan(plan.id)}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Re-Align Remaining Dates
              </Button>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 space-y-3">
              {visibleTopics.length === 0 ? (
                <p className="text-body-sm text-ink-500 text-center py-4">
                  No topics match the selected filter in this plan.
                </p>
              ) : (
                visibleTopics.map((topic) => {
                  const badge = statusBadgeMeta(topic.status);
                  const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
                    topic.youtubeQuery || `${topic.title} ${plan.subjectName} Class revision`
                  )}`;
                  const busy = updatingTopicId === topic.id;

                  return (
                    <div
                      key={topic.id}
                      className="ml-glass-card-flat rounded-panel p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {topic.unitName && (
                              <span className="text-label font-bold uppercase tracking-wide text-ink-500">
                                {topic.unitName}
                              </span>
                            )}
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                            <Badge variant="outline">
                              <CalendarClock className="h-3 w-3 mr-1" />
                              {formatDayDate(topic.assignedDate)} • {topic.assignedTimeSlot || "Flexible"}
                            </Badge>
                          </div>
                          <h3 className="text-body-md font-bold text-ink-900">{topic.title}</h3>
                          {topic.socraticPrompt && (
                            <p className="text-body-sm text-ink-500 italic">
                              Socrates Ask: &ldquo;{topic.socraticPrompt}&rdquo;
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <a
                            href={ytSearchUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rb-btn rb-btn-outline inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-label font-bold"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            YouTube Revision
                          </a>
                          <Link
                            href={`/student/tutor?topicId=${topic.id}&subject=${encodeURIComponent(
                              plan.subjectName
                            )}`}
                          >
                            <Button size="sm" variant="secondary">
                              <Sparkles className="h-3.5 w-3.5 mr-1" />
                              Ask AI
                            </Button>
                          </Link>
                          {topic.status === "COMPLETED" && (
                            <Link
                              href={`/practice?topic=${encodeURIComponent(topic.title)}`}
                            >
                              <Button size="sm" variant="outline">
                                <Target className="h-3.5 w-3.5 mr-1 text-success-fg" />
                                Practice ICSE
                              </Button>
                            </Link>
                          )}
                        </div>
                      </div>

                      {/* Socratic ULTR Stage Progression */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-label font-bold text-ink-500 mr-1">Stage:</span>
                        {ULTR_STAGES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleTopicPatch(topic.id, {
                                currentStage: st,
                                status:
                                  topic.status === "NOT_STARTED" && st !== "INQUIRE"
                                    ? (st as TopicStatus)
                                    : undefined,
                              })
                            }
                            className={`inline-btn rounded-base px-2.5 py-1 text-label font-bold border transition ${
                              topic.currentStage === st
                                ? "ml-nav-active"
                                : "border-ink-200 text-ink-500 hover:text-ink-900"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>

                      {/* Explicit Student Doubt / Completion Marking */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          size="sm"
                          variant={topic.status === "COMPLETED" ? "primary" : "outline"}
                          disabled={busy}
                          onClick={() =>
                            void handleTopicPatch(topic.id, {
                              status: "COMPLETED",
                              currentStage: "REPEAT",
                            })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Completed
                        </Button>
                        <Button
                          size="sm"
                          variant={topic.status === "NEEDS_IMPROVEMENT" ? "secondary" : "outline"}
                          disabled={busy}
                          onClick={() =>
                            void handleTopicPatch(topic.id, { status: "NEEDS_IMPROVEMENT" })
                          }
                        >
                          <Compass className="h-3.5 w-3.5 mr-1" />
                          Needs Improvement
                        </Button>
                        <Button
                          size="sm"
                          variant={topic.status === "HIGHLY_DOUBTFUL" ? "danger" : "outline"}
                          disabled={busy}
                          onClick={() =>
                            void handleTopicPatch(topic.id, { status: "HIGHLY_DOUBTFUL" })
                          }
                        >
                          <AlertTriangle className="h-3.5 w-3.5 mr-1" />
                          Highly Doubtful
                        </Button>
                        <Button
                          size="sm"
                          variant={topic.status === "NOT_UNDERSTOOD" ? "danger" : "outline"}
                          disabled={busy}
                          onClick={() =>
                            void handleTopicPatch(topic.id, { status: "NOT_UNDERSTOOD" })
                          }
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1" />
                          Not Understood
                        </Button>
                      </div>

                      {/* Feynman / Revision Notes */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          placeholder="Write your Feynman summary or exact doubt note here..."
                          value={noteDrafts[topic.id] ?? topic.studentNotes ?? ""}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [topic.id]: e.target.value }))
                          }
                          className="h-10 flex-1 rounded-control border px-3 text-body-sm"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void handleTopicPatch(topic.id, {
                              studentNotes: noteDrafts[topic.id] ?? topic.studentNotes ?? "",
                            })
                          }
                        >
                          Save Note
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        );
      })}

      {plans.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center space-y-2">
            <BookOpen className="h-8 w-8 mx-auto text-brand-600" />
            <p className="text-body font-bold text-ink-900">No Syllabus Plans Uploaded Yet</p>
            <p className="text-body-sm text-ink-500 max-w-md mx-auto">
              Upload an image of your syllabus or paste topics above to automatically align your schedule with assigned days, dates, and Socratic ULTR mastery tracking.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
