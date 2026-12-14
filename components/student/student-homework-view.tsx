"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  Sparkles,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import type { StudentHomeworkMetrics } from "@/lib/services/homework.service";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";

interface HomeworkOptionView {
  id: "A" | "B" | "C" | "D";
  text: string;
  correct?: boolean;
}

interface HomeworkQuestionView {
  id: string;
  type?: "MCQ" | "SUBJECTIVE";
  text: string;
  marks: number;
  options: HomeworkOptionView[];
  explanation?: string;
}

interface HomeworkAssignmentView {
  id: string;
  title: string;
  subjectName: string;
  topicTitle: string | null;
  triggerType:
    | "DAILY_MATHS_MCQ"
    | "SYLLABUS_COMPLETED"
    | "ADMIN_MANUAL"
    | "AUTO_9PM_SYLLABUS";
  assignedDayKey: string;
  status: "PENDING" | "COMPLETED" | "EXPIRED";
  totalQuestions: number;
  maxMarks: number;
  score: number | null;
  percentage: number | null;
  assignedAt: string;
  dueAt: string;
  completedAt: string | null;
  answers: Record<string, string> | null;
  submittedImages?: Record<string, string> | null;
  aiFeedback?: {
    overallFeedback: string;
    perQuestion: Record<
      string,
      { questionId: string; score: number; maxMarks: number; feedback: string }
    >;
  } | null;
  aiTutorRecommended?: boolean;
  questions: HomeworkQuestionView[];
}

function triggerShortLabel(
  t: HomeworkAssignmentView["triggerType"],
): string {
  switch (t) {
    case "DAILY_MATHS_MCQ":
      return "DAILY MCQ";
    case "SYLLABUS_COMPLETED":
      return "SYLLABUS MASTERY";
    case "AUTO_9PM_SYLLABUS":
      return "AUTO SYLLABUS";
    case "ADMIN_MANUAL":
      return "TEACHER ASSIGNED";
  }
}

