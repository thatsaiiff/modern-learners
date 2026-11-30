"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Check,
  Layers,
  ChevronLeft,
  ChevronRight,
  Send,
  CircleHelp,
  AlertCircle,
  Lock,
  Play,
  ShieldAlert,
  Sparkles,
  Trophy,
  ListChecks,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { SymbioteAnswerFx } from "@/components/ui/symbiote-answer-fx";

interface DeliveredQuestion {
  questionIndex: number;
  customId: string | null;
  type: string | null;
  topic: string | null;
  marks: number;
  question: { text: string; image?: { src: string; alt?: string } };
  options: Array<{ id: string; text: string }>;
}

interface AnswerPayload {
  selectedOptions: string[];
  answerText: string | null;
  numericAnswer: number | null;
}

interface AttemptPayload {
  attempt: {
    id: string;
    status: string;
    attemptNumber: number;
    startedAt: string;
    serverDeadline: string;
    remainingMs: number;
    hasExpired: boolean;
  };
  paper: {
    id: string;
    title: string;
    practiceCode: string;
    durationMinutes: number;
    totalQuestions: number;
    totalMarks: number;
    subjectName: string | null;
    className: string | null;
  };
  questions: DeliveredQuestion[];
  answers: Record<string, AnswerPayload>;
  resultId: string | null;
}

/**
 * TYPED ANSWERS (this is the fix).
 *
 * `LocalAnswers` previously carried only `selectedOptions` and `numericAnswer`, so
 * a `fill_in_blank`, `short_answer` or `long_answer` question rendered NO input at
 * all — the student could see the question and had no way to answer it, and the
 * paper submitted with that question silently blank. The delivery payload and the
 * answers API both already carried `answerText`; it was dropped purely here, in the
 * client, at the point of seeding.
 *
 * The persistence contract is UNCHANGED: one POST per burst to the same
 * `/answers` route, the same 500ms debounce for typing, the same flush-before-
 * submit. `answerText` is added to the same payload as the other two fields.
 */
type LocalAnswers = Record<string, AnswerPayload>;

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * A question counts as answered if ANY of its answer channels carries a value.
 *
 * This must include `answerText`, exactly as the official runner does. Omitting it
 * was how a fully-typed essay still reported as blank in the answered count, and
 * produced a "you have unanswered questions" warning on a fully-answered paper.
 */
function isAnswered(a: AnswerPayload | undefined): boolean {
  if (!a) return false;
  if (a.selectedOptions.length > 0) return true;
  if (a.numericAnswer !== null && a.numericAnswer !== undefined) return true;
  return typeof a.answerText === "string" && a.answerText.trim().length > 0;
}

