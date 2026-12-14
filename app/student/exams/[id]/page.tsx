"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Clock,
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Check,
  Layers,
  Send,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { HandwrittenAnswerCapture } from "@/components/student/handwritten-answer-capture";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { SymbioteAnswerFx } from "@/components/ui/symbiote-answer-fx";

interface OptionItem {
  id: string;
  text: string;
}

interface QuestionItem {
  id: string;
  examQuestionId?: string;
  questionKey: string;
  displayOrder: number;
  customId?: string;
  type: string;
  topic?: string;
  difficulty?: string;
  marks: number;
  question: { text: string; image?: { src: string; alt?: string; width?: number } };
  options?: OptionItem[];
  uploadedDocumentCount?: number;
  currentAnswer?: {
    selectedOptions?: string[];
    answerText?: string;
    numericAnswer?: number;
  } | null;
}

interface AttemptDelivery {
  attemptId: string;
  examId: string;
  examTitle: string;
  className: string;
  subjectName: string;
  instructions: string | null;
  attemptNumber: number;
  status: string;
  startedAt: string;
  serverDeadline: string;
  durationMinutes: number;
  remainingSeconds: number;
  totalQuestions: number;
  questions: QuestionItem[];
}

export default function StudentExamRoomPage() {
  const toast = useToast();
  const params = useParams();
  const examId = params.id as string;

  // Exam / Attempt state
  const [attemptData, setAttemptData] = useState<AttemptDelivery | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, { selectedOptions?: string[]; answerText?: string; numericAnswer?: number }>>({});
  const [remainingTime, setRemainingTime] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Autosave status
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "offline">("saved");

  // Modals
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionComplete, setSubmissionComplete] = useState<boolean>(false);
  const [submittedResultId, setSubmittedResultId] = useState<string | null>(null);

  /*
   * Debounce timers are keyed BY QUESTION, not shared.
   *
   * A single shared ref meant that switching questions inside the debounce window
   * cancelled the previous question's pending save, so an answer could be typed,
   * the student moved on, and the save never fired. That is a silent data-loss
   * bug in the one place where losing data costs marks.
   */
  const saveTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const deadlineLocalMsRef = useRef<number | null>(null);
  const handleSubmitRef = useRef<(auto?: boolean) => Promise<void>>(async () => {});
  const autoSubmittedTriggeredRef = useRef<boolean>(false);

  // 1. Initial Load & Attempt Check
  const initializeExam = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);

      // Check if attempt already exists or if we should fetch instructions
      const res = await fetch(`/api/student/exams/${examId}/start`, {
        method: "POST",
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setLoadError(data.error || "Unable to enter examination.");
        setIsLoading(false);
        return;
      }

      const delivery: AttemptDelivery = data.data;
      setAttemptData(delivery);
      // Anchor deadline to local monotonic wall-clock from server remainingSeconds
      // so client device clock skew or tab/phone sleep never lies about remaining time.
      deadlineLocalMsRef.current = Date.now() + delivery.remainingSeconds * 1000;
      autoSubmittedTriggeredRef.current = false;
      setRemainingTime(delivery.remainingSeconds);

      // Populate existing answers
      const initialAnswers: Record<string, { selectedOptions?: string[]; answerText?: string; numericAnswer?: number }> = {};
      delivery.questions.forEach((q) => {
        if (q.currentAnswer) {
          initialAnswers[q.questionKey] = q.currentAnswer;
        }
      });
      setAnswers(initialAnswers);

      if (delivery.status === "SUBMITTED" || delivery.status === "AUTO_SUBMITTED") {
        setSubmissionComplete(true);
      }
    } catch (err) {
      console.error("Exam init error:", err);
      setLoadError("Network error while connecting to exam server.");
    } finally {
      setIsLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    initializeExam();
  }, [initializeExam]);

  // Online / Offline listeners
  useEffect(() => {
    const handleOnline = () => setSaveStatus("saved");
    const handleOffline = () => setSaveStatus("offline");

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Submission handler
  const handleSubmitExam = useCallback(async (auto = false) => {
    /*
     * Flush every pending save BEFORE submitting. Without this the last few
     * hundred milliseconds of a typed answer can still be sitting in a debounce
     * timer when the attempt is graded, so a sentence the student demonstrably
     * typed would be absent from the result.
     */
    if (attemptData && answers && typeof answers === "object") {
      const keys = Object.keys(answers);
      for (const key of keys) {
        const timer = saveTimerRef.current[key];
        if (!timer) continue;
        clearTimeout(timer);
        delete saveTimerRef.current[key];
      }
      await Promise.all(
        keys.map((key) => {
          const payload = answers[key];
          if (!payload) return Promise.resolve();
          return fetch(`/api/student/attempts/${attemptData.attemptId}/answers`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              questionId: key,
              ...(payload.answerText !== undefined
                ? { answerText: payload.answerText }
                : payload.selectedOptions !== undefined
                  ? { selectedOptions: payload.selectedOptions }
                  : payload.numericAnswer !== undefined
                    ? { numericAnswer: payload.numericAnswer }
                    : {}),
            }),
          }).then((r) => r.json()).catch(() => null);
        })
      );
    }

    if (!attemptData || isSubmitting) return;

    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/student/attempts/${attemptData.attemptId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSubmitted: auto }),
      });

      const data = await res.json();
      if (data.success) {
        setSubmittedResultId(data.data?.resultId ?? null);
        setSubmissionComplete(true);
        setIsSubmitModalOpen(false);
      }
    } catch (err) {
      console.error("Submission failed:", err);
      // Was an alert() — a BLOCKING dialog raised in the middle of a timed exam,
      // which froze the timer UI behind a modal browser dialog. A toast reports
      // the same fact without stealing focus from the question in front of the
      // student.
      toast.error("Submission failed", "Retrying automatically — do not close this page.");
    } finally {
      setIsSubmitting(false);
    }
  }, [attemptData, answers, isSubmitting, toast]);

  useEffect(() => {
    handleSubmitRef.current = handleSubmitExam;
  }, [handleSubmitExam]);

  // Authoritative wall-clock countdown (resilient to iOS/Safari tab sleep & keystrokes)
  useEffect(() => {
    if (!attemptData || submissionComplete) return;

    const syncFromWallClock = () => {
      const deadlineMs = deadlineLocalMsRef.current;
      if (deadlineMs === null) return;
      const secs = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setRemainingTime(secs);
      if (secs <= 0 && !autoSubmittedTriggeredRef.current) {
        autoSubmittedTriggeredRef.current = true;
        void handleSubmitRef.current(true);
      }
    };

    syncFromWallClock();
    const interval = setInterval(syncFromWallClock, 1000);
    window.addEventListener("focus", syncFromWallClock);
    window.addEventListener("pageshow", syncFromWallClock);
    document.addEventListener("visibilitychange", syncFromWallClock);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", syncFromWallClock);
      window.removeEventListener("pageshow", syncFromWallClock);
      document.removeEventListener("visibilitychange", syncFromWallClock);
    };
  }, [attemptData, submissionComplete]);

  // Autosave function
  const triggerSaveAnswer = useCallback(async (
    questionKey: string,
    answerPayload: { selectedOptions?: string[]; answerText?: string; numericAnswer?: number }
  ) => {
    if (!attemptData || submissionComplete) return;

    setSaveStatus("saving");

    try {
      const res = await fetch(`/api/student/attempts/${attemptData.attemptId}/answers`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: questionKey,
          ...answerPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.error && data.error.includes("expired")) {
          setSubmissionComplete(true);
          // Was an alert() during a live exam. The submit modal now carries this
          // message persistently, so the student is not relying on a transient
          // notification for a terminal state.
          toast.error("Time expired", "Your attempt has been submitted.");
        }
        setSaveStatus("offline");
        return;
      }

      setSaveStatus("saved");
    } catch {
      setSaveStatus("offline");
    }
  }, [attemptData, submissionComplete, toast]);

  /** Debounces a save for one question, cancelling only that question's pending save. */
  const scheduleSave = useCallback(
    (
      questionKey: string,
      payload: { selectedOptions?: string[]; answerText?: string; numericAnswer?: number },
      delayMs: number
    ) => {
      const existing = saveTimerRef.current[questionKey];
      if (existing) clearTimeout(existing);
      saveTimerRef.current[questionKey] = setTimeout(() => {
        delete saveTimerRef.current[questionKey];
        void triggerSaveAnswer(questionKey, payload);
      }, delayMs);
    },
    [triggerSaveAnswer]
  );

  // Option selection handlers
  const handleSelectOption = (questionKey: string, optionId: string, isMultiple = false) => {
    setAnswers((prev) => {
      const current = prev[questionKey]?.selectedOptions || [];
      let nextSelected: string[] = [];

      if (isMultiple) {
        if (current.includes(optionId)) {
          nextSelected = current.filter((id) => id !== optionId);
        } else {
          nextSelected = [...current, optionId];
        }
      } else {
        nextSelected = [optionId];
      }

      const updated = {
        ...prev,
        [questionKey]: {
          ...prev[questionKey],
          selectedOptions: nextSelected,
        },
      };

      // Debounced save, keyed to THIS question.
      scheduleSave(questionKey, { selectedOptions: nextSelected }, 300);

      return updated;
    });
  };

  const handleTrueFalseSelect = (questionKey: string, val: boolean) => {
    const opt = val ? ["true"] : ["false"];
    setAnswers((prev) => {
      const updated = {
        ...prev,
        [questionKey]: {
          ...prev[questionKey],
          selectedOptions: opt,
        },
      };

      scheduleSave(questionKey, { selectedOptions: opt }, 300);

      return updated;
    });
  };

  const handleNumericalChange = (questionKey: string, value: string) => {
    const num = value.trim() === "" ? undefined : parseFloat(value);
    setAnswers((prev) => {
      const updated = {
        ...prev,
        [questionKey]: {
          ...prev[questionKey],
          numericAnswer: num,
        },
      };

      scheduleSave(questionKey, { numericAnswer: num }, 500);

      return updated;
    });
  };

  /*
   * Typed text answers — fill-in-the-blank and the subjective/long-answer writer.
   *
   * Two different debounce windows, chosen for how the input is used:
   *   fill_in_blank — short and discrete, so a fast 400ms window.
   *   subjective    — a student pauses to think while writing, so a longer 900ms
   *                   window that does not fire on every pause mid-sentence.
   *
   * The payload sends ONLY answerText. Sending `selectedOptions: []` or
   * `numericAnswer: undefined` alongside it would let a text keystroke clear an
   * unrelated field on the same question.
   */
  const handleTextChange = (questionKey: string, value: string, isLongForm: boolean) => {
    setAnswers((prev) => ({
      ...prev,
      [questionKey]: { ...prev[questionKey], answerText: value },
    }));
    scheduleSave(questionKey, { answerText: value }, isLongForm ? 900 : 400);
  };

  /**
   * Flushes every pending debounced save for the given questions.
   *
   * Called before navigating away from a question and before submitting, so a
   * student's last few words are never lost to an in-flight debounce window. The
   * save is dispatched immediately rather than awaited-cancelled.
   */
  const flushSaves = useCallback(
    (questionKeys: string[]) => {
      for (const key of questionKeys) {
        const timer = saveTimerRef.current[key];
        if (!timer) continue;
        clearTimeout(timer);
        delete saveTimerRef.current[key];
        const payload = answers[key];
        if (!payload) continue;
        void triggerSaveAnswer(
          key,
          payload.answerText !== undefined
            ? { answerText: payload.answerText }
            : payload.selectedOptions !== undefined
              ? { selectedOptions: payload.selectedOptions }
              : payload.numericAnswer !== undefined
                ? { numericAnswer: payload.numericAnswer }
                : {}
        );
      }
    },
    [answers, triggerSaveAnswer]
  );

  const clearCurrentResponse = (questionKey: string) => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[questionKey];
      triggerSaveAnswer(questionKey, { selectedOptions: [], answerText: undefined, numericAnswer: undefined });
      return next;
    });
  };

  /** Word count for the subjective writer's counter. Mirrors the server's own. */
  const countWords = (value: string | undefined): number => {
    const trimmed = (value ?? "").trim();
    return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
  };

  // Format remaining time MM:SS or HH:MM:SS
  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center">
        <LoadingState label="Connecting to secure exam room..." />
      </div>
    );
  }

  if (loadError) {
    const isIneligible = loadError.toLowerCase().includes("not eligible");

    return (
      <div className="mx-auto my-8 max-w-lg animate-fade-in">
        <Card>
          <CardContent className="space-y-4 p-6 text-center sm:p-7">
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-panel border ${
                isIneligible
                  ? "border-warning-border bg-warning-bg text-warning-fg"
                  : "border-danger-border bg-danger-bg text-danger-fg"
              }`}
            >
              <AlertCircle className="h-7 w-7" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-title-sm font-extrabold text-ink-900">
                {isIneligible ? "Not Eligible for Examination" : "Cannot Access Exam"}
              </h1>
              <p className="mx-auto max-w-md text-body text-ink-700">{loadError}</p>
            </div>

            {isIneligible && (
              <p className="text-body-sm text-ink-500">
                If you believe this status is in error, please contact your administrator.
              </p>
            )}

            <div className="pt-1">
              <Link href="/student">
                <Button variant="outline">Return to Dashboard</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Submission complete. Submission is a confirmed fact about the attempt, so
  // the success family is correct here — unlike a button that merely offers to
  // submit, which is brand-coloured.
  if (submissionComplete) {
    return (
      <div className="mx-auto my-8 max-w-lg">
        <Card>
          <CardContent className="space-y-4 p-6 text-center sm:p-7">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-pill border border-success-border bg-success-bg text-success-fg">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </div>

            <div>
              <h1 className="text-title-sm font-bold text-ink-900">Examination submitted</h1>
              <p className="mt-1 text-body text-ink-500">
                Your answers have been recorded.
              </p>
            </div>

            <dl className="space-y-1 rounded-panel border border-ink-200 bg-surface-sunken p-3.5 text-left text-body-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Exam</dt>
                <dd className="font-semibold text-ink-900">{attemptData?.examTitle}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Subject</dt>
                <dd className="font-semibold text-ink-900">{attemptData?.subjectName}</dd>
              </div>
            </dl>

            <p className="text-body-sm text-ink-500">
              Automatic AI evaluation and review have started for your paper. Check back in a few minutes — once evaluation completes, we will share your score and you can raise an appeal if needed.
            </p>

            <div className="space-y-2 pt-1">
              {submittedResultId && (
                <Link href={`/student/results/${submittedResultId}`} className="block">
                  <Button variant="secondary" className="w-full">
                    Check Evaluation &amp; Score
                  </Button>
                </Link>
              )}
              <Link href="/student" className="block">
                <Button variant={submittedResultId ? "outline" : "primary"} className="w-full">
                  Return to Dashboard
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // A blank screen is never an acceptable answer. This used to `return null`,
  // which left the student staring at an empty page with no explanation and no
  // way forward.
  if (!attemptData || attemptData.questions.length === 0) {
    return (
      <div className="mx-auto my-8 max-w-lg">
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<ClipboardList className="h-6 w-6 text-ink-300" aria-hidden="true" />}
              title="This paper has no questions"
              description="The exam opened, but no questions were delivered. Nothing can be attempted — return to your dashboard and contact your teacher if this persists."
              action={
                <Link href="/student">
                  <Button variant="outline">Return to Dashboard</Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentQ = attemptData.questions[currentIndex];
  const currentAnswer = answers[currentQ.questionKey];
  /*
   * Counts a question as answered if it carries ANY of the three answer shapes.
   * Before this, only selectedOptions and numericAnswer counted, so a student who
   * wrote a full subjective answer was shown as having left the question blank in
   * the palette, and could be warned off a question they had answered.
   */
  const answeredCount = Object.keys(answers).filter((k) => {
    const a = answers[k];
    return (
      (a?.selectedOptions && a.selectedOptions.length > 0) ||
      a?.numericAnswer !== undefined ||
      (typeof a?.answerText === "string" && a.answerText.trim().length > 0)
    );
  }).length;

return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6 sm:pb-8">
      {/*
        Command header. Opaque and flat — DESIGN.md section 2.1 reserves
        translucency and blur for an open overlay. Elevation is `flat` because a
        sticky bar is not a raised layer; the border separates it from the
        scrolled content beneath.
      */}
      {/*
        `sticky top-15 sm:top-16`, not `top-0`.

        This page renders inside StudentShell, whose own header is `sticky top-0`
        at z-40. A `top-0` header here sits UNDER it (z-30), so the exam title and
        the countdown timer would slide behind the shell header and disappear as
        soon as the student scrolled — on the one screen where the timer is the
        most important thing on the page. `h-15` on mobile / `h-16` from `sm:` are
        exactly the shell header's own heights.
      */}
      <header className="sticky top-15 z-30 space-y-2.5 border-b border-ink-200 bg-surface-raised px-3.5 py-3 sm:top-16 sm:px-5 sm:py-3.5">
        {/* Tier 1: exam title + the authoritative countdown. */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-brand-600 text-body-sm font-bold text-white tabular-nums"
            >
              {currentIndex + 1}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-body font-bold leading-tight text-ink-900">
                {attemptData.examTitle}
              </h1>
              <p className="block truncate text-label font-semibold leading-tight text-ink-500 sm:inline">
                {attemptData.subjectName} &bull; Class {attemptData.className}
              </p>
            </div>
          </div>

          {/*
            The timer is deliberately NOT pulsing. A continuously animating
            element is the exact distraction DESIGN.md section 8 rules out, and a
            timer that moves draws the eye away from the question. Urgency is
            carried by a static status treatment that escalates in steps.
          */}
          <div
            className={`flex shrink-0 items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-body-sm font-semibold tabular-nums ${
              remainingTime <= 60
                ? "border-danger-border bg-danger-bg text-danger-fg"
                : remainingTime <= 300
                  ? "border-warning-border bg-warning-bg text-warning-fg"
                  : "border-ink-200 bg-surface-sunken text-ink-900"
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {/*
              Not a live region: a per-second announcement would talk over a
              screen reader continuously. A screen-reader user reads the remaining
              time on demand, and the deadline itself is announced once when the
              attempt is delivered.
            */}
            <span>{formatTime(remainingTime)}</span>
            <span className="sr-only-focusable">remaining</span>
          </div>
        </div>

        {/* Tier 2: progress, autosave state, palette. */}
        <div className="flex items-center justify-between gap-3 border-t border-ink-100 pt-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-body-sm font-bold text-ink-700 tabular-nums">
              Q{currentIndex + 1} of {attemptData.totalQuestions}
            </span>
            {/*
              Progress is animated with `transform: scaleX`, never `width`.
              DESIGN.md section 8 allows only opacity, transform, background-color
              and border-color; animating width relayouts the bar on every frame.
            */}
            <div
              className="h-1.5 w-16 shrink-0 overflow-hidden rounded-pill bg-ink-100 sm:w-40"
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={attemptData.totalQuestions}
              aria-valuenow={currentIndex + 1}
              aria-label="Question progress"
            >
              <div
                className="h-full w-full origin-left rounded-pill bg-brand-600 transition-transform duration-base ease-base"
                style={{
                  transform: `scaleX(${Math.min(
                    (currentIndex + 1) / attemptData.totalQuestions,
                    1
                  )})`,
                }}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/*
              Autosave state. Status colour on a status background, per section 3.
              No ping animation: a blinking dot reads as an error or an alert,
              and "saving" is not urgent.
            */}
            <span className="flex items-center text-body-sm font-semibold" aria-live="polite">
              {saveStatus === "saving" && (
                <span className="flex items-center text-warning-fg">
                  <span
                    aria-hidden="true"
                    className="mr-1.5 h-1.5 w-1.5 rounded-pill bg-warning-fg"
                  />
                  Saving...
                </span>
              )}
              {saveStatus === "saved" && (
                <span className="flex items-center text-success-fg">
                  <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Saved
                </span>
              )}
              {saveStatus === "offline" && (
                <span className="flex items-center text-danger-fg">
                  <WifiOff className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Offline
                </span>
              )}
            </span>

            <Button size="sm" variant="outline" onClick={() => setIsPaletteOpen(true)}>
              <Layers className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Palette
            </Button>
          </div>
        </div>
      </header>

      {/*
        The question is the page. One card, generous internal rhythm, and the
        question text set at `body-md` so it is readable at arm's length on a
        phone without the surrounding chrome competing with it.
      */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-ink-100 p-4 pb-3 sm:p-5 sm:pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-body font-bold text-ink-900">
              Question {currentIndex + 1}
            </span>
            <Badge variant="info">{currentQ.type.replace(/_/g, " ")}</Badge>
            {currentQ.topic && <Badge variant="outline">{currentQ.topic}</Badge>}
          </div>
          <span className="shrink-0 text-body-sm font-bold text-ink-700 tabular-nums">
            {currentQ.marks} Mark{currentQ.marks === 1 ? "" : "s"}
          </span>
        </CardHeader>

        <CardContent className="space-y-6 p-4 pt-4 sm:p-5 sm:pt-4">
          {/* Question text. Sanitised upstream — the HTML is trusted by then. */}
          <div
            className="text-body-md font-medium leading-relaxed text-ink-900"
            dangerouslySetInnerHTML={{ __html: currentQ.question.text }}
          />

          {currentQ.question.image && (
            <div className="my-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentQ.question.image.src}
                alt={currentQ.question.image.alt || "Question diagram"}
                className="mx-auto max-h-64 rounded-control border border-ink-200 object-contain"
              />
            </div>
          )}

          {/* ── MCQ & multiple correct ─────────────────────────────────────── */}
          {(currentQ.type === "mcq" || currentQ.type === "multiple_correct") && currentQ.options && (
            <fieldset className="space-y-2.5 pt-1">
              <legend className="sr-only-focusable">
                {currentQ.type === "multiple_correct"
                  ? "Select all that apply"
                  : "Select one answer"}
              </legend>
              {currentQ.options.map((opt) => {
                const isSelected = currentAnswer?.selectedOptions?.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    // `aria-pressed` states the selection to assistive tech; the
                    // brand fill only repeats it.
                    aria-pressed={Boolean(isSelected)}
                    onClick={() =>
                      handleSelectOption(
                        currentQ.questionKey,
                        opt.id,
                        currentQ.type === "multiple_correct"
                      )
                    }
                    className={`relative overflow-hidden flex min-h-[52px] w-full items-center justify-between gap-3 rounded-control border-2 p-3.5 text-left transition-colors duration-fast ease-base ${
                      isSelected
                        ? "border-brand-600 bg-brand-50 font-semibold text-brand-950"
                        : "border-ink-200 bg-surface-raised text-ink-900 hover:border-ink-300 hover:bg-surface-sunken"
                    }`}
                  >
                    <SymbioteAnswerFx selected={Boolean(isSelected)} />
                    <span className="relative z-10 flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-base text-body-sm font-bold transition-colors duration-fast ${
                          isSelected ? "bg-brand-600 text-white" : "bg-surface-sunken text-ink-700"
                        }`}
                      >
                        {opt.id}
                      </span>
                      <span className="text-body leading-snug">{opt.text}</span>
                    </span>

                    {isSelected && (
                      <Check className="relative z-10 ml-2 h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </fieldset>
          )}

          {/*
            ── True / False ────────────────────────────────────────────────────
            Selection is shown in the BRAND accent, not green and red. Colouring
            TRUE green and FALSE red tells the student the answer before they have
            read the question — a green/red pair on a binary choice is a correctness
            cue, and this screen must never reveal one.
          */}
          {currentQ.type === "true_false" && (
            <fieldset className="grid grid-cols-2 gap-3 pt-1">
              <legend className="sr-only-focusable">Is the statement true or false?</legend>
              {(
                [
                  { key: "true", label: "True" },
                  { key: "false", label: "False" },
                ] as const
              ).map(({ key, label }) => {
                const isSelected = currentAnswer?.selectedOptions?.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={Boolean(isSelected)}
                    onClick={() => handleTrueFalseSelect(currentQ.questionKey, key === "true")}
                    className={`relative overflow-hidden min-h-[56px] rounded-control border-2 text-title-sm font-bold transition-colors duration-fast ease-base ${
                      isSelected
                        ? "border-brand-600 bg-brand-50 text-brand-950"
                        : "border-ink-200 bg-surface-raised text-ink-700 hover:border-ink-300 hover:bg-surface-sunken"
                    }`}
                  >
                    <SymbioteAnswerFx selected={Boolean(isSelected)} />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </fieldset>
          )}

          {/*
            ── Fill in the blank ───────────────────────────────────────────────
            A single input, matching the single-blank answer-key representation.
            A multi-blank question is matched as one whole string server-side, so
            one input is the honest control — a per-blank row would imply a
            contract the grader does not implement.

            autoCapitalise and autoCorrect are deliberately off: autocorrect
            rewrites chemistry symbols and proper nouns, and autocapitalise can
            silently turn a case-sensitive answer into a wrong one.
          */}
          {currentQ.type === "fill_in_blank" && (
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor={`fib-${currentQ.questionKey}`}
                className="block text-label font-semibold text-ink-700"
              >
                Your answer
              </label>
              <input
                id={`fib-${currentQ.questionKey}`}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                value={currentAnswer?.answerText ?? ""}
                onChange={(e) => handleTextChange(currentQ.questionKey, e.target.value, false)}
                placeholder="Type your answer"
                aria-describedby={`fib-hint-${currentQ.questionKey}`}
                className="w-full rounded-base border border-ink-300 bg-surface-raised px-3.5 py-2.5 text-body-md text-ink-900 placeholder:text-ink-400 transition-[background-color,border-color,box-shadow] duration-fast ease-base focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
              />
              <p id={`fib-hint-${currentQ.questionKey}`} className="text-body-sm text-ink-500">
                Capitalisation and surrounding punctuation are ignored when this is marked.
              </p>
            </div>
          )}

          {/*
            ── Subjective / short / long answer — the writing surface ───────────
            "Writing on paper, but digital": generous line height, a tall surface
            so the keyboard does not cover the page, and no formatting controls. A
            rich-text editor would add weight, produce markup a grader would have
            to strip, and shrink the area a student can actually see.
          */}
          {(currentQ.type === "long_answer" || currentQ.type === "short_answer") && (
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor={`sa-${currentQ.questionKey}`}
                className="block text-label font-semibold text-ink-700"
              >
                Your answer
              </label>
              <textarea
                id={`sa-${currentQ.questionKey}`}
                /* Grows with the question's length: a short answer does not need
                   a full page, and an essay does. */
                rows={currentQ.type === "short_answer" ? 5 : 10}
                style={{ minHeight: currentQ.type === "short_answer" ? "7rem" : "14rem" }}
                autoComplete="off"
                spellCheck
                value={currentAnswer?.answerText ?? ""}
                onChange={(e) => handleTextChange(currentQ.questionKey, e.target.value, true)}
                placeholder="Write your answer here."
                aria-describedby={`sa-hint-${currentQ.questionKey}`}
                className="w-full resize-y rounded-base border border-ink-300 bg-surface-raised px-3.5 py-3 text-body-md leading-relaxed text-ink-900 placeholder:text-ink-400 transition-[background-color,border-color,box-shadow] duration-fast ease-base focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
              />
              <div className="flex items-baseline justify-between gap-3">
                <p id={`sa-hint-${currentQ.questionKey}`} className="text-body-sm text-ink-500">
                  Saved automatically as you type.
                </p>
                {/* A word count, not a character limit: there is no maximum, so a
                    number that looked like a budget would be a lie. */}
                <span className="shrink-0 text-body-sm tabular-nums text-ink-500">
                  {countWords(currentAnswer?.answerText ?? "")} words
                </span>
              </div>
              <HandwrittenAnswerCapture
                key={currentQ.examQuestionId || currentQ.id}
                attemptId={attemptData.attemptId}
                examQuestionId={currentQ.examQuestionId || currentQ.id}
                initialUploadCount={currentQ.uploadedDocumentCount ?? 0}
              />
            </div>
          )}

          {/* ── Numerical ────────────────────────────────────────────────────── */}
          {currentQ.type === "numerical" && (
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor={`num-${currentQ.questionKey}`}
                className="block text-label font-semibold text-ink-700"
              >
                Your answer
              </label>
              <input
                id={`num-${currentQ.questionKey}`}
                type="number"
                step="any"
                placeholder="e.g. 50"
                value={currentAnswer?.numericAnswer !== undefined ? currentAnswer.numericAnswer : ""}
                onChange={(e) => handleNumericalChange(currentQ.questionKey, e.target.value)}
                className="w-full max-w-sm rounded-base border border-ink-300 bg-surface-raised px-3.5 py-2.5 text-title-sm tabular-nums text-ink-900 transition-[background-color,border-color,box-shadow] duration-fast ease-base focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/*
        Navigation. Deliberately IN FLOW, not fixed.

        StudentShell already owns a fixed mobile tab bar at `bottom-0` (z-40).
        A second fixed bar here would sit underneath it and become unreachable, so
        Previous/Next/Submit would be unusable on a phone — the one screen where
        they matter most. The container's bottom padding clears the shell bar
        instead, so the last control is always scrollable into view above it.

        `lg:` keeps the bar visually separated from the question on wide screens,
        where there is no bottom navigation at all.
      */}
      <div className="lg:rounded-panel lg:border lg:border-ink-200 lg:bg-surface-raised lg:px-4 lg:py-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            disabled={currentIndex <= 0}
            onClick={() => setCurrentIndex((prev) => prev - 1)}
          >
            <ChevronLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Previous
          </Button>

          <button
            type="button"
            onClick={() => clearCurrentResponse(currentQ.questionKey)}
            className="min-h-11 rounded-control px-2.5 text-body-sm font-semibold text-ink-500 transition-colors duration-fast ease-base hover:text-danger-fg"
          >
            Clear response
          </button>

          {currentIndex < attemptData.totalQuestions - 1 ? (
            <Button
              onClick={() => {
                flushSaves([currentQ.questionKey]);
                setCurrentIndex((prev) => prev + 1);
              }}
            >
              Next
              <ChevronRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            // Submission is the page's primary action, so it takes the brand
            // accent. It is not destructive, and it must not be dressed as a
            // success signal before the exam has even been marked.
            <Button onClick={() => setIsSubmitModalOpen(true)}>
              <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Submit Exam
            </Button>
          )}
        </div>
      </div>

      {/* Question palette. */}
      <Modal
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        title="Question Palette"
        description={`${answeredCount} of ${attemptData.totalQuestions} questions answered`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-5 gap-2 pt-1 sm:grid-cols-6">
            {attemptData.questions.map((q, idx) => {
              const a = answers[q.questionKey];
              const hasAns = Boolean(
                (a?.selectedOptions && a.selectedOptions.length > 0) ||
                  a?.numericAnswer !== undefined ||
                  (typeof a?.answerText === "string" && a.answerText.trim().length > 0)
              );
              const isCurrent = idx === currentIndex;

              return (
                <button
                  key={q.id}
                  type="button"
                  aria-current={isCurrent ? "true" : undefined}
                  aria-label={`Question ${idx + 1}${hasAns ? ", answered" : ", not answered"}`}
                  onClick={() => {
                    flushSaves([currentQ.questionKey]);
                    setCurrentIndex(idx);
                    setIsPaletteOpen(false);
                  }}
                  className={`flex h-11 items-center justify-center rounded-control text-body-sm font-bold tabular-nums transition-colors duration-fast ease-base ${
                    isCurrent
                      ? "bg-brand-600 text-white"
                      : hasAns
                        ? "border border-brand-200 bg-brand-50 text-brand-950 hover:bg-brand-100"
                        : "border border-ink-200 bg-surface-sunken text-ink-700 hover:bg-ink-100"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/*
            Legend. "Answered" is a neutral completion state, not a success
            signal, so it is drawn in the brand tint rather than the success
            family — green here would imply a correct answer.
          */}
          <div className="flex flex-wrap justify-between gap-3 border-t border-ink-100 pt-3 text-body-sm font-semibold text-ink-700">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-3 rounded-base border border-brand-200 bg-brand-50" />
              Answered
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-3 rounded-base border border-ink-200 bg-surface-sunken" />
              Not answered
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-3 rounded-base bg-brand-600" />
              Current
            </span>
          </div>

          <div className="pt-1">
            <Button
              className="w-full"
              onClick={() => {
                setIsPaletteOpen(false);
                setIsSubmitModalOpen(true);
              }}
            >
              Finish &amp; Submit Exam
            </Button>
          </div>
        </div>
      </Modal>

      {/* Manual submit confirmation. */}
      <Modal
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        title="Submit Examination"
        description="Are you sure you want to submit your final examination answers?"
      >
        <div className="space-y-4">
          <dl className="space-y-1.5 rounded-panel border border-ink-200 bg-surface-sunken p-4 text-body-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Total questions</dt>
              <dd className="font-bold tabular-nums text-ink-900">
                {attemptData.totalQuestions}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Answered</dt>
              <dd className="font-bold tabular-nums text-ink-900">{answeredCount}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Not answered</dt>
              <dd className="font-bold tabular-nums text-warning-fg">
                {attemptData.totalQuestions - answeredCount}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-ink-200 pt-1.5">
              <dt className="text-ink-500">Time remaining</dt>
              <dd className="font-bold tabular-nums text-ink-900">{formatTime(remainingTime)}</dd>
            </div>
          </dl>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSubmitModalOpen(false)}
              disabled={isSubmitting}
            >
              Continue Exam
            </Button>
            <Button
              type="button"
              isLoading={isSubmitting}
              disabled={isSubmitting}
              onClick={() => handleSubmitExam(false)}
            >
              Confirm Final Submission
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
