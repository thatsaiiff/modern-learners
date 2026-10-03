"use client";

import React, { useMemo, useState } from "react";
import {
  ListChecks,
  Search,
  Users,
  Lock,
  Trophy,
  Clock,
  Eye,
  Loader2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";

/**
 * P2c — Admin Practice Library client component.
 *
 * SECURITY BOUNDARY
 *
 * This component renders the moderator's view, which for the DETAIL page includes
 * answer keys. It is only ever mounted from app/admin/practice, behind
 * `getAdminSession`. It must NOT be imported into any student surface, and it must
 * not reuse a student-facing component that would carry the admin payload there.
 * The list rows below deliberately carry question TYPES only — never snapshots —
 * so this file is safe to read even when a list is in flight.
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

export function AdminPracticeLibrary({
  papers,
  totalMatching,
  summary,
  initialFilters,
}: {
  papers: PaperRow[];
  /** Server-side match count, so the header can say "showing X of Y". */
  totalMatching: number;
  summary: Summary;
  initialFilters: Filters;
}) {
  const [search, setSearch] = useState(initialFilters.search ?? "");
  const [visibility, setVisibility] = useState(initialFilters.visibility ?? "");
  const [status, setStatus] = useState(initialFilters.status ?? "");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PaperRow & { questions: Array<{ id: string; orderNumber: number; marks: number; snapshot: Record<string, unknown> }> } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  /**
   * Filter client-side over the already-loaded page.
   *
   * The server applies the same filters when they arrive in the URL, so a shared
   * link is reproducible; this just avoids a round-trip while typing.
   */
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
        (p.ownerStudentCode ?? "").toLowerCase().includes(term)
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

  const hasFilters = Boolean(search.trim() || visibility || status);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title sm:text-title-lg font-extrabold text-ink-900">Practice Library</h1>
        <p className="text-body-sm sm:text-body text-ink-500 mt-1">
          Every practice paper students have built. Practice is self-paced and never affects
          official results or rankings.
        </p>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: "Papers", value: summary.total },
          { label: "Private", value: summary.privateCount },
          { label: "Shared with class", value: summary.classSharedCount },
          { label: "Archived", value: summary.archivedCount },
        ].map((s) => (
          <div key={s.label} className="rounded-control border border-ink-200 bg-surface-raised p-3">
            <p className="text-body-sm font-bold text-ink-500 uppercase">{s.label}</p>
            <p className="text-title-sm font-extrabold text-ink-900 tabular-nums mt-0.5">{s.value}</p>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center gap-2">
          <ListChecks className="h-4 w-4 text-brand-600 shrink-0" />
          <CardTitle className="text-body font-bold text-ink-900">Student Papers</CardTitle>
          {hasFilters && (
            <span className="text-body-sm font-semibold text-ink-500">
              Showing {visible.length} of {totalMatching}
            </span>
          )}
        </CardHeader>
        <CardContent className="p-4 space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_160px_160px]">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
              <Input
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, code, or student..."
                aria-label="Search practice papers"
              />
            </div>
            <Select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              aria-label="Filter by visibility"
            >
              <option value="">All visibility</option>
              <option value="PRIVATE">Private</option>
              <option value="SHARED_CLASS">Shared with class</option>
            </Select>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
              <option value="">All status</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              compact
              icon={<ListChecks className="h-6 w-6 text-ink-300" />}
              title={hasFilters ? "No papers match those filters" : "No practice papers yet"}
              description={
                hasFilters
                  ? "Try a different search or clear the filters."
                  : "Practice papers created by students will appear here."
              }
            />
          ) : (
            <ul className="space-y-2">
              {visible.map((p) => (
                <li
                  key={p.id}
                  className="rounded-control border border-ink-200 bg-surface-raised p-3.5 flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-body font-bold text-ink-900 truncate">{p.title}</h3>
                      <Badge variant="outline">{p.practiceCode}</Badge>
                      {p.visibility === "SHARED_CLASS" ? (
                        <Badge variant="info">
                          <Users className="h-3 w-3 mr-1" />
                          Class
                        </Badge>
                      ) : (
                        <Badge variant="outline">
                          <Lock className="h-3 w-3 mr-1" />
                          Private
                        </Badge>
                      )}
                      {p.status !== "ACTIVE" && <Badge variant="warning">{p.status}</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-body-sm text-ink-500 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <ListChecks className="h-3 w-3" />
                        {p.totalQuestions} question{p.totalQuestions === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Trophy className="h-3 w-3" />
                        {p.totalMarks} marks
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {p.durationMinutes} min
                      </span>
                      {p.ownerName && <span>Owner: {p.ownerName}</span>}
                      {p.className && <span>{p.className}</span>}
                      <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                    </div>

                    {p.questionTypes.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {p.questionTypes.map((t) => (
                          <Badge key={t} variant="outline" size="sm">
                            {t.replace(/_/g, " ")}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => void openDetail(p.id)}
                    disabled={detailLoading && selectedId === p.id}
                    isLoading={detailLoading && selectedId === p.id}
                  >
                    <Eye className="h-3.5 w-3.5 mr-1.5" />
                    Inspect
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {detailError && <ErrorState title="Could not load this paper" description={detailError} />}

      {detailLoading && (
        <p className="flex items-center gap-2 text-body-sm text-ink-500 justify-center py-4">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading paper...
        </p>
      )}

      {detail && !detailLoading && (
        <Card>
          <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center justify-between">
            <div className="min-w-0">
              <CardTitle className="text-body font-bold text-ink-900 truncate">
                {detail.title}
              </CardTitle>
              <p className="text-body-sm text-ink-500 mt-0.5">
                {detail.practiceCode} · {detail.ownerName ?? "Unknown owner"}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setDetail(null)} aria-label="Close detail">
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            {/*
              Labelled precisely, because the two things an admin might wrongly
              assume are both false here: the admin is not sitting this paper, and
              the marks below are the OWNER's own answer key, not a staff mark
              scheme. Answer keys appear only because the
              `/api/admin/practice/papers/[id]` route authorised this session.
            */}
            <div className="rounded-control border border-warning-border bg-warning-bg p-3">
              <p className="text-body-sm font-bold text-warning-fg">Admin view</p>
              <p className="mt-1 text-body-sm text-warning-fg">
                You are inspecting, not attempting — this does not create or affect any attempt.
                The answers shown are the paper owner&apos;s own key, visible because your admin
                session is authorised. Do not share this screen with a student.
              </p>
            </div>

            <ul className="space-y-2">
              {detail.questions.map((q) => {
                const snap = q.snapshot as {
                  type?: string;
                  marks?: number;
                  question?: { text?: string };
                  options?: Array<{ text?: string; correct?: boolean }>;
                  correctAnswer?: unknown;
                };
                return (
                  <li key={q.id} className="rounded-control border border-ink-200 p-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-body-sm font-extrabold text-ink-500">Q{q.orderNumber}</span>
                      <Badge variant="info">{String(snap.type ?? "unknown").replace(/_/g, " ")}</Badge>
                      <span className="text-body-sm font-semibold text-ink-500">{q.marks} marks</span>
                    </div>
                    <p
                      className="text-body text-ink-900 mt-1.5"
                      dangerouslySetInnerHTML={{ __html: snap.question?.text ?? "" }}
                    />
                    {snap.options && snap.options.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {snap.options.map((o, oi) => (
                          <li key={oi} className="text-body-sm text-ink-500 flex items-center gap-1.5">
                            <span
                              className={
                                o.correct
                                  ? "font-bold text-success-fg"
                                  : "text-ink-500"
                              }
                            >
                              {o.correct ? "✓" : "·"}
                            </span>
                            <span
                              dangerouslySetInnerHTML={{ __html: o.text ?? "" }}
                              className={o.correct ? "font-bold" : undefined}
                            />
                            {o.correct && <span className="text-label uppercase text-success-fg">correct</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}