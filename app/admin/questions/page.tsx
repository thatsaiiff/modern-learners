"use client";

import React, { useState, useEffect, useCallback } from "react";
import { BookOpen, ChevronDown, ChevronUp } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminPaginationFooter,
  AdminRecordActionMenu,
  AdminStatusPill,
} from "@/components/admin/v3-ui";

interface QuestionOptionItem {
  id: string;
  optionKey: string;
  optionText: string;
  isCorrect: boolean;
}

interface QuestionItem {
  id: string;
  customId: string | null;
  questionType: string;
  difficulty: string;
  questionText: string;
  explanation: string | null;
  defaultMarks: number;
  class: { classNumber: number; name: string } | null;
  subject: { name: string; code: string } | null;
  chapter: { name: string } | null;
  topic: { name: string } | null;
  options: QuestionOptionItem[];
}

function formatQuestionType(type: string): string {
  return type
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatDifficulty(diff: string): string {
  return diff.charAt(0).toUpperCase() + diff.slice(1).toLowerCase();
}

export default function QuestionBankPage() {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchQuestions = useCallback(
    async (page = 1) => {
      try {
        setIsLoading(true);
        const params = new URLSearchParams({
          page: page.toString(),
          limit: "20",
        });

        if (search.trim()) params.append("search", search.trim());
        if (classFilter !== "all") params.append("classNumber", classFilter);
        if (typeFilter !== "all") params.append("questionType", typeFilter);
        if (difficultyFilter !== "all") params.append("difficulty", difficultyFilter);

        const res = await fetch(`/api/questions?${params.toString()}`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.error || "Could not load questions.");
        }

        setLoadError(null);
        setQuestions(data.questions);
        setPagination(data.pagination);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load questions.");
      } finally {
        setIsLoading(false);
      }
    },
    [search, classFilter, typeFilter, difficultyFilter],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchQuestions(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchQuestions]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-2013 / 2-2249 — no top-right CTA) */}
      <AdminPageHeader
        title="Question bank"
        subtitle="Browse curated questions across 7 assessment types, chapters and difficulty tiers."
      />

      {/* Shared Search & Filter Bar + Mobile Filter Sheet */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by keyword, topic or Question ID (PHY8-WEP-001)..."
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
            id: "type",
            label: "Question type",
            value: typeFilter,
            onChange: setTypeFilter,
            options: [
              { value: "all", label: "All types" },
              { value: "MCQ", label: "MCQ" },
              { value: "TRUE_FALSE", label: "True / False" },
              { value: "MULTIPLE_CORRECT", label: "Multiple Correct" },
              { value: "NUMERICAL", label: "Numerical" },
              { value: "FILL_IN_BLANK", label: "Fill in the Blank" },
              { value: "SHORT_ANSWER", label: "Short Answer" },
              { value: "LONG_ANSWER", label: "Long Answer" },
            ],
          },
          {
            id: "difficulty",
            label: "Difficulty",
            value: difficultyFilter,
            onChange: setDifficultyFilter,
            options: [
              { value: "all", label: "All difficulties" },
              { value: "EASY", label: "Easy" },
              { value: "MEDIUM", label: "Medium" },
              { value: "HARD", label: "Hard" },
            ],
          },
        ]}
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${typeFilter === "all" ? "All types" : formatQuestionType(typeFilter)} (${pagination.total})`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
          setTypeFilter("all");
          setDifficultyFilter("all");
        }}
      />

      {/* Count Header */}
      <div className="flex items-center justify-between text-[12px] text-[var(--adm-muted)] px-0.5">
        <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
          {pagination.total} question{pagination.total === 1 ? "" : "s"}
        </span>
        {pagination.totalPages > 1 && (
          <span className="tabular-nums">
            Page {pagination.page} of {pagination.totalPages}
          </span>
        )}
      </div>

      {/* Vertical Question Card Stack (Figma 2-2013) */}
      {isLoading ? (
        <LoadingState label="Loading questions..." className="py-12" />
      ) : loadError ? (
        <ErrorState
          title="Could not load questions"
          description={loadError}
          onRetry={() => void fetchQuestions(pagination.page)}
          retryLabel="Retry"
        />
      ) : questions.length === 0 ? (
        <div className="ml-adm-card py-12 px-4 text-center space-y-2">
          <BookOpen className="h-7 w-7 mx-auto text-[var(--adm-muted)]" aria-hidden="true" />
          <p className="text-[14px] font-semibold text-[var(--adm-ink)]">No questions found</p>
          <p className="text-[12px] text-[var(--adm-muted)]">
            Import an HTML exam paper to populate questions automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const expanded = Boolean(expandedIds[q.id]);
            const hasDetails = Boolean(q.explanation || (q.options && q.options.length > 0));

            return (
              <article key={q.id} className="ml-adm-card p-4 sm:p-5 space-y-3">
                {/* Top row: monospace ID left, marks right */}
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-mono font-semibold text-[var(--adm-muted)]">
                    {q.customId || `Q-${q.id.slice(0, 8)}`}
                  </span>
                  <span className="font-semibold text-[var(--adm-muted)] tabular-nums">
                    {q.defaultMarks} mark{q.defaultMarks === 1 ? "" : "s"}
                  </span>
                </div>

                {/* Crisp Ivory Question Stem */}
                <div
                  className="text-[14px] sm:text-[15px] font-medium text-[var(--adm-ink)] leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: q.questionText }}
                />

                {/* Metadata Pills Row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {q.class && <AdminStatusPill>Class {q.class.classNumber}</AdminStatusPill>}
                  {q.subject && <AdminStatusPill>{q.subject.name}</AdminStatusPill>}
                  <AdminStatusPill>{formatQuestionType(q.questionType)}</AdminStatusPill>
                  <AdminStatusPill
                    tone={
                      q.difficulty === "HARD"
                        ? "danger"
                        : q.difficulty === "MEDIUM"
                          ? "warning"
                          : "success"
                    }
                  >
                    {formatDifficulty(q.difficulty)}
                  </AdminStatusPill>
                </div>

                {/* Progressive Disclosure Details (Options & Explanation) */}
                {expanded && hasDetails && (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--adm-divider)] ml-adm-popover-in">
                    {q.options && q.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt) => (
                          <div
                            key={opt.id}
                            className={`rounded-[10px] border px-3 py-2 text-[12px] flex items-center justify-between gap-2 ${
                              opt.isCorrect
                                ? "border-transparent bg-[var(--adm-success-bg)] text-[var(--adm-success-fg)] font-semibold"
                                : "border-[var(--adm-border)] bg-[var(--adm-elevated)] text-[var(--adm-ink)]"
                            }`}
                          >
                            <span>
                              <strong>{opt.optionKey}.</strong> {opt.optionText}
                            </span>
                            {opt.isCorrect && <span className="text-[10px] uppercase">Correct</span>}
                          </div>
                        ))}
                      </div>
                    )}

                    {q.explanation && (
                      <p className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] p-3 text-[12px] text-[var(--adm-muted)] leading-relaxed">
                        <strong className="text-[var(--adm-ink)]">Explanation:</strong>{" "}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                )}

                {/* Bottom Action Row */}
                <div className="flex items-center justify-between pt-1">
                  {hasDetails ? (
                    <button
                      type="button"
                      onClick={() => toggleExpand(q.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                    >
                      <span>{expanded ? "Hide explanation" : "Show explanation"}</span>
                      {expanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <span className="text-[11px] text-[var(--adm-muted)]">
                      {q.chapter?.name ?? "Curriculum question"}
                    </span>
                  )}

                  <AdminRecordActionMenu
                    contextTitle={q.customId || `Q-${q.id.slice(0, 8)}`}
                    contextSubtitle={`${q.subject?.name ?? "General"} · ${formatQuestionType(q.questionType)}`}
                    actions={[
                      ...(hasDetails
                        ? [
                            {
                              id: "toggle-exp",
                              label: expanded ? "Hide explanation & key" : "Show explanation & key",
                              onClick: () => toggleExpand(q.id),
                            },
                          ]
                        : []),
                      {
                        id: "import-more",
                        label: "Import HTML paper",
                        href: "/admin/exams/import",
                      },
                    ]}
                  />
                </div>
              </article>
            );
          })}

          {pagination.totalPages > 1 && (
            <div className="ml-adm-card overflow-hidden">
              <AdminPaginationFooter
                page={pagination.page}
                totalPages={pagination.totalPages}
                totalItems={pagination.total}
                limit={pagination.limit}
                onPageChange={(next) => void fetchQuestions(next)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
