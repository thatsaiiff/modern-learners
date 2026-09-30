"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  MinusCircle,
  ShieldCheck,
  ClipboardList,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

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
  }, [resultId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading result...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <p className="flex items-start gap-2 text-sm text-rose-700 font-semibold">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          {error}
        </p>
        <Link href="/practice">
          <Button variant="outline">Back to My Practice</Button>
        </Link>
      </div>
    );
  }

  const { result, paper, attempt, questions } = data;
  const minutes = Math.floor(attempt.durationSeconds / 60);
  const seconds = attempt.durationSeconds % 60;

  return (
    <div className="space-y-4 pb-6">
      <Link
        href="/practice"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-600"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> My Practice
      </Link>

      <header>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Practice Result</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 truncate">{paper.title}</p>
      </header>

      {/* Score summary */}
      <Card>
        <CardContent className="p-5 flex flex-col items-center text-center space-y-3">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Your score
            </p>
            <p className="text-4xl sm:text-5xl font-extrabold text-slate-900 tabular-nums mt-1">
              {result.rawMarks}
              <span className="text-xl text-slate-400 font-bold"> / {result.maximumMarks}</span>
            </p>
            <p className="text-2xl font-extrabold text-indigo-600 tabular-nums mt-1">
              {result.percentage.toFixed(1)}%
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant={result.passed ? "success" : "danger"}>{result.grade}</Badge>
            <Badge variant="outline">{result.performanceLabel}</Badge>
          </div>

          <p className="text-xs text-slate-500 font-semibold">
            {paper.practiceCode} • Attempt {attempt.attemptNumber} • {minutes}m {seconds}s
          </p>

          {/* Explicit reassurance that this is not an official grade. */}
          <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold bg-slate-100 px-2.5 py-1 rounded-lg">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Practice only — this does not affect official results or rankings
          </p>
        </CardContent>
      </Card>

      {/* Breakdown */}
      <Card>
        <CardHeader className="p-4 border-b border-slate-100">
          <CardTitle className="text-sm font-bold text-slate-800">Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="p-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 mx-auto" />
            <p className="text-xl font-extrabold text-emerald-800 tabular-nums mt-1">
              {result.correctCount}
            </p>
            <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wide">Correct</p>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-center">
            <XCircle className="h-4 w-4 text-rose-600 mx-auto" />
            <p className="text-xl font-extrabold text-rose-800 tabular-nums mt-1">
              {result.wrongCount}
            </p>
            <p className="text-[10px] font-bold text-rose-700 uppercase tracking-wide">Wrong</p>
          </div>
          <div className="rounded-xl bg-slate-100 border border-slate-200 p-3 text-center">
            <MinusCircle className="h-4 w-4 text-slate-500 mx-auto" />
            <p className="text-xl font-extrabold text-slate-700 tabular-nums mt-1">
              {result.unansweredCount}
            </p>
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">Skipped</p>
          </div>
        </CardContent>
      </Card>

      {/* Question-level performance.
          Shows the student's OWN answer, the verdict and marks awarded.
          The authoritative answer key and rubric are intentionally not sent to
          the client at all, so they cannot be displayed here. */}
      <Card>
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center gap-2">
          <ClipboardList className="h-4 w-4 text-indigo-600" />
          <CardTitle className="text-sm font-bold text-slate-800">Question Review</CardTitle>
        </CardHeader>
        <CardContent className="p-4 space-y-2.5">
          {questions.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">No questions recorded.</p>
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
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-slate-800">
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
                    className="text-xs text-slate-700 leading-relaxed [&_p]:my-1 [&_b]:font-bold [&_ul]:list-disc [&_ul]:pl-4"
                    dangerouslySetInnerHTML={{ __html: q.questionText }}
                  />

                  <p className="text-[11px] text-slate-500 font-semibold">
                    Your answer: <span className="text-slate-800">{answerText}</span>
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
