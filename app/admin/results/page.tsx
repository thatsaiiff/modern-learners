"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { RotateCcw, BookOpen } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { presentResultStatus } from "@/lib/result-status";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminPaginationFooter,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

interface ResultRow {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  rollNumber: string;
  className: string;
  subjectName: string;
  examId: string;
  examTitle: string;
  rawMarks: number;
  maximumMarks: number;
  percentage: number;
  grade: string;
  performanceLabel: string;
  passed: boolean;
  attemptNumber: number;
  isOfficial: boolean;
  pendingSubjectiveReviewCount: number;
  status: "ACTIVE" | "VOIDED";
  correctionReason?: string | null;
  submittedAt: string;
}

export default function AdminResultsPage() {
  const [results, setResults] = useState<ResultRow[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [passedFilter, setPassedFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pendingReviewFilter, setPendingReviewFilter] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchResults = useCallback(
    async (page = 1) => {
      try {
        setIsLoading(true);
        const params = new URLSearchParams({
          page: page.toString(),
          limit: "20",
        });

        if (search.trim()) params.append("search", search.trim());
        if (classFilter !== "all") params.append("classNumber", classFilter);
        if (passedFilter !== "all") params.append("passed", passedFilter);
        if (statusFilter !== "all") params.append("status", statusFilter);
        if (pendingReviewFilter) params.append("pendingReview", "true");

        const res = await fetch(`/api/results?${params.toString()}`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.error || "Could not load results.");
        }

        setLoadError(null);
        setResults(data.results);
        setPagination(data.pagination);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load results.");
      } finally {
        setIsLoading(false);
      }
    },
    [search, classFilter, passedFilter, statusFilter, pendingReviewFilter],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchResults(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchResults]);

  const outcomeTone = (r: ResultRow) => {
    const v = presentResultStatus(r).variant;
    return v === "success" ? "success" : v === "danger" ? "danger" : v === "warning" ? "warning" : "neutral";
  };

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-2728 / 2-3020 — dark secondary Retake requests CTA) */}
      <AdminPageHeader
        title="Results"
        subtitle="Evaluated attempts, pending reviews, score breakdowns and mark corrections."
        secondaryAction={
          <Link
            href="/admin/retakes"
            className="ml-adm-btn-secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-3.5 text-[13px]"
          >
            <RotateCcw className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <span>Retake requests</span>
          </Link>
        }
      />

      {/* Underline Tabs: All results | Pending review */}
      <AdminTabs
        activeId={pendingReviewFilter ? "pending" : "all"}
        onChange={(id) => setPendingReviewFilter(id === "pending")}
        tabs={[
          { id: "all", label: "All results" },
          { id: "pending", label: "Pending review" },
        ]}
      />

      {/* Shared Search & Filter Bar + Mobile Filter Sheet */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by student name or roll number..."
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
          {
            id: "outcome",
            label: "Outcome",
            value: passedFilter,
            onChange: setPassedFilter,
            options: [
              { value: "all", label: "All outcomes" },
              { value: "true", label: "Pass (≥80%)" },
              { value: "false", label: "Needs improvement" },
            ],
          },
          {
            id: "status",
            label: "Status",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: "all", label: "All statuses" },
              { value: "ACTIVE", label: "Active only" },
              { value: "VOIDED", label: "Voided only" },
            ],
          },
        ]}
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${pendingReviewFilter ? "Pending review" : "All results"} (${pagination.total})`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
          setPassedFilter("all");
          setStatusFilter("all");
          setPendingReviewFilter(false);
        }}
      />

      {/* Results Container */}
      <div className="ml-adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Student results</h2>
          <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {pagination.total} record{pagination.total === 1 ? "" : "s"}
          </span>
        </div>

        {isLoading ? (
          <LoadingState label="Loading results..." className="py-12" />
        ) : loadError ? (
          <ErrorState
            className="py-8"
            title="Could not load results"
            description={loadError}
            onRetry={() => void fetchResults(pagination.page)}
            retryLabel="Retry"
          />
        ) : results.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6 text-[var(--adm-muted)]" aria-hidden="true" />}
            title="No results found"
            description="Completed exam attempts will automatically appear here."
          />
        ) : (
          <>
            {/* Mobile Vertical Result Cards (Figma 2-3020) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {results.map((r) => {
                const statusMeta = presentResultStatus(r);
                return (
                  <div key={r.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-bold text-[var(--adm-ink)] truncate">
                          {r.studentName}
                        </p>
                        <p className="text-[11px] font-mono text-[var(--adm-muted)] tabular-nums">
                          {r.className} · {r.studentCode} · Roll {r.rollNumber}
                        </p>
                      </div>
                      <AdminStatusPill tone={outcomeTone(r)}>
                        {statusMeta.label}
                      </AdminStatusPill>
                    </div>

                    <p className="text-[12px] text-[var(--adm-muted)]">
                      {r.examTitle} · Attempt {r.attemptNumber}
                    </p>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="text-[15px] font-bold text-[var(--adm-ink)]">
                          {r.rawMarks} / {r.maximumMarks}
                        </span>
                        <span className="text-[12px] font-semibold text-[var(--adm-gold)]">
                          {r.percentage}%
                        </span>
                      </div>
                      <Link
                        href={`/admin/results/${r.id}`}
                        className="text-[12px] font-semibold text-[var(--adm-gold)] min-h-[44px] inline-flex items-center"
                      >
                        Review result →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (6 columns matching Figma 2-2728) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Examination</th>
                    <th scope="col" className="px-4 py-3">Score</th>
                    <th scope="col" className="px-4 py-3">Percentage</th>
                    <th scope="col" className="px-4 py-3">Outcome</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => {
                    const statusMeta = presentResultStatus(r);
                    return (
                      <tr key={r.id} className="ml-adm-row">
                        <td className="px-4 py-3.5">
                          <span className="font-semibold text-[var(--adm-ink)] block">
                            {r.studentName}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--adm-muted)] tabular-nums">
                            {r.className} · {r.studentCode}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 max-w-sm">
                          <span className="font-medium text-[var(--adm-ink)] block truncate">
                            {r.examTitle}
                          </span>
                          <span className="text-[11px] text-[var(--adm-muted)]">
                            {r.subjectName} · Attempt {r.attemptNumber}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-bold text-[var(--adm-ink)] tabular-nums">
                          {r.rawMarks} / {r.maximumMarks}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[var(--adm-gold)] tabular-nums">
                          {r.percentage}%
                        </td>
                        <td className="px-4 py-3.5">
                          <AdminStatusPill tone={outcomeTone(r)}>
                            {statusMeta.label}
                          </AdminStatusPill>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <AdminRecordActionMenu
                            contextTitle={r.studentName}
                            contextSubtitle={`${r.examTitle} · ${r.rawMarks}/${r.maximumMarks}`}
                            actions={[
                              {
                                id: "review",
                                label: "View review & correct marks",
                                href: `/admin/results/${r.id}`,
                              },
                              {
                                id: "student",
                                label: "Open student profile",
                                href: `/admin/students/${r.studentId}`,
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <AdminPaginationFooter
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              limit={pagination.limit}
              onPageChange={(next) => void fetchResults(next)}
            />
          </>
        )}
      </div>
    </div>
  );
}