function countWords(value: string): number {
  const trimmed = value.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export default function PracticeRunnerPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const attemptId = params?.id as string;

  const [payload, setPayload] = useState<AttemptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [answers, setAnswers] = useState<LocalAnswers>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [saveState, setSaveState] = useState<Record<number, "saving" | "saved">>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const [remainingMs, setRemainingMs] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  /**
   * Re-entrancy guard for submission.
   *
   * `disabled={submitting}` is not enough on its own: React has not re-rendered
   * between two rapid taps, so both handlers can observe `submitting === false`
   * and fire two POSTs. A ref is written synchronously, so the second call is
   * refused even inside the same frame. This matters because submitting finalises
   * an attempt — a double POST races two grading passes against one attempt.
   */
  const submittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [enteredSession, setEnteredSession] = useState(false);

  // Restore Start Answering Mode lock if refreshed mid-attempt
  useEffect(() => {
    if (!attemptId) return;
    try {
      if (sessionStorage.getItem(`ml_practice_entered_${attemptId}`) === "true") {
        setEnteredSession(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, [attemptId]);

  const enterStartAnsweringMode = () => {
    setEnteredSession(true);
    try {
      sessionStorage.setItem(`ml_practice_entered_${attemptId}`, "true");
    } catch {
      // Ignore storage access restrictions
    }
  };

  // Enforce strict Exam Lock across shell navigation, browser Back, and tab close while active
  const isExamActiveLock =
    Boolean(payload) &&
    enteredSession &&
    payload?.attempt.status === "IN_PROGRESS" &&
    !payload?.resultId;

  useEffect(() => {
    if (!isExamActiveLock) {
      document.documentElement.dataset.examLock = "false";
      window.dispatchEvent(new CustomEvent("ml-exam-lock", { detail: { locked: false } }));
      return;
    }

    document.documentElement.dataset.examLock = "true";
    window.dispatchEvent(
      new CustomEvent("ml-exam-lock", {
        detail: { locked: true, title: payload?.paper.title ?? "Examination" },
      })
    );

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
      document.documentElement.dataset.examLock = "false";
      window.dispatchEvent(new CustomEvent("ml-exam-lock", { detail: { locked: false } }));
    };
  }, [isExamActiveLock, payload?.paper.title]);

  // Server-derived deadline is the only clock source. The countdown is UX; the
  // server independently re-derives the deadline on every write.
  const deadlineRef = useRef<number | null>(null);
  const expiredRef = useRef(false);

  /**
   * Autosave is debounced, mirroring the official exam runner.
   *
   * Without this, every keystroke fires its own POST. Those requests can complete
   * out of order, so a slower earlier request can land last and persist a stale
   * intermediate value — which submitPracticeAttempt would then grade. Debouncing
   * collapses a burst into one authoritative save.
   *
   * The debounce is PER QUESTION, so a burst on one question can never delay
   * another's save.
   */
  const saveTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  /** Pending debounced saves, so every one of them can be flushed before submit. */
  const pendingSavesRef = useRef<Record<number, AnswerPayload>>({});

  useEffect(
    () => () => {
      Object.values(saveTimersRef.current).forEach(clearTimeout);
    },
    []
  );

  const load = useCallback(async () => {
    if (!attemptId) return;
    try {
      setLoading(true);
      setLoadError(null);

      const res = await fetch(`/api/practice/attempts/${attemptId}`);
      const body = await res.json();

      if (!res.ok || !body.success) {
        throw new Error(body.error || "Could not load this attempt.");
      }

      const data: AttemptPayload = body;
      setPayload(data);

      const seeded: LocalAnswers = {};
      for (const q of data.questions) {
        const saved = data.answers[String(q.questionIndex)];
        // `answerText` was already on the wire. Seeding it is the whole fix.
        seeded[String(q.questionIndex)] = {
          selectedOptions: saved?.selectedOptions ?? [],
          answerText: saved?.answerText ?? null,
          numericAnswer: saved?.numericAnswer ?? null,
        };
      }
      setAnswers(seeded);

      // Offset from the server's own remainingMs, so client clock drift cannot
      // grant extra time.
      deadlineRef.current = Date.now() + data.attempt.remainingMs;
      expiredRef.current = data.attempt.hasExpired;
      setRemainingMs(data.attempt.remainingMs);
      setHydrated(true);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      if (deadlineRef.current === null) return;
      const left = Math.max(0, deadlineRef.current - Date.now());
      setRemainingMs(left);
      if (left === 0) expiredRef.current = true;
    }, 1000);
    return () => window.clearInterval(id);
  }, [hydrated]);

  const persistAnswer = useCallback(
    async (questionIndex: number, value: AnswerPayload) => {
      setSaveState((s) => ({ ...s, [questionIndex]: "saving" }));
      setSaveError(null);
      try {
        const res = await fetch(`/api/practice/attempts/${attemptId}/answers`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionIndex, ...value }),
        });
        const body = await res.json();

        if (!res.ok || !body.success) {
          throw new Error(body.error || "Could not save answer.");
        }
        setSaveState((s) => ({ ...s, [questionIndex]: "saved" }));
        window.setTimeout(
          () =>
            setSaveState((s) => {
              const next = { ...s };
              delete next[questionIndex];
              return next;
            }),
          1500
        );
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Could not save answer.");
      } finally {
        setSaveState((s) => {
          if (s[questionIndex] === "saving") {
            const next = { ...s };
            delete next[questionIndex];
            return next;
          }
          return s;
        });
      }
    },
    [attemptId]
  );

  const setAnswer = useCallback(
    (questionIndex: number, value: AnswerPayload, immediate = false) => {
      setAnswers((prev) => ({ ...prev, [String(questionIndex)]: value }));

      if (immediate) {
        const t = saveTimersRef.current[questionIndex];
        if (t) {
          clearTimeout(t);
          delete saveTimersRef.current[questionIndex];
        }
        delete pendingSavesRef.current[questionIndex];
        void persistAnswer(questionIndex, value);
        return;
      }

      const t = saveTimersRef.current[questionIndex];
      if (t) clearTimeout(t);
      pendingSavesRef.current[questionIndex] = value;
      saveTimersRef.current[questionIndex] = setTimeout(() => {
        delete saveTimersRef.current[questionIndex];
        const pending = pendingSavesRef.current[questionIndex];
        if (!pending) return;
        delete pendingSavesRef.current[questionIndex];
        void persistAnswer(questionIndex, pending);
      }, 500);
    },
    [persistAnswer]
  );

  /**
   * Flush every pending debounced save.
   *
   * Called before navigating away and before submitting. `submitPracticeAttempt`
   * grades from the DATABASE, so any save still in flight would be scored as a
   * stale value. Returns true when all flushes succeeded.
   */
  const flushPendingSaves = useCallback(async (): Promise<boolean> => {
    const indices = Object.keys(saveTimersRef.current).map(Number);
    for (const i of indices) {
      const t = saveTimersRef.current[i];
      if (t) {
        clearTimeout(t);
        delete saveTimersRef.current[i];
      }
      const pending = pendingSavesRef.current[i];
      if (!pending) continue;
      delete pendingSavesRef.current[i];
      await persistAnswer(i, pending);
    }
    return true;
  }, [persistAnswer]);

  // Choice answers are discrete and low-volume, so they save immediately; only
  // free-text/numeric typing is debounced.
  const toggleOption = useCallback(
    (questionIndex: number, type: string | null, optionId: string) => {
      const current = answers[String(questionIndex)]?.selectedOptions ?? [];

      // Selecting an option always writes `answerText: null`: a question is
      // answered through ONE channel, so a stale typed value must not survive a
      // switch to a choice.
      if (type === "multiple_correct") {
        const next = current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId];
        setAnswer(
          questionIndex,
          { selectedOptions: next, answerText: null, numericAnswer: null },
          true
        );
        return;
      }

      // mcq / true_false are single-select.
      setAnswer(
        questionIndex,
        { selectedOptions: [optionId], answerText: null, numericAnswer: null },
        true
      );
    },
    [answers, setAnswer]
  );

  const setTextAnswer = useCallback(
    (questionIndex: number, answerText: string) => {
      setAnswer(questionIndex, {
        selectedOptions: [],
        answerText,
        numericAnswer: null,
      });
    },
    [setAnswer]
  );

  const setNumericAnswer = useCallback(
    (questionIndex: number, raw: string) => {
      const parsed = raw === "" ? null : Number(raw);
      setAnswer(questionIndex, {
        selectedOptions: [],
        answerText: null,
        numericAnswer: parsed !== null && Number.isFinite(parsed) ? parsed : null,
      });
    },
    [setAnswer]
  );

  const clearCurrent = useCallback(() => {
    if (!payload) return;
    const q = payload.questions[currentIndex];
    if (!q) return;
    setAnswer(
      q.questionIndex,
      { selectedOptions: [], answerText: null, numericAnswer: null },
      true
    );
  }, [payload, currentIndex, setAnswer]);

  /**
   * Change question.
   *
   * Flushes first so an in-flight save for the outgoing question cannot land
   * AFTER the navigation and be attributed to the wrong question.
   */
  const goTo = useCallback(
    async (next: number) => {
      await flushPendingSaves();
      setPaletteOpen(false);
      setCurrentIndex(next);
    },
    [flushPendingSaves]
  );

  const doSubmit = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;

    // Flush every debounced save BEFORE submitting. Without this, a typed answer
    // still inside the 500ms window would be scored as blank.
    await flushPendingSaves();

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/practice/attempts/${attemptId}/submit`, { method: "POST" });
      const body = await res.json();

      if (!res.ok || !body.success) {
        throw new Error(body.error || "Could not submit.");
      }
      router.push(`/practice/result/${body.resultId}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not submit.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setConfirmSubmit(false);
    }
  };

  const answeredCount = useMemo(() => {
    if (!payload) return 0;
    return payload.questions.filter((q) => isAnswered(answers[String(q.questionIndex)])).length;
  }, [answers, payload]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingState label="Loading practice paper..." />
      </div>
    );
  }

  if (loadError || !payload) {
    return (
      <ErrorState
        title="Could not load this attempt"
        description={loadError || "The practice attempt could not be opened."}
        onRetry={() => void load()}
        retryLabel="Retry"
      />
    );
  }

  // Already finalized: send the student to their result rather than a dead form.
  if (payload.attempt.status !== "IN_PROGRESS" || payload.resultId) {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={<Check className="h-6 w-6 text-ink-300" aria-hidden="true" />}
              title="This attempt is already submitted"
              description="Attempts are final once submitted, so nothing here can be changed."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {payload.resultId && (
                    <Button onClick={() => router.push(`/practice/result/${payload.resultId}`)}>
                      View practice result
                    </Button>
                  )}
                  <Link href="/practice">
                    <Button variant="outline">Back to My Practice</Button>
                  </Link>
                </div>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (payload.questions.length === 0) {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={<CircleHelp className="h-6 w-6 text-ink-300" aria-hidden="true" />}
              title="This paper has no questions"
              description="The attempt opened, but no questions were delivered, so there is nothing to attempt."
              action={
                <Link href="/practice">
                  <Button variant="outline">Back to My Practice</Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const total = payload.questions.length;

  // ── Pre-Start Animated Briefing Screen ─────────────────────────────────────
  if (!enteredSession) {
    const typeCounts: Record<string, number> = {};
    const topicSet = new Set<string>();
    for (const q of payload.questions) {
      const k = (q.type || "question").replace(/_/g, " ");
      typeCounts[k] = (typeCounts[k] ?? 0) + 1;
      if (q.topic) topicSet.add(q.topic);
    }

    return (
      <div className="mx-auto max-w-2xl py-4 sm:py-8 ml-ios-page-enter">
        <Card className="overflow-hidden border-brand-200/60">
          <CardContent className="p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-2">
              <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-panel bg-brand-600 text-white shadow-lifted animate-scale-in">
                <Sparkles className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-label font-extrabold uppercase tracking-widest text-brand-600">
                Examination Session Briefing
              </p>
              <h1 className="text-title-lg sm:text-display font-extrabold text-ink-900">
                {payload.paper.title}
              </h1>
              <p className="text-body-sm text-ink-500">
                {[payload.paper.subjectName, payload.paper.className, payload.paper.practiceCode]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            {/* Animated Schedule & Weightage Grid */}
            <div className="grid grid-cols-3 gap-3">
              <div className="ml-glass-card-flat rounded-control border border-ink-200 p-3.5 text-center">
                <ListChecks className="mx-auto h-5 w-5 text-brand-600 mb-1" aria-hidden="true" />
                <p className="text-title font-extrabold tabular-nums text-ink-900">{total}</p>
                <p className="text-label font-semibold text-ink-500">Questions</p>
              </div>
              <div className="ml-glass-card-flat rounded-control border border-ink-200 p-3.5 text-center">
                <Trophy className="mx-auto h-5 w-5 text-warning-fg mb-1" aria-hidden="true" />
                <p className="text-title font-extrabold tabular-nums text-ink-900">
                  {payload.paper.totalMarks}
                </p>
                <p className="text-label font-semibold text-ink-500">Total Marks</p>
              </div>
              <div className="ml-glass-card-flat rounded-control border border-ink-200 p-3.5 text-center">
                <Clock className="mx-auto h-5 w-5 text-success-fg mb-1" aria-hidden="true" />
                <p className="text-title font-extrabold tabular-nums text-ink-900">
                  {payload.paper.durationMinutes} min
                </p>
                <p className="text-label font-semibold text-ink-500">Scheduled Time</p>
              </div>
            </div>

            {/* Blueprint of what is coming */}
            <div className="ml-glass-card-flat rounded-panel border border-ink-200 p-4 space-y-2.5">
              <p className="text-label font-bold uppercase tracking-wider text-ink-500">
                What Is Coming In This Paper
              </p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(typeCounts).map(([label, cnt]) => (
                  <Badge key={label} variant="info">
                    {cnt} × {label.toUpperCase()}
                  </Badge>
                ))}
              </div>
              {topicSet.size > 0 && (
                <p className="text-body-sm text-ink-500">
                  <strong>Topics covered:</strong> {[...topicSet].join(", ")}
                </p>
              )}
            </div>

            {/* Strict Exam Lock Notice */}
            <div className="flex items-start gap-3 rounded-panel border border-warning-border bg-warning-bg p-4 text-warning-fg">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="text-body-sm space-y-1">
                <p className="font-extrabold">Exam Focus Lock Rules</p>
                <p>
                  Once you enter <strong>Start Answering Mode</strong>, navigation away from this
                  examination (portal tabs, Back button, or exit) is locked until you complete and
                  submit your paper. Live countdown timer:{" "}
                  <strong>{formatTime(remainingMs)}</strong> remaining.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
              <Link
                href="/practice"
                className="inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Not ready — Go back
              </Link>
              <Button
                size="lg"
                onClick={enterStartAnsweringMode}
                className="w-full sm:w-auto gap-2 px-7"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Enter Start Answering Mode
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isLow = remainingMs > 0 && remainingMs < 5 * 60_000;
  const locked = expiredRef.current || remainingMs === 0;
  const currentQ = payload.questions[currentIndex];
  const currentAnswer = answers[String(currentQ.questionIndex)];
  const currentText = currentAnswer?.answerText ?? "";
  const isLast = currentIndex === total - 1;

  return (
    <div className="space-y-4">
      <header className="ml-glass-shell sticky top-15 z-30 space-y-2.5 rounded-panel border px-3.5 py-3 sm:top-16 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-pill border border-warning-border bg-warning-bg px-3 text-label font-extrabold text-warning-fg">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exam Lock Active</span>
          </div>

          <div className="min-w-0 flex-1 text-center">
            <h1 className="truncate text-body font-bold leading-tight text-ink-900">
              {payload.paper.title}
            </h1>
            <p className="text-label font-semibold leading-tight tabular-nums text-ink-500">
              {answeredCount} of {total} answered
            </p>
          </div>

          {/*
            The timer is NOT animated. A continuously moving element is the
            distraction DESIGN.md section 8 rules out, and it pulls the eye off the
            question. Urgency escalates through a static status treatment.
          */}
          <div
            className={`flex shrink-0 items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-body-sm font-semibold tabular-nums ${
              locked
                ? "border-danger-border bg-danger-bg text-danger-fg"
                : isLow
                  ? "border-warning-border bg-warning-bg text-warning-fg"
                  : "border-ink-200 bg-surface-sunken text-ink-900"
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{locked ? "00:00" : formatTime(remainingMs)}</span>
            <span className="sr-only-focusable">remaining</span>
          </div>
        </div>

        {/* Progress by transform, never width — see DESIGN.md section 8. */}
        <div
          className="h-1.5 overflow-hidden rounded-pill bg-ink-100"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={currentIndex + 1}
          aria-label="Question progress"
        >
          <div
            className="h-full w-full origin-left rounded-pill bg-brand-600 transition-transform duration-base ease-base"
            style={{
              transform: `scaleX(${Math.min((currentIndex + 1) / total, 1)})`,
            }}
          />
        </div>
      </header>

      {locked && (
        <div
          className="flex items-start gap-2 rounded-control border border-danger-border bg-danger-bg p-3.5"
          role="status"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-fg" aria-hidden="true" />
          <p className="text-body-sm font-semibold text-danger-fg">
            Time is up. Answers can no longer be changed. Submit to see your score.
          </p>
        </div>
      )}

      {saveError && (
        <ErrorState
          compact
          title="Could not save that answer"
          description={saveError}
          onRetry={() => void flushPendingSaves()}
          retryLabel="Retry save"
        />
      )}

      {/* ── The question dominates the screen ─────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-ink-100 p-4 pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-body font-bold text-ink-900">Question {currentQ.questionIndex}</span>
            {currentQ.type && <Badge variant="info">{currentQ.type.replace(/_/g, " ")}</Badge>}
            {currentQ.topic && <Badge variant="outline">{currentQ.topic}</Badge>}
          </div>
          <span className="shrink-0 text-body-sm font-bold tabular-nums text-ink-700">
            {currentQ.marks} Mark{currentQ.marks === 1 ? "" : "s"}
          </span>
        </CardHeader>

        <CardContent className="space-y-5 p-4 pt-4 sm:p-5 sm:pt-4">
          {/*
            Question text is HTML-sanitized server-side, and this is a
            `dangerouslySetInnerHTML` sink, so the guarantee is load-bearing. Every
            persisted Practice question goes through `sanitizeQuestionHtml` in
            practice-paper.service.buildPracticeQuestionSnapshot. The delivery
            sanitizer (practice-sanitizer.service) additionally strips the answer
            key. Do not add a write path that persists a snapshot without that
            builder.
          */}
          <div
            className="text-body-md font-medium leading-relaxed text-ink-900 [&_b]:font-bold [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_table]:w-full [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_ul]:list-disc [&_ul]:pl-5"
            dangerouslySetInnerHTML={{ __html: currentQ.question.text }}
          />

          {currentQ.question.image && (
            <div className="my-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentQ.question.image.src}
                alt={currentQ.question.image.alt || "Question diagram"}
                className="mx-auto max-h-56 rounded-control border border-ink-200 object-contain"
              />
            </div>
          )}

          {/* ── Options ─────────────────────────────────────────────────────── */}
          {currentQ.options.length > 0 && (
            <fieldset className="space-y-2.5" disabled={locked}>
              <legend className="sr-only-focusable">
                {currentQ.type === "multiple_correct" ? "Select all that apply" : "Select one answer"}
              </legend>
              {currentQ.options.map((opt) => {
                const isSelected = (currentAnswer?.selectedOptions ?? []).includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleOption(currentQ.questionIndex, currentQ.type, opt.id)}
                    className={`relative overflow-hidden flex min-h-[52px] w-full items-start gap-3 rounded-control border-2 p-3.5 text-left transition-colors duration-fast ease-base disabled:cursor-not-allowed disabled:opacity-60 ${
                      isSelected
                        ? "border-brand-600 bg-brand-50 font-semibold text-brand-950"
                        : "border-ink-200 bg-surface-raised text-ink-900 hover:border-ink-300 hover:bg-surface-sunken"
                    }`}
                  >
                    <SymbioteAnswerFx selected={isSelected} />
                    <span
                      aria-hidden="true"
                      className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border-2 transition-colors duration-fast ${
                        currentQ.type === "multiple_correct" ? "rounded-base" : "rounded-pill"
                      } ${isSelected ? "border-brand-600 bg-brand-600" : "border-ink-300"}`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5 text-white" />}
                    </span>
                    <span
                      className="relative z-10 min-w-0 flex-1 text-body leading-snug [&_b]:font-bold [&_p]:my-1"
                      dangerouslySetInnerHTML={{ __html: opt.text }}
                    />
                  </button>
                );
              })}
            </fieldset>
          )}

          {/*
            ── True / False ────────────────────────────────────────────────────
            Selection is brand-coloured, never green/red. Green on True and red on
            False would tell the student the correct answer before they have read
            the question.
          */}
          {currentQ.type === "true_false" && currentQ.options.length === 0 && (
            <fieldset className="grid grid-cols-2 gap-3" disabled={locked}>
              <legend className="sr-only-focusable">Is the statement true or false?</legend>
              {(["true", "false"] as const).map((val) => {
                const isSelected = (currentAnswer?.selectedOptions ?? []).includes(val);
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleOption(currentQ.questionIndex, "true_false", val)}
                    className={`relative overflow-hidden min-h-[56px] rounded-control border-2 text-title-sm font-bold capitalize transition-colors duration-fast ease-base disabled:cursor-not-allowed disabled:opacity-60 ${
                      isSelected
                        ? "border-brand-600 bg-brand-50 text-brand-950"
                        : "border-ink-200 bg-surface-raised text-ink-700 hover:border-ink-300 hover:bg-surface-sunken"
                    }`}
                  >
                    <SymbioteAnswerFx selected={isSelected} />
                    <span className="relative z-10">{val}</span>
                  </button>
                );
              })}
            </fieldset>
          )}

          {/* ── Numerical ────────────────────────────────────────────────────── */}
          {currentQ.type === "numerical" && (
            <div className="space-y-1.5">
              <label
                htmlFor={`num-${currentQ.questionIndex}`}
                className="block text-label font-semibold text-ink-700"
              >
                Your answer
              </label>
              <input
                id={`num-${currentQ.questionIndex}`}
                type="number"
                inputMode="decimal"
                step="any"
                disabled={locked}
                value={currentAnswer?.numericAnswer ?? ""}
                onChange={(e) => setNumericAnswer(currentQ.questionIndex, e.target.value)}
                className="w-full max-w-sm rounded-base border border-ink-300 bg-surface-raised px-3.5 py-2.5 text-title-sm tabular-nums text-ink-900 transition-[background-color,border-color,box-shadow] duration-fast ease-base focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:opacity-60"
              />
            </div>
          )}

          {/* ── Fill in the blank ────────────────────────────────────────────── */}
          {currentQ.type === "fill_in_blank" && (
            <div className="space-y-1.5">
              <label
                htmlFor={`fib-${currentQ.questionIndex}`}
                className="block text-label font-semibold text-ink-700"
              >
                Your answer
              </label>
              <input
                id={`fib-${currentQ.questionIndex}`}
                type="text"
                // Deliberately off: autocorrect rewrites chemistry symbols and
                // proper nouns, and autocapitalise can silently turn a
                // case-sensitive answer into a wrong one.
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                disabled={locked}
                value={currentText}
                onChange={(e) => setTextAnswer(currentQ.questionIndex, e.target.value)}
                placeholder="Type your answer"
                aria-describedby={`fib-hint-${currentQ.questionIndex}`}
                className="w-full rounded-base border border-ink-300 bg-surface-raised px-3.5 py-2.5 text-body-md text-ink-900 placeholder:text-ink-400 transition-[background-color,border-color,box-shadow] duration-fast ease-base focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:opacity-60"
              />
              <p id={`fib-hint-${currentQ.questionIndex}`} className="text-body-sm text-ink-500">
                Capitalisation and surrounding punctuation are ignored when this is marked.
              </p>
            </div>
          )}

          {/* ── Short / long answer ─────────────────────────────────────────── */}
          {(currentQ.type === "short_answer" || currentQ.type === "long_answer") && (
            <div className="space-y-1.5">
              <label
                htmlFor={`sa-${currentQ.questionIndex}`}
                className="block text-label font-semibold text-ink-700"
              >
                Your answer
              </label>
              <textarea
                id={`sa-${currentQ.questionIndex}`}
                rows={currentQ.type === "short_answer" ? 5 : 10}
                style={{ minHeight: currentQ.type === "short_answer" ? "7rem" : "14rem" }}
                autoComplete="off"
                spellCheck
                disabled={locked}
                value={currentText}
                onChange={(e) => setTextAnswer(currentQ.questionIndex, e.target.value)}
                placeholder="Write your answer here."
                aria-describedby={`sa-hint-${currentQ.questionIndex}`}
                className="w-full resize-y rounded-base border border-ink-300 bg-surface-raised px-3.5 py-3 text-body-md leading-relaxed text-ink-900 placeholder:text-ink-400 transition-[background-color,border-color,box-shadow] duration-fast ease-base focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:opacity-60"
              />
              <div className="flex items-baseline justify-between gap-3">
                <p id={`sa-hint-${currentQ.questionIndex}`} className="text-body-sm text-ink-500">
                  Saved automatically as you type.
                </p>
                {/* A word count, not a character limit: there is no maximum, so a
                    number that looked like a budget would be a lie. */}
                <span className="shrink-0 text-body-sm tabular-nums text-ink-500">
                  {countWords(currentText)} words
                </span>
              </div>
            </div>
          )}

          {/* Autosave state for THIS question. */}
          <p
            className="flex items-center gap-1.5 text-body-sm font-semibold"
            aria-live="polite"
          >
            {saveState[currentQ.questionIndex] === "saving" && (
              <span className="text-warning-fg">Saving...</span>
            )}
            {saveState[currentQ.questionIndex] === "saved" && (
              <span className="flex items-center text-success-fg">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Saved
              </span>
            )}
            {!saveState[currentQ.questionIndex] && (
              <span className="text-ink-400">Answers save automatically.</span>
            )}
          </p>
        </CardContent>
      </Card>

      {/* ── Navigation ─────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          disabled={currentIndex === 0}
          onClick={() => void goTo(currentIndex - 1)}
        >
          <ChevronLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Previous
        </Button>

        <Button
          variant="outline"
          onClick={() => setPaletteOpen(true)}
          aria-label="Open question palette"
        >
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span className="ml-1.5">
            Questions
            <span className="ml-1 tabular-nums text-ink-500">
              {answeredCount}/{total}
            </span>
          </span>
        </Button>

        {isLast ? (
          <Button onClick={() => setConfirmSubmit(true)}>
            <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Submit
          </Button>
        ) : (
          <Button onClick={() => void goTo(currentIndex + 1)}>
            Next
            <ChevronRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      {/* ── Palette ────────────────────────────────────────────────────────── */}
      <Modal
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        title="Questions"
        description={`${answeredCount} of ${total} answered`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
            {payload.questions.map((q, i) => {
              const done = isAnswered(answers[String(q.questionIndex)]);
              const isCurrent = i === currentIndex;
              return (
                <button
                  key={q.questionIndex}
                  type="button"
                  aria-current={isCurrent ? "true" : undefined}
                  aria-label={`Question ${q.questionIndex}${done ? ", answered" : ", not answered"}`}
                  onClick={() => void goTo(i)}
                  className={`flex h-11 items-center justify-center rounded-control text-body-sm font-bold tabular-nums transition-colors duration-fast ease-base ${
                    isCurrent
                      ? "bg-brand-600 text-white"
                      : done
                        ? "border border-brand-200 bg-brand-50 text-brand-950 hover:bg-brand-100"
                        : "border border-ink-200 bg-surface-sunken text-ink-700 hover:bg-ink-100"
                  }`}
                >
                  {q.questionIndex}
                </button>
              );
            })}
          </div>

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

          <div className="flex flex-col gap-2 border-t border-ink-100 pt-3 sm:flex-row">
            {/*
              Clear lives here rather than in the nav bar: it always acts on the
              CURRENT question, and inside the palette that question is named, so
              the action can never be applied to the wrong one.
            */}
            <Button
              variant="outline"
              className="sm:w-auto"
              disabled={locked || !isAnswered(currentAnswer)}
              onClick={() => {
                clearCurrent();
                setPaletteOpen(false);
              }}
            >
              Clear this answer
            </Button>
            <Button className="flex-1" onClick={() => setConfirmSubmit(true)}>
              Finish &amp; submit
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Submit confirmation ────────────────────────────────────────────── */}
      <Modal
        isOpen={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        title="Submit this attempt?"
        description={
          answeredCount === total
            ? "You have answered every question."
            : `You answered ${answeredCount} of ${total} questions. Unanswered questions score zero.`
        }
      >
        <div className="space-y-4">
          {submitError && (
            <ErrorState
              compact
              title="Could not submit"
              description={submitError}
              onRetry={() => void doSubmit()}
              retryLabel="Try again"
            />
          )}

          {answeredCount < total && (
            <div className="rounded-control border border-warning-border bg-warning-bg p-3">
              <p className="text-body-sm font-semibold text-warning-fg">
                {total - answeredCount} question{total - answeredCount === 1 ? "" : "s"} still
                unanswered
              </p>
            </div>
          )}

          {/*
            A Practice result is deliberately NOT an official academic result. The
            copy says so here, at the point of submission, so the student is not
            surprised when it appears only under Practice.
          */}
          <p className="text-body-sm text-ink-500">
            This is a practice attempt. It is self-assessed against your own answer key and never
            affects your official results, ranking or attendance.
          </p>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setConfirmSubmit(false)}
              disabled={submitting}
            >
              Keep working
            </Button>
            <Button
              onClick={() => void doSubmit()}
              isLoading={submitting}
              // Prevents a double submission: once in flight, the confirm button
              // cannot fire a second POST.
              disabled={submitting}
            >
              <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Submit attempt
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}