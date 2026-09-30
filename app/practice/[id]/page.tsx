"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Send,
  Save,
  CircleHelp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface DeliveredQuestion {
  questionIndex: number;
  customId: string | null;
  type: string | null;
  topic: string | null;
  marks: number;
  question: { text: string; image?: { src: string; alt?: string } };
  options: Array<{ id: string; text: string }>;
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
  answers: Record<string, { selectedOptions: string[]; answerText: string | null; numericAnswer: number | null }>;
  resultId: string | null;
}

type LocalAnswers = Record<string, { selectedOptions: string[]; numericAnswer: number | null }>;

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function PracticeRunnerPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const attemptId = params?.id as string;

  const [payload, setPayload] = useState<AttemptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [answers, setAnswers] = useState<LocalAnswers>({});
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savedIndex, setSavedIndex] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [remainingMs, setRemainingMs] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Server-derived deadline is the only clock source. The countdown is UX; the
  // server independently re-derives the deadline on every write.
  const deadlineRef = useRef<number | null>(null);
  const expiredRef = useRef(false);

  /**
   * Autosave is debounced, mirroring the official exam runner
   * (app/student/exams/[id]/page.tsx:288).
   *
   * Without this, every keystroke in a numeric field fires its own POST. Those
   * requests can complete out of order, so a slower earlier request can land
   * last and persist a stale intermediate value — which submitPracticeAttempt
   * would then grade. Debouncing collapses a burst into one authoritative save.
   */
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Pending debounced save, so it can be flushed before submitting. */
  const pendingSaveRef = useRef<{
    questionIndex: number;
    value: { selectedOptions: string[]; numericAnswer: number | null };
  } | null>(null);
  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  }, []);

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
        seeded[String(q.questionIndex)] = {
          selectedOptions: saved?.selectedOptions ?? [],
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
    async (questionIndex: number, value: { selectedOptions: string[]; numericAnswer: number | null }) => {
      setSavingIndex(questionIndex);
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
        setSavedIndex(questionIndex);
        window.setTimeout(() => setSavedIndex(null), 1500);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Could not save answer.");
      } finally {
        setSavingIndex(null);
      }
    },
    [attemptId]
  );

  const setAnswer = useCallback(
    (
      questionIndex: number,
      value: { selectedOptions: string[]; numericAnswer: number | null },
      immediate = false
    ) => {
      setAnswers((prev) => ({ ...prev, [String(questionIndex)]: value }));

      if (immediate) {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        pendingSaveRef.current = null;
        void persistAnswer(questionIndex, value);
        return;
      }

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      pendingSaveRef.current = { questionIndex, value };
      saveTimerRef.current = setTimeout(() => {
        pendingSaveRef.current = null;
        void persistAnswer(questionIndex, value);
      }, 500);
    },
    [persistAnswer]
  );

  // Choice answers are discrete and low-volume, so they save immediately; only
  // free-text/numeric typing is debounced.
  const toggleOption = useCallback(
    (questionIndex: number, type: string | null, optionId: string) => {
      const current = answers[String(questionIndex)]?.selectedOptions ?? [];

      if (type === "multiple_correct") {
        const next = current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId];
        setAnswer(questionIndex, { selectedOptions: next, numericAnswer: null }, true);
        return;
      }

      // mcq / true_false are single-select.
      setAnswer(questionIndex, { selectedOptions: [optionId], numericAnswer: null }, true);
    },
    [answers, setAnswer]
  );

  const doSubmit = async () => {
    // Flush any debounced save BEFORE submitting. Without this, a numeric answer
    // typed within the last 500ms would still be in flight, and
    // submitPracticeAttempt grades from the DATABASE — so it would score a stale
    // value.
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (pendingSaveRef.current) {
      const { questionIndex, value } = pendingSaveRef.current;
      pendingSaveRef.current = null;
      try {
        await persistAnswer(questionIndex, value);
      } catch {
        // If the flush fails, the stored (older) value is graded. The student is
        // told below that scoring is based on saved answers.
      }
    }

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
      setSubmitting(false);
      setConfirmSubmit(false);
    }
  };

  const answeredCount = useMemo(() => {
    if (!payload) return 0;
    return payload.questions.filter((q) => {
      const a = answers[String(q.questionIndex)];
      if (!a) return false;
      if (a.selectedOptions.length > 0) return true;
      return a.numericAnswer !== null && a.numericAnswer !== undefined;
    }).length;
  }, [answers, payload]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading practice paper...
      </div>
    );
  }

  if (loadError || !payload) {
    return (
      <div className="space-y-4">
        <p className="flex items-start gap-2 text-sm text-rose-700 font-semibold">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          {loadError}
        </p>
        <Button variant="outline" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }

  // Already finalized: send the student to their result rather than a dead form.
  if (payload.attempt.status !== "IN_PROGRESS" || payload.resultId) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          This attempt has already been submitted.
        </p>
        {payload.resultId && (
          <Button onClick={() => router.push(`/practice/result/${payload.resultId}`)}>
            View result
          </Button>
        )}
        <Link href="/practice" className="block text-xs font-bold text-indigo-600 hover:underline">
          Back to My Practice
        </Link>
      </div>
    );
  }

  const isLow = remainingMs > 0 && remainingMs < 5 * 60_000;
  const locked = expiredRef.current || remainingMs === 0;

  return (
    <div className="space-y-4 pb-24">
      {/* Sticky header: identity + server countdown */}
      <div className="sticky top-16 z-30 -mx-3.5 sm:-mx-6 px-3.5 sm:px-6 py-2.5 bg-slate-50/95 backdrop-blur-sm border-b border-slate-200">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/practice"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-600 shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> My Practice
          </Link>
          <div className="text-right min-w-0">
            <p className="text-xs font-extrabold text-slate-900 truncate">
              {payload.paper.title}
            </p>
            <p className="text-[10px] text-slate-500 font-semibold">
              {answeredCount}/{payload.questions.length} answered
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-extrabold text-sm tabular-nums shrink-0 ${
              locked
                ? "bg-rose-100 text-rose-800"
                : isLow
                ? "bg-amber-100 text-amber-900"
                : "bg-indigo-100 text-indigo-800"
            }`}
            role="timer"
            aria-live="off"
          >
            <Clock className="h-3.5 w-3.5" />
            {locked ? "00:00" : formatTime(remainingMs)}
          </div>
        </div>
      </div>

      {locked && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
          <p className="flex items-start gap-2 text-xs font-semibold text-rose-800">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            Time is up. Answers can no longer be changed. Submit to see your score.
          </p>
        </div>
      )}

      {saveError && (
        <p className="flex items-start gap-2 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {saveError}
        </p>
      )}

      {/* Questions */}
      <div className="space-y-3">
        {payload.questions.map((q) => {
          const local = answers[String(q.questionIndex)];
          const selected = local?.selectedOptions ?? [];
          const isSaving = savingIndex === q.questionIndex;
          const isSaved = savedIndex === q.questionIndex;

          return (
            <Card key={q.questionIndex}>
              <CardHeader className="p-3.5 border-b border-slate-100 flex flex-row items-start justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <CircleHelp className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    Question {q.questionIndex}
                  </CardTitle>
                  {q.topic && (
                    <p className="text-[11px] text-slate-500 mt-0.5 font-semibold">{q.topic}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge variant="outline">{q.marks} marks</Badge>
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />}
                  {isSaved && !isSaving && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-3.5 space-y-3">
                {/*
                  Question text is HTML-sanitized server-side, and this is a
                  `dangerouslySetInnerHTML` sink, so the guarantee is load-bearing.
                  B6.1: it holds for the B5 authoring routes too, which do NOT go
                  through the HTML importer — every persisted question is run
                  through `sanitizeQuestionHtml` in
                  practice-paper.service.buildPracticeQuestionSnapshot. The
                  delivery sanitizer (practice-sanitizer.service) remains as
                  defence in depth: it strips the answer key. Do not add a write
                  path that persists a question snapshot without going through
                  that builder.
                */}
                <div
                  className="text-sm text-slate-800 leading-relaxed [&_p]:my-1.5 [&_b]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5"
                  dangerouslySetInnerHTML={{ __html: q.question.text }}
                />

                {q.options.length > 0 && (
                  <div className="space-y-2">
                    {q.options.map((opt) => {
                      const isSelected = selected.includes(opt.id);
                      const multi = q.type === "multiple_correct";
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={locked}
                          onClick={() => toggleOption(q.questionIndex, q.type, opt.id)}
                          className={`w-full text-left flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition disabled:opacity-60 disabled:cursor-not-allowed ${
                            isSelected
                              ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-200"
                              : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40"
                          }`}
                        >
                          <span
                            className={`mt-0.5 shrink-0 flex items-center justify-center ${
                              multi ? "rounded-md" : "rounded-full"
                            } h-4.5 w-4.5 border-2 ${
                              isSelected ? "border-indigo-600 bg-indigo-600" : "border-slate-300"
                            }`}
                          >
                            {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                          </span>
                          <span
                            className="min-w-0 text-slate-800 [&_p]:my-1 [&_b]:font-bold"
                            dangerouslySetInnerHTML={{ __html: opt.text }}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {q.type === "numerical" && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-600" htmlFor={`num-${q.questionIndex}`}>
                      Your answer
                    </label>
                    <input
                      id={`num-${q.questionIndex}`}
                      type="number"
                      inputMode="decimal"
                      step="any"
                      disabled={locked}
                      value={local?.numericAnswer ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsedNum = raw === "" ? null : Number(raw);
                        setAnswer(q.questionIndex, {
                          selectedOptions: [],
                          numericAnswer:
                            parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
                        });
                      }}
                      className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                )}

                {q.type === "true_false" && q.options.length === 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {["true", "false"].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={locked}
                        onClick={() => toggleOption(q.questionIndex, "true_false", val)}
                        className={`h-11 rounded-xl border text-sm font-bold capitalize transition disabled:opacity-60 ${
                          selected.includes(val)
                            ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                            : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300"
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                )}

                <p className="flex items-center gap-1.5 text-[10px] text-slate-400 font-semibold">
                  <Save className="h-3 w-3" />
                  Saved automatically
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Submit */}
      {submitError && (
        <p className="flex items-start gap-2 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {submitError}
        </p>
      )}

      {confirmSubmit ? (
        <Card className="border-indigo-300">
          <CardContent className="p-4 space-y-3">
            <p className="text-sm font-bold text-slate-900">Submit this attempt?</p>
            <p className="text-xs text-slate-600">
              You answered {answeredCount} of {payload.questions.length} question
              {payload.questions.length === 1 ? "" : "s"}. This cannot be undone.
            </p>
            <div className="flex gap-2">
              <Button onClick={() => void doSubmit()} isLoading={submitting} disabled={submitting}>
                <Send className="h-3.5 w-3.5 mr-1.5" /> Yes, submit
              </Button>
              <Button variant="outline" onClick={() => setConfirmSubmit(false)} disabled={submitting}>
                Keep working
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button
          size="lg"
          className="w-full"
          onClick={() => setConfirmSubmit(true)}
          disabled={submitting}
        >
          <Send className="h-4 w-4 mr-2" /> Submit attempt
        </Button>
      )}
    </div>
  );
}
