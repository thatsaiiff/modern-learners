"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Scale, ArrowLeft, Check, X, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableStateRow } from "@/components/admin/table-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";

interface AppealItem {
  id: string;
  resultId: string;
  questionNumber: number | null;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  previousMarks: number | null;
  adjustedMarks: number | null;
  reviewComment: string | null;
  requestedAt: string;
  reviewedAt: string | null;
  student: {
    id: string;
    name: string;
    studentCode: string;
    enrollments: Array<{ rollNumber: string; class: { name: string } }>;
  };
  exam: {
    id: string;
    title: string;
    subject: { name: string };
    class: { name: string };
  };
  result: {
    id: string;
    rawMarks: number;
    maximumMarks: number;
    percentage: number;
  };
  submission: {
    id: string;
    typedContent: string | null;
    examQuestion: {
      id: string;
      marks: number;
      questionSnapshot: { question?: { text?: string } } | null;
    } | null;
    aiEvaluations: Array<{
      proposedMarks: number;
      maxMarks: number;
      positiveFeedback: string;
    }>;
    teacherReviews: Array<{
      officialMarks: number;
      maxMarks: number;
      feedbackToStudent: string | null;
    }>;
  } | null;
  reviewer: { name: string } | null;
}

export default function AdminAppealsPage() {
  const [appeals, setAppeals] = useState<AppealItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedAppeal, setSelectedAppeal] = useState<AppealItem | null>(null);
  const [isApproveMode, setIsApproveMode] = useState(true);
  const [adjustedMarks, setAdjustedMarks] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchAppeals = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.append("status", statusFilter);

      const res = await fetch(`/api/admin/appeals?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        setLoadError(data.error || "Could not load evaluation appeals.");
        return;
      }
      setAppeals(data.appeals);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load evaluation appeals.");
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchAppeals();
  }, [fetchAppeals]);

  const openReviewModal = (item: AppealItem, approve: boolean) => {
    setSelectedAppeal(item);
    setIsApproveMode(approve);
    const currentMarks =
      item.submission?.teacherReviews[0]?.officialMarks ??
      item.submission?.aiEvaluations[0]?.proposedMarks ??
      item.previousMarks ??
      0;
    setAdjustedMarks(String(currentMarks));
    setReviewComment("");
    setErrorMsg(null);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppeal) return;
    setErrorMsg(null);

    const maxMarks = selectedAppeal.submission?.examQuestion?.marks ?? null;
    let parsedMarks: number | null = null;
    if (isApproveMode && selectedAppeal.submission) {
      parsedMarks = Number(adjustedMarks);
      if (
        Number.isNaN(parsedMarks) ||
        parsedMarks < 0 ||
        (maxMarks !== null && parsedMarks > maxMarks)
      ) {
        setErrorMsg(`Adjusted marks must be between 0 and ${maxMarks ?? "max"}.`);
        return;
      }
    }

    if (reviewComment.trim().length < 3) {
      setErrorMsg("Please enter a review comment (at least 3 characters).");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/admin/appeals/${selectedAppeal.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved: isApproveMode,
          adjustedMarks: parsedMarks,
          reviewComment: reviewComment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Failed to submit appeal decision.");
        setIsSubmitting(false);
        return;
      }

      setIsSubmitting(false);
      setSelectedAppeal(null);
      fetchAppeals();
    } catch {
      setErrorMsg("Network error while saving appeal decision.");
      setIsSubmitting(false);
    }
  };

  const pendingCount = appeals.filter((a) => a.status === "PENDING").length;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/results"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Results
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
              <Scale className="h-6 w-6 mr-2 text-brand-600" />
              Evaluation Appeals (Faculty Review)
            </h2>
            <p className="text-body-sm sm:text-body text-ink-500 mt-1">
              Review student appeals against automated AI evaluation and update official marks when warranted
            </p>
          </div>
          <Badge variant={pendingCount > 0 ? "warning" : "success"}>
            {pendingCount} Pending Appeal{pendingCount === 1 ? "" : "s"}
          </Badge>
        </div>
      </div>

      {/* Filter Card */}
      <Card>
        <CardContent className="p-4 flex justify-between items-center">
          <div className="flex items-center space-x-3">
            <span className="text-body-sm font-semibold text-ink-500">Filter Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Appeals</option>
              <option value="PENDING">Pending Review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
          <div className="text-body-sm text-ink-500 font-medium tabular-nums">
            Total Appeals: <strong>{appeals.length}</strong>
          </div>
        </CardContent>
      </Card>

      {/* Appeals Table */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100">
          <CardTitle className="text-body font-bold text-ink-900">Student Appeals Queue</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th scope="col" className="px-4 py-3.5">Student</th>
                  <th scope="col" className="px-4 py-3.5">Exam / Question</th>
                  <th scope="col" className="px-4 py-3.5">Appeal Reason</th>
                  <th scope="col" className="px-4 py-3.5">Marks</th>
                  <th scope="col" className="px-4 py-3.5">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {isLoading ? (
                  <TableStateRow colSpan={6} variant="loading" title="Loading evaluation appeals..." />
                ) : loadError ? (
                  <TableStateRow
                    colSpan={6}
                    variant="error"
                    title="Could not load evaluation appeals"
                    description={loadError}
                    onRetry={() => void fetchAppeals()}
                  />
                ) : appeals.length === 0 ? (
                  <TableStateRow
                    colSpan={6}
                    variant="empty"
                    title="No appeals found"
                    description="When students raise an appeal against an evaluation, it will appear here for faculty review."
                  />
                ) : (
                  appeals.map((item) => {
                    const maxQ = item.submission?.examQuestion?.marks ?? item.result.maximumMarks;
                    const displayMarks =
                      item.adjustedMarks !== null && item.adjustedMarks !== undefined
                        ? item.adjustedMarks
                        : item.previousMarks ?? 0;

                    return (
                      <tr key={item.id} className="hover:bg-surface-sunken/70 transition">
                        <td className="px-4 py-3.5">
                          <span className="font-bold text-ink-900 block">{item.student.name}</span>
                          <span className="font-mono text-body-sm text-brand-600">
                            {item.student.enrollments[0]?.rollNumber || item.student.studentCode}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-medium text-ink-900 block">{item.exam.title}</span>
                          <span className="text-body-sm text-ink-500">
                            {item.questionNumber ? `Question #${item.questionNumber}` : "Overall Result"} •{" "}
                            {item.exam.class.name}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm text-ink-700 max-w-xs">
                          <p className="line-clamp-2">{item.reason}</p>
                          {item.reviewComment && (
                            <p className="text-label text-ink-500 mt-0.5">
                              Faculty: {item.reviewComment}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums font-bold text-ink-900">
                          {displayMarks} / {maxQ}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge
                            variant={
                              item.status === "APPROVED"
                                ? "success"
                                : item.status === "REJECTED"
                                ? "danger"
                                : "warning"
                            }
                          >
                            {item.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1">
                          <Link
                            href={`/admin/results/${item.resultId}`}
                            title="Inspect Full Result"
                            className="inline-flex p-1.5 rounded-base text-brand-600 hover:bg-brand-50 transition"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                          {item.status === "PENDING" && (
                            <>
                              <button
                                onClick={() => openReviewModal(item, true)}
                                title="Approve & Update Marks"
                                className="p-1.5 rounded-base text-success-fg hover:bg-success-bg transition"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => openReviewModal(item, false)}
                                title="Reject Appeal"
                                className="p-1.5 rounded-base text-danger-fg hover:bg-danger-bg transition"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Review Modal */}
      <Modal
        isOpen={!!selectedAppeal}
        onClose={() => setSelectedAppeal(null)}
        title={isApproveMode ? "Approve Evaluation Appeal" : "Reject Evaluation Appeal"}
        description={`Student: ${selectedAppeal?.student.name} • ${selectedAppeal?.exam.title}`}
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          {errorMsg && (
            <div className="rounded-base bg-danger-bg border border-danger-border p-3 text-body-sm text-danger-fg">
              {errorMsg}
            </div>
          )}

          {selectedAppeal?.submission && (
            <div className="p-3 bg-surface-sunken rounded-control text-body-sm space-y-2">
              {selectedAppeal.submission.examQuestion?.questionSnapshot?.question?.text && (
                <div>
                  <span className="text-ink-500 font-semibold block">
                    Question #{selectedAppeal.questionNumber ?? ""}:
                  </span>
                  <p className="text-ink-900">
                    {selectedAppeal.submission.examQuestion.questionSnapshot.question.text}
                  </p>
                </div>
              )}
              <div>
                <span className="text-ink-500 font-semibold block">Student&apos;s Answer:</span>
                <p className="text-ink-900 whitespace-pre-wrap">
                  {selectedAppeal.submission.typedContent || "No written answer recorded."}
                </p>
              </div>
              {selectedAppeal.submission.aiEvaluations[0] && (
                <div>
                  <span className="text-brand-700 font-semibold block">
                    AI Evaluation ({selectedAppeal.submission.aiEvaluations[0].proposedMarks} /{" "}
                    {selectedAppeal.submission.aiEvaluations[0].maxMarks}):
                  </span>
                  <p className="text-ink-700">
                    {selectedAppeal.submission.aiEvaluations[0].positiveFeedback}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="p-3 bg-warning-bg/50 border border-warning-border rounded-control text-body-sm space-y-1">
            <span className="text-warning-fg font-semibold">Student&apos;s Appeal Reason:</span>
            <p className="text-ink-900 font-medium">{selectedAppeal?.reason}</p>
          </div>

          {isApproveMode && selectedAppeal?.submission && (
            <div className="space-y-1.5">
              <label className="block text-body-sm font-semibold text-ink-700">
                Updated Marks (Max {selectedAppeal.submission.examQuestion?.marks ?? 0}) *
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={selectedAppeal.submission.examQuestion?.marks ?? undefined}
                value={adjustedMarks}
                onChange={(e) => setAdjustedMarks(e.target.value)}
                className="h-10 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-900 tabular-nums focus:border-brand-600 focus:outline-none"
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">
              Faculty Review Remark *
            </label>
            <textarea
              rows={3}
              placeholder="Explain your final decision to the student..."
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              className="w-full rounded-control border border-ink-300 bg-surface-raised p-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
              required
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedAppeal(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className={
                isApproveMode
                  ? "bg-success-fg hover:bg-success-fg"
                  : "bg-danger-fg hover:bg-danger-fg"
              }
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              {isApproveMode ? "Approve & Update Marks" : "Confirm Rejection"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
