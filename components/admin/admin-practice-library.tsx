"use client";

import React, { useMemo, useState } from "react";
import { ListChecks, Lock, Users, Loader2, Archive } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Modal } from "@/components/ui/modal";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
} from "@/components/admin/v3-ui";

/**
 * P2c — Admin Practice Library V4 client component.
 *
 * SECURITY BOUNDARY
 * Renders moderator inspection view (answer keys on detail fetch via
 * `/api/admin/practice/papers/[id]`). Mounted strictly inside `/admin/practice`
 * behind `getAdminSession`. List rows contain question types only.
 */

interface PaperRow {
  id: string;
  practiceCode: string;
  title: string;
  className: string | null;
  subjectName: string | null;
  ownerName: string | null;
  ownerStudentCode: string | null;
  visibility: string;
  status: string;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  questionTypes: string[];
  createdAt: string;
}

interface Summary {
  total: number;
  privateCount: number;
  classSharedCount: number;
  archivedCount: number;
}

interface Filters {
  search: string | null;
  visibility: string | null;
  status: string | null;
}

type PaperDetail = PaperRow & {
  questions: Array<{
    id: string;
    orderNumber: number;
    marks: number;
    snapshot: Record<string, unknown>;
  }>;
};

export function AdminPracticeLibrary({
  papers,
  totalMatching,
  summary,
  initialFilters,
}: {
  papers: PaperRow[];
  totalMatching: number;
  summary: Summary;
  initialFilters: Filters;
}) {
  const [search, setSearch] = useState(initialFilters.search ?? "");
  const [visibility, setVisibility] = useState(initialFilters.visibility ?? "");
  const [status, setStatus] = useState(initialFilters.status ?? "");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PaperDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return papers.filter((p) => {
      if (visibility && p.visibility !== visibility) return false;
      if (status && p.status !== status) return false;
      if (!term) return true;
      return (
        p.title.toLowerCase().includes(term) ||
        p.practiceCode.toLowerCase().includes(term) ||
        (p.ownerName ?? "").toLowerCase().includes(term) ||
        (p.ownerStudentCode ?? "").toLowerCase().includes(term) ||
        (p.subjectName ?? "").toLowerCase().includes(term)
      );
    });
  }, [papers, search, visibility, status]);

  const openDetail = async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);
    try {
      const res = await fetch(`/api/admin/practice/papers/${id}`);
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error || "Could not load this paper.");
      }
      setDetail(body.paper);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not load this paper.");
    } finally {
      setDetailLoading(false);
    }
  };

  const closeInspector = () => {
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
  };

  const hasFilters = Boolean(search.trim() || visibility || status);

  return (
    <div className="space-y-5">
      {/* V4 Header (Figma 27-1353 / 27-1582) */}
      <AdminPageHeader
        title="Practice library"
        subtitle="Student-created practice papers. Self-paced attempts never affect official rankings."
      />

      {/* 4-Card KPI Grid (2x2 on mobile) */}
      <AdminKpiGrid
        columns={4}
        items={[
          { label: "Papers", value: summary.total, icon: <ListChecks className="h-4 w-4" /> },
          { label: "Private", value: summary.privateCount, icon: <Lock className="h-4 w-4" /> },
          {
            label: "Shared",
            value: summary.classSharedCount,
            accent: "gold",
            icon: <Users className="h-4 w-4" />,
          },
          { label: "Archived", value: summary.archivedCount, icon: <Archive className="h-4 w-4" /> },
        ]}
      />

      {/* Shared Search & Filter Bar */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search paper title, PRAC code, subject or owner..."
        selects={[
          {
            id: "visibility",
            label: "Visibility",
            value: visibility,
            onChange: setVisibility,
            options: [
              { value: "", label: "All visibility" },
              { value: "PRIVATE", label: "Private" },
              { value: "SHARED_CLASS", label: "Shared with class" },
            ],
          },
          {
            id: "status",
            label: "Status",
            value: status,
            onChange: setStatus,
            options: [
              { value: "", label: "All statuses" },
              { value: "ACTIVE", label: "Active" },
              { value: "ARCHIVED", label: "Archived" },
            ],
          },
        ]}
        summaryText={`${hasFilters ? `Showing ${visible.length} of ${totalMatching}` : `${visible.length} papers`} · ${visibility ? visibility.toLowerCase().replace("_", " ") : "all visibility"}`}
        onReset={() => {
          setSearch("");
          setVisibility("");
          setStatus("");
        }}
      />

      {/* Student Papers Container */}
      <div className="ml-adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Student papers</h2>
          <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {hasFilters ? `Showing ${visible.length} of ${totalMatching}` : `${visible.length} total`}
          </span>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            compact
            icon={<ListChecks className="h-6 w-6 text-[var(--adm-muted)]" aria-hidden="true" />}
            title={hasFilters ? "No papers match those filters" : "No practice papers yet"}
            description={
              hasFilters
                ? "Try a different search or clear the filters."
                : "Practice papers created by students will appear here."
            }
          />
        ) : (
          <>
            {/* Desktop 6-Column Table (Figma 27-1353) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Paper</th>
                    <th scope="col" className="px-4 py-3">Owner</th>
                    <th scope="col" className="px-4 py-3">Format</th>
                    <th scope="col" className="px-4 py-3">Created</th>
                    <th scope="col" className="px-4 py-3">Visibility</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => (
                    <tr key={p.id} className="ml-adm-row">
                      <td className="px-4 py-3.5 max-w-sm">
                        <span className="font-semibold text-[var(--adm-ink)] block truncate">
                          {p.title}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--adm-muted)]">
                          {p.practiceCode}
                          {p.subjectName ? ` · ${p.subjectName}` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-medium text-[var(--adm-ink)] block">
                          {p.ownerName || "Unknown"}
                        </span>
                        {p.className && (
                          <span className="text-[11px] text-[var(--adm-muted)]">{p.className}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-medium text-[var(--adm-ink)] tabular-nums block">
                          {p.totalQuestions} Q · {p.totalMarks} marks · {p.durationMinutes} min
                        </span>
                        {p.questionTypes.length > 0 && (
                          <span className="text-[11px] text-[var(--adm-muted)] truncate block max-w-[200px]">
                            {p.questionTypes.map((t) => t.replace(/_/g, " ")).join(", ")}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] tabular-nums">
                        {new Date(p.createdAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <AdminStatusPill tone={p.visibility === "SHARED_CLASS" ? "gold" : "neutral"}>
                            {p.visibility === "SHARED_CLASS" ? "Shared" : "Private"}
                          </AdminStatusPill>
                          {p.status !== "ACTIVE" && (
                            <AdminStatusPill tone="danger">{p.status}</AdminStatusPill>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminRecordActionMenu
                          contextTitle={p.title}
                          contextSubtitle={`${p.practiceCode} · ${p.ownerName ?? "Student"}`}
                          actions={[
                            {
                              id: "inspect",
                              label: "Inspect paper & answer key",
                              onClick: () => void openDetail(p.id),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Vertical Cards (Figma 27-1582) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {visible.map((p) => (
                <div key={p.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--adm-ink)] truncate">
                        {p.title}
                      </p>
                      <p className="text-[12px] text-[var(--adm-muted)]">
                        {p.subjectName || "Practice"} · {p.className || "Self-paced"}
                      </p>
                    </div>
                    <AdminStatusPill tone={p.visibility === "SHARED_CLASS" ? "gold" : "neutral"}>
                      {p.visibility === "SHARED_CLASS" ? "Shared" : "Private"}
                    </AdminStatusPill>
                  </div>

                  <p className="text-[12px] text-[var(--adm-muted)] tabular-nums">
                    {p.totalQuestions} question{p.totalQuestions === 1 ? "" : "s"} · {p.totalMarks} marks ·{" "}
                    {p.durationMinutes} min
                  </p>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-mono text-[var(--adm-muted)]">
                      {p.ownerName || "Student"} · {p.practiceCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openDetail(p.id)}
                      className="min-h-[44px] inline-flex items-center text-[12px] font-semibold text-[var(--adm-gold)]"
                    >
                      Inspect paper →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Inspector Modal (Desktop & Mobile) */}
      <Modal
        isOpen={Boolean(selectedId)}
        onClose={closeInspector}
        title={detail?.title ?? "Inspect practice paper"}
        description={
          detail
            ? `${detail.practiceCode} · ${detail.ownerName ?? "Student"}${detail.className ? ` · ${detail.className}` : ""}`
            : "Loading paper preview and owner answer key..."
        }
        size="lg"
      >
        {detailLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-[var(--adm-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--adm-gold)]" aria-hidden="true" />
            <span>Loading paper...</span>
          </div>
        ) : detailError ? (
          <ErrorState title="Could not load this paper" description={detailError} />
        ) : detail ? (
          <div className="space-y-4">
            <div className="rounded-[10px] border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] p-3 text-[12px] text-[var(--adm-ink)]">
              <strong className="text-[var(--adm-gold)] block mb-0.5">Admin moderation view</strong>
              You are inspecting, not attempting — no attempt record is affected. Answers belong to the
              student author&apos;s key.
            </div>

            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {detail.questions.map((q) => {
                const snap = q.snapshot as {
                  type?: string;
                  marks?: number;
                  question?: { text?: string };
                  options?: Array<{ text?: string; correct?: boolean }>;
                };
                return (
                  <div
                    key={q.id}
                    className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[12px] font-bold text-[var(--adm-gold)]">
                        Q{q.orderNumber}
                      </span>
                      <AdminStatusPill>{String(snap.type ?? "question").replace(/_/g, " ")}</AdminStatusPill>
                      <span className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                        {q.marks} mark{q.marks === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p
                      className="text-[13px] text-[var(--adm-ink)] leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: snap.question?.text ?? "" }}
                    />
                    {snap.options && snap.options.length > 0 && (
                      <ul className="space-y-1 pt-1">
                        {snap.options.map((o, oi) => (
                          <li key={oi} className="text-[12px] text-[var(--adm-muted)] flex items-center gap-2">
                            <span
                              className={
                                o.correct
                                  ? "font-bold text-[var(--adm-success-fg)]"
                                  : "text-[var(--adm-muted)]"
                              }
                            >
                              {o.correct ? "✓" : "·"}
                            </span>
                            <span
                              dangerouslySetInnerHTML={{ __html: o.text ?? "" }}
                              className={o.correct ? "font-semibold text-[var(--adm-ink)]" : undefined}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
