"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ClipboardCheck,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  Clock,
  X,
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

const RATE_LIMIT_WARNING_MESSAGE =
  "Free-tier AI rate limit / high demand reached — pause 30–60s and retry, or grade manually below.";

function isRateLimitFailure(status: number, code?: unknown, message?: unknown): boolean {
  if (status === 429 || code === "AI_RATE_LIMITED") return true;
  if (typeof message === "string" && /AI_RATE_LIMITED|rate limit|429|RESOURCE_EXHAUSTED|high demand|quota/i.test(message)) {
    return true;
  }
  return false;
}

export function EvaluationsQueueView({ items }: EvaluationsQueueViewProps) {
  const router = useRouter();
  const toast = useToast();

  const [filter, setFilter] = useState<"all" | "with_ai" | "needs_ai">("all");
  const [selectedExam, setSelectedExam] = useState<string>("all");
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [batchStatusText, setBatchStatusText] = useState<string | null>(null);
  const [rateLimitWarning, setRateLimitWarning] = useState<string | null>(null);
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);

  const needsAiCount = items.filter((i) => !i.hasAIProposal).length;

  const handleBatchProcess = async () => {
    const pendingItems = items.filter((item) => !item.hasAIProposal);
    if (pendingItems.length === 0) return;

    // Order ready TYPED_TEXT / extracted handwritten items ahead of unextracted OCR items
    const orderedQueue = [...pendingItems].sort((a, b) => {
      const aReady =
        a.submissionFormat !== "HANDWRITTEN_DOCUMENT" ||
        Boolean(a.hasStructuredExtraction);
      const bReady =
        b.submissionFormat !== "HANDWRITTEN_DOCUMENT" ||
        Boolean(b.hasStructuredExtraction);
      if (aReady !== bReady) return aReady ? -1 : 1;
      return 0;
    });

    const total = orderedQueue.length;
    const CONCURRENCY = Math.min(3, total);
    let nextIndex = 0;
    let completed = 0;
    let succeeded = 0;
    let failed = 0;
    let rateLimited = false;
    let lastErrorMessage: string | null = null;

    const updateProgressText = () => {
      setBatchStatusText(
        `Processed ${completed} / ${total} (${succeeded} scored${failed > 0 ? `, ${failed} failed` : ""})...`
      );
    };

    try {
      setBatchProcessing(true);
      setRateLimitWarning(null);
      setBatchStatusText(`Evaluating ${total} item${total === 1 ? "" : "s"} (${CONCURRENCY}x parallel)...`);

      const runWorker = async () => {
        while (nextIndex < orderedQueue.length && !rateLimited) {
          const item = orderedQueue[nextIndex++];
          if (!item) break;

          try {
            const res = await fetch("/api/admin/evaluations/process-pending", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                targetSubmissionId: item.submissionId,
                autoReview: true,
              }),
            });
            const contentType = res.headers.get("content-type") || "";
            if (!contentType.includes("application/json")) {
              failed += 1;
              lastErrorMessage = `Server returned HTTP ${res.status} while evaluating.`;
              if (res.status === 429) rateLimited = true;
            } else {
              const data = await res.json();
              if (!res.ok || !data.success) {
                failed += 1;
                lastErrorMessage = data.error || "Batch AI request failed.";
                if (isRateLimitFailure(res.status, data?.code, data?.error)) {
                  rateLimited = true;
                }
              } else {
                const {
                  evaluatedCount = 0,
                  failedCount = 0,
                  errors,
                } = data.data as {
                  evaluatedCount?: number;
                  failedCount?: number;
                  errors?: Array<{ submissionId?: string; error?: string; code?: string }>;
                };
                if (evaluatedCount > 0) {
                  succeeded += evaluatedCount;
                } else if (failedCount > 0) {
                  failed += failedCount;
                  const firstErr = Array.isArray(errors) ? errors[0] : undefined;
                  if (firstErr?.error) {
                    lastErrorMessage = firstErr.error;
                  }
                  if (isRateLimitFailure(res.status, firstErr?.code ?? data?.code, firstErr?.error)) {
                    rateLimited = true;
                  }
                }
              }
            }
          } catch {
            failed += 1;
            lastErrorMessage = "Network error while contacting server.";
          } finally {
            completed += 1;
            updateProgressText();
          }
        }
      };

      await Promise.all(Array.from({ length: CONCURRENCY }, () => runWorker()));

      if (rateLimited) {
        setRateLimitWarning(RATE_LIMIT_WARNING_MESSAGE);
        toast.warning("Free-tier AI rate limit reached", RATE_LIMIT_WARNING_MESSAGE);
      }

      if (succeeded > 0) {
        toast.success(
          `Processed ${succeeded} submission${succeeded === 1 ? "" : "s"}`,
          failed > 0
            ? `${failed} item(s) failed (${lastErrorMessage || "timeout/error"}) — click again or review individually.`
            : "All AI proposals are ready for teacher review."
        );
      } else if (!rateLimited) {
        toast.error(
          `Batch AI run could not score items (${failed} failed)`,
          lastErrorMessage || "Check OmniRoute status or try Individual Run AI Proposal."
        );
      }
    } catch {
      toast.error("Batch AI run failed", "Network error while contacting server.");
    } finally {
      if (succeeded > 0 || failed > 0) {
        router.refresh();
      }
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

  const runHandwrittenPipelineForItem = async (submissionId: string) => {
    const res = await fetch("/api/admin/evaluations/process-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetSubmissionId: submissionId, autoReview: false }),
    });
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      toast.error("AI evaluation failed", `Server returned HTTP ${res.status}. Please try again.`);
      return;
    }
    const data = await res.json();
    const firstErrObj = Array.isArray(data?.data?.errors) ? data.data.errors[0] : null;
    const firstError = firstErrObj?.error ?? null;
    if (!res.ok || !data.success || (data?.data?.evaluatedCount ?? 0) === 0) {
      if (isRateLimitFailure(res.status, firstErrObj?.code ?? data?.code, firstError || data?.error)) {
        setRateLimitWarning(RATE_LIMIT_WARNING_MESSAGE);
        toast.warning("Free-tier AI rate limit reached", RATE_LIMIT_WARNING_MESSAGE);
        return;
      }
      toast.error(
        "AI evaluation failed",
        firstError || data.error || "Could not extract and evaluate handwritten answer."
      );
      return;
    }
    setRateLimitWarning(null);
    toast.success("AI proposal ready", "You can now review and approve marks.");
    router.refresh();
  };

  const handleRunAI = async (submissionId: string) => {
    try {
      setEvaluatingId(submissionId);
      setRateLimitWarning(null);
      const item = items.find((i) => i.submissionId === submissionId);
      if (
        item?.submissionFormat === "HANDWRITTEN_DOCUMENT" &&
        !item.hasStructuredExtraction
      ) {
        await runHandwrittenPipelineForItem(submissionId);
        return;
      }

      const res = await fetch(`/api/admin/submissions/${submissionId}/evaluate`, {
        method: "POST",
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        if (res.status === 429) {
          setRateLimitWarning(RATE_LIMIT_WARNING_MESSAGE);
          toast.warning("Free-tier AI rate limit reached", RATE_LIMIT_WARNING_MESSAGE);
          return;
        }
        toast.error("AI evaluation failed", `Server returned HTTP ${res.status}.`);
        return;
      }
      const data = await res.json();
      if (
        !res.ok &&
        (data?.code === "MISSING_EXTRACTION" || data?.code === "MISSING_MAPPING")
      ) {
        await runHandwrittenPipelineForItem(submissionId);
        return;
      }
      if (!res.ok || !data.success) {
        if (isRateLimitFailure(res.status, data?.code, data?.error)) {
          setRateLimitWarning(RATE_LIMIT_WARNING_MESSAGE);
          toast.warning("Free-tier AI rate limit reached", RATE_LIMIT_WARNING_MESSAGE);
          return;
        }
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

      {/* Rate-Limit Warning Alert */}
      {rateLimitWarning && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-panel border border-warning-border bg-warning-bg p-4 text-warning-fg shadow-raised"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-body font-bold">AI Rate Limit Reached</p>
              <p className="text-body-sm">{rateLimitWarning}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRateLimitWarning(null)}
            aria-label="Dismiss rate limit warning"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-control text-warning-fg hover:bg-surface-raised/60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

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
                      className={evaluatingId === item.submissionId ? "ml-agentic-pulse" : ""}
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
