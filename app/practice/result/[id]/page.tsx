"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MinusCircle,
  ShieldCheck,
  ClipboardList,
  Sparkles,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";

interface ResultPayload {
  result: {
    id: string;
    attemptId: string;
    rawMarks: number;
    maximumMarks: number;
    percentage: number;
    grade: string;
    performanceLabel: string;
    passed: boolean;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    aiTutorFeedback?: {
      summary?: string;
      strengths?: string[];
      focusAreas?: string[];
      studyTips?: string[];
    } | null;
    isOfficial: boolean;
    createdAt: string;
  };
  paper: {
    id: string;
    title: string;
    practiceCode: string;
    chapter: string | null;
    topic: string | null;
    totalQuestions: number;
    totalMarks: number;
    durationMinutes: number;
    subjectName?: string | null;
    className?: string | null;
  };
  attempt: {
    attemptNumber: number;
    startedAt: string;
    submittedAt: string | null;
    durationSeconds: number;
  };
  questions: Array<{
    questionIndex: number;
    type: string | null;
    questionText: string;
    options: Array<{ id: string; text: string }>;
    marks: number;
    marksAwarded: number;
    isCorrect: boolean | null;
    studentAnswer: {
      selectedOptions: string[];
      answerText: string | null;
      numericAnswer: number | null;
    };
  }>;
}

