"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SymbioteToggle } from "@/components/ui/symbiote-toggle";
import { ErrorState } from "@/components/ui/error-state";
import { Modal } from "@/components/ui/modal";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminPaginationFooter,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

interface SessionListItem {
  id: string;
  title: string;
  classNumber: number;
  className: string;
  date: string;
  startTime: string;
  endTime: string;
  studentCheckInEnabled: boolean;
  totalStudents: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  attendanceRate: number;
}

interface DateWiseLogItem {
  id: string;
  dateKey: string;
  sessionDate: string;
  sessionId: string;
  sessionTitle: string;
  classNumber: number;
  className: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  rollNumber: string;
  status: "PRESENT" | "LATE" | "ABSENT";
  method: "STUDENT_CHECKIN" | "TEACHER";
  markedAt: string;
  remarks?: string | null;
}

const SESSIONS_PAGE_SIZE = 15;

export default function AdminAttendancePage() {
  const [activeTab, setActiveTab] = useState<"sessions" | "corrections">("sessions");
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [classFilter, setClassFilter] = useState("all");
  const [sessionSearch, setSessionSearch] = useState("");
  const [sessionDateFilter, setSessionDateFilter] = useState("all");
  const [sessionPage, setSessionPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Date-wise student attendance log + admin correction state
  const [logs, setLogs] = useState<DateWiseLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logDateFilter, setLogDateFilter] = useState("");
  const [logMethodFilter, setLogMethodFilter] = useState("ALL");
  const [logSearch, setLogSearch] = useState("");
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<"PRESENT" | "LATE" | "ABSENT">("PRESENT");
  const [editRemarks, setEditRemarks] = useState("");
  const [savingCorrection, setSavingCorrection] = useState(false);

  // New Session Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [classNumber, setClassNumber] = useState<number>(8);
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [studentCheckIn, setStudentCheckIn] = useState(true);
  const [title, setTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (classFilter !== "all") params.append("classNumber", classFilter);

      const res = await fetch(`/api/attendance/sessions?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load sessions.");
      }

      setLoadError(null);
      setSessions(data.sessions);
      setSessionPage(1);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load attendance sessions.");
    } finally {
      setIsLoading(false);
    }
  }, [classFilter]);

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  const fetchLogs = useCallback(async () => {
    try {
      setLogsLoading(true);
      const params = new URLSearchParams();
      if (classFilter !== "all") params.append("classNumber", classFilter);
      if (logDateFilter) params.append("date", logDateFilter);
      if (logMethodFilter !== "ALL") params.append("method", logMethodFilter);
      if (logSearch.trim()) params.append("search", logSearch.trim());

      const res = await fetch(`/api/attendance/logs?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setLogs(data.logs || []);
      }
    } finally {
      setLogsLoading(false);
    }
  }, [classFilter, logDateFilter, logMethodFilter, logSearch]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    const now = Date.now();
    return sessions.filter((s) => {
      if (sessionDateFilter === "today") {
        const d = new Date(s.date).toISOString().slice(0, 10);
        const today = new Date().toISOString().slice(0, 10);
        if (d !== today) return false;
      } else if (sessionDateFilter === "7d") {
        if (now - new Date(s.date).getTime() > 7 * 86400_000) return false;
      }
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        `class ${s.classNumber}`.includes(q)
      );
    });
  }, [sessions, sessionSearch, sessionDateFilter]);

  const totalSessionPages = Math.max(1, Math.ceil(filteredSessions.length / SESSIONS_PAGE_SIZE));
  const pagedSessions = useMemo(() => {
    const start = (sessionPage - 1) * SESSIONS_PAGE_SIZE;
    return filteredSessions.slice(start, start + SESSIONS_PAGE_SIZE);
  }, [filteredSessions, sessionPage]);

  const startCorrection = (row: DateWiseLogItem) => {
    setEditingLogId(row.id);
    setEditStatus(row.status);
    setEditRemarks(row.remarks || "");
  };

  const saveCorrection = async (recordId: string) => {
    try {
      setSavingCorrection(true);
      const res = await fetch("/api/attendance/logs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recordId,
          status: editStatus,
          remarks: editRemarks.trim(),
        }),
      });
      if (res.ok) {
        setEditingLogId(null);
        void fetchLogs();
        void fetchSessions();
      }
    } finally {
      setSavingCorrection(false);
    }
  };

  const openNewSessionModal = () => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const startStr = new Date(now.getTime() - 5 * 60000).toISOString().slice(0, 16);
    const endStr = new Date(now.getTime() + 60 * 60000).toISOString().slice(0, 16);

    setDate(todayStr);
    setStartTime(startStr);
    setEndTime(endStr);
    setTitle(`Class ${classNumber} Tuition Session`);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!date || !startTime || !endTime) {
      setErrorMsg("Please provide valid date and start/end times.");
      return;
    }

    try {
      setIsCreating(true);
      const res = await fetch("/api/attendance/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classNumber,
          date: new Date(date).toISOString(),
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
          studentCheckInEnabled: studentCheckIn,
          title: title.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Failed to create session.");
        setIsCreating(false);
        return;
      }

      setIsCreating(false);
      setIsModalOpen(false);
      void fetchSessions();
    } catch {
      setErrorMsg("Network error.");
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-1190 / 2-1467) */}
      <AdminPageHeader
        title="Attendance"
        subtitle="Track class sessions, self check-in windows and date-wise roster corrections."
        primaryAction={
          <button
            type="button"
            onClick={openNewSessionModal}
            className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New session</span>
          </button>
        }
      />

      {/* Underline Tabs: Sessions | Corrections */}
      <AdminTabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as "sessions" | "corrections")}
        tabs={[
          { id: "sessions", label: "Sessions", count: filteredSessions.length },
          { id: "corrections", label: "Corrections", count: logs.length },
        ]}
      />

      {activeTab === "sessions" ? (
        <>
          <AdminFilterToolbar
            searchValue={sessionSearch}
            onSearchChange={setSessionSearch}
            searchPlaceholder="Search session title or class..."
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
                id: "period",
                label: "Period",
                value: sessionDateFilter,
                onChange: setSessionDateFilter,
                options: [
                  { value: "all", label: "All dates" },
                  { value: "today", label: "Today" },
                  { value: "7d", label: "Last 7 days" },
                ],
              },
            ]}
            summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${sessionDateFilter === "all" ? "All dates" : sessionDateFilter === "today" ? "Today" : "Last 7 days"} (${filteredSessions.length})`}
            onReset={() => {
              setSessionSearch("");
              setClassFilter("all");
              setSessionDateFilter("all");
            }}
          />

          <div className="ml-adm-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
              <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Attendance sessions</h2>
              <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
                {filteredSessions.length} session{filteredSessions.length === 1 ? "" : "s"}
              </span>
            </div>

            {isLoading ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <tbody>
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[var(--adm-muted)]">
                        Loading attendance sessions...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : loadError ? (
              <ErrorState
                title="Could not load attendance sessions"
                description={loadError}
                onRetry={() => void fetchSessions()}
                retryLabel="Retry"
              />
            ) : pagedSessions.length === 0 ? (
              <div className="py-12 text-center px-4">
                <BookOpen className="h-8 w-8 mx-auto text-[var(--adm-muted)] mb-2" />
                <p className="font-semibold text-[14px] text-[var(--adm-ink)]">No attendance sessions found</p>
                <p className="text-[12px] text-[var(--adm-muted)] mt-0.5">
                  Create your first attendance session to start tracking student presence.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table (7 columns matching Figma 2-1190) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                      <tr>
                        <th scope="col" className="px-4 py-3">Session</th>
                        <th scope="col" className="px-4 py-3">Class</th>
                        <th scope="col" className="px-4 py-3">Date</th>
                        <th scope="col" className="px-4 py-3">Check-in window</th>
                        <th scope="col" className="px-4 py-3">Present / total</th>
                        <th scope="col" className="px-4 py-3">Rate</th>
                        <th scope="col" className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedSessions.map((s) => (
                        <tr key={s.id} className="ml-adm-row">
                          <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)]">
                            {s.title}
                          </td>
                          <td className="px-4 py-3.5 text-[var(--adm-muted)]">
                            Class {s.classNumber}
                          </td>
                          <td className="px-4 py-3.5 text-[var(--adm-muted)] tabular-nums whitespace-nowrap">
                            {new Date(s.date).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </td>
                          <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] tabular-nums">
                            {new Date(s.startTime).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            –{" "}
                            {new Date(s.endTime).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                            {s.studentCheckInEnabled && (
                              <span className="block text-[11px] font-medium text-[var(--adm-success-fg)]">
                                Self check-in open
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)] tabular-nums">
                            {s.presentCount + s.lateCount} / {s.totalStudents}
                          </td>
                          <td className="px-4 py-3.5">
                            <AdminStatusPill
                              tone={
                                s.attendanceRate >= 80
                                  ? "success"
                                  : s.attendanceRate >= 60
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              <span className="tabular-nums">{s.attendanceRate}%</span>
                            </AdminStatusPill>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <AdminRecordActionMenu
                              contextTitle={s.title}
                              contextSubtitle={`Class ${s.classNumber} · ${new Date(s.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}`}
                              actions={[
                                {
                                  id: "roster",
                                  label: "Mark roster",
                                  href: `/admin/attendance/${s.id}`,
                                },
                              ]}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Vertical Session Cards (Figma 2-1467, zero horizontal scroll) */}
                <div className="md:hidden divide-y divide-[var(--adm-divider)]">
                  {pagedSessions.map((s) => (
                    <div key={s.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold text-[var(--adm-ink)] truncate">
                            {s.title}
                          </p>
                          <p className="text-[12px] text-[var(--adm-muted)] mt-0.5 tabular-nums">
                            Class {s.classNumber} ·{" "}
                            {new Date(s.date).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </p>
                        </div>
                        <AdminStatusPill
                          tone={
                            s.attendanceRate >= 80
                              ? "success"
                              : s.attendanceRate >= 60
                                ? "warning"
                                : "danger"
                          }
                        >
                          <span className="tabular-nums">{s.attendanceRate}%</span>
                        </AdminStatusPill>
                      </div>

                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[var(--adm-muted)]">Check-in</span>
                        <span className="text-[var(--adm-ink)] tabular-nums">
                          {new Date(s.startTime).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          –{" "}
                          {new Date(s.endTime).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[var(--adm-muted)]">Present / total</span>
                        <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                          {s.presentCount + s.lateCount} / {s.totalStudents}
                        </span>
                      </div>

                      <div className="pt-1 flex justify-end">
                        <Link
                          href={`/admin/attendance/${s.id}`}
                          className="inline-flex min-h-[44px] items-center gap-1 text-[13px] font-semibold text-[var(--adm-gold)]"
                        >
                          <span>Mark roster</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>

                <AdminPaginationFooter
                  page={sessionPage}
                  totalPages={totalSessionPages}
                  totalItems={filteredSessions.length}
                  limit={SESSIONS_PAGE_SIZE}
                  onPageChange={setSessionPage}
                />
              </>
            )}
          </div>

          {/* Date-wise corrections summary card (matches Figma 2-1190 footer block) */}
          <div className="ml-adm-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-bold text-[var(--adm-ink)]">Date-wise corrections</h3>
              <p className="text-[12px] text-[var(--adm-muted)] mt-0.5">
                Inspect student self check-ins and apply inline teacher/admin attendance overrides.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("corrections")}
              className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 text-[13px] shrink-0"
            >
              <ArrowRight className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
              <span>Open correction log</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <AdminFilterToolbar
            searchValue={logSearch}
            onSearchChange={setLogSearch}
            searchPlaceholder="Search student name or code..."
            selects={[
              {
                id: "log-class",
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
                id: "source",
                label: "Source",
                value: logMethodFilter,
                onChange: setLogMethodFilter,
                options: [
                  { value: "ALL", label: "All sources" },
                  { value: "STUDENT_CHECKIN", label: "Student self check-in" },
                  { value: "TEACHER", label: "Teacher / admin marked" },
                ],
              },
            ]}
            extraRight={
              <input
                type="date"
                value={logDateFilter}
                onChange={(e) => setLogDateFilter(e.target.value)}
                aria-label="Filter log by date"
                className="h-11 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3 text-[13px] text-[var(--adm-ink)]"
              />
            }
            onReset={() => {
              setLogSearch("");
              setClassFilter("all");
              setLogMethodFilter("ALL");
              setLogDateFilter("");
            }}
          />

          <div className="ml-adm-card overflow-hidden">
            {logsLoading ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <tbody>
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[var(--adm-muted)]">
                        Loading date-wise attendance log...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : logs.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[var(--adm-muted)]">
                No date-wise attendance records match these filters.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                      <tr>
                        <th scope="col" className="px-4 py-3">Date</th>
                        <th scope="col" className="px-4 py-3">Student</th>
                        <th scope="col" className="px-4 py-3">Source</th>
                        <th scope="col" className="px-4 py-3">Marked</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                        <th scope="col" className="px-4 py-3">Remarks</th>
                        <th scope="col" className="px-4 py-3 text-right">Correction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((row) => {
                        const isEditing = editingLogId === row.id;
                        return (
                          <tr key={row.id} className="ml-adm-row">
                            <td className="px-4 py-3.5 font-semibold text-[var(--adm-ink)] tabular-nums whitespace-nowrap">
                              {row.dateKey}
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-[var(--adm-ink)]">{row.studentName}</p>
                              <p className="text-[11px] text-[var(--adm-muted)] font-mono">
                                {row.studentCode} · Class {row.classNumber} · Roll {row.rollNumber}
                              </p>
                            </td>
                            <td className="px-4 py-3.5">
                              <AdminStatusPill
                                tone={row.method === "STUDENT_CHECKIN" ? "success" : "neutral"}
                              >
                                {row.method === "STUDENT_CHECKIN" ? "Self check-in" : "Teacher"}
                              </AdminStatusPill>
                            </td>
                            <td className="px-4 py-3.5 text-[var(--adm-muted)] tabular-nums whitespace-nowrap">
                              {new Date(row.markedAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>
                            <td className="px-4 py-3.5">
                              {isEditing ? (
                                <select
                                  value={editStatus}
                                  onChange={(e) =>
                                    setEditStatus(e.target.value as "PRESENT" | "LATE" | "ABSENT")
                                  }
                                  className="h-9 rounded-[8px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-2 text-xs font-semibold text-[var(--adm-ink)]"
                                >
                                  <option value="PRESENT">PRESENT</option>
                                  <option value="LATE">LATE</option>
                                  <option value="ABSENT">ABSENT</option>
                                </select>
                              ) : (
                                <AdminStatusPill
                                  tone={
                                    row.status === "PRESENT"
                                      ? "success"
                                      : row.status === "LATE"
                                        ? "warning"
                                        : "danger"
                                  }
                                >
                                  {row.status}
                                </AdminStatusPill>
                              )}
                            </td>
                            <td className="px-4 py-3.5 max-w-[200px]">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editRemarks}
                                  onChange={(e) => setEditRemarks(e.target.value)}
                                  placeholder="Optional reason..."
                                  className="h-9 w-full rounded-[8px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-2 text-xs text-[var(--adm-ink)]"
                                />
                              ) : (
                                <span className="text-[12px] text-[var(--adm-muted)]">
                                  {row.remarks || "—"}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={savingCorrection}
                                    onClick={() => void saveCorrection(row.id)}
                                    className="ml-adm-btn-primary inline-flex h-9 w-9 items-center justify-center"
                                    aria-label="Save correction"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingLogId(null)}
                                    className="ml-adm-btn-secondary inline-flex h-9 w-9 items-center justify-center"
                                    aria-label="Cancel correction"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startCorrection(row)}
                                  className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-3 text-[12px]"
                                >
                                  <Pencil className="h-3 w-3 text-[var(--adm-gold)]" />
                                  <span>Correct</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Correction Cards */}
                <div className="md:hidden divide-y divide-[var(--adm-divider)]">
                  {logs.map((row) => {
                    const isEditing = editingLogId === row.id;
                    return (
                      <div key={row.id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[14px] font-bold text-[var(--adm-ink)]">
                              {row.studentName}
                            </p>
                            <p className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                              {row.dateKey} · Class {row.classNumber} ·{" "}
                              {row.method === "STUDENT_CHECKIN" ? "Self check-in" : "Teacher"}
                            </p>
                          </div>
                          <AdminStatusPill
                            tone={
                              row.status === "PRESENT"
                                ? "success"
                                : row.status === "LATE"
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {row.status}
                          </AdminStatusPill>
                        </div>

                        {isEditing ? (
                          <div className="space-y-2 pt-1">
                            <select
                              value={editStatus}
                              onChange={(e) =>
                                setEditStatus(e.target.value as "PRESENT" | "LATE" | "ABSENT")
                              }
                              className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-3 text-[13px] font-semibold text-[var(--adm-ink)]"
                            >
                              <option value="PRESENT">PRESENT</option>
                              <option value="LATE">LATE</option>
                              <option value="ABSENT">ABSENT</option>
                            </select>
                            <input
                              type="text"
                              value={editRemarks}
                              onChange={(e) => setEditRemarks(e.target.value)}
                              placeholder="Optional reason..."
                              className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-3 text-[13px] text-[var(--adm-ink)]"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={savingCorrection}
                                onClick={() => void saveCorrection(row.id)}
                                className="ml-adm-btn-primary h-11 flex-1 text-[13px]"
                              >
                                {savingCorrection ? "Saving..." : "Save correction"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingLogId(null)}
                                className="ml-adm-btn-secondary h-11 px-4 text-[13px]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[12px] text-[var(--adm-muted)] truncate">
                              {row.remarks || "No remarks"}
                            </span>
                            <button
                              type="button"
                              onClick={() => startCorrection(row)}
                              className="text-[12px] font-semibold text-[var(--adm-gold)] min-h-[44px] inline-flex items-center shrink-0"
                            >
                              Correct →
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* New Session Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Create Attendance Session"
        description="Schedule an attendance window for a tuition class."
      >
        <form onSubmit={handleCreateSession} className="space-y-4">
          {errorMsg && (
            <div className="rounded-base bg-danger-bg border border-danger-border p-3 text-body-sm text-danger-fg">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">Class *</label>
            <select
              value={classNumber}
              onChange={(e) => {
                const c = parseInt(e.target.value, 10);
                setClassNumber(c);
                setTitle(`Class ${c} Tuition Session`);
              }}
              className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
            >
              <option value={6}>Class 6</option>
              <option value={7}>Class 7</option>
              <option value={8}>Class 8</option>
              <option value={9}>Class 9</option>
              <option value={10}>Class 10</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">Session Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">Date *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-body-sm font-semibold text-ink-700">Start Time *</label>
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-body-sm font-semibold text-ink-700">End Time *</label>
              <input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
                required
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
            <div>
              <span className="font-bold text-body-sm text-ink-900 block">Allow Student Self Check-In</span>
              <span className="text-body-sm text-ink-500">Students can mark attendance during this window</span>
            </div>
            <SymbioteToggle
              checked={studentCheckIn}
              ariaLabel="Allow Student Self Check-In"
              onChange={(checked) => setStudentCheckIn(checked)}
            />
          </label>

          <div className="flex justify-end space-x-2 pt-3 border-t border-ink-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
              disabled={isCreating}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isCreating} disabled={isCreating}>
              Create Session &amp; Load Roster
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
