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
  Scale,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { presentResultStatus } from "@/lib/result-status";
import {
  buildQuestionFilterOptions,
  filterResultQuestions,
  getEmptyFilterTitle,
  hasSelectedAnswer,
  type QuestionFilterMode,
} from "@/lib/result-question-filter";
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
  const { result, exam, student, analysis, questions, appeals = [] } = data;

  const [modalAction, setModalAction] = useState<"CORRECT" | "VOID" | "RESTORE" | null>(null);
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);
  const [isEvaluatingPending, setIsEvaluatingPending] = useState(false);
  const [evaluatingLabel, setEvaluatingLabel] = useState<string>("Evaluating...");
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editMarksValue, setEditMarksValue] = useState<string>("");
  const [editReasonValue, setEditReasonValue] = useState<string>("");
  const [isSavingQuestionMark, setIsSavingQuestionMark] = useState(false);
  const [questionFilter, setQuestionFilter] = useState<QuestionFilterMode>("all");
  const [aiDecisionLoading, setAiDecisionLoading] = useState<"APPROVE" | "DISMISS" | null>(null);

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
  const hasSubjectiveQuestions =
    reviewTargets.length > 0 ||
    questions.some(
      (q) => q.isSubjective || q.type === "short_answer" || q.type === "long_answer"
    );

  const runAiEvaluationBatch = async (mode: "pending" | "suggest") => {
    let totalEvaluated = 0;
    let totalFailed = 0;
    const isSuggest = mode === "suggest";
    try {
      setIsEvaluatingPending(true);
      const skipIds = new Set<string>();
      let lastError: string | null = null;
      let consecutiveTransportErrors = 0;
      const subjectiveCount = questions.filter(
        (q) => q.isSubjective || q.type === "short_answer" || q.type === "long_answer"
      ).length;
      const maxRounds = Math.max(
        4,
        (isSuggest ? subjectiveCount : pendingReviewCount) + 5
      );

      for (let round = 0; round < maxRounds; round++) {
        setEvaluatingLabel(
          isSuggest
            ? `Generating AI suggestion (${round + 1})...`
            : pendingReviewCount > 0
            ? `Evaluating ${Math.min(totalEvaluated + 1, pendingReviewCount)} of ${pendingReviewCount}${totalFailed > 0 ? ` (${totalFailed} skipped)` : ""}...`
            : `Evaluating question ${round + 1}...`
        );
        const res = await fetch(`/api/admin/results/${result.id}/evaluate-pending`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isSuggest
              ? {
                  limit: 1,
                  autoReview: false,
                  forceReevaluate: true,
                  suggestOnly: true,
                  skipSubmissionIds: Array.from(skipIds),
                }
              : {
                  limit: 1,
                  autoReview: true,
                  skipSubmissionIds: Array.from(skipIds),
                }
          ),
        });

        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
          lastError = `Server returned HTTP ${res.status} while evaluating question.`;
          consecutiveTransportErrors += 1;
          if (consecutiveTransportErrors >= 2) break;
          continue;
        }
        consecutiveTransportErrors = 0;

        const json = await res.json();
        if (!res.ok || !json.success) {
          lastError = json.error || "Please try again.";
          break;
        }
        const {
          evaluatedCount,
          failedCount,
          remainingCount,
          eligibleRemainingCount,
          evaluatedSubmissionIds,
          failedSubmissionIds,
          errors,
        } = json.data as {
          evaluatedCount: number;
          failedCount: number;
          remainingCount: number;
          eligibleRemainingCount?: number;
          evaluatedSubmissionIds?: string[];
          failedSubmissionIds?: string[];
          errors?: Array<{ submissionId?: string; error?: string }>;
        };

        totalEvaluated += evaluatedCount;
        totalFailed += failedCount;

        if (isSuggest && Array.isArray(evaluatedSubmissionIds)) {
          for (const id of evaluatedSubmissionIds) {
            if (id) skipIds.add(id);
          }
        }
        if (Array.isArray(failedSubmissionIds)) {
          for (const id of failedSubmissionIds) {
            if (id) skipIds.add(id);
          }
        }
        if (Array.isArray(errors) && errors.length > 0) {
          for (const entry of errors) {
            if (entry?.submissionId) skipIds.add(entry.submissionId);
          }
          lastError = errors[0]?.error || lastError;
        }

        const effectiveRemaining =
          typeof eligibleRemainingCount === "number"
            ? eligibleRemainingCount
            : remainingCount;
        if (effectiveRemaining <= 0 || (evaluatedCount === 0 && failedCount === 0)) {
          break;
        }
      }

      if (isSuggest) {
        if (totalEvaluated > 0) {
          toast.success(
            `AI generated suggestions for ${totalEvaluated} answer${totalEvaluated === 1 ? "" : "s"}`,
            "Fixed marks are unchanged — review and approve or keep fixed below."
          );
        } else if (totalFailed > 0) {
          toast.error(
            "AI suggestion failed",
            lastError || `${totalFailed} submission(s) could not be evaluated.`
          );
        } else {
          toast.info("No eligible subjective answers found to suggest updated marks.");
        }
      } else if (totalEvaluated > 0) {
        toast.success(
          `AI evaluated & reviewed ${totalEvaluated} submission${totalEvaluated === 1 ? "" : "s"}`,
          totalFailed > 0
            ? `${totalFailed} skipped (${lastError || "timeout/error"}) — review individually if needed.`
            : "Official marks updated."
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
      if (totalEvaluated > 0 || totalFailed > 0) {
        router.refresh();
      }
      setIsEvaluatingPending(false);
      setEvaluatingLabel("Evaluating...");
    }
  };

  const handleAiSuggestionDecision = async (decision: "APPROVE" | "DISMISS") => {
    try {
      setAiDecisionLoading(decision);
      const res = await fetch(`/api/admin/results/${result.id}/ai-suggestion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Action failed", json.error || "Could not process AI suggestion.");
        return;
      }
      if (decision === "APPROVE") {
        toast.success(
          "AI suggested marks approved",
          `Official score updated to ${json.data.updatedResult.rawMarks} / ${json.data.updatedResult.maximumMarks}.`
        );
      } else {
        toast.info("Kept fixed marks", "AI suggestion dismissed; official score remains unchanged.");
      }
      router.refresh();
    } catch {
      toast.error("Action failed", "Network error while updating AI suggestion.");
    } finally {
      setAiDecisionLoading(null);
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
  const filterOptions = buildQuestionFilterOptions(questions);
  const filteredQuestions = filterResultQuestions(questions, questionFilter);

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
              onClick={() => runAiEvaluationBatch("pending")}
              isLoading={isEvaluatingPending}
              loadingLabel={evaluatingLabel}
              className={`text-body-sm font-bold ${isEvaluatingPending ? "ml-agentic-pulse" : ""}`}
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-600" />
              Evaluate Pending with AI
              {pendingReviewCount > 0 ? ` (${pendingReviewCount})` : ""}
            </Button>
          )}
          {!isVoided && result.isOfficial && hasSubjectiveQuestions && (
            <Button
              type="button"
              variant="outline"
              onClick={() => runAiEvaluationBatch("suggest")}
              isLoading={isEvaluatingPending}
              loadingLabel={evaluatingLabel}
              className={`text-body-sm font-bold ${isEvaluatingPending ? "ml-agentic-pulse" : ""}`}
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-600" />
              Re-evaluate with AI (Suggest)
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

      {/* AI Re-evaluation Suggestion Confirmation Banner */}
      {!isVoided && result.aiSuggestionSummary && (
        <Card className="border-brand-200 bg-brand-50/70">
          <CardContent className="p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-body-sm">
              <Sparkles className="h-4 w-4 shrink-0 mt-0.5 text-brand-600" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold text-ink-900 tabular-nums">
                  AI suggests {result.aiSuggestionSummary.suggestedRawMarks} / {result.maximumMarks}{" "}
                  ({result.aiSuggestionSummary.suggestedPercentage}%) — current fixed score:{" "}
                  {result.rawMarks} / {result.maximumMarks} ({result.percentage}%). Approve suggested marks?
                </p>
                <p className="text-ink-700 tabular-nums">
                  {result.aiSuggestionSummary.changedQuestionCount} question
                  {result.aiSuggestionSummary.changedQuestionCount === 1 ? "" : "s"} differ (
                  {result.aiSuggestionSummary.difference >= 0 ? "+" : ""}
                  {result.aiSuggestionSummary.difference} marks). Your fixed marks remain unchanged until you approve.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => handleAiSuggestionDecision("APPROVE")}
                isLoading={aiDecisionLoading === "APPROVE"}
                disabled={aiDecisionLoading !== null}
              >
                Yes, Approve Marks
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleAiSuggestionDecision("DISMISS")}
                isLoading={aiDecisionLoading === "DISMISS"}
                disabled={aiDecisionLoading !== null}
              >
                No, Keep Fixed
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Student Appeals Notice */}
      {appeals.length > 0 && (
        <Card className="border-brand-200 bg-brand-50/50">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-body-sm">
              <Scale className="h-4 w-4 shrink-0 mt-0.5 text-brand-600" />
              <div>
                <p className="font-bold text-ink-900">
                  Student Evaluation Appeals ({appeals.length})
                </p>
                <p className="text-ink-600">
                  {appeals.filter((a) => a.status === "PENDING").length} pending review by faculty.
                </p>
              </div>
            </div>
            <Link href="/admin/appeals">
              <Button type="button" size="sm" variant="outline">
                Review in Appeals Queue
              </Button>
            </Link>
          </CardContent>
        </Card>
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
        <CardHeader className="p-5 border-b border-ink-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-body-md font-bold flex items-center tabular-nums">
            <HelpCircle className="h-4 w-4 mr-2 text-brand-600" />
            Detailed Question Evaluation (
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
                      ) : answered ? (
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
          })
          )}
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
