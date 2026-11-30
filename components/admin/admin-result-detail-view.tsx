"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ResultDetailsData } from "@/lib/services/grading.service";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  HelpCircle,
  AlertTriangle,
  Edit3,
  Ban,
  RotateCcw,
  ShieldAlert,
  Info,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { presentResultStatus } from "@/lib/result-status";
import { CorrectResultModal } from "./correct-result-modal";
import { SubjectiveReviewModal } from "./subjective-review-modal";
import type { ResultReviewTarget } from "@/lib/services/subjective-review-bundle.service";

interface AdminResultDetailViewProps {
  data: ResultDetailsData;
  /**
   * B2: admin-only subjective review targets for this result. Never derived from
   * Result.isOfficial, which is a result-level concept and not equivalent to
   * "this question is pending teacher review".
   */
  reviewTargets?: ResultReviewTarget[];
}

export function AdminResultDetailView({ data, reviewTargets = [] }: AdminResultDetailViewProps) {
  const router = useRouter();
  const toast = useToast();
  const { result, exam, student, analysis, questions } = data;

  const [modalAction, setModalAction] = useState<"CORRECT" | "VOID" | "RESTORE" | null>(null);
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);
  const [isEvaluatingPending, setIsEvaluatingPending] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editMarksValue, setEditMarksValue] = useState<string>("");
  const [editReasonValue, setEditReasonValue] = useState<string>("");
  const [isSavingQuestionMark, setIsSavingQuestionMark] = useState(false);

  const handleOpenQuestionEdit = (examQuestionId: string, currentMarks: number) => {
    setEditingQuestionId(examQuestionId);
    setEditMarksValue(String(currentMarks));
    setEditReasonValue("");
  };

  const handleSaveQuestionMark = async (examQuestionId: string, maxMarks: number) => {
    const parsedMarks = Number(editMarksValue);
    if (Number.isNaN(parsedMarks) || parsedMarks < 0 || parsedMarks > maxMarks) {
      toast.error("Invalid marks", `Enter a value between 0 and ${maxMarks}.`);
      return;
    }
    if (editReasonValue.trim().length < 3) {
      toast.error("Reason required", "Enter at least 3 characters explaining the mark adjustment.");
      return;
    }

    try {
      setIsSavingQuestionMark(true);
      const res = await fetch(
        `/api/admin/results/${result.id}/questions/${examQuestionId}/marks`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ marks: parsedMarks, reason: editReasonValue.trim() }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Adjustment failed", json.error || "Could not update question marks.");
        return;
      }
      toast.success(
        "Question marks updated",
        `Total score recalculated to ${json.data.updatedResult.rawMarks} / ${result.maximumMarks}.`
      );
      setEditingQuestionId(null);
      router.refresh();
    } catch {
      toast.error("Adjustment failed", "Network error while updating question marks.");
    } finally {
      setIsSavingQuestionMark(false);
    }
  };

  const pendingReviewCount = reviewTargets.filter((t) => !t.reviewed).length;

  const handleEvaluatePending = async () => {
    try {
      setIsEvaluatingPending(true);
      let totalEvaluated = 0;
      let totalFailed = 0;
      let lastError: string | null = null;

      for (let round = 0; round < 6; round++) {
        const res = await fetch(`/api/admin/results/${result.id}/evaluate-pending`, {
          method: "POST",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          lastError = json.error || "Please try again.";
          break;
        }
        const { evaluatedCount, failedCount, remainingCount, errors } = json.data;
        totalEvaluated += evaluatedCount;
        totalFailed += failedCount;
        if (Array.isArray(errors) && errors.length > 0) {
          lastError = errors[0]?.error || lastError;
        }
        router.refresh();
        if (!remainingCount || remainingCount <= 0 || evaluatedCount === 0) {
          break;
        }
      }

      if (totalEvaluated > 0) {
        toast.success(
          `AI evaluated ${totalEvaluated} submission${totalEvaluated === 1 ? "" : "s"}`,
          totalFailed > 0 ? `${totalFailed} could not be evaluated.` : "Ready for teacher review."
        );
      } else if (totalFailed > 0) {
        toast.error(
          "AI evaluation failed",
          lastError || `${totalFailed} submission(s) could not be evaluated.`
        );
      } else {
        toast.info("All pending submissions already have AI proposals or reviews.");
      }
    } catch {
      toast.error("AI evaluation failed", "Network error while contacting server.");
    } finally {
      setIsEvaluatingPending(false);
    }
  };

  const targetByIndex = new Map(reviewTargets.map((t) => [t.index, t]));

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}m ${s}s`;
  };

  const isVoided = result.status === "VOIDED";
  const isCorrected = !!result.correctionReason && !isVoided;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Link
          href="/admin/results"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Results
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {!isVoided && (!result.isOfficial || pendingReviewCount > 0) && (
            <Button
              type="button"
              variant="secondary"
              onClick={handleEvaluatePending}
              isLoading={isEvaluatingPending}
              loadingLabel="Running AI evaluation"
              className="text-body-sm font-bold"
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-600" />
              Evaluate Pending with AI
              {pendingReviewCount > 0 ? ` (${pendingReviewCount})` : ""}
            </Button>
          )}
          {isVoided ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalAction("RESTORE")}
              className="text-body-sm font-bold border-success-border text-success-fg hover:bg-success-bg"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1 text-success-fg" />
              Reactivate Result
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalAction("CORRECT")}
                className="text-body-sm font-bold border-brand-200 text-brand-700 hover:bg-brand-50"
              >
                <Edit3 className="h-3.5 w-3.5 mr-1 text-brand-600" />
                Correct Marks
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalAction("VOID")}
                className="text-body-sm font-bold border-danger-border text-danger-fg hover:bg-danger-bg"
              >
                <Ban className="h-3.5 w-3.5 mr-1 text-danger-fg" />
                Void Result
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Voided Warning Banner */}
      {isVoided && (
        <div className="rounded-panel border border-danger-border bg-danger-bg p-4 sm:p-5">
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-danger-fg" />
          <div className="space-y-1 text-body-sm">
            <span className="block text-body font-bold text-danger-fg">
              Result Voided / Excluded from Analytics
            </span>
            <p className="text-danger-fg">
              This attempt has been voided by administration and is excluded from leaderboards, pass rates, and report cards.
            </p>
            {result.correctionReason && (
              <p className="pt-1 text-body-sm font-medium text-danger-fg">
                <strong>Reason:</strong> {result.correctionReason}
                {result.correctedAt && (
                  <span className="text-danger-fg font-normal">
                    {" "}• {new Date(result.correctedAt).toLocaleString()}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Corrected Notice Banner */}
      {isCorrected && (
        <div className="border border-brand-200 bg-brand-50 p-4 text-body-sm">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-brand-600" />
          <div>
            <span className="font-bold text-brand-950 block">
              Administratively Corrected Score
            </span>
            <p className="text-brand-950">
              <strong>Reason:</strong> {result.correctionReason}
              {result.correctedAt && (
                <span className="text-brand-600">
                  {" "}• {new Date(result.correctedAt).toLocaleString()}
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {/*
        Hero. A Card, not a gradient banner.

        The previous hero was `from-emerald-600 to-teal-700` / `from-rose-600 to-
        rose-800` with `text-white`, which is exactly the "generic SaaS" treatment
        DESIGN.md section 1 rules out — and it could not express four states anyway.
        The four real states are a precedence chain, and each is a status family:
        VOIDED (danger) > CORRECTED (brand, because an admin change is not an
        error) > PENDING (warning, subjective unreviewed) > official (success/danger
        on pass/fail).
      */}
      <Card
        className={
          isVoided
            ? "border-danger-border"
            : isCorrected
              ? "border-brand-200"
              : !result.isOfficial
                ? "border-warning-border"
                : undefined
        }
      >
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              {/*
                The SAME helper the results list uses. This view previously
                re-derived the badge inline, so the list and the detail could
                disagree about whether a result was settled — and a provisional
                mark could read as final in one and pending in the other.
              */}
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={presentResultStatus(result).variant}>
                  {presentResultStatus(result).label}
                </Badge>
                {presentResultStatus(result).note && (
                  <span className="text-body-sm text-ink-500">
                    {presentResultStatus(result).note}
                  </span>
                )}
              </div>

              <h2 className="mt-2 text-title-lg font-extrabold tracking-tight text-ink-900 sm:text-display">
                {exam.title}
              </h2>
              <p className="mt-1 text-body-sm text-ink-500">
                {student.name} ({student.studentCode}) &bull; Roll{" "}
                <span className="tabular-nums font-semibold text-ink-700">
                  {student.rollNumber}
                </span>{" "}
                &bull; {student.className} &bull; Attempt {result.attemptNumber}
              </p>
            </div>

            {/* Figures, tabular. A voided result shows its marks struck through in
                effect: they are excluded from every downstream calculation. */}
            <dl className="flex shrink-0 divide-x divide-ink-200 rounded-panel border border-ink-200">
              <div className="px-4 py-3 text-center">
                <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                  Score
                </dt>
                <dd
                  className={`text-title font-extrabold tabular-nums ${
                    isVoided ? "text-ink-400 line-through" : "text-ink-900"
                  }`}
                >
                  {result.rawMarks}
                  <span className="text-ink-400">/{result.maximumMarks}</span>
                </dd>
              </div>
              <div className="px-4 py-3 text-center">
                <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                  Percentage
                </dt>
                <dd
                  className={`text-title font-extrabold tabular-nums ${
                    isVoided ? "text-ink-400 line-through" : "text-ink-900"
                  }`}
                >
                  {result.percentage}
                  <span className="text-ink-400">%</span>
                </dd>
              </div>
              <div className="px-4 py-3 text-center">
                <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                  Result
                </dt>
                <dd className="text-title font-extrabold text-ink-900">
                  {isVoided ? "Excluded" : result.isOfficial ? "Official" : "Provisional"}
                </dd>
              </div>
              {!isVoided && !result.isOfficial && result.aiDraftRawMarks != null && (
                <div className="px-4 py-3 text-center bg-brand-50/70">
                  <dt className="text-label font-semibold uppercase tracking-wider text-brand-700">
                    AI Draft
                  </dt>
                  <dd className="text-title font-extrabold tabular-nums text-brand-700">
                    {result.aiDraftRawMarks}
                    <span className="text-brand-400">/{result.maximumMarks}</span>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </CardContent>
      </Card>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Status
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div
              className={`text-title font-black ${
                isVoided
                  ? "text-ink-500"
                  : result.passed
                  ? "text-success-fg"
                  : "text-danger-fg"
              }`}
            >
              {isVoided ? "VOIDED" : result.passed ? "PASSED" : "FAILED"}
            </div>
            <p className="text-body-sm text-ink-400">Pass mark: {exam.passingPercentage}%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Correct
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-black text-success-fg flex items-center">
              <CheckCircle2 className="h-5 w-5 mr-1" />
              {result.correctCount}
            </div>
            <p className="text-body-sm text-ink-400">Questions correct</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Incorrect / Skipped
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-black text-danger-fg flex items-center">
              <XCircle className="h-5 w-5 mr-1" />
              {result.wrongCount + result.unansweredCount}
            </div>
            <p className="text-body-sm text-ink-400">
              {result.wrongCount} wrong, {result.unansweredCount} skipped
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Time Taken
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-black text-ink-900 flex items-center">
              <Clock className="h-5 w-5 mr-1 text-brand-600" />
              {formatDuration(result.durationSeconds)}
            </div>
            <p className="text-body-sm text-ink-400">Exam duration</p>
          </CardContent>
        </Card>
      </div>

      {/* Improvement Areas */}
      {analysis.weakTopics && analysis.weakTopics.length > 0 && (
        <Card className="border-warning-border bg-warning-bg/40">
          <CardHeader className="p-4 pb-2 border-b border-warning-border">
            <CardTitle className="text-body font-bold text-warning-fg flex items-center">
              <AlertTriangle className="h-4 w-4 mr-1.5 text-warning-fg" />
              Identified Student Improvement Areas
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {analysis.weakTopics.map((wt) => (
                <div
                  key={wt.topic}
                  className="p-3 rounded-control bg-surface-raised border border-warning-border text-body-sm flex justify-between items-center"
                >
                  <span className="font-bold text-ink-900">{wt.topic}</span>
                  <span className="font-bold text-danger-fg">
                    {wt.accuracy}% ({wt.correct}/{wt.total} correct)
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Question by Question Review */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body-md font-bold flex items-center">
            <HelpCircle className="h-4 w-4 mr-2 text-brand-600" />
            Detailed Question Evaluation ({questions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 space-y-5">
          {questions.map((q) => {
            const isSubj =
              q.isSubjective || q.type === "short_answer" || q.type === "long_answer";
            const isPendingSubj =
              isSubj &&
              (q.subjectiveStatus === "AI_EVALUATED" || q.subjectiveStatus === "PENDING_EVALUATION");

            return (
            <div
              key={q.index}
              className={`p-4 sm:p-5 rounded-panel border-2 text-body-sm space-y-3 transition ${
                isPendingSubj
                  ? "bg-brand-50/30 border-brand-200"
                  : q.isCorrect
                  ? "bg-success-bg/20 border-success-border"
                  : q.selectedAnswer
                  ? "bg-danger-bg/20 border-danger-border"
                  : "bg-surface-sunken/60 border-ink-200"
              }`}
            >
              <div className="flex justify-between items-center">
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-body text-ink-900">Q{q.index}.</span>
                  <span className="font-mono text-body-sm font-semibold text-ink-500">
                    {q.customId}
                  </span>
                  <Badge variant="default">{q.type?.toUpperCase()}</Badge>
                  {q.topic && <Badge variant="outline">{q.topic}</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {q.subjectiveStatus === "AI_EVALUATED" && q.aiProposedMarks != null ? (
                    <>
                      <span className="font-bold text-body-sm text-brand-700">
                        AI Draft: {q.aiProposedMarks} / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                      </span>
                      <Badge variant="info">✨ OmniRoute Draft</Badge>
                    </>
                  ) : q.subjectiveStatus === "PENDING_EVALUATION" ? (
                    <>
                      <span className="font-bold text-body-sm text-warning-fg">
                        Pending / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                      </span>
                      <Badge variant="warning">⏳ Needs AI / Review</Badge>
                    </>
                  ) : (
                    <>
                      <span className="font-bold text-body-sm">
                        {q.marksAwarded} / {q.maxMarks} Mark{q.maxMarks === 1 ? "" : "s"}
                      </span>
                      {q.isCorrect ? (
                        <Badge variant="success">✓ Correct</Badge>
                      ) : q.selectedAnswer ? (
                        <Badge variant="danger">✗ Incorrect</Badge>
                      ) : (
                        <Badge variant="default">Unanswered</Badge>
                      )}
                    </>
                  )}
                  {!isVoided && q.examQuestionId && editingQuestionId !== q.examQuestionId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenQuestionEdit(q.examQuestionId!, q.marksAwarded)}
                      className="h-9 px-2.5 text-label font-bold"
                    >
                      <Edit3 className="h-3 w-3 mr-1" />
                      Adjust
                    </Button>
                  )}
                </div>
              </div>

              {!isVoided && q.examQuestionId && editingQuestionId === q.examQuestionId && (
                <div className="rounded-control border border-brand-200 bg-brand-50/70 p-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2.5">
                    <div>
                      <label className="block text-label font-bold text-ink-700 mb-1">
                        Marks (0–{q.maxMarks})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={q.maxMarks}
                        value={editMarksValue}
                        onChange={(e) => setEditMarksValue(e.target.value)}
                        className="h-10 w-full rounded-control border border-ink-300 bg-surface-raised px-2.5 font-mono text-body-sm font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-label font-bold text-ink-700 mb-1">
                        Adjustment Reason
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., Partial credit for correct formula"
                        value={editReasonValue}
                        onChange={(e) => setEditReasonValue(e.target.value)}
                        className="h-10 w-full rounded-control border border-ink-300 bg-surface-raised px-2.5 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingQuestionId(null)}
                      disabled={isSavingQuestionMark}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      isLoading={isSavingQuestionMark}
                      loadingLabel="Saving"
                      onClick={() => handleSaveQuestionMark(q.examQuestionId!, q.maxMarks)}
                    >
                      Save Marks
                    </Button>
                  </div>
                </div>
              )}

              <div
                className="text-body sm:text-body-md text-ink-900 font-medium leading-relaxed"
                dangerouslySetInnerHTML={{ __html: q.questionText }}
              />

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
                              Student Answer
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {q.type === "true_false" && (
                <div className="p-2.5 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1">
                  <p>
                    Student Answer: <strong>{q.selectedAnswer ? String(q.selectedAnswer).toUpperCase() : "None"}</strong>
                  </p>
                  <p className="text-success-fg font-bold">
                    Correct Answer: {q.correctAnswer ? "TRUE" : "FALSE"}
                  </p>
                </div>
              )}

              {q.type === "numerical" && (
                <div className="p-2.5 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1">
                  <p>
                    Student Answer: <strong>{q.selectedAnswer !== null && q.selectedAnswer !== undefined ? String(q.selectedAnswer) : "None"}</strong>
                  </p>
                  <p className="text-success-fg font-bold">
                    Correct Value: {typeof q.correctAnswer === "object" && q.correctAnswer !== null && "value" in q.correctAnswer ? String((q.correctAnswer as { value?: unknown }).value) : String(q.correctAnswer || "")}{" "}
                    {typeof q.correctAnswer === "object" && q.correctAnswer !== null && "unit" in q.correctAnswer ? String((q.correctAnswer as { unit?: unknown }).unit) : ""}
                  </p>
                </div>
              )}

              {isSubj && (
                <div className="space-y-2">
                  <div className="p-3 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1">
                    <span className="text-label font-bold uppercase tracking-wider text-ink-500 block">
                      Student Written Answer
                    </span>
                    <p className="text-ink-900 whitespace-pre-wrap leading-relaxed">
                      {typeof q.selectedAnswer === "string" && q.selectedAnswer.trim().length > 0
                        ? q.selectedAnswer
                        : "No answer submitted."}
                    </p>
                  </div>
                  {q.markingCriteria && q.markingCriteria.length > 0 && (
                    <div className="p-2.5 rounded-control bg-surface-raised border border-ink-200 text-body-sm space-y-1">
                      <span className="text-label font-bold uppercase tracking-wider text-ink-500 block">
                        Marking Scheme Criteria
                      </span>
                      <ul className="space-y-0.5 text-ink-700">
                        {q.markingCriteria.map((c) => (
                          <li key={c.id} className="flex justify-between gap-2">
                            <span>• {c.title}</span>
                            <span className="font-mono font-bold text-ink-900">{c.maxMarks}m</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {q.aiFeedback && (
                    <div className="p-2.5 rounded-control bg-brand-50/70 border border-brand-200 text-body-sm">
                      <strong className="text-brand-700">OmniRoute AI Note:</strong>{" "}
                      <span className="text-ink-800">{q.aiFeedback}</span>
                    </div>
                  )}
                </div>
              )}

              {q.explanation && (
                <div className="rounded-control border border-brand-100 bg-brand-50 p-3 text-body-sm text-brand-950">
                  <strong>Explanation:</strong> {q.explanation}
                </div>
              )}

              {/* B2: subjective review affordance. Only for subjective questions
                  that actually have a SubjectiveSubmission. */}
              {(() => {
                const target = targetByIndex.get(q.index);
                if (!target) return null;
                return (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t-2 border-ink-100 pt-3">
                    {target.reviewed ? (
                      <Badge variant="success">Reviewed · {target.action}</Badge>
                    ) : (
                      <Badge variant="warning">Pending review</Badge>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={target.reviewed ? "outline" : "primary"}
                      onClick={() => setReviewSubmissionId(target.submissionId)}
                      className="h-11"
                    >
                      {target.reviewed ? "View review" : "Review answer"}
                    </Button>
                  </div>
                );
              })()}
            </div>
            );
          })}
        </CardContent>
      </Card>

      {/* B2: subjective review modal */}
      <SubjectiveReviewModal
        isOpen={!!reviewSubmissionId}
        onClose={() => setReviewSubmissionId(null)}
        submissionId={reviewSubmissionId}
      />

      {/* Modal for Correction, Void, and Restore */}
      {modalAction && (
        <CorrectResultModal
          isOpen={!!modalAction}
          onClose={() => setModalAction(null)}
          resultId={result.id}
          studentName={student.name}
          examTitle={exam.title}
          currentMarks={result.rawMarks}
          maximumMarks={result.maximumMarks}
          currentStatus={result.status}
          actionType={modalAction}
          onSuccess={() => {
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
