"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  GraduationCap,
  ArrowLeft,
  RotateCcw,
  Sparkles,
  AlertCircle,
  History,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface SessionItem {
  id: string;
  name: string;
  isActive: boolean;
}

interface RollbackHistoryItem {
  id: string;
  student: {
    id: string;
    studentCode: string;
    name: string;
  };
  fromEnrollment: {
    class: { name: string };
    academicSession: { name: string };
    rollNumber: string;
  } | null;
  toEnrollment: {
    class: { name: string };
    academicSession: { name: string };
    rollNumber: string;
  };
  reason: string | null;
  createdAt: string;
}

export default function AcademicPromotionPage() {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [rollbackHistory, setRollbackHistory] = useState<RollbackHistoryItem[]>([]);
  const [rollbackCount, setRollbackCount] = useState<number>(0);

  // Promotion Form state
  const [fromClassNumber, setFromClassNumber] = useState<number>(8);
  const [fromSessionId, setFromSessionId] = useState<string>("");
  const [toSessionId, setToSessionId] = useState<string>("");
  const [promotionReason, setPromotionReason] = useState<string>("");
  const [isPromoting, setIsPromoting] = useState(false);
  /**
   * Load failure, surfaced rather than swallowed into the console.
   *
   * This page drives PROMOTION, so a silent load failure is worse here than on a
   * read-only list: the session picker would be empty and the admin could believe
   * there are no sessions, or promote into the wrong one.
   */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [promotionSuccess, setPromotionSuccess] = useState<string | null>(null);
  const [promotionError, setPromotionError] = useState<string | null>(null);

  // Rollback Action state
  const [enrollmentIdToRollback, setEnrollmentIdToRollback] = useState("");
  const [rollbackReason, setRollbackReason] = useState("");
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [rollbackError, setRollbackError] = useState<string | null>(null);
  const [rollbackSuccessMsg, setRollbackSuccessMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [sessRes, rollRes] = await Promise.all([
        fetch("/api/academic/sessions"),
        fetch("/api/students/rollback"),
      ]);

      const sessData = await sessRes.json();
      const rollData = await rollRes.json();

      if (sessData.success) {
        setSessions(sessData.sessions);
        const active = sessData.sessions.find((s: SessionItem) => s.isActive);
        if (active) {
          setFromSessionId(active.id);
          setToSessionId(active.id);
        }
      }

      if (rollData.success) {
        setRollbackHistory(rollData.history);
        setRollbackCount(rollData.rollbackCount);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load promotion data.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  /**
   * True when the session list could not be loaded.
   *
   * Promotion MOVES STUDENTS between academic sessions. It is the most
   * destructive routine action in the product, and it depends entirely on the
   * session list. If that list failed to load, `sessions` is empty, the two
   * selects render blank, and the ids stay "" — so the submit button is already
   * disabled. That is accidental protection, not a control: the form still LOOKS
   * usable, and a stale id left over from a previous successful load would
   * otherwise still be submittable. So the check is explicit and the handler
   * refuses too, not just the button.
   */
  const dataUnavailable = isLoading || loadError !== null;

  const handlePromote = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromotionError(null);
    setPromotionSuccess(null);

    // Defence in depth: the form is disabled below, but a submit must never
    // promote students using a session list that is known not to have loaded.
    if (loadError) {
      setPromotionError(
        "The academic session list did not load, so promotion cannot run. Reload the page and try again."
      );
      return;
    }

    if (!fromSessionId || !toSessionId) {
      setPromotionError("Please select both source and target academic sessions.");
      return;
    }

    const confirmMsg =
      fromClassNumber === 10
        ? "Class 10 students will graduate and leave the active academic progression. Continue?"
        : `Promote all active Class ${fromClassNumber} students to Class ${fromClassNumber + 1}?`;

    if (!confirm(confirmMsg)) return;

    try {
      setIsPromoting(true);
      const res = await fetch("/api/students/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromClassNumber,
          fromSessionId,
          toSessionId,
          reason: promotionReason.trim() || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPromotionError(data.error || "Promotion failed.");
        setIsPromoting(false);
        return;
      }

      setPromotionSuccess(data.message);
      setPromotionReason("");
      setIsPromoting(false);
      loadData();
    } catch {
      setPromotionError("Network error. Please try again.");
      setIsPromoting(false);
    }
  };

  const handleRollback = async (e: React.FormEvent) => {
    // Same reasoning as promotion: rollback depends on the loaded data set.
    if (loadError) {
      setPromotionError(
        "The rollback history did not load, so this cannot run. Reload the page and try again."
      );
      return;
    }
    e.preventDefault();
    setRollbackError(null);
    setRollbackSuccessMsg(null);

    if (!enrollmentIdToRollback.trim()) {
      setRollbackError("Please provide an active Enrollment ID to rollback.");
      return;
    }

    if (!rollbackReason.trim()) {
      setRollbackError("A reason is required for rollback.");
      return;
    }

    try {
      setIsRollingBack(true);
      const res = await fetch("/api/students/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentId: enrollmentIdToRollback.trim(),
          reason: rollbackReason.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setRollbackError(data.error || "Rollback failed.");
        setIsRollingBack(false);
        return;
      }

      setRollbackSuccessMsg(data.message);
      setEnrollmentIdToRollback("");
      setRollbackReason("");
      setIsRollingBack(false);
      loadData();
    } catch {
      setRollbackError("Network error during rollback.");
      setIsRollingBack(false);
    }
  };

  return (
    <div className="space-y-6">
      {isLoading ? (
        <LoadingState label="Loading promotion data..." />
      ) : loadError ? (
        <ErrorState
          title="Could not load promotion data"
          description={`${loadError} Promotion moves students between academic sessions, so it is disabled until the data loads. The controls below are inactive for that reason, not because they are broken.`}
          onRetry={() => void loadData()}
          retryLabel="Retry"
        />
      ) : null}

      {/* Breadcrumb */}
      <div>
        <Link
          href="/admin/students"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Students
        </Link>
      </div>

      {/* Header & KPI */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <GraduationCap className="h-6 w-6 mr-2 text-brand-600" />
            Academic Promotion & Rollback Engine
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Automated progression across sessions preserving full academic and result history
          </p>
        </div>

        {/* KPI Banner Required by PRD */}
        <div className="rounded-control bg-warning-bg border border-warning-border px-4 py-3 flex items-center space-x-3">
          <RotateCcw className="h-5 w-5 text-warning-fg" />
          <div>
            <p className="text-body-sm font-semibold text-warning-fg uppercase tracking-wider">
              Students Rolled Back
            </p>
            <p className="text-title-sm font-extrabold text-warning-fg leading-tight">
              {rollbackCount} student{rollbackCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Batch Class Promotion Card */}
        <Card>
          <CardHeader className="p-5 border-b border-ink-100">
            <CardTitle className="text-body-md font-bold flex items-center">
              <Sparkles className="h-4 w-4 mr-2 text-brand-600" />
              Batch Class Promotion
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            {promotionError && (
              <div className="rounded-base bg-danger-bg border border-danger-border p-3 flex items-start space-x-2 text-body-sm text-danger-fg">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{promotionError}</span>
              </div>
            )}

            {promotionSuccess && (
              <div className="rounded-base bg-success-bg border border-success-border p-3 flex items-start space-x-2 text-body-sm text-success-fg">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{promotionSuccess}</span>
              </div>
            )}

            {/*
              `disabled` on the fieldset, not just the button: a disabled submit
              alone leaves the selects looking usable, and an admin can still
              change the target class and believe the change took effect.
            */}
            <fieldset disabled={dataUnavailable} className="space-y-4">
            <form onSubmit={handlePromote} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-body-sm font-semibold text-ink-700">From Class *</label>
                <select
                  value={fromClassNumber}
                  onChange={(e) => setFromClassNumber(parseInt(e.target.value, 10))}
                  className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                >
                  <option value={6}>Class 6 → Promotes to Class 7</option>
                  <option value={7}>Class 7 → Promotes to Class 8</option>
                  <option value={8}>Class 8 → Promotes to Class 9</option>
                  <option value={9}>Class 9 → Promotes to Class 10</option>
                  <option value={10}>Class 10 → Graduates (Leaves active tuition)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-ink-700">From Session *</label>
                  <select
                    value={fromSessionId}
                    onChange={(e) => setFromSessionId(e.target.value)}
                    className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.isActive ? "(Active)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-ink-700">Target Session *</label>
                  <select
                    value={toSessionId}
                    onChange={(e) => setToSessionId(e.target.value)}
                    className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-semibold text-ink-700">Remarks / Reason</label>
                <input
                  type="text"
                  placeholder="e.g. Annual Academic Year 2026-27 Promotion"
                  value={promotionReason}
                  onChange={(e) => setPromotionReason(e.target.value)}
                  className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                />
              </div>

              <Button
                type="submit"
                className="w-full"
                isLoading={isPromoting}
                disabled={dataUnavailable || isPromoting || !fromSessionId || !toSessionId}
              >
                Execute Academic Promotion
              </Button>

              {/*
                A successfully-loaded EMPTY session list is NOT a failure and must
                not look like one. It gets its own explanation, because "disabled"
                with no reason reads as a bug.
              */}
              {!dataUnavailable && sessions.length === 0 && (
                <p className="text-body-sm text-ink-500">
                  No academic sessions exist yet, so there is nothing to promote between. Create
                  a session first.
                </p>
              )}
            </form>
            </fieldset>
          </CardContent>
        </Card>

        {/* Promotion Rollback Form */}
        <Card>
          <CardHeader className="p-5 border-b border-ink-100">
            <CardTitle className="text-body-md font-bold flex items-center">
              <RotateCcw className="h-4 w-4 mr-2 text-warning-fg" />
              Manual Rollback / De-promotion
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            {rollbackError && (
              <div className="rounded-base bg-danger-bg border border-danger-border p-3 flex items-start space-x-2 text-body-sm text-danger-fg">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{rollbackError}</span>
              </div>
            )}

            {rollbackSuccessMsg && (
              <div className="rounded-base bg-success-bg border border-success-border p-3 flex items-start space-x-2 text-body-sm text-success-fg">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{rollbackSuccessMsg}</span>
              </div>
            )}

            <fieldset disabled={dataUnavailable} className="space-y-4">
            <form onSubmit={handleRollback} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-body-sm font-semibold text-ink-700">
                  Target Enrollment ID to Roll Back *
                </label>
                <input
                  type="text"
                  placeholder="Enrollment ID from student profile..."
                  value={enrollmentIdToRollback}
                  onChange={(e) => setEnrollmentIdToRollback(e.target.value)}
                  className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 font-mono text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-semibold text-ink-700">
                  Reason for Rollback *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Parental request, repeating Class 8 curriculum"
                  value={rollbackReason}
                  onChange={(e) => setRollbackReason(e.target.value)}
                  className="h-11 w-full rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <Button
                type="submit"
                variant="danger"
                className="w-full bg-warning-fg hover:bg-warning-fg"
                isLoading={isRollingBack}
                disabled={dataUnavailable || isRollingBack || !enrollmentIdToRollback || !rollbackReason}
              >
                Rollback Student Promotion
              </Button>
            </form>
            </fieldset>
          </CardContent>
        </Card>
      </div>

      {/* Rollback Audit History Table */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body-md font-bold flex items-center">
            <History className="h-4 w-4 mr-2 text-brand-600" />
            Rollback & Movement Audit Trail
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th scope="col" className="px-4 py-3.5">Date</th>
                  <th scope="col" className="px-4 py-3.5">Student</th>
                  <th scope="col" className="px-4 py-3.5">Rolled Back From</th>
                  <th scope="col" className="px-4 py-3.5">Restored Class</th>
                  <th scope="col" className="px-4 py-3.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {rollbackHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-ink-400 text-body-sm">
                      No rollback history recorded for this academic session.
                    </td>
                  </tr>
                ) : (
                  rollbackHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-sunken transition">
                      <td className="px-4 py-3.5 text-body-sm text-ink-500">
                        {new Date(item.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-bold text-ink-900 block">{item.student.name}</span>
                        <span className="font-mono text-body-sm text-brand-600">
                          {item.student.studentCode}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-body-sm">
                        {item.fromEnrollment ? (
                          <>
                            {item.fromEnrollment.class.name} ({item.fromEnrollment.rollNumber})
                          </>
                        ) : (
                          "N/A"
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-body-sm font-semibold text-success-fg">
                        {item.toEnrollment.class.name} ({item.toEnrollment.rollNumber})
                      </td>
                      <td className="px-4 py-3.5 text-body-sm text-ink-500 italic">
                        {item.reason || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
