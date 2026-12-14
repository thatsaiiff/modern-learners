"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Upload, BookOpen, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminPaginationFooter,
  AdminRecordActionMenu,
  AdminStatusPill,
} from "@/components/admin/v3-ui";

interface QuestionPaperItem {
  id: string;
  paperCode: string;
  title: string;
  description: string | null;
  class: { classNumber: number; name: string };
  subject: { name: string; code: string };
  chapter: string | null;
  topic: string | null;
  totalQuestions: number;
  totalMarks: number;
  sourceType: string;
  status: "ACTIVE" | "ARCHIVED";
  createdAt: string;
  creator: { name: string } | null;
  _count: {
    paperQuestions: number;
    exams: number;
  };
}

export default function QuestionPapersLibraryPage() {
  const toast = useToast();
  const [papers, setPapers] = useState<QuestionPaperItem[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchPapers = useCallback(
    async (page = 1) => {
      try {
        setIsLoading(true);
        const params = new URLSearchParams({
          page: page.toString(),
          limit: "20",
        });

        if (search.trim()) params.append("search", search.trim());
        if (classFilter !== "all") params.append("classNumber", classFilter);
        if (subjectFilter !== "all") params.append("subjectCode", subjectFilter);

        const res = await fetch(`/api/papers?${params.toString()}`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.error || "Could not load papers.");
        }

        setLoadError(null);
        setPapers(data.papers);
        setPagination(data.pagination);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load question papers.");
      } finally {
        setIsLoading(false);
      }
    },
    [search, classFilter, subjectFilter],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchPapers(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchPapers]);

  const handleDuplicate = async (paperId: string, paperCode: string) => {
    try {
      const res = await fetch(`/api/papers/${paperId}/duplicate`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Duplicated paper ${paperCode}`);
        void fetchPapers(pagination.page);
      } else {
        toast.error("Could not duplicate paper", data.error || "Please try again.");
      }
    } catch {
      toast.error("Network error", "Check your connection and try again.");
    }
  };

  const handleArchive = async (paperId: string, paperCode: string) => {
    try {
      const res = await fetch(`/api/papers/${paperId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Paper ${paperCode} archived`);
        void fetchPapers(pagination.page);
      } else {
        toast.error("Could not archive paper", data.error || "Please try again.");
      }
    } catch {
      toast.error("Network error", "Check your connection and try again.");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-1588 / 2-1875) */}
      <AdminPageHeader
        title="Question papers"
        subtitle="Curated reusable question papers with permanent IDs (QP-XXXXXX)."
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
            <span>Import HTML paper</span>
          </Link>
        }
      />

      {/* Shared Search & Filter Toolbar + Mobile Sheet */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by title, topic or paper code (QP-000001)..."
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
            id: "subject",
            label: "Subject",
            value: subjectFilter,
            onChange: setSubjectFilter,
            options: [
              { value: "all", label: "All subjects" },
              { value: "PHY", label: "Physics" },
              { value: "MAT", label: "Mathematics" },
              { value: "CHEM", label: "Chemistry" },
              { value: "BIO", label: "Biology" },
              { value: "COMP", label: "Computer Applications" },
            ],
          },
        ]}
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${subjectFilter === "all" ? "All subjects" : subjectFilter} (${pagination.total})`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
          setSubjectFilter("all");
        }}
      />

      {/* Paper Library Card */}
      <div className="ml-adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Paper library</h2>
          <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {pagination.total} paper{pagination.total === 1 ? "" : "s"}
          </span>
        </div>

        {isLoading ? (
          <LoadingState label="Loading question papers..." className="py-12" />
        ) : loadError ? (
          <ErrorState
            title="Could not load question papers"
            description={loadError}
            onRetry={() => void fetchPapers(1)}
            retryLabel="Retry"
          />
        ) : papers.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6 text-[var(--adm-muted)]" aria-hidden="true" />}
            title="No question papers found"
            description="Import an HTML paper to create your first reusable question paper."
            action={
              <Link
                href="/admin/exams/import"
                className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-2 px-4 text-[13px]"
              >
                <Upload className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                <span>Import HTML paper</span>
              </Link>
            }
          />
        ) : (
          <>
            {/* Mobile Vertical Cards (< md) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {papers.map((p) => (
                <div key={p.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-bold text-[var(--adm-gold)] tabular-nums">
                          {p.paperCode}
                        </span>
                        <AdminStatusPill>Class {p.class.classNumber}</AdminStatusPill>
                        <span className="text-[12px] font-medium text-[var(--adm-muted)]">
                          {p.subject.name}
                        </span>
                      </div>
                      <h3 className="text-[14px] font-bold text-[var(--adm-ink)] leading-snug">
                        {p.title}
                      </h3>
                      {p.chapter && (
                        <p className="text-[12px] text-[var(--adm-muted)]">{p.chapter}</p>
                      )}
                    </div>
                    <AdminRecordActionMenu
                      contextTitle={p.title}
                      contextSubtitle={`${p.paperCode} · Class ${p.class.classNumber} ${p.subject.name}`}
                      actions={[
                        { id: "view", label: "View paper", href: `/admin/papers/${p.id}` },
                        {
                          id: "create-exam",
                          label: "Create examination",
                          href: `/admin/papers/${p.id}/create-exam`,
                        },
                        {
                          id: "duplicate",
                          label: "Duplicate paper",
                          onClick: () => void handleDuplicate(p.id, p.paperCode),
                        },
                        {
                          id: "archive",
                          label: "Archive paper...",
                          destructive: true,
                          confirmLabel: "Tap again to archive paper",
                          onClick: () => void handleArchive(p.id, p.paperCode),
                        },
                      ]}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-[12px] text-[var(--adm-muted)] tabular-nums">
                    <span>{p.totalQuestions} Qs</span>
                    <span>·</span>
                    <span>{p.totalMarks} marks</span>
                    <span>·</span>
                    <span>{p._count.exams} exam(s)</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md, 7 columns matching Figma 2-1588) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Paper code</th>
                    <th scope="col" className="px-4 py-3">Title</th>
                    <th scope="col" className="px-4 py-3">Class / subject</th>
                    <th scope="col" className="px-4 py-3">Questions</th>
                    <th scope="col" className="px-4 py-3">Marks</th>
                    <th scope="col" className="px-4 py-3">Exams</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {papers.map((p) => (
                    <tr key={p.id} className="ml-adm-row">
                      <td className="px-4 py-3.5 font-mono text-[12px] font-bold text-[var(--adm-gold)] tabular-nums">
                        {p.paperCode}
                      </td>
                      <td className="px-4 py-3.5 max-w-sm">
                        <span className="font-semibold text-[var(--adm-ink)] block truncate">
                          {p.title}
                        </span>
                        {p.chapter && (
                          <span className="text-[11px] text-[var(--adm-muted)] block truncate">
                            {p.chapter}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <AdminStatusPill>Class {p.class.classNumber}</AdminStatusPill>
                          <span className="text-[12px] text-[var(--adm-muted)]">{p.subject.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)] tabular-nums">
                        {p.totalQuestions}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)] tabular-nums">
                        {p.totalMarks}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--adm-muted)] tabular-nums">
                        {p._count.exams}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminRecordActionMenu
                          contextTitle={p.title}
                          contextSubtitle={`${p.paperCode} · Class ${p.class.classNumber}`}
                          actions={[
                            { id: "view", label: "View paper", href: `/admin/papers/${p.id}` },
                            {
                              id: "create-exam",
                              label: "Create examination",
                              href: `/admin/papers/${p.id}/create-exam`,
                            },
                            {
                              id: "duplicate",
                              label: "Duplicate paper",
                              onClick: () => void handleDuplicate(p.id, p.paperCode),
                            },
                            {
                              id: "archive",
                              label: "Archive paper...",
                              destructive: true,
                              confirmLabel: "Confirm archive paper",
                              onClick: () => void handleArchive(p.id, p.paperCode),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <AdminPaginationFooter
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              limit={pagination.limit}
              onPageChange={(next) => void fetchPapers(next)}
            />
          </>
        )}
      </div>
    </div>
  );
}
