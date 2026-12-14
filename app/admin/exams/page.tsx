"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { Upload, Plus, BookOpen, Sparkles } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
} from "@/components/admin/v3-ui";

interface ExamItem {
  id: string;
  title: string;
  class: { classNumber: number; name: string };
  subject: { name: string; code: string };
  chapter: { name: string } | null;
  durationMinutes: number;
  totalMarks: number;
  passingPercentage: number;
  status: "DRAFT" | "PUBLISHED" | "ACTIVE" | "CLOSED" | "ARCHIVED";
  createdAt: string;
  _count: {
    examQuestions: number;
    assignments: number;
    attempts: number;
  };
}

export default function ExamsListPage() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchExams = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (classFilter !== "all") params.append("classNumber", classFilter);

      const res = await fetch(`/api/exams?${params.toString()}`);
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load exams.");
      }

      setLoadError(null);
      setExams(data.exams);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load exams.");
    } finally {
      setIsLoading(false);
    }
  }, [classFilter]);

  useEffect(() => {
    void fetchExams();
  }, [fetchExams]);

  const filteredExams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exams.filter((e) => {
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.subject.name.toLowerCase().includes(q) ||
        (e.chapter?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [exams, search, statusFilter]);

  const statusTone = (status: ExamItem["status"]) =>
    status === "ACTIVE"
      ? "success"
      : status === "PUBLISHED"
        ? "gold"
        : status === "CLOSED"
          ? "danger"
          : "neutral";

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-2356 / 2-2622) */}
      <AdminPageHeader
        title="Examinations"
        subtitle="Browse created, imported and assigned assessment papers."
        primaryAction={
          <Link
            href="/admin/exams/generate"
            className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Generate from topics / text</span>
          </Link>
        }
        secondaryAction={
          <Link
            href="/admin/exams/import"
            className="ml-adm-btn-secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <Upload className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <span>Import HTML exam</span>
          </Link>
        }
      />

      {/* Shared Search & Filter Bar */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search examination, chapter or subject..."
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
            id: "status",
            label: "Status",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: "all", label: "All statuses" },
              { value: "ACTIVE", label: "Active" },
              { value: "PUBLISHED", label: "Published" },
              { value: "DRAFT", label: "Draft" },
              { value: "CLOSED", label: "Closed" },
            ],
          },
        ]}
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${statusFilter === "all" ? "All statuses" : statusFilter.toLowerCase()} (${filteredExams.length})`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
          setStatusFilter("all");
        }}
      />

      {/* Available Exams Table & Mobile Stack */}
      <div className="ml-adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Available exams</h2>
          <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {filteredExams.length} exam{filteredExams.length === 1 ? "" : "s"}
          </span>
        </div>

        {isLoading ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <tbody>
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[var(--adm-muted)]">
                    Loading exams...
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : loadError ? (
          <ErrorState
            title="Could not load exams"
            description={loadError}
            onRetry={() => void fetchExams()}
            retryLabel="Retry"
          />
        ) : filteredExams.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <BookOpen className="h-7 w-7 mx-auto text-[var(--adm-muted)]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[14px] text-[var(--adm-ink)]">No exams found</p>
              <p className="text-[12px] text-[var(--adm-muted)] mt-0.5">
                Import an HTML question paper to create your first exam.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/admin/exams/generate"
                className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Generate from topics / text</span>
              </Link>
              <Link
                href="/admin/exams/import"
                className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
              >
                <Plus className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                <span>Import HTML exam</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table (7 columns matching Figma 2-2356) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Examination</th>
                    <th scope="col" className="px-4 py-3">Class / subject</th>
                    <th scope="col" className="px-4 py-3">Questions</th>
                    <th scope="col" className="px-4 py-3">Marks</th>
                    <th scope="col" className="px-4 py-3">Duration</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExams.map((exam) => (
                    <tr key={exam.id} className="ml-adm-row">
                      <td className="px-4 py-3.5 max-w-sm">
                        <span className="font-semibold text-[var(--adm-ink)] block truncate">
                          {exam.title}
                        </span>
                        {exam.chapter && (
                          <span className="text-[11px] text-[var(--adm-muted)] block truncate">
                            {exam.chapter.name}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <AdminStatusPill>Class {exam.class.classNumber}</AdminStatusPill>
                          <span className="text-[12px] text-[var(--adm-muted)]">
                            {exam.subject.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)] tabular-nums">
                        {exam._count.examQuestions} Qs
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)] tabular-nums">
                        {exam.totalMarks}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--adm-muted)] tabular-nums">
                        {exam.durationMinutes} min
                      </td>
                      <td className="px-4 py-3.5">
                        <AdminStatusPill tone={statusTone(exam.status)}>
                          {exam.status.charAt(0) + exam.status.slice(1).toLowerCase()}
                        </AdminStatusPill>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminRecordActionMenu
                          contextTitle={exam.title}
                          contextSubtitle={`Class ${exam.class.classNumber} · ${exam.subject.name}`}
                          actions={[
                            {
                              id: "view",
                              label: "View exam & questions",
                              href: `/admin/exams/${exam.id}`,
                            },
                            {
                              id: "assign",
                              label: "Assign to students",
                              href: `/admin/exams/${exam.id}/assign`,
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Vertical Cards (Figma 2-2622) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {filteredExams.map((exam) => (
                <div key={exam.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminStatusPill>Class {exam.class.classNumber}</AdminStatusPill>
                        <AdminStatusPill tone={statusTone(exam.status)}>
                          {exam.status.charAt(0) + exam.status.slice(1).toLowerCase()}
                        </AdminStatusPill>
                      </div>
                      <h3 className="text-[14px] font-bold text-[var(--adm-ink)] leading-snug">
                        {exam.title}
                      </h3>
                      <p className="text-[12px] text-[var(--adm-muted)]">
                        {exam.subject.name}
                        {exam.chapter ? ` · ${exam.chapter.name}` : ""}
                      </p>
                    </div>
                    <AdminRecordActionMenu
                      contextTitle={exam.title}
                      contextSubtitle={`Class ${exam.class.classNumber} · ${exam.subject.name}`}
                      actions={[
                        {
                          id: "view",
                          label: "View exam & questions",
                          href: `/admin/exams/${exam.id}`,
                        },
                        {
                          id: "assign",
                          label: "Assign to students",
                          href: `/admin/exams/${exam.id}/assign`,
                        },
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-3 text-[12px] text-[var(--adm-muted)] tabular-nums">
                    <span>{exam._count.examQuestions} Qs</span>
                    <span>·</span>
                    <span>{exam.totalMarks} marks</span>
                    <span>·</span>
                    <span>{exam.durationMinutes} min</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
