"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

export interface InterventionTrigger {
  code: string;
  title: string;
  detail: string;
}

export interface InterventionHistoryEntry {
  id: string;
  status: string;
  note: string;
  followUp: string;
  author: string;
  createdAtIso: string;
}

export interface InterventionCase {
  studentId: string;
  name: string;
  studentCode: string;
  className: string;
  rollNumber: string;
  averagePercentage: number | null;
  triggers: InterventionTrigger[];
  latestStatus: string;
  latestFollowUp: string;
  events: InterventionHistoryEntry[];
}

const FOLLOW_UP_STATUSES = [
  "Under review",
  "Action planned",
  "Parent contacted",
  "Monitoring",
  "Resolved",
  "Dismissed",
] as const;

type QueueTab = "new" | "in_review" | "resolved" | "all";

function bucketForStatus(status: string): "new" | "in_review" | "resolved" {
  if (status === "New") return "new";
  if (status === "Resolved" || status === "Dismissed") return "resolved";
  return "in_review";
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AdminInterventionsView({
  cases,
  onSaveFollowUp,
}: {
  cases: InterventionCase[];
  onSaveFollowUp: (formData: FormData) => Promise<void>;
}) {
  const [queueTab, setQueueTab] = useState<QueueTab>("new");
  const [search, setSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let nNew = 0;
    let inReview = 0;
    let resolved = 0;
    for (const c of cases) {
      const b = bucketForStatus(c.latestStatus);
      if (b === "new") nNew += 1;
      else if (b === "in_review") inReview += 1;
      else resolved += 1;
    }
    return { newCount: nNew, inReview, resolved, all: cases.length };
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((c) => {
      if (queueTab !== "all" && bucketForStatus(c.latestStatus) !== queueTab) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.studentCode.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        c.triggers.some((t) => t.title.toLowerCase().includes(q))
      );
    });
  }, [cases, queueTab, search]);

  const selectedCase = useMemo(
    () => cases.find((c) => c.studentId === selectedStudentId) ?? null,
    [cases, selectedStudentId],
  );

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>, studentId: string) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);
    fd.set("eventId", crypto.randomUUID());
    startTransition(async () => {
      await onSaveFollowUp(fd);
      setSavedNoticeId(studentId);
      formEl.reset();
      setTimeout(() => setSavedNoticeId((prev) => (prev === studentId ? null : prev)), 2500);
    });
  };

  return (
    <div className="space-y-5">
      {/* V4 Header (Figma 27-3257 / 27-3547) */}
      <AdminPageHeader
        backHref="/admin"
        backLabel="Overview"
        title="Intervention centre"
        subtitle="Review academic signals, record actions taken, and schedule student follow-ups."
      />

      <AdminKpiGrid
        columns={4}
        items={[
          {
            label: "New follow-ups",
            value: counts.newCount,
            accent: counts.newCount > 0 ? "gold" : "default",
            icon: <AlertTriangle className="h-4 w-4" />,
          },
          {
            label: "In review",
            value: counts.inReview,
            icon: <ClipboardCheck className="h-4 w-4" />,
          },
          {
            label: "Resolved",
            value: counts.resolved,
            accent: "success",
            icon: <CheckCircle2 className="h-4 w-4" />,
          },
          { label: "Total cases", value: counts.all },
        ]}
      />

      <AdminTabs
        activeId={queueTab}
        onChange={(id) => setQueueTab(id as QueueTab)}
        tabs={[
          { id: "new", label: "New", count: counts.newCount },
          { id: "in_review", label: "In review", count: counts.inReview },
          { id: "resolved", label: "Resolved", count: counts.resolved },
          { id: "all", label: "All", count: counts.all },
        ]}
      />

      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search student, class or academic signal..."
        summaryText={`${filteredCases.length} case${filteredCases.length === 1 ? "" : "s"}`}
        onReset={() => setSearch("")}
      />

      {/* Follow-ups Queue Container */}
      <div className="ml-adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Student follow-ups</h2>
          <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {filteredCases.length} student{filteredCases.length === 1 ? "" : "s"}
          </span>
        </div>

        {filteredCases.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1.5">
            <CheckCircle2
              className="h-7 w-7 mx-auto text-[var(--adm-success-fg)]"
              aria-hidden="true"
            />
            <p className="text-[14px] font-semibold text-[var(--adm-ink)]">
              No student follow-ups in this view
            </p>
            <p className="text-[12px] text-[var(--adm-muted)]">
              Students meeting intervention criteria appear automatically.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table (Figma 27-3257) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Signal</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Follow-up</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCases.map((c) => {
                    const bucket = bucketForStatus(c.latestStatus);
                    const tone =
                      bucket === "resolved" ? "success" : bucket === "new" ? "gold" : "neutral";
                    return (
                      <tr key={c.studentId} className="ml-adm-row">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedStudentId(c.studentId)}
                            className="flex items-center gap-3 text-left group"
                          >
                            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]">
                              {initialsFromName(c.name)}
                            </span>
                            <div>
                              <span className="font-semibold text-[var(--adm-ink)] group-hover:text-[var(--adm-gold)] block">
                                {c.name}
                              </span>
                              <span className="text-[11px] text-[var(--adm-muted)]">
                                {c.className || "Class"} · {c.studentCode}
                              </span>
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-[12px] text-[var(--adm-muted)] max-w-xs truncate">
                          {c.triggers[0]?.title ?? "Follow-up logged"}
                          {c.triggers.length > 1 ? ` (+${c.triggers.length - 1})` : ""}
                        </td>
                        <td className="px-4 py-3">
                          <AdminStatusPill tone={tone}>{c.latestStatus}</AdminStatusPill>
                        </td>
                        <td className="px-4 py-3 text-[12px] text-[var(--adm-muted)] tabular-nums">
                          {c.latestFollowUp || "Unscheduled"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <AdminRecordActionMenu
                            contextTitle={c.name}
                            contextSubtitle={`${c.className} · ${c.latestStatus}`}
                            actions={[
                              {
                                id: "review",
                                label: "Review & record follow-up",
                                onClick: () => setSelectedStudentId(c.studentId),
                              },
                              {
                                id: "profile",
                                label: "View student profile",
                                href: `/admin/students/${c.studentId}`,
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

            {/* Mobile Vertical Cards (Figma 27-3547) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {filteredCases.map((c) => {
                const bucket = bucketForStatus(c.latestStatus);
                const tone =
                  bucket === "resolved" ? "success" : bucket === "new" ? "gold" : "neutral";
                return (
                  <div key={c.studentId} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]">
                          {initialsFromName(c.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[var(--adm-ink)] truncate">
                            {c.name}
                          </p>
                          <p className="text-[12px] text-[var(--adm-muted)] truncate">
                            {c.triggers[0]?.title ?? "Academic signal"}
                          </p>
                        </div>
                      </div>
                      <AdminStatusPill tone={tone}>{c.latestStatus}</AdminStatusPill>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                        {c.className || "Student"} · {c.latestFollowUp || "Unscheduled"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(c.studentId)}
                        className="min-h-[44px] inline-flex items-center text-[12px] font-semibold text-[var(--adm-gold)]"
                      >
                        Review follow-up →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Individual Student Follow-up Detail Modal (Figma 27-3669 / 27-3835) */}
      <Modal
        isOpen={!!selectedCase}
        onClose={() => setSelectedStudentId(null)}
        title={selectedCase ? `Student follow-up · ${selectedCase.name}` : "Student follow-up"}
        description={
          selectedCase
            ? `${selectedCase.className || "Student"} · ${selectedCase.studentCode}`
            : undefined
        }
        size="lg"
      >
        {selectedCase && (
          <div className="space-y-4">
            <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-bold text-[var(--adm-ink)]">
                  Academic signals ({selectedCase.triggers.length})
                </span>
                <Link
                  href={`/admin/students/${selectedCase.studentId}`}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                >
                  <span>View student profile</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              {selectedCase.triggers.length === 0 ? (
                <p className="text-[12px] text-[var(--adm-muted)]">
                  Follow-up history only; no active automated alert trigger.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectedCase.triggers.map((t) => (
                    <div key={`${t.code}-${t.title}`} className="text-[12px]">
                      <strong className="text-[var(--adm-ink)]">{t.title}</strong>{" "}
                      <span className="text-[var(--adm-muted)]">· {t.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => handleSubmit(e, selectedCase.studentId)}
              className="space-y-3 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3.5"
            >
              <input type="hidden" name="studentId" value={selectedCase.studentId} />
              <p className="text-[13px] font-bold text-[var(--adm-ink)]">Record follow-up</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[12px] font-semibold text-[var(--adm-ink)]">
                    Status
                  </label>
                  <select
                    aria-label="Status"
                    name="status"
                    defaultValue={
                      selectedCase.latestStatus === "New"
                        ? "Under review"
                        : selectedCase.latestStatus
                    }
                    className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3 text-[13px] text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
                  >
                    {FOLLOW_UP_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[12px] font-semibold text-[var(--adm-ink)]">
                    Follow-up date
                  </label>
                  <input
                    type="date"
                    name="followUp"
                    defaultValue={selectedCase.latestFollowUp || ""}
                    className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3 text-[13px] text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[12px] font-semibold text-[var(--adm-ink)]">
                  Action or reason *
                </label>
                <input
                  name="note"
                  required
                  maxLength={500}
                  placeholder="Describe discussion, parent outreach, or remedial plan..."
                  className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3 text-[13px] text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {savedNoticeId === selectedCase.studentId ? (
                  <AdminStatusPill tone="success">
                    <Check className="h-3 w-3 mr-1 inline" aria-hidden="true" />
                    Follow-up saved
                  </AdminStatusPill>
                ) : (
                  <span className="text-[11px] text-[var(--adm-muted)]">
                    Appends immutable audit entry
                  </span>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setSelectedStudentId(null)}
                    className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1 px-3.5 text-[12px]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isPending ? "Saving..." : "Save follow-up"}</span>
                  </button>
                </div>
              </div>
            </form>

            {selectedCase.events.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--adm-muted)]">
                  Follow-up history
                </p>
                {selectedCase.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3.5 py-2.5 text-[12px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <AdminStatusPill>{ev.status}</AdminStatusPill>
                      <span className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                        {ev.author} ·{" "}
                        {new Date(ev.createdAtIso).toLocaleDateString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}
                        {ev.followUp ? ` · Next: ${ev.followUp}` : ""}
                      </span>
                    </div>
                    <p className="text-[var(--adm-ink)]">{ev.note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