function formatRemaining48h(dueIso: string): string {
  const diffMs = new Date(dueIso).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const hrs = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hrs}h ${mins}m left`;
}

function draftKey(assignmentId: string): string {
  return `ml-hw-draft-${assignmentId}`;
}

export function StudentHomeworkView() {
  const toast = useToast();
  const [metrics, setMetrics] = useState<StudentHomeworkMetrics | null>(null);
  const [assignments, setAssignments] = useState<HomeworkAssignmentView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"PENDING" | "COMPLETED" | "EXPIRED">("PENDING");
  const [viewMode, setViewMode] = useState<"DASHBOARD" | "FOCUS">("DASHBOARD");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);

  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [selectedImages, setSelectedImages] = useState<Record<string, string>>({});
  const [draftSaved, setDraftSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hydrateDraft = useCallback((assignment: HomeworkAssignmentView) => {
    const serverAnswers = assignment.answers || {};
    const serverImages = assignment.submittedImages || {};
    if (assignment.status !== "PENDING") {
      setSelectedAnswers(serverAnswers);
      setSelectedImages(serverImages);
      setDraftSaved(false);
      return;
    }

    try {
      const raw =
        typeof window !== "undefined"
          ? window.localStorage.getItem(draftKey(assignment.id))
          : null;
      if (raw) {
        const parsed = JSON.parse(raw) as {
          answers?: Record<string, string>;
          images?: Record<string, string>;
        };
        setSelectedAnswers({ ...serverAnswers, ...(parsed.answers || {}) });
        setSelectedImages({ ...serverImages, ...(parsed.images || {}) });
        setDraftSaved(true);
        return;
      }
    } catch {
      // Ignore malformed storage entries and fall back to server answers
    }

    setSelectedAnswers(serverAnswers);
    setSelectedImages(serverImages);
    setDraftSaved(false);
  }, []);

  const loadHomework = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const res = await fetch("/api/student/homework", { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to load homework.");
      }

      const data = await res.json();
      setMetrics(data.metrics);
      const list = (data.assignments || []) as HomeworkAssignmentView[];
      setAssignments(list);

      if (list.length > 0 && !activeId) {
        const firstPending = list.find((item) => item.status === "PENDING") ?? list[0];
        setActiveId(firstPending.id);
        hydrateDraft(firstPending);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load homework.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeId, hydrateDraft]);

  useEffect(() => {
    void loadHomework(false);
  }, [loadHomework]);

  const activeAssignment = useMemo(
    () => assignments.find((item) => item.id === activeId) ?? null,
    [assignments, activeId],
  );

  // Persist pending answers locally so Save & exit never loses work
  const saveDraftToStorage = useCallback(
    (
      assignmentId: string,
      answers: Record<string, string>,
      images: Record<string, string>,
    ) => {
      try {
        if (typeof window === "undefined") return;
        window.localStorage.setItem(
          draftKey(assignmentId),
          JSON.stringify({ answers, images }),
        );
        setDraftSaved(true);
      } catch {
        // Ignore quota errors cleanly
      }
    },
    [],
  );

  const openAssignmentFocus = (assignment: HomeworkAssignmentView) => {
    setActiveId(assignment.id);
    hydrateDraft(assignment);

    // Jump directly to first unanswered question if continuing pending work
    if (assignment.status === "PENDING") {
      let startIdx = 0;
      try {
        const raw = window.localStorage.getItem(draftKey(assignment.id));
        const localAnswers = raw
          ? ((JSON.parse(raw) as { answers?: Record<string, string> }).answers ?? {})
          : {};
        const merged = { ...(assignment.answers || {}), ...localAnswers };
        const firstBlank = assignment.questions.findIndex((q) => !merged[q.id]?.trim());
        if (firstBlank >= 0) startIdx = firstBlank;
      } catch {
        startIdx = 0;
      }
      setQuestionIndex(startIdx);
    } else {
      setQuestionIndex(0);
    }

    setViewMode("FOCUS");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSaveAndExit = () => {
    if (activeAssignment && activeAssignment.status === "PENDING") {
      saveDraftToStorage(activeAssignment.id, selectedAnswers, selectedImages);
      toast.success("Progress saved locally. Resume anytime before deadline.");
    }
    setViewMode("DASHBOARD");
  };

  const handleSelectOption = (questionId: string, value: string) => {
    if (!activeAssignment || activeAssignment.status !== "PENDING") return;
    const nextAnswers = { ...selectedAnswers, [questionId]: value };
    setSelectedAnswers(nextAnswers);
    saveDraftToStorage(activeAssignment.id, nextAnswers, selectedImages);
  };

  const handleImageAttach = (questionId: string, file: File | null) => {
    if (!file || !activeAssignment) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Please select an image smaller than 5 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const nextImages = { ...selectedImages, [questionId]: reader.result };
        setSelectedImages(nextImages);
        saveDraftToStorage(activeAssignment.id, selectedAnswers, nextImages);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = (questionId: string) => {
    if (!activeAssignment) return;
    const nextImages = { ...selectedImages };
    delete nextImages[questionId];
    setSelectedImages(nextImages);
    saveDraftToStorage(activeAssignment.id, selectedAnswers, nextImages);
  };

  const handleSubmit = async () => {
    if (!activeAssignment) return;

    const firstUnansweredIdx = activeAssignment.questions.findIndex(
      (q) => !selectedAnswers[q.id]?.trim() && !selectedImages[q.id],
    );
    if (firstUnansweredIdx !== -1) {
      setQuestionIndex(firstUnansweredIdx);
      toast.error(
        `Please answer Question ${firstUnansweredIdx + 1} (write an answer or attach a photo) before submitting.`,
      );
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(
        `/api/student/homework/${activeAssignment.id}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: selectedAnswers,
            images: selectedImages,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit homework.");
      }

      try {
        window.localStorage.removeItem(draftKey(activeAssignment.id));
      } catch {
        // Ignore storage cleanup error
      }

      toast.success(
        `Graded ${data.result.score}/${data.result.maxMarks} (${data.result.percentage}%)`,
      );
      await loadHomework(true);
      setActiveTab("COMPLETED");
      setQuestionIndex(0);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit homework.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const counts = useMemo(() => {
    return {
      PENDING: assignments.filter((a) => a.status === "PENDING").length,
      COMPLETED: assignments.filter((a) => a.status === "COMPLETED").length,
      EXPIRED: assignments.filter((a) => a.status === "EXPIRED").length,
    };
  }, [assignments]);

  const visibleAssignments = useMemo(() => {
    const filtered = assignments.filter((a) => a.status === activeTab);
    if (activeTab === "PENDING") {
      return [...filtered].sort(
        (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
      );
    }
    return [...filtered].sort(
      (a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime(),
    );
  }, [assignments, activeTab]);

  if (loading) {
    return <LoadingState label="Loading your homework studio..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load homework"
        description={error}
        onRetry={() => loadHomework(false)}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // DISTRACTION-FREE FOCUS MODE (Figma 02 Mobile Focus / 04 Desktop Focus)
  // ---------------------------------------------------------------------------
  if (viewMode === "FOCUS" && activeAssignment) {
    const isPending = activeAssignment.status === "PENDING";
    const totalQ = activeAssignment.questions.length;
    const safeIdx = Math.min(Math.max(questionIndex, 0), Math.max(totalQ - 1, 0));
    const currentQ = activeAssignment.questions[safeIdx];

    if (isPending && currentQ) {
      const answeredCount = activeAssignment.questions.filter(
        (q) => Boolean(selectedAnswers[q.id]?.trim() || selectedImages[q.id]),
      ).length;
      const currentHasAnswer = Boolean(
        selectedAnswers[currentQ.id]?.trim() || selectedImages[currentQ.id],
      );
      const isSubjective =
        currentQ.type === "SUBJECTIVE" || currentQ.options.length === 0;
      const progressPct = Math.round(((safeIdx + 1) / Math.max(totalQ, 1)) * 100);

      return (
        <div className="ml-hw max-w-[720px] mx-auto pb-28 sm:pb-14 pt-2 space-y-6">
          {/* Focus top bar */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setViewMode("DASHBOARD")}
              className="inline-flex items-center gap-2 text-sm font-medium text-[var(--hw-ink)] hover:text-[var(--hw-gold)] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Homework</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAndExit}
              className="rounded-[10px] border border-[var(--hw-active-border)] bg-[var(--hw-active-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--hw-gold)] hover:opacity-90 transition"
            >
              Save &amp; exit
            </button>
          </div>

          {/* Centered Focus Card / Stack */}
          <div className="space-y-6">
            <div className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--hw-gold-soft)]">
                {activeAssignment.subjectName.toUpperCase()} /{" "}
                {triggerShortLabel(activeAssignment.triggerType)}
              </p>

              <div className="flex items-baseline justify-between gap-2">
                <h1 className="text-base font-bold text-[var(--hw-ink)]">
                  Question {safeIdx + 1} of {totalQ}
                </h1>
                <span className="text-xs font-medium text-[var(--hw-muted)] tabular-nums">
                  {currentQ.marks} mark{currentQ.marks === 1 ? "" : "s"}
                </span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--hw-track)]">
                <div
                  className="h-full rounded-full bg-[var(--hw-gold)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {activeAssignment.aiTutorRecommended && (
              <div className="ml-hw-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-[var(--hw-muted)]">
                  <Sparkles className="h-4 w-4 text-[var(--hw-gold)] shrink-0" />
                  <span>Stuck on this topic? Review steps with AI Tutor first.</span>
                </div>
                <Link
                  href={`/student/ai-tutor?topic=${encodeURIComponent(
                    activeAssignment.topicTitle || activeAssignment.subjectName,
                  )}`}
                  className="text-xs font-semibold text-[var(--hw-gold)] hover:underline"
                >
                  Open AI Tutor →
                </Link>
              </div>
            )}

            {/* Question Prompt */}
            <div className="space-y-2 pt-1">
              <p className="text-xs font-medium text-[var(--hw-muted)]">
                {activeAssignment.topicTitle || activeAssignment.subjectName}
              </p>
              <p className="text-xl sm:text-[22px] font-semibold leading-[1.45] text-[var(--hw-ink)]">
                {currentQ.text}
              </p>
            </div>

            {/* Answer Surface: MCQ Radio Rows or Subjective Notebook Input */}
            {!isSubjective ? (
              <div className="space-y-3" role="radiogroup" aria-label={`Question ${safeIdx + 1} options`}>
                {currentQ.options.map((opt) => {
                  const chosen = selectedAnswers[currentQ.id] === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      onClick={() => handleSelectOption(currentQ.id, opt.id)}
                      className={`w-full rounded-[14px] px-4 py-4 flex items-center justify-between gap-4 text-left ${
                        chosen ? "ml-hw-option-selected" : "ml-hw-option"
                      }`}
                    >
                      <div className="flex items-start gap-3.5 text-sm sm:text-[15px] leading-snug">
                        <span
                          className={`font-bold shrink-0 ${
                            chosen ? "text-[var(--hw-gold)]" : "text-[var(--hw-muted)]"
                          }`}
                        >
                          {opt.id}
                        </span>
                        <span className="font-medium">{opt.text}</span>
                      </div>

                      <span
                        className={`h-5 w-5 rounded-full shrink-0 flex items-center justify-center border transition ${
                          chosen
                            ? "border-[var(--hw-gold)] bg-transparent"
                            : "border-[var(--hw-border)] bg-transparent"
                        }`}
                      >
                        {chosen && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[var(--hw-gold)]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  value={selectedAnswers[currentQ.id] ?? ""}
                  onChange={(e) => handleSelectOption(currentQ.id, e.target.value)}
                  rows={5}
                  placeholder="Write your step-by-step derivation or solution here, or attach a clear photo of your notebook below..."
                  className="w-full rounded-[14px] border border-[var(--hw-border)] bg-[var(--hw-surface)] px-4 py-3.5 text-sm text-[var(--hw-ink)] placeholder:text-[var(--hw-muted)] focus:outline-none focus:border-[var(--hw-active-border)]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] border border-[var(--hw-border)] bg-[var(--hw-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--hw-ink)] hover:border-[var(--hw-active-border)] transition">
                    <Camera className="h-3.5 w-3.5 text-[var(--hw-gold)]" />
                    <span>
                      {selectedImages[currentQ.id]
                        ? "Change Notebook Photo"
                        : "Attach Notebook Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleImageAttach(currentQ.id, e.target.files?.[0] || null)
                      }
                    />
                  </label>

                  {selectedImages[currentQ.id] && (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--hw-gold)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Notebook attached
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(currentQ.id)}
                        className="inline-flex items-center gap-1 text-xs text-[var(--hw-muted)] hover:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                {selectedImages[currentQ.id] && (
                  <img
                    src={selectedImages[currentQ.id]}
                    alt={`Uploaded answer for question ${safeIdx + 1}`}
                    className="max-h-56 rounded-[12px] border border-[var(--hw-border)] object-contain"
                  />
                )}
              </div>
            )}

            {/* Answer Status Line */}
            <div className="flex items-center justify-between text-xs text-[var(--hw-muted)]">
              <span>
                {currentHasAnswer
                  ? draftSaved
                    ? "Answer selected · Draft saved"
                    : "Answer selected"
                  : "Unanswered · Choose an option"}
              </span>
              <span className="tabular-nums">
                {answeredCount} of {totalQ} answered
              </span>
            </div>

            {/* Question Navigator Grid */}
            <div className="space-y-2.5 pt-1">
              <p className="text-xs font-medium text-[var(--hw-muted)]">
                Question navigator
              </p>
              <div className="flex flex-wrap gap-2">
                {activeAssignment.questions.map((q, idx) => {
                  const isCurrent = idx === safeIdx;
                  const isDone = Boolean(
                    selectedAnswers[q.id]?.trim() || selectedImages[q.id],
                  );
                  const tileClass = isCurrent
                    ? "ml-hw-nav-tile-active"
                    : isDone
                      ? "ml-hw-nav-tile-answered"
                      : "ml-hw-nav-tile";
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setQuestionIndex(idx)}
                      aria-label={`Jump to question ${idx + 1}`}
                      aria-current={isCurrent ? "step" : undefined}
                      className={`h-[42px] w-[42px] rounded-[10px] text-sm font-semibold tabular-nums transition ${tileClass}`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Stepper Actions */}
            <div className="space-y-2.5 pt-2">
              <div className="grid grid-cols-[1fr_2fr] gap-3">
                <button
                  type="button"
                  disabled={safeIdx === 0}
                  onClick={() => setQuestionIndex((prev) => Math.max(0, prev - 1))}
                  className="h-12 rounded-[12px] border border-[var(--hw-border)] bg-[var(--hw-surface)] px-4 text-sm font-semibold text-[var(--hw-ink)] transition disabled:opacity-40 hover:border-[var(--hw-active-border)]"
                >
                  Previous
                </button>

                {safeIdx < totalQ - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setQuestionIndex((prev) => Math.min(totalQ - 1, prev + 1))
                    }
                    className="ml-hw-gold-btn h-12 rounded-[12px] px-5 text-sm font-bold inline-flex items-center justify-center gap-2"
                  >
                    <span>Next question</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSubmit}
                    className="ml-hw-gold-btn h-12 rounded-[12px] px-5 text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    <span>{isSubmitting ? "AI Grading..." : "Submit Homework"}</span>
                  </button>
                )}
              </div>

              <p className="text-center text-xs text-[var(--hw-muted)]">
                {answeredCount === totalQ
                  ? `All ${totalQ} questions answered — ready to submit`
                  : "Review & submit after answering"}
              </p>
            </div>
          </div>
        </div>
      );
    }

    // Completed / Expired Graded Review View
    return (
      <div className="ml-hw max-w-[760px] mx-auto pb-28 sm:pb-14 pt-2 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setViewMode("DASHBOARD")}
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--hw-ink)] hover:text-[var(--hw-gold)] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Homework</span>
          </button>

          <Link
            href={`/student/ai-tutor?topic=${encodeURIComponent(
              activeAssignment.topicTitle || activeAssignment.subjectName,
            )}`}
            className="rounded-[10px] border border-[var(--hw-active-border)] bg-[var(--hw-active-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--hw-gold)] hover:opacity-90 transition"
          >
            Ask AI Tutor →
          </Link>
        </div>

        <div className="ml-hw-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--hw-gold-soft)]">
                {activeAssignment.subjectName.toUpperCase()} /{" "}
                {triggerShortLabel(activeAssignment.triggerType)}
              </p>
              <h1 className="text-2xl font-bold text-[var(--hw-ink)]">
                {activeAssignment.title}
              </h1>
            </div>

            {activeAssignment.status === "COMPLETED" ? (
              <div className="rounded-[12px] border border-[var(--hw-active-border)] bg-[var(--hw-active-bg)] px-4 py-2 text-right">
                <p className="text-[11px] uppercase tracking-wider text-[var(--hw-gold-soft)]">
                  Score
                </p>
                <p className="text-lg font-bold text-[var(--hw-gold)] tabular-nums">
                  {activeAssignment.score ?? 0}/{activeAssignment.maxMarks} (
                  {activeAssignment.percentage ?? 0}%)
                </p>
              </div>
            ) : (
              <span className="rounded-[10px] border border-[var(--hw-border)] px-3 py-1.5 text-xs font-semibold text-rose-400">
                48h window expired
              </span>
            )}
          </div>

          {activeAssignment.aiFeedback?.overallFeedback && (
            <div className="rounded-[12px] border border-[var(--hw-active-border)] bg-[var(--hw-active-bg)] p-4 text-sm text-[var(--hw-ink)]">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hw-gold)] mb-1">
                AI Overall Evaluation
              </p>
              <p className="leading-relaxed">
                {activeAssignment.aiFeedback.overallFeedback}
              </p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          {activeAssignment.questions.map((q, idx) => {
            const evalItem = activeAssignment.aiFeedback?.perQuestion?.[q.id];
            const studentVal = selectedAnswers[q.id] || "";
            const studentImg = selectedImages[q.id];

            return (
              <div key={q.id} className="ml-hw-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--hw-ink)]">
                    Q{idx + 1}. {q.text}
                  </p>
                  <span className="text-xs font-medium text-[var(--hw-muted)] shrink-0 tabular-nums">
                    {q.marks}m
                  </span>
                </div>

                {q.options.length === 0 ? (
                  <div className="space-y-2 text-xs">
                    {studentVal && (
                      <div className="rounded-[10px] border border-[var(--hw-border)] bg-[var(--hw-surface-elevated)] p-3 text-[var(--hw-ink)]">
                        <span className="font-semibold text-[var(--hw-muted)]">
                          Your answer:{" "}
                        </span>
                        {studentVal}
                      </div>
                    )}
                    {studentImg && (
                      <img
                        src={studentImg}
                        alt={`Submitted sheet Q${idx + 1}`}
                        className="max-h-48 rounded-[10px] border border-[var(--hw-border)] object-contain"
                      />
                    )}
                    {!studentVal && !studentImg && (
                      <p className="text-[var(--hw-muted)]">No response submitted.</p>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => {
                      const isChosen = studentVal === opt.id;
                      const isCorrect = Boolean(opt.correct);
                      let rowStyle = "border-[var(--hw-border)] text-[var(--hw-muted)]";
                      if (isCorrect) {
                        rowStyle = "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";
                      } else if (isChosen && !isCorrect) {
                        rowStyle = "border-rose-500/40 bg-rose-500/10 text-rose-300";
                      }
                      return (
                        <div
                          key={opt.id}
                          className={`rounded-[10px] border px-3 py-2.5 text-xs flex items-center justify-between gap-2 ${rowStyle}`}
                        >
                          <span>
                            <strong className="mr-1.5">{opt.id}.</strong>
                            {opt.text}
                          </span>
                          {isCorrect && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                          )}
                          {isChosen && !isCorrect && (
                            <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {evalItem && (
                  <div className="rounded-[10px] border border-[var(--hw-border)] bg-[var(--hw-surface-elevated)] p-3 text-xs text-[var(--hw-ink)]">
                    <strong className="text-[var(--hw-gold)]">
                      AI Marks ({evalItem.score}/{evalItem.maxMarks}):
                    </strong>{" "}
                    {evalItem.feedback}
                  </div>
                )}

                {q.explanation && (
                  <div className="rounded-[10px] border border-[var(--hw-active-border)] bg-[var(--hw-active-bg)] p-3 text-xs text-[var(--hw-ink)]">
                    <strong className="text-[var(--hw-gold-soft)]">Key Concept:</strong>{" "}
                    {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // DASHBOARD MODE (Figma 01 Mobile Dashboard / 03 Desktop Dashboard)
  // ---------------------------------------------------------------------------
  const completionRate = metrics?.completionRate ?? 0;
  const completedCount = metrics?.completedCount ?? counts.COMPLETED;
  const totalCount = metrics?.totalAssigned ?? assignments.length;
  const avgScore =
    completedCount > 0 && metrics?.averageScorePercentage !== undefined
      ? metrics.averageScorePercentage
      : null;

  return (
    <div className="ml-hw max-w-6xl mx-auto pb-28 sm:pb-12 pt-1 space-y-6">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--hw-gold)]">
            MODERN / LEARNERS
          </p>
          <h1 className="text-[32px] font-bold tracking-tight leading-tight text-[var(--hw-ink)]">
            Homework
          </h1>
          <p className="text-sm text-[var(--hw-muted)] md:hidden">
            {counts.PENDING > 0
              ? `${counts.PENDING} assignment${counts.PENDING === 1 ? "" : "s"} to complete`
              : "All caught up — zero pending tasks"}
          </p>
          <p className="hidden md:block text-sm text-[var(--hw-muted)]">
            Manage your daily tasks and build consistent study habits.
          </p>
        </div>

        <div className="flex items-center gap-2 pt-2">
          {metrics?.isMathsOnly && (
            <span className="hidden sm:inline-flex items-center rounded-full border border-[var(--hw-active-border)] bg-[var(--hw-active-bg)] px-3 py-1 text-xs font-semibold text-[var(--hw-gold)]">
              Maths Track
            </span>
          )}
          <button
            type="button"
            onClick={() => loadHomework(true)}
            disabled={refreshing}
            aria-label="Refresh homework"
            className="h-10 w-10 rounded-[12px] border border-[var(--hw-border)] bg-[var(--hw-surface)] inline-flex items-center justify-center text-[var(--hw-muted)] hover:text-[var(--hw-ink)] hover:border-[var(--hw-active-border)] transition"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Mobile Compact Progress Card (Figma 01 Mobile Dashboard) */}
      <div className="ml-hw-card p-5 space-y-3 md:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--hw-ink)]">
              Your progress
            </h2>
            <p className="text-xs text-[var(--hw-muted)]">
              {completedCount} of {totalCount} completed
            </p>
          </div>
          <span className="text-2xl font-bold text-[var(--hw-gold)] tabular-nums">
            {completionRate}%
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--hw-track)]">
          <div
            className="h-full rounded-full bg-[var(--hw-gold)] transition-all duration-300"
            style={{ width: `${completionRate}%` }}
          />
        </div>

        <p className="text-xs text-[var(--hw-muted)]">
          Avg. score {avgScore !== null && avgScore !== undefined ? `${avgScore}%` : "—"} ·{" "}
          {counts.EXPIRED} expired
        </p>
      </div>

      {/* Desktop 4-Column Summary Row (Figma 03 Desktop Dashboard) */}
      <div className="hidden md:grid md:grid-cols-4 md:gap-4">
        <div className="ml-hw-card p-5 space-y-2.5">
          <p className="text-xs font-medium text-[var(--hw-muted)]">Completion</p>
          <p className="text-2xl font-bold text-[var(--hw-ink)] tabular-nums">
            {completedCount} / {totalCount}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--hw-track)]">
            <div
              className="h-full rounded-full bg-[var(--hw-gold)] transition-all duration-300"
              style={{ width: `${completionRate}%` }}
            />
          </div>
        </div>

        <div className="ml-hw-card p-5 space-y-2">
          <p className="text-xs font-medium text-[var(--hw-muted)]">Pending</p>
          <p
            className={`text-2xl font-bold tabular-nums ${
              counts.PENDING > 0 ? "text-[var(--hw-gold)]" : "text-[var(--hw-ink)]"
            }`}
          >
            {counts.PENDING}
          </p>
        </div>

        <div className="ml-hw-card p-5 space-y-2">
          <p className="text-xs font-medium text-[var(--hw-muted)]">Average score</p>
          <p className="text-2xl font-bold text-[var(--hw-ink)] tabular-nums">
            {avgScore !== null && avgScore !== undefined ? `${avgScore}%` : "—"}
          </p>
        </div>

        <div className="ml-hw-card p-5 space-y-2">
          <p className="text-xs font-medium text-[var(--hw-muted)]">Expired</p>
          <p className="text-2xl font-bold text-[var(--hw-ink)] tabular-nums">
            {counts.EXPIRED}
          </p>
        </div>
      </div>

      {/* Main Content Split: Assignments Stack + 48-hour Window Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-6 items-start">
        {/* Left: Assignments Section */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-[var(--hw-ink)]">Assignments</h2>
            <span className="text-xs text-[var(--hw-muted)]">
              {activeTab === "PENDING" ? "Due soonest" : "Most recent"}
            </span>
          </div>

          {/* Tabs */}
          <div
            className="flex items-center gap-6 border-b border-[var(--hw-border)]"
            role="tablist"
            aria-label="Homework status tabs"
          >
            {(
              [
                { id: "PENDING", label: "Pending", count: counts.PENDING },
                { id: "COMPLETED", label: "Completed", count: counts.COMPLETED },
                { id: "EXPIRED", label: "Expired", count: counts.EXPIRED },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className="ml-hw-tab pb-3 text-sm font-semibold inline-flex items-center gap-2"
                >
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        selected
                          ? "bg-[var(--hw-active-bg)] text-[var(--hw-gold)]"
                          : "bg-[var(--hw-surface-elevated)] text-[var(--hw-muted)]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Stacked Assignment Cards */}
          {visibleAssignments.length === 0 ? (
            <div className="ml-hw-card p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--hw-ink)]">
                No {activeTab.toLowerCase()} assignments
              </p>
              <p className="text-xs text-[var(--hw-muted)] max-w-sm mx-auto">
                Daily tasks appear automatically after marking syllabus topics completed or after 9 PM IST.
              </p>
              <div className="pt-2">
                <Link
                  href="/student/syllabus"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hw-gold)] hover:underline"
                >
                  Open Study Planner →
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleAssignments.map((assignment, idx) => {
                const isFeaturedPending =
                  assignment.status === "PENDING" && idx === 0;
                return (
                  <div
                    key={assignment.id}
                    onClick={() => openAssignmentFocus(assignment)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openAssignmentFocus(assignment);
                      }
                    }}
                    className="ml-hw-card p-5 cursor-pointer transition hover:border-[var(--hw-active-border)] space-y-4"
                  >
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--hw-gold-soft)]">
                        {assignment.subjectName.toUpperCase()} /{" "}
                        {triggerShortLabel(assignment.triggerType)}
                      </p>
                      <h3 className="text-lg font-bold leading-snug text-[var(--hw-ink)]">
                        {assignment.title}
                      </h3>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-xs text-[var(--hw-muted)] tabular-nums">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        {assignment.status === "PENDING" ? (
                          <span>{formatRemaining48h(assignment.dueAt)}</span>
                        ) : assignment.status === "COMPLETED" ? (
                          <span className="text-[var(--hw-gold)] font-semibold">
                            Scored {assignment.score ?? 0}/{assignment.maxMarks} (
                            {assignment.percentage ?? 0}%)
                          </span>
                        ) : (
                          <span>Window closed · {assignment.totalQuestions} questions</span>
                        )}
                      </div>

                      {isFeaturedPending ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAssignmentFocus(assignment);
                          }}
                          className="ml-hw-gold-btn rounded-[10px] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <span>Start</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAssignmentFocus(assignment);
                          }}
                          aria-label={`Open ${assignment.title}`}
                          className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--hw-border)] bg-[var(--hw-surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--hw-ink)] hover:border-[var(--hw-active-border)] transition shrink-0"
                        >
                          <span>
                            {assignment.status === "PENDING" ? "Start" : "Review"}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-[var(--hw-muted)]" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: 48-hour Window & Peer Leaderboard Card */}
        <aside className="space-y-4">
          <div className="ml-hw-card p-5 space-y-4">
            <h3 className="text-base font-bold text-[var(--hw-ink)]">
              48-hour window
            </h3>
            <p className="text-sm leading-relaxed text-[var(--hw-muted)]">
              Complete tasks before the deadline. Your completion rate contributes to
              your peer leaderboard.
            </p>
            <Link
              href="/student/leaderboard"
              className="w-full rounded-[12px] border border-[var(--hw-border)] bg-[var(--hw-surface-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--hw-ink)] hover:border-[var(--hw-active-border)] transition inline-flex items-center justify-center gap-2"
            >
              <Trophy className="h-4 w-4 text-[var(--hw-gold)]" />
              <span>Peer leaderboard</span>
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