export default function PracticeResultPage() {
  const params = useParams<{ id: string }>();
  const resultId = params?.id as string;

  const [data, setData] = useState<ResultPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Bumped by the ErrorState retry; re-runs the effect. */
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!resultId) return;
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/practice/results/${resultId}`);
        const body = await res.json();
        if (cancelled) return;

        if (!res.ok || !body.success) {
          throw new Error(body.error || "Could not load this result.");
        }
        setData(body as ResultPayload);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Something went wrong.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // `reloadNonce` is in the deps so a retry re-runs the fetch.
  }, [resultId, reloadNonce]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoadingState label="Loading your practice result..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Could not load this result"
        description={error || "The practice result could not be opened."}
        onRetry={() => setReloadNonce((n) => n + 1)}
        retryLabel="Retry"
      />
    );
  }

  const { result, paper, attempt, questions } = data;
  const minutes = Math.floor(attempt.durationSeconds / 60);
  const seconds = attempt.durationSeconds % 60;

  return (
    <div className="space-y-4 pb-6">
      <Link
        href="/practice"
        className="inline-flex items-center gap-1.5 text-body-sm font-bold text-ink-500 hover:text-brand-600"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> My Practice
      </Link>

      <header>
        <h1 className="text-title sm:text-title-lg font-extrabold text-ink-900">Practice Result</h1>
        <p className="text-body-sm sm:text-body text-ink-500 mt-1 truncate">{paper.title}</p>
      </header>

      {/* Score summary */}
      <Card>
        <CardContent className="p-5 flex flex-col items-center text-center space-y-3">
          <div>
            <p className="text-body-sm font-bold text-ink-500 uppercase tracking-wide">
              Your score
            </p>
            <p className="text-display-lg sm:text-display-xl font-extrabold text-ink-900 tabular-nums mt-1">
              {result.rawMarks}
              <span className="text-title text-ink-400 font-bold"> / {result.maximumMarks}</span>
            </p>
            <p className="text-title-lg font-extrabold text-brand-600 tabular-nums mt-1">
              {result.percentage.toFixed(1)}%
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant={result.passed ? "success" : "danger"}>{result.grade}</Badge>
            <Badge variant="outline">{result.performanceLabel}</Badge>
          </div>

          <p className="text-body-sm text-ink-500 font-semibold">
            {paper.practiceCode} • Attempt {attempt.attemptNumber} • {minutes}m {seconds}s
          </p>

          {/* Explicit reassurance that this is not an official grade. */}
          <p className="inline-flex items-center gap-1.5 text-body-sm text-ink-500 font-semibold bg-surface-sunken px-2.5 py-1 rounded-base">
            <ShieldCheck className="h-3.5 w-3.5 text-success-fg" />
            Practice only — this does not affect official results or rankings
          </p>
        </CardContent>
      </Card>

      {/* Breakdown */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100">
          <CardTitle className="text-body font-bold text-ink-900">Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="p-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-control bg-success-bg border border-success-border p-3 text-center">
            <CheckCircle2 className="h-4 w-4 text-success-fg mx-auto" />
            <p className="text-title font-extrabold text-success-fg tabular-nums mt-1">
              {result.correctCount}
            </p>
            <p className="text-label font-bold text-success-fg uppercase tracking-wide">Correct</p>
          </div>
          <div className="rounded-control bg-danger-bg border border-danger-border p-3 text-center">
            <XCircle className="h-4 w-4 text-danger-fg mx-auto" />
            <p className="text-title font-extrabold text-danger-fg tabular-nums mt-1">
              {result.wrongCount}
            </p>
            <p className="text-label font-bold text-danger-fg uppercase tracking-wide">Wrong</p>
          </div>
          <div className="rounded-control bg-surface-sunken border border-ink-200 p-3 text-center">
            <MinusCircle className="h-4 w-4 text-ink-500 mx-auto" />
            <p className="text-title font-extrabold text-ink-700 tabular-nums mt-1">
              {result.unansweredCount}
            </p>
            <p className="text-label font-bold text-ink-500 uppercase tracking-wide">Skipped</p>
          </div>
        </CardContent>
      </Card>

      {/* AI Tutor Diagnostic & Study Tips */}
      {result.aiTutorFeedback && (
        <Card className="border-brand-200 bg-brand-50/40">
          <CardHeader className="p-4 border-b border-brand-100 flex flex-row items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand-600" />
            <CardTitle className="text-body font-bold text-ink-900">
              AI Tutor Diagnostic & Study Tips
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-body-sm">
            {result.aiTutorFeedback.summary && (
              <p className="text-ink-800 font-medium leading-relaxed">
                {result.aiTutorFeedback.summary}
              </p>
            )}
            {result.aiTutorFeedback.strengths && result.aiTutorFeedback.strengths.length > 0 && (
              <div className="space-y-1">
                <p className="text-label font-bold uppercase tracking-wide text-success-fg">
                  Strengths
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {result.aiTutorFeedback.strengths.map((s) => (
                    <Badge key={s} variant="success">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {result.aiTutorFeedback.focusAreas && result.aiTutorFeedback.focusAreas.length > 0 && (
              <div className="space-y-1">
                <p className="text-label font-bold uppercase tracking-wide text-warning-fg">
                  Topics to Review
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {result.aiTutorFeedback.focusAreas.map((f) => (
                    <Badge key={f} variant="warning">
                      {f}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {result.aiTutorFeedback.studyTips && result.aiTutorFeedback.studyTips.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-ink-700">
                {result.aiTutorFeedback.studyTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* Question-level performance.
          Shows the student's OWN answer, the verdict and marks awarded.
          The authoritative answer key and rubric are intentionally not sent to
          the client at all, so they cannot be displayed here. */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center gap-2">
          <ClipboardList className="h-4 w-4 text-brand-600" />
          <CardTitle className="text-body font-bold text-ink-900">Question Review</CardTitle>
        </CardHeader>
        <CardContent className="p-4 space-y-2.5">
          {questions.length === 0 ? (
            <p className="text-body-sm text-ink-500 text-center py-4">No questions recorded.</p>
          ) : (
            questions.map((q) => {
              const state =
                q.isCorrect === null
                  ? { label: "Skipped", variant: "outline" as const, Icon: MinusCircle }
                  : q.isCorrect
                  ? { label: "Correct", variant: "success" as const, Icon: CheckCircle2 }
                  : { label: "Wrong", variant: "danger" as const, Icon: XCircle };

              const answerText =
                q.studentAnswer.selectedOptions.length > 0
                  ? q.studentAnswer.selectedOptions.join(", ")
                  : q.studentAnswer.numericAnswer !== null &&
                    q.studentAnswer.numericAnswer !== undefined
                  ? String(q.studentAnswer.numericAnswer)
                  : "No answer";

              return (
                <div
                  key={q.questionIndex}
                  className="rounded-control border border-ink-200 bg-surface-raised p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-body-sm font-extrabold text-ink-900">
                      Question {q.questionIndex}
                    </p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant={state.variant}>
                        <state.Icon className="h-3 w-3 mr-1" />
                        {state.label}
                      </Badge>
                      <Badge variant="info">
                        {q.marksAwarded} / {q.marks}
                      </Badge>
                    </div>
                  </div>

                  <div
                    className="text-body-sm text-ink-700 leading-relaxed [&_p]:my-1 [&_b]:font-bold [&_ul]:list-disc [&_ul]:pl-4"
                    dangerouslySetInnerHTML={{ __html: q.questionText }}
                  />

                  <p className="text-body-sm text-ink-500 font-semibold">
                    Your answer: <span className="text-ink-900">{answerText}</span>
                  </p>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Link href="/practice">
        <Button variant="outline" className="w-full">
          Back to My Practice
        </Button>
      </Link>
    </div>
  );
}
