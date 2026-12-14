"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ResultDetailsData } from "@/lib/services/grading.service";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  RotateCcw,
  HelpCircle,
  AlertTriangle,
  Sparkles,
  Scale,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import {
  buildQuestionFilterOptions,
  filterResultQuestions,
  getEmptyFilterTitle,
  hasSelectedAnswer,
  type QuestionFilterMode,
} from "@/lib/result-question-filter";

export default function StudentResultDetailPage() {
  const params = useParams();
  const resultId = params.id as string;

  const [data, setData] = useState<ResultDetailsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Automatic evaluation step progress
  const [autoEvalStatus, setAutoEvalStatus] = useState<string | null>(null);
  const autoEvalActiveRef = useRef(false);

  // Retake Modal
  const [isRetakeModalOpen, setIsRetakeModalOpen] = useState(false);
  const [retakeReason, setRetakeReason] = useState("");
  const [isSubmittingRetake, setIsSubmittingRetake] = useState(false);
  const [retakeSuccessMsg, setRetakeSuccessMsg] = useState<string | null>(null);
  const [retakeErrorMsg, setRetakeErrorMsg] = useState<string | null>(null);

  // Appeal Modal
  const [appealTarget, setAppealTarget] = useState<{
    submissionId: string | null;
    examQuestionId: string | null;
    questionNumber: number | null;
    currentMarks: number;
    maxMarks: number;
  } | null>(null);
  const [appealReason, setAppealReason] = useState("");
  const [isSubmittingAppeal, setIsSubmittingAppeal] = useState(false);
  const [appealErrorMsg, setAppealErrorMsg] = useState<string | null>(null);
  const [appealSuccessMsg, setAppealSuccessMsg] = useState<string | null>(null);
  const [questionFilter, setQuestionFilter] = useState<QuestionFilterMode>("all");

  const loadResult = useCallback(
    async (opts?: { silent?: boolean }) => {
      try {
        if (!opts?.silent) setIsLoading(true);
        const res = await fetch(`/api/results/${resultId}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          setErrorMsg(json.error || "Unable to load result.");
          if (!opts?.silent) setIsLoading(false);
          return null;
        }
        setData(json.data);
        return json.data as ResultDetailsData;
      } catch {
        setErrorMsg("Network error loading result.");
        return null;
      } finally {
        if (!opts?.silent) setIsLoading(false);
      }
    },
    [resultId]
  );

  useEffect(() => {
    loadResult();
  }, [loadResult]);

  // Automatically process pending subjective evaluation one question at a time
  // when a student opens a pending result, updating UI after each question.
  useEffect(() => {
    if (!data) return;
    if (data.result.isOfficial || data.result.status === "VOIDED") {
      setAutoEvalStatus(null);
      return;
    }
    if (autoEvalActiveRef.current) return;

    let cancelled = false;
    autoEvalActiveRef.current = true;

    const runOneByOne = async () => {
      try {
        for (let step = 0; step < 25; step++) {
          if (cancelled) break;
          setAutoEvalStatus("Evaluating written answers with AI...");
          const res = await fetch(`/api/student/results/${resultId}/process-next`, {
            method: "POST",
          });
          const contentType = res.headers.get("content-type") || "";
          if (!contentType.includes("application/json")) break;
          const json = await res.json();
          if (!res.ok || !json.success) break;

          const stepData = json.data as {
            completed: boolean;
            evaluatedCount?: number;
            totalSubmissions?: number;
          };
          await loadResult({ silent: true });

          if (stepData.completed) {
            setAutoEvalStatus(null);
            break;
          }
          if (
            typeof stepData.evaluatedCount === "number" &&
            typeof stepData.totalSubmissions === "number"
          ) {
            setAutoEvalStatus(
              `Evaluating written answers (${stepData.evaluatedCount} of ${stepData.totalSubmissions} completed)...`
            );
          }
        }
      } catch {
        // Silent stop — student can refresh in a few minutes
      } finally {
        if (!cancelled) {
          setAutoEvalStatus(null);
        }
        autoEvalActiveRef.current = false;
      }
    };

    runOneByOne();

    return () => {
      cancelled = true;
    };
  }, [data, resultId, loadResult]);

  const handleRequestRetake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setRetakeErrorMsg(null);
    setRetakeSuccessMsg(null);

    if (!retakeReason.trim()) {
      setRetakeErrorMsg("Please state a reason for requesting a retake.");
      return;
    }

    try {
      setIsSubmittingRetake(true);
      const res = await fetch("/api/student/retakes/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: data.exam.id,
          reason: retakeReason.trim(),
        }),
      });

      const resJson = await res.json();
      if (!res.ok || !resJson.success) {
        setRetakeErrorMsg(resJson.error || "Failed to submit request.");
        setIsSubmittingRetake(false);
        return;
      }

      setRetakeSuccessMsg(resJson.message);
      setRetakeReason("");
      setIsSubmittingRetake(false);
    } catch {
      setRetakeErrorMsg("Network error.");
      setIsSubmittingRetake(false);
    }
  };

  const openAppealModal = (target: {
    submissionId: string | null;
    examQuestionId: string | null;
    questionNumber: number | null;
    currentMarks: number;
    maxMarks: number;
  }) => {
    setAppealTarget(target);
    setAppealReason("");
    setAppealErrorMsg(null);
    setAppealSuccessMsg(null);
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !appealTarget) return;
    setAppealErrorMsg(null);
    setAppealSuccessMsg(null);

    if (appealReason.trim().length < 5) {
      setAppealErrorMsg("Please explain your appeal in at least 5 characters.");
      return;
    }

    try {
      setIsSubmittingAppeal(true);
      const res = await fetch("/api/student/appeals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resultId: data.result.id,
          submissionId: appealTarget.submissionId,
          examQuestionId: appealTarget.examQuestionId,
          questionNumber: appealTarget.questionNumber,
          reason: appealReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setAppealErrorMsg(json.error || "Could not submit appeal.");
        setIsSubmittingAppeal(false);
        return;
      }
      setAppealSuccessMsg(json.message || "Appeal submitted to faculty.");
      setAppealReason("");
      setIsSubmittingAppeal(false);
      await loadResult({ silent: true });
    } catch {
      setAppealErrorMsg("Network error while submitting appeal.");
      setIsSubmittingAppeal(false);
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}m ${s}s`;
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingState label="Loading your result..." />
      </div>
    );
  }

  // A failed result must offer a way forward, not just a dead end.
  if (errorMsg || !data) {
    return (
      <div className="mx-auto my-8 max-w-md">
        <Card>
          <CardContent className="p-0">
            <EmptyState
              title="Result not available"
              description={errorMsg || "This result could not be loaded."}
              action={
                <Link href="/student/results">
                  <Button variant="outline">Back to Results</Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const { result, exam, student, analysis, questions, appeals = [] } = data;
  const filterOptions = buildQuestionFilterOptions(questions);
  const filteredQuestions = filterResultQuestions(questions, questionFilter);
  const appealBySubmissionId = new Map(
    appeals.filter((a) => a.submissionId).map((a) => [a.submissionId as string, a])
  );
  const overallAppeal = appeals.find((a) => !a.submissionId) ?? null;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/student/results"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Results
        </Link>

        {result.isOfficial && result.status !== "VOIDED" && !overallAppeal && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              openAppealModal({
                submissionId: null,
                examQuestionId: null,
                questionNumber: null,
                currentMarks: result.rawMarks,
                maxMarks: result.maximumMarks,
              })
            }
          >
            <Scale className="h-3.5 w-3.5 mr-1.5 text-brand-600" />
            Raise Appeal to Faculty
          </Button>
        )}
      </div>

      {/*
        RESULT STATUS IS THE HIERARCHY.

        `isOfficial` is false whenever subjective review is incomplete
        (`isAttemptSubjectiveReviewComplete`), which means the marks below are a
        provisional auto-mark, not a grade. Presenting that identically to a final
        result — which this screen previously did — lets a student read a number
        that is about to change. So the pending state is stated first, in the
        status family, and the figures are labelled as provisional.
      */}
      {result.status === "VOIDED" ? (
        <Card>
          <CardContent className="p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-6 w-6 shrink-0 text-danger-fg"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-title-sm font-extrabold text-danger-fg">
                  Result voided — excluded from your record
                </h2>
                <p className="mt-1 text-body text-danger-fg">
                  This attempt has been voided by the academy and does not count towards your
                  official record.
                </p>
                {result.correctionReason && (
                  <p className="mt-2 text-body-sm text-danger-fg">
                    <strong>Reason:</strong> {result.correctionReason}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <Badge variant={result.isOfficial ? "success" : "warning"}>
                  {result.isOfficial ? "Official result" : "Result pending"}
                </Badge>

                <h1 className="mt-2 text-title-lg font-extrabold tracking-tight text-ink-900 sm:text-display">
                  {exam.title}
                </h1>
                <p className="mt-1 text-body-sm text-ink-500">
                  {exam.subjectName} &bull; {student.className} &bull; Attempt {result.attemptNumber}
                </p>
                <p className="mt-0.5 text-body-sm font-semibold text-ink-700">
                  {result.performanceLabel}
                  {result.grade && <> &bull; Grade {result.grade}</>}
                </p>
              </div>

              {/* Figures. Tabular so the digits do not shift as they settle. */}
              <dl className="flex shrink-0 divide-x divide-ink-200 rounded-panel border border-ink-200">
                <div className="px-4 py-3 text-center">
                  <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                    Score
                  </dt>
                  <dd className="text-title font-extrabold tabular-nums text-ink-900">
                    {result.rawMarks}
                    <span className="text-ink-400">/{result.maximumMarks}</span>
                  </dd>
                </div>
                <div className="px-4 py-3 text-center">
                  <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                    Percentage
                  </dt>
                  <dd className="text-title font-extrabold tabular-nums text-ink-900">
                    {result.percentage}
                    <span className="text-ink-400">%</span>
                  </dd>
                </div>
                <div className="px-4 py-3 text-center">
                  <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                    {result.isOfficial ? "Result" : "Correct"}
                  </dt>
                  <dd className="text-title font-extrabold tabular-nums text-ink-900">
                    {result.isOfficial ? "Final" : result.correctCount}
                  </dd>
                </div>
              </dl>
            </div>

            {/* The pending explanation, in the warning family, only when pending. */}
            {!result.isOfficial && (
              <>
                <div
                  className="mt-4 flex items-start gap-2.5 rounded-control border border-warning-border bg-warning-bg p-3.5"
                  role="status"
                >
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning-fg" aria-hidden="true" />
                  <div>
                    <p className="text-body-sm font-bold text-warning-fg">
                      Some subjective answers are still being evaluated.
                    </p>
                    <p className="mt-0.5 text-body-sm text-warning-fg">
                      Check back in a few minutes — after evaluation we will share your score. These
                      marks are provisional; written answers are being reviewed automatically and
                      your grade becomes official at that point, and only then does it count towards your record.
                    </p>
                    {autoEvalStatus && (
                      <p className="mt-1 text-body-sm font-semibold text-warning-fg">
                        {autoEvalStatus}
                      </p>
                    )}
                  </div>
                </div>
                {(result.aiCheckedCount ?? 0) > 0 && result.aiDraftRawMarks != null && (
                  <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-control border border-brand-200 bg-brand-50/70 p-3.5">
                    <div className="flex items-center gap-2 text-body-sm font-bold text-brand-700">
                      <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        OmniRoute AI Preliminary Check ({result.aiCheckedCount} written answer
                        {result.aiCheckedCount === 1 ? "" : "s"} scored)
                      </span>
                    </div>
                    <div className="text-body-sm font-extrabold tabular-nums text-ink-900">
                      Draft Total: {result.aiDraftRawMarks} / {result.maximumMarks} (
                      {result.aiDraftPercentage}%)
                    </div>
                  </div>
                )}
              </>
            )}

            {overallAppeal && (
              <div className="mt-3 rounded-control border border-brand-200 bg-brand-50 p-3.5 text-body-sm space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink-900 inline-flex items-center gap-1.5">
                    <Scale className="h-4 w-4 text-brand-600" />
                    Overall Result Appeal
                  </span>
                  <Badge
                    variant={
                      overallAppeal.status === "APPROVED"
                        ? "success"
                        : overallAppeal.status === "REJECTED"
                        ? "danger"
                        : "warning"
                    }
                  >
                    {overallAppeal.status === "PENDING"
                      ? "Pending Faculty Review"
                      : overallAppeal.status}
                  </Badge>
                </div>
                <p className="text-ink-700">{overallAppeal.reason}</p>
                {overallAppeal.reviewComment && (
                  <p className="font-semibold text-ink-900">
                    Faculty Remark: {overallAppeal.reviewComment}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Performance Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Status
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div
              className={`text-title font-extrabold ${
                result.status === "VOIDED"
                  ? "text-ink-500"
                  : result.passed
                  ? "text-success-fg"
                  : "text-danger-fg"
              }`}
            >
              {result.status === "VOIDED" ? "VOIDED" : result.passed ? "PASSED" : "FAILED"}
            </div>
            <p className="text-body-sm text-ink-500">Pass mark: {exam.passingPercentage}%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Correct
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-black text-success-fg flex items-center">
              <CheckCircle2 className="h-5 w-5 mr-1" />
              {result.correctCount}
            </div>
            <p className="text-body-sm text-ink-500">Questions correct</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Incorrect / Skipped
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-black text-danger-fg flex items-center">
              <XCircle className="h-5 w-5 mr-1" />
              {result.wrongCount + result.unansweredCount}
            </div>
            <p className="text-body-sm text-ink-500">
              {result.wrongCount} wrong, {result.unansweredCount} skipped
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Time Taken
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-black text-ink-900 flex items-center">
              <Clock className="h-5 w-5 mr-1 text-brand-600" />
              {formatDuration(result.durationSeconds)}
            </div>
            <p className="text-body-sm text-ink-500">Exam duration</p>
          </CardContent>
        </Card>
      </div>

      {/* Improvement & Weak Area Analysis */}
      {analysis.weakTopics && analysis.weakTopics.length > 0 && (
        <Card className="border-warning-border bg-warning-bg/40">
          <CardHeader className="flex flex-row items-center justify-between border-b border-warning-border p-4 pb-2">
            <CardTitle className="text-body font-bold text-warning-fg flex items-center">
              <AlertTriangle className="h-4 w-4 mr-1.5 text-warning-fg" />
              Areas for Academic Improvement
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsRetakeModalOpen(true)}
              className="text-body-sm bg-surface-raised text-brand-600 border-brand-200"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Request Retake
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            <p className="text-body-sm text-warning-fg font-medium">
              Based on your answers, focus revision on these specific topics:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {analysis.weakTopics.map((wt) => (
                <div
                  key={wt.topic}
                  className="p-3 rounded-control bg-surface-raised border border-warning-border text-body-sm flex justify-between items-center"
                >
                  <span className="font-bold text-ink-900">{wt.topic}</span>
                  <span className="font-bold text-danger-fg tabular-nums">
                    {wt.accuracy}% ({wt.correct}/{wt.total} correct)
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Question-by-Question Review */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center text-title-sm font-bold tabular-nums">
            <HelpCircle className="h-4 w-4 mr-2 text-brand-600" />
            Question-by-Question Review (
            {questionFilter === "all"
              ? questions.length
              : `showing ${filteredQuestions.length} of ${questions.length}`}
            )
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter questions">
            {filterOptions.map((opt) => {
              const active = questionFilter === opt.key;
              return (
                <Button
                  key={opt.key}
                  type="button"
                  size="sm"
                  variant={active ? "primary" : "outline"}
                  aria-pressed={active}
                  onClick={() => setQuestionFilter(opt.key)}
                  className="tabular-nums"
                >
                  {opt.label} ({opt.count})
                </Button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-5">
          {filteredQuestions.length === 0 ? (
            <EmptyState
              compact
              title={getEmptyFilterTitle(questionFilter)}
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setQuestionFilter("all")}
                >
                  Show all questions
                </Button>
              }
            />
          ) : (
            filteredQuestions.map((q) => {
            const isSubj =
              q.isSubjective || q.type === "short_answer" || q.type === "long_answer";
            const isPendingSubj =
              isSubj &&
              (q.subjectiveStatus === "AI_EVALUATED" || q.subjectiveStatus === "PENDING_EVALUATION");
            const answered = hasSelectedAnswer(q.selectedAnswer);
            const existingAppeal = q.submissionId
              ? appealBySubmissionId.get(q.submissionId)
              : undefined;

            return (
              <div
                key={q.index}
                className={`p-4 sm:p-5 rounded-panel border-2 text-body-sm space-y-3 transition ${
                  isPendingSubj
                    ? "bg-brand-50/30 border-brand-200"
                    : q.isCorrect
                    ? "bg-success-bg/20 border-success-border"
                    : answered
                    ? "bg-danger-bg/20 border-danger-border"
                    : "bg-surface-sunken/60 border-ink-200"
                }`}
              >
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-body text-ink-900">Q{q.index}.</span>
                    <span className="text-body-sm font-semibold tabular-nums text-ink-500">
                      {q.customId}
                    </span>
                    <Badge variant="default">{q.type?.toUpperCase()}</Badge>
                    {q.topic && <Badge variant="outline">{q.topic}</Badge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {q.subjectiveStatus === "AI_EVALUATED" && q.aiProposedMarks != null ? (
                      <>
                        <span className="font-bold text-body-sm text-brand-700 tabular-nums">
                          AI Draft: {q.aiProposedMarks} / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                        </span>
                        <Badge variant="info">OmniRoute Checked</Badge>
                      </>
                    ) : q.subjectiveStatus === "PENDING_EVALUATION" ? (
                      <>
                        <span className="font-bold text-body-sm text-warning-fg tabular-nums">
                          Pending / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                        </span>
                        <Badge variant="warning">Awaiting Evaluation</Badge>
                      </>
                    ) : q.subjectiveStatus === "TEACHER_REVIEWED" ? (
                      <>
                        <span className="font-bold text-body-sm tabular-nums">
                          {q.marksAwarded} / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                        </span>
                        <Badge variant={q.marksAwarded > 0 ? "success" : "danger"}>
                          {q.marksAwarded > 0 ? "Evaluated" : "Reviewed"}
                        </Badge>
                      </>
                    ) : (
                      <>
                        <span className="font-bold text-body-sm tabular-nums">
                          {q.marksAwarded} / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                        </span>
                        {q.isCorrect ? (
                          <Badge variant="success">Correct</Badge>
                        ) : answered ? (
                          <Badge variant="danger">Incorrect</Badge>
                        ) : (
                          <Badge variant="default">Unanswered</Badge>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Question Text */}
                <div
                  className="text-body sm:text-title-sm text-ink-900 font-medium leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: q.questionText }}
                />

                {/* Options Breakdown for MCQ / Multiple Correct */}
                {q.options && q.options.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {q.options.map((opt) => {
                      const isSelected = Array.isArray(q.selectedAnswer)
                        ? q.selectedAnswer.includes(opt.id)
                        : q.selectedAnswer === opt.id;
                      const isCorrect = Array.isArray(q.correctAnswer)
                        ? q.correctAnswer.includes(opt.id)
                        : q.correctAnswer === opt.id;

                      return (
                        <div
                          key={opt.id}
                          className={`p-2.5 rounded-control border text-body-sm flex items-center justify-between ${
                            isCorrect
                              ? "border-success-border bg-success-bg text-success-fg font-semibold"
                              : isSelected
                              ? "border-danger-border bg-danger-bg text-danger-fg font-medium"
                              : "bg-surface-raised border-ink-200 text-ink-700"
                          }`}
                        >
                          <span>
                            <strong>{opt.id}.</strong> {opt.text}
                          </span>
                          <div>
                            {isCorrect && (
                              <span className="rounded-base bg-success-bg px-2 py-0.5 text-label font-bold text-success-fg">
                                Correct Answer
                              </span>
                            )}
                            {isSelected && !isCorrect && (
                              <span className="ml-1 rounded-base bg-danger-bg px-2 py-0.5 text-label font-bold text-danger-fg">
                                Your Answer
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* True/False or Numerical Answer Details */}
                {q.type === "true_false" && (
                  <div className="p-2.5 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1">
                    <p>
                      Your Answer: <strong>{q.selectedAnswer ? String(q.selectedAnswer).toUpperCase() : "None"}</strong>
                    </p>
                    <p className="text-success-fg font-bold">
                      Correct Answer: {q.correctAnswer ? "TRUE" : "FALSE"}
                    </p>
                  </div>
                )}

                {q.type === "numerical" && (
                  <div className="p-2.5 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1">
                    <p>
                      Your Answer: <strong>{q.selectedAnswer !== null && q.selectedAnswer !== undefined ? String(q.selectedAnswer) : "None"}</strong>
                    </p>
                    <p className="text-success-fg font-bold">
                      Correct Value: {typeof q.correctAnswer === "object" && q.correctAnswer !== null && "value" in q.correctAnswer ? String((q.correctAnswer as { value?: unknown }).value) : String(q.correctAnswer || "")}{" "}
                      {typeof q.correctAnswer === "object" && q.correctAnswer !== null && "unit" in q.correctAnswer ? String((q.correctAnswer as { unit?: unknown }).unit) : ""}
                    </p>
                  </div>
                )}

                {/* Short Answer / Long Answer Written Submission & OmniRoute Feedback */}
                {(q.type === "short_answer" || q.type === "long_answer" || q.isSubjective) && (
                  <div className="space-y-2">
                    <div className="p-3 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1">
                      <span className="text-label font-bold uppercase tracking-wider text-ink-500 block">
                        Your Written Answer
                      </span>
                      <p className="text-ink-900 whitespace-pre-wrap leading-relaxed">
                        {typeof q.selectedAnswer === "string" && q.selectedAnswer.trim().length > 0
                          ? q.selectedAnswer
                          : "No answer submitted."}
                      </p>
                    </div>

                    {q.aiFeedback && (
                      <div className="p-3 rounded-control bg-brand-50/70 border border-brand-200 text-body-sm space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-brand-700 inline-flex items-center gap-1">
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            OmniRoute AI Evaluation
                          </span>
                          {q.aiProposedMarks != null && (
                            <span className="font-bold text-ink-900 tabular-nums">
                              {q.aiProposedMarks} / {q.maxMarks}
                            </span>
                          )}
                        </div>
                        <p className="text-ink-800">{q.aiFeedback}</p>
                        {q.aiImprovementSuggestions && q.aiImprovementSuggestions.length > 0 && (
                          <ul className="list-disc pl-4 text-ink-700 space-y-0.5 pt-0.5">
                            {q.aiImprovementSuggestions.map((tip, idx) => (
                              <li key={idx}>{tip}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {q.teacherFeedback && (
                      <div className="p-3 rounded-control bg-success-bg/50 border border-success-border text-body-sm">
                        <strong className="text-success-fg">Evaluation Remark:</strong>{" "}
                        <span className="text-ink-900">{q.teacherFeedback}</span>
                      </div>
                    )}

                    {/* Appeal Action or Appeal Status */}
                    {result.status !== "VOIDED" &&
                      q.submissionId &&
                      (q.subjectiveStatus === "TEACHER_REVIEWED" ||
                        q.subjectiveStatus === "AI_EVALUATED") && (
                        <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                          {existingAppeal ? (
                            <div className="w-full rounded-control border border-brand-200 bg-brand-50 p-3 text-body-sm space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-ink-900 inline-flex items-center gap-1">
                                  <Scale className="h-3.5 w-3.5 text-brand-600" />
                                  Your Appeal to Faculty
                                </span>
                                <Badge
                                  variant={
                                    existingAppeal.status === "APPROVED"
                                      ? "success"
                                      : existingAppeal.status === "REJECTED"
                                      ? "danger"
                                      : "warning"
                                  }
                                >
                                  {existingAppeal.status === "PENDING"
                                    ? "Pending Faculty Review"
                                    : existingAppeal.status}
                                </Badge>
                              </div>
                              <p className="text-ink-700">{existingAppeal.reason}</p>
                              {existingAppeal.reviewComment && (
                                <p className="font-semibold text-ink-900">
                                  Faculty: {existingAppeal.reviewComment}
                                  {existingAppeal.adjustedMarks !== null &&
                                    ` (Updated to ${existingAppeal.adjustedMarks}/${q.maxMarks})`}
                                </p>
                              )}
                            </div>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openAppealModal({
                                  submissionId: q.submissionId ?? null,
                                  examQuestionId: q.examQuestionId ?? null,
                                  questionNumber: q.index,
                                  currentMarks: q.marksAwarded,
                                  maxMarks: q.maxMarks,
                                })
                              }
                            >
                              <Scale className="h-3.5 w-3.5 mr-1.5 text-brand-600" />
                              Raise Appeal against Evaluation
                            </Button>
                          )}
                        </div>
                      )}
                  </div>
                )}

                {/* Explanation */}
                {q.explanation && (
                  <div className="rounded-control border border-brand-100 bg-brand-50 p-3 text-body-sm text-brand-950">
                    <strong>Suggested Answer / Explanation:</strong> {q.explanation}
                  </div>
                )}
              </div>
            );
          })
          )}
        </CardContent>
      </Card>

      {/* Appeal Modal */}
      <Modal
        isOpen={!!appealTarget}
        onClose={() => setAppealTarget(null)}
        title="Raise Appeal to Faculty"
        description={
          appealTarget?.questionNumber
            ? `Question #${appealTarget.questionNumber} (Current: ${appealTarget.currentMarks} / ${appealTarget.maxMarks} marks)`
            : `Overall Result (${appealTarget?.currentMarks ?? 0} / ${appealTarget?.maxMarks ?? 0} marks)`
        }
      >
        <form onSubmit={handleSubmitAppeal} className="space-y-4">
          {appealErrorMsg && (
            <div className="rounded-base bg-danger-bg border border-danger-border p-3 text-body-sm text-danger-fg">
              {appealErrorMsg}
            </div>
          )}

          {appealSuccessMsg && (
            <div className="rounded-base bg-success-bg border border-success-border p-3 text-body-sm text-success-fg">
              {appealSuccessMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">
              Why should faculty re-check this evaluation? *
            </label>
            <textarea
              rows={4}
              placeholder="Explain clearly which point in your answer should be re-evaluated..."
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              className="w-full rounded-control border border-ink-300 bg-surface-raised p-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
              required
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAppealTarget(null)}
              disabled={isSubmittingAppeal}
            >
              Close
            </Button>
            {!appealSuccessMsg && (
              <Button
                type="submit"
                isLoading={isSubmittingAppeal}
                disabled={isSubmittingAppeal || appealReason.trim().length < 5}
              >
                Submit Appeal to Faculty
              </Button>
            )}
          </div>
        </form>
      </Modal>

      {/* Request Retake Modal */}
      <Modal
        isOpen={isRetakeModalOpen}
        onClose={() => setIsRetakeModalOpen(false)}
        title="Request Examination Retake"
        description="Submit a request to faculty for an additional attempt on this examination."
      >
        <form onSubmit={handleRequestRetake} className="space-y-4">
          {retakeErrorMsg && (
            <div className="rounded-base bg-danger-bg border border-danger-border p-3 text-body-sm text-danger-fg">
              {retakeErrorMsg}
            </div>
          )}

          {retakeSuccessMsg && (
            <div className="rounded-base bg-success-bg border border-success-border p-3 text-body-sm text-success-fg">
              {retakeSuccessMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">
              Reason for Retake Request *
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Revised weak topics and prepared to re-attempt..."
              value={retakeReason}
              onChange={(e) => setRetakeReason(e.target.value)}
              className="w-full rounded-control border border-ink-300 p-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
              required
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsRetakeModalOpen(false)}
              disabled={isSubmittingRetake}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="bg-brand-600 hover:bg-brand-700"
              isLoading={isSubmittingRetake}
              disabled={isSubmittingRetake || !retakeReason.trim()}
            >
              Submit Retake Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
