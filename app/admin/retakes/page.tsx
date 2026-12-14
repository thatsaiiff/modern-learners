"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { RotateCcw, Clock, CheckCircle2, XCircle } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

interface RetakeItem {
  id: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedAt: string;
  reviewedAt: string | null;
  reviewComment: string | null;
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
  reviewer: { name: string } | null;
}

export default function AdminRetakesPage() {
  const toast = useToast();
  const [requests, setRequests] = useState<RetakeItem[]>([]);
  const [statusTab, setStatusTab] = useState<"all" | "PENDING" | "APPROVED" | "REJECTED">("all");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Action & Decision inspection modals
  const [selectedRequest, setSelectedRequest] = useState<RetakeItem | null>(null);
  const [isApproveMode, setIsApproveMode] = useState(true);
  const [reviewComment, setReviewComment] = useState("");
  const [additionalAttempts, setAdditionalAttempts] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [decisionDetail, setDecisionDetail] = useState<RetakeItem | null>(null);

  const fetchRequests = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/retakes");
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load retake requests.");
      }
      setLoadError(null);
      setRequests(data.requests || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load retake requests.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.status === "PENDING") pending += 1;
      else if (r.status === "APPROVED") approved += 1;
      else if (r.status === "REJECTED") rejected += 1;
    }
    return { total: requests.length, pending, approved, rejected };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (statusTab !== "all" && req.status !== statusTab) return false;
      if (classFilter !== "all" && !req.exam.class.name.includes(classFilter)) return false;
      if (!q) return true;
      return (
        req.student.name.toLowerCase().includes(q) ||
        req.student.studentCode.toLowerCase().includes(q) ||
        req.exam.title.toLowerCase().includes(q) ||
        req.reason.toLowerCase().includes(q)
      );
    });
  }, [requests, statusTab, classFilter, search]);

  const openReviewModal = (req: RetakeItem, approve: boolean) => {
    setSelectedRequest(req);
    setIsApproveMode(approve);
    setReviewComment("");
    setAdditionalAttempts(1);
    setErrorMsg(null);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;
    setErrorMsg(null);

    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/admin/retakes/${selectedRequest.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved: isApproveMode,
          reviewComment: reviewComment.trim() || undefined,
          additionalAttempts: isApproveMode ? additionalAttempts : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Review submission failed.");
        setIsSubmitting(false);
        return;
      }

      toast.success(
        isApproveMode ? "Retake approved" : "Retake rejected",
        `${selectedRequest.student.name} · ${selectedRequest.exam.title}`,
      );
      setIsSubmitting(false);
      setSelectedRequest(null);
      void fetchRequests();
    } catch {
      setErrorMsg("Network error during review.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* V4 Header (Figma 27-1675 / 27-1905) */}
      <AdminPageHeader
        backHref="/admin/results"
        backLabel="Back to results"
        title="Retake requests"
        subtitle="Review student requests and grant additional examination attempts."
      />

      {/* KPI Strip */}
      <AdminKpiGrid
        columns={4}
        items={[
          { label: "Total requests", value: counts.total, icon: <RotateCcw className="h-4 w-4" /> },
          {
            label: "Pending",
            value: counts.pending,
            accent: counts.pending > 0 ? "gold" : "default",
            icon: <Clock className="h-4 w-4" />,
          },
          {
            label: "Approved",
            value: counts.approved,
            accent: "success",
            icon: <CheckCircle2 className="h-4 w-4" />,
          },
          {
            label: "Rejected",
            value: counts.rejected,
            accent: counts.rejected > 0 ? "danger" : "default",
            icon: <XCircle className="h-4 w-4" />,
          },
        ]}
      />

      {/* Review Queue Tabs */}
      <AdminTabs
        activeId={statusTab}
        onChange={(id) => setStatusTab(id as typeof statusTab)}
        tabs={[
          { id: "all", label: "All", count: counts.total },
          { id: "PENDING", label: "Pending", count: counts.pending },
          { id: "APPROVED", label: "Approved", count: counts.approved },
          { id: "REJECTED", label: "Rejected", count: counts.rejected },
        ]}
      />

      {/* Search & Filters */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search student, exam or reason..."
        selects={[
          {
            id: "class",
            label: "Class",
            value: classFilter,
            onChange: setClassFilter,
            options: [
              { value: "all", label: "All classes" },
              { value: "6", label: "Class 6" },
              { value: "7", label: "Class 7" },
              { value: "8", label: "Class 8" },
              { value: "9", label: "Class 9" },
              { value: "10", label: "Class 10" },
            ],
          },
        ]}
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${filteredRequests.length} request${filteredRequests.length === 1 ? "" : "s"}`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
        }}
      />

      {/* Retake Queue Container */}
      <div className="ml-adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Retake queue</h2>
          <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {filteredRequests.length} item{filteredRequests.length === 1 ? "" : "s"}
          </span>
        </div>

        {isLoading ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <tbody>
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[var(--adm-muted)]">
                    Loading retake requests...
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : loadError ? (
          <ErrorState
            title="Could not load retake requests"
            description={loadError}
            onRetry={() => void fetchRequests()}
            retryLabel="Retry"
          />
        ) : filteredRequests.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1.5">
            <RotateCcw className="h-7 w-7 mx-auto text-[var(--adm-muted)]" aria-hidden="true" />
            <p className="text-[14px] font-semibold text-[var(--adm-ink)]">No retake requests found</p>
            <p className="text-[12px] text-[var(--adm-muted)]">
              When students request an additional exam attempt, it appears here.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop 6-Column Table (Figma 27-1675) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Examination</th>
                    <th scope="col" className="px-4 py-3">Reason</th>
                    <th scope="col" className="px-4 py-3">Requested</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((req) => (
                    <tr key={req.id} className="ml-adm-row">
                      <td className="px-4 py-3.5">
                        <span className="font-semibold text-[var(--adm-ink)] block">
                          {req.student.name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--adm-muted)] tabular-nums">
                          {req.student.enrollments[0]?.rollNumber || req.student.studentCode}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 max-w-xs">
                        <span className="font-medium text-[var(--adm-ink)] block truncate">
                          {req.exam.title}
                        </span>
                        <span className="text-[11px] text-[var(--adm-muted)]">
                          {req.exam.class.name} · {req.exam.subject.name}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] max-w-xs truncate">
                        {req.reason}
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] tabular-nums">
                        {new Date(req.requestedAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        <AdminStatusPill
                          tone={
                            req.status === "APPROVED"
                              ? "success"
                              : req.status === "REJECTED"
                                ? "danger"
                                : "gold"
                          }
                        >
                          {req.status.charAt(0) + req.status.slice(1).toLowerCase()}
                        </AdminStatusPill>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminRecordActionMenu
                          contextTitle={req.student.name}
                          contextSubtitle={req.exam.title}
                          actions={
                            req.status === "PENDING"
                              ? [
                                  {
                                    id: "approve",
                                    label: "Approve retake",
                                    onClick: () => openReviewModal(req, true),
                                  },
                                  {
                                    id: "reject",
                                    label: "Reject retake",
                                    destructive: true,
                                    onClick: () => openReviewModal(req, false),
                                  },
                                ]
                              : [
                                  {
                                    id: "decision",
                                    label: "View decision",
                                    onClick: () => setDecisionDetail(req),
                                  },
                                ]
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Vertical Review Cards (Figma 27-1905) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {filteredRequests.map((req) => (
                <div key={req.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--adm-ink)] truncate">
                        {req.student.name}
                      </p>
                      <p className="text-[12px] text-[var(--adm-muted)] truncate">
                        {req.exam.title}
                      </p>
                    </div>
                    <AdminStatusPill
                      tone={
                        req.status === "APPROVED"
                          ? "success"
                          : req.status === "REJECTED"
                            ? "danger"
                            : "gold"
                      }
                    >
                      {req.status.charAt(0) + req.status.slice(1).toLowerCase()}
                    </AdminStatusPill>
                  </div>

                  <p className="text-[12px] text-[var(--adm-muted)] line-clamp-2">{req.reason}</p>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                      {new Date(req.requestedAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    {req.status === "PENDING" ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openReviewModal(req, true)}
                          className="ml-adm-btn-primary min-h-[44px] px-3 text-[12px]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => openReviewModal(req, false)}
                          className="ml-adm-btn-secondary min-h-[44px] px-3 text-[12px]"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDecisionDetail(req)}
                        className="min-h-[44px] inline-flex items-center text-[12px] font-semibold text-[var(--adm-gold)]"
                      >
                        View decision →
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Approve / Reject Confirmation Modal */}
      <Modal
        isOpen={!!selectedRequest}
        onClose={() => !isSubmitting && setSelectedRequest(null)}
        title={isApproveMode ? "Approve retake request" : "Reject retake request"}
        description={`${selectedRequest?.student.name ?? ""} · ${selectedRequest?.exam.title ?? ""}`}
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          {errorMsg && (
            <div className="rounded-[10px] border border-[var(--adm-danger-border)] bg-[var(--adm-danger-bg)] p-3 text-[12px] text-[var(--adm-danger-fg)]">
              {errorMsg}
            </div>
          )}

          <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3 text-[12px] space-y-1">
            <span className="font-semibold text-[var(--adm-muted)]">Student&apos;s reason</span>
            <p className="text-[var(--adm-ink)]">{selectedRequest?.reason}</p>
          </div>

          {isApproveMode && (
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[var(--adm-ink)]">
                Additional attempts granted
              </label>
              <select
                value={additionalAttempts}
                onChange={(e) => setAdditionalAttempts(parseInt(e.target.value, 10))}
                className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3 text-[13px] text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
              >
                <option value={1}>+1 Attempt</option>
                <option value={2}>+2 Attempts</option>
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[12px] font-semibold text-[var(--adm-ink)]">
              Teacher remark (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Approved for revision attempt..."
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3 text-[13px] text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedRequest(null)}
              className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-4 text-[13px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="ml-adm-btn-primary inline-flex min-h-[44px] items-center px-4 text-[13px]"
            >
              {isApproveMode ? "Confirm approval" : "Confirm rejection"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reviewed Decision Read-only Detail Modal */}
      <Modal
        isOpen={!!decisionDetail}
        onClose={() => setDecisionDetail(null)}
        title="Retake decision record"
        description={`${decisionDetail?.student.name ?? ""} · ${decisionDetail?.exam.title ?? ""}`}
      >
        {decisionDetail && (
          <div className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] pb-2.5">
              <span className="text-[var(--adm-muted)]">Decision</span>
              <AdminStatusPill tone={decisionDetail.status === "APPROVED" ? "success" : "danger"}>
                {decisionDetail.status}
              </AdminStatusPill>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] pb-2.5">
              <span className="text-[var(--adm-muted)]">Reviewed by</span>
              <span className="font-semibold text-[var(--adm-ink)]">
                {decisionDetail.reviewer?.name || "Administrator"}
              </span>
            </div>
            {decisionDetail.reviewedAt && (
              <div className="flex items-center justify-between border-b border-[var(--adm-divider)] pb-2.5">
                <span className="text-[var(--adm-muted)]">Reviewed on</span>
                <span className="tabular-nums text-[var(--adm-ink)]">
                  {new Date(decisionDetail.reviewedAt).toLocaleString("en-IN")}
                </span>
              </div>
            )}
            <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3 space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-[var(--adm-muted)]">
                Student request
              </span>
              <p className="text-[var(--adm-ink)]">{decisionDetail.reason}</p>
            </div>
            {decisionDetail.reviewComment && (
              <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3 space-y-1">
                <span className="text-[11px] uppercase tracking-wider text-[var(--adm-muted)]">
                  Reviewer remark
                </span>
                <p className="text-[var(--adm-ink)]">{decisionDetail.reviewComment}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
