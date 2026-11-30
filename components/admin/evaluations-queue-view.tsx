"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ClipboardCheck,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  Clock,
} from "lucide-react";
import type { EvaluationQueueItem } from "@/lib/services/evaluation-queue.service";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { SubjectiveReviewModal } from "./subjective-review-modal";

interface EvaluationsQueueViewProps {
  items: EvaluationQueueItem[];
}

export function EvaluationsQueueView({ items }: EvaluationsQueueViewProps) {
  const router = useRouter();
  const toast = useToast();

  const [filter, setFilter] = useState<"all" | "with_ai" | "needs_ai">("all");
  const [selectedExam, setSelectedExam] = useState<string>("all");
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [batchStatusText, setBatchStatusText] = useState<string | null>(null);
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);

  const needsAiCount = items.filter((i) => !i.hasAIProposal).length;

  const handleBatchProcess = async () => {
    try {
      setBatchProcessing(true);
      let totalEvaluated = 0;
      let totalFailed = 0;
      let lastErrorMessage: string | null = null;
      let consecutiveStalls = 0;
      const maxRounds = Math.max(2, Math.ceil(needsAiCount / 3) + 2);

      for (let round = 0; round < maxRounds; round++) {
        setBatchStatusText(
          totalEvaluated > 0
            ? `Processed ${totalEvaluated} of ${needsAiCount}...`
            : `Evaluating batch ${round + 1}...`
        );
        const res = await fetch("/api/admin/evaluations/process-pending", {
          method: "POST",
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          lastErrorMessage = data.error || "Batch AI request failed.";
          break;
        }
        const { evaluatedCount, failedCount, remainingCount, errors } = data.data;
        totalEvaluated += evaluatedCount;
        totalFailed += failedCount;
        if (Array.isArray(errors) && errors.length > 0) {
          lastErrorMessage = errors[0]?.error || lastErrorMessage;
        }
        router.refresh();
        if (remainingCount <= 0 || data.data.attemptedCount === 0) {
          break;
        }
        if (evaluatedCount === 0) {
          consecutiveStalls += 1;
          if (consecutiveStalls >= 2) break;
        } else {
          consecutiveStalls = 0;
        }
      }

      if (totalEvaluated > 0) {
        toast.success(
          `Processed ${totalEvaluated} submission${totalEvaluated === 1 ? "" : "s"}`,
          totalFailed > 0
            ? `${totalFailed} item(s) could not finish yet — click again to retry remaining.`
            : "All AI proposals are ready for teacher review."
        );
      } else {
        toast.error(
          "Batch AI run could not score items",
          lastErrorMessage || "Check OmniRoute status or try Individual Run AI Proposal."
        );
      }
    } catch {
      toast.error("Batch AI run failed", "Network error while contacting server.");
    } finally {
      setBatchProcessing(false);
      setBatchStatusText(null);
    }
  };

  const exams = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      if (item.examId) map.set(item.examId, item.examTitle);
    }
    return Array.from(map.entries());
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (selectedExam !== "all" && item.examId !== selectedExam) return false;
      if (filter === "with_ai" && !item.hasAIProposal) return false;
      if (filter === "needs_ai" && item.hasAIProposal) return false;
      return true;
    });
  }, [items, filter, selectedExam]);

  const handleRunAI = async (submissionId: string) => {
    try {
      setEvaluatingId(submissionId);
      const res = await fetch(`/api/admin/submissions/${submissionId}/evaluate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error("AI evaluation failed", data.error || "Please try again.");
        return;
      }
      toast.success("AI proposal ready", "You can now review and approve marks.");
      router.refresh();
    } catch {
      toast.error("AI evaluation failed", "Network error while contacting server.");
    } finally {
      setEvaluatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label font-bold uppercase tracking-wider text-brand-600">
            Teacher Review Workspace
          </p>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center gap-2 mt-0.5">
            <ClipboardCheck className="h-6 w-6 text-brand-600" />
            Subjective Evaluation Queue
          </h2>
          <p className="text-body-sm text-ink-500 mt-1">
            Review AI-proposed marks and grade subjective answers across all exams. Official results remain provisional until signed off here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {needsAiCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              isLoading={batchProcessing}
              loadingLabel={batchStatusText || "Processing AI batch"}
              onClick={handleBatchProcess}
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-600" />
              Process Pending with AI ({needsAiCount})
            </Button>
          )}
          <Badge variant={items.length > 0 ? "warning" : "success"}>
            {items.length} Pending Review{items.length === 1 ? "" : "s"}
          </Badge>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "all", label: `All (${items.length})` },
                {
                  key: "with_ai",
                  label: `AI Ready (${items.filter((i) => i.hasAIProposal).length})`,
                },
                {
                  key: "needs_ai",
                  label: `Needs AI (${items.filter((i) => !i.hasAIProposal).length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`min-h-11 px-3.5 rounded-control text-body-sm font-bold transition ${
                  filter === tab.key
                    ? "bg-brand-600 text-white"
                    : "bg-surface-sunken text-ink-700 hover:bg-ink-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {exams.length > 1 && (
            <select
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              aria-label="Filter by exam"
              className="min-h-11 rounded-control border border-ink-200 bg-surface-raised px-3 text-body-sm font-semibold text-ink-800"
            >
              <option value="all">All Exams</option>
              {exams.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          )}
        </CardContent>
      </Card>

      {/* Queue List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6 text-success-fg" />}
          title={items.length === 0 ? "All caught up" : "No matching submissions"}
          description={
            items.length === 0
              ? "There are no pending subjective submissions awaiting teacher review."
              : "Try clearing the active filter to view other pending submissions."
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card key={item.submissionId} className="overflow-hidden">
              <CardHeader className="p-4 pb-3 border-b border-ink-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-body font-bold text-ink-900">
                      {item.studentName}
                    </CardTitle>
                    <span className="font-mono text-label text-ink-500">
                      {item.studentCode}
                    </span>
                    <Badge variant="default">
                      {item.questionType.replace("_", " ").toUpperCase()}
                    </Badge>
                    {item.hasAIProposal ? (
                      <Badge variant="info">
                        AI Proposal: {item.aiProposedMarks} / {item.maxMarks}
                      </Badge>
                    ) : (
                      <Badge variant="warning">
                        <Clock className="h-3 w-3 mr-1" />
                        Awaiting AI / Review
                      </Badge>
                    )}
                  </div>
                  <p className="text-body-sm text-ink-500 mt-1 truncate">
                    {item.examTitle} &bull; Q{item.questionIndex + 1} &bull; Max {item.maxMarks} mark
                    {item.maxMarks === 1 ? "" : "s"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!item.hasAIProposal && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={evaluatingId === item.submissionId}
                      loadingLabel="Evaluating"
                      onClick={() => handleRunAI(item.submissionId)}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                      Run AI Proposal
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setReviewSubmissionId(item.submissionId)}
                  >
                    Review Answer
                  </Button>

                  {item.resultId && (
                    <Link
                      href={`/admin/results/${item.resultId}`}
                      className="inline-flex min-h-11 items-center gap-1 rounded-control border border-ink-200 px-3 text-body-sm font-semibold text-ink-700 hover:bg-surface-sunken transition"
                    >
                      Result
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-2">
                {item.questionText && (
                  <div
                    className="text-body-sm text-ink-700 line-clamp-2"
                    dangerouslySetInnerHTML={{ __html: item.questionText }}
                  />
                )}
                {item.aiFeedback && (
                  <p className="text-body-sm text-brand-950 bg-brand-50 border border-brand-100 rounded-control px-3 py-2">
                    <strong className="text-brand-700">AI Note:</strong> {item.aiFeedback}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <SubjectiveReviewModal
        isOpen={!!reviewSubmissionId}
        onClose={() => {
          setReviewSubmissionId(null);
          router.refresh();
        }}
        submissionId={reviewSubmissionId}
      />
    </div>
  );
}
