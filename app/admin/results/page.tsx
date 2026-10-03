"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Award,
  Search,
  RotateCcw,
  Eye,
  ChevronLeft,
  ChevronRight,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { presentResultStatus } from "@/lib/result-status";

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
  // B2: precise pending-review filter, derived from the canonical subjective
  // review state rather than isOfficial.
  const [pendingReviewFilter, setPendingReviewFilter] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  /**
   * Load failure, surfaced rather than swallowed.
   *
   * This previously did `console.error(...)` and nothing else, so a failed
   * request rendered an empty table that looked exactly like "no results yet" —
   * an admin would conclude there was nothing to review when in fact the list
   * could not be fetched. A silent failure is worse than a loud one here,
   * because the conclusion drawn from it is wrong.
   */
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchResults = useCallback(async (page = 1) => {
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
  }, [search, classFilter, passedFilter, statusFilter, pendingReviewFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchResults(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchResults]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <Award className="h-6 w-6 mr-2 text-brand-600" />
            Examination Results
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Evaluated student attempts, score breakdowns, grades and attempt histories
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Link href="/admin/retakes">
            <Button variant="outline" size="sm" className="space-x-1.5 text-warning-fg border-warning-border hover:bg-warning-bg">
              <RotateCcw className="h-4 w-4 text-warning-fg" />
              <span>Retake Requests</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-ink-400" />
            <input
              type="text"
              placeholder="Search by student name or roll number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-11 pl-10 pr-4 rounded-base border border-ink-300 text-body focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-11 rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Classes</option>
              <option value="6">Class 6</option>
              <option value="7">Class 7</option>
              <option value="8">Class 8</option>
              <option value="9">Class 9</option>
              <option value="10">Class 10</option>
            </select>

            <select
              value={passedFilter}
              onChange={(e) => setPassedFilter(e.target.value)}
              className="h-11 rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Outcomes</option>
              <option value="true">Passed (≥80%)</option>
              <option value="false">Needs Improvement</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="VOIDED">Voided Only</option>
            </select>

            <label className="inline-flex h-11 items-center gap-2 rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm font-semibold text-ink-700">
              <input
                type="checkbox"
                checked={pendingReviewFilter}
                onChange={(e) => setPendingReviewFilter(e.target.checked)}
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              />
              Pending review only
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Results Table */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body font-bold text-ink-900">
            Total Results: {pagination.total}
          </CardTitle>
          {pagination.total > 0 && (
            <span className="text-body-sm text-ink-400">
              Page {pagination.page} of {pagination.totalPages}
            </span>
          )}
        </CardHeader>
        <CardContent className="p-0">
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
              icon={<BookOpen className="h-6 w-6 text-ink-300" aria-hidden="true" />}
              title="No results found"
              description="Completed exam attempts will automatically appear here."
            />
          ) : (
            <>
              {/* Mobile Result Cards (< md) */}
              <div className="md:hidden divide-y divide-ink-100">
                {results.map((r) => (
                  <div key={r.id} className="p-4 space-y-2.5 hover:bg-surface-sunken/70 transition">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center space-x-2">
                          <h4 className="font-bold text-body text-ink-900 truncate">{r.studentName}</h4>
                          {/*
                            One precedence chain, shared with the detail view.
                            VOIDED > PENDING > CORRECTED > PASS/FAIL, so a
                            provisional mark can never be presented under a green
                            Pass badge.
                          */}
                          <Badge variant={presentResultStatus(r).variant}>
                            {presentResultStatus(r).label}
                          </Badge>
                        </div>
                        <p className="text-body-sm text-ink-500 font-mono tabular-nums">
                          Roll: {r.rollNumber} • ID: <span className="text-brand-600 font-bold">{r.studentCode}</span>
                        </p>
                        <p className="text-body-sm text-ink-700 font-medium">
                          {r.examTitle} ({r.className} • {r.subjectName})
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-black text-body text-ink-900 block tabular-nums">
                          {r.rawMarks}/{r.maximumMarks}
                        </span>
                        <span className="text-body-sm font-bold text-brand-700 block tabular-nums">
                          {r.percentage}% • {r.grade}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-ink-100">
                      <span className="text-label text-ink-400">
                        {new Date(r.submittedAt).toLocaleDateString()} • Att #{r.attemptNumber}
                      </span>
                      <Link href={`/admin/results/${r.id}`}>
                        <Button size="sm" variant="outline" className="h-9 px-3 text-body-sm space-x-1">
                          <Eye className="h-3.5 w-3.5 text-brand-600" />
                          <span>View Review</span>
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
                  <thead className="bg-surface-sunken text-body-sm font-bold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                    <tr>
                      <th scope="col" className="px-4 py-3.5">Student</th>
                      <th scope="col" className="px-4 py-3.5">Roll No</th>
                      <th scope="col" className="px-4 py-3.5">Exam</th>
                      <th scope="col" className="px-4 py-3.5">Score</th>
                      <th scope="col" className="px-4 py-3.5">Percentage</th>
                      <th scope="col" className="px-4 py-3.5">Grade</th>
                      <th scope="col" className="px-4 py-3.5">Outcome</th>
                      <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {results.map((r) => (
                      <tr key={r.id} className="hover:bg-surface-sunken/70 transition">
                        <td className="px-4 py-3.5">
                          <span className="font-bold text-ink-900 block">{r.studentName}</span>
                          <span className="font-mono text-body-sm text-brand-600">{r.studentCode}</span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-body-sm font-medium text-ink-700 tabular-nums">
                          {r.rollNumber}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-medium text-ink-900 block">{r.examTitle}</span>
                          <span className="text-body-sm text-ink-400">
                            {r.className} • {r.subjectName} • Att #{r.attemptNumber}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-black text-ink-900 tabular-nums">
                          {r.rawMarks} / {r.maximumMarks}
                        </td>
                        <td className="px-4 py-3.5 font-bold text-brand-700 tabular-nums">{r.percentage}%</td>
                        <td className="px-4 py-3.5 font-semibold text-ink-900">{r.grade}</td>
                        <td className="px-4 py-3.5">
                          {/*
                            Same precedence chain as the mobile card. VOIDED >
                            PENDING > CORRECTED > PASS/FAIL, so a provisional mark
                            is never shown under a green Pass.
                          */}
                          <Badge variant={presentResultStatus(r).variant}>
                            {presentResultStatus(r).label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <Link href={`/admin/results/${r.id}`}>
                            <button aria-label="View Result Details & Review"
                              title="View Result Details & Review"
                              className="p-2 rounded-base text-ink-500 hover:text-brand-600 hover:bg-brand-50 transition min-h-11 min-w-11"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="p-4 border-t border-ink-100 flex items-center justify-between">
              <span className="text-body-sm text-ink-500">
                Showing {(pagination.page - 1) * pagination.limit + 1} to{" "}
                {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
                {pagination.total} results
              </span>
              <div className="flex space-x-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagination.page <= 1}
                  onClick={() => fetchResults(pagination.page - 1)}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" /> Prev
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => fetchResults(pagination.page + 1)}
                >
                  Next <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
