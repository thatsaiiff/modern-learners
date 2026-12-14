"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import type {
  AdminFeeRecordsResult,
  AdminStudentFeeRow,
  FeeReceiptView,
} from "@/lib/services/fee.service";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "./v3-ui";

function formatDateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateInput(iso: string | null | undefined): string {
  if (!iso) return "2026-12-30";
  return iso.slice(0, 10);
}

function formatCurrency(amount: number, currency = "INR"): string {
  const symbol = currency === "INR" ? "₹" : `${currency} `;
  return `${symbol}${amount.toLocaleString("en-IN")}`;
}

type StudentSortKey = "name" | "class" | "fee" | "startDate" | "status";
type PaymentSortKey = "paidAt" | "amount" | "studentName" | "status";
type SortDirection = "asc" | "desc";

const PAYMENT_STATUS_RANK: Record<FeeReceiptView["status"], number> = {
  SUBMITTED: 0,
  VERIFIED: 1,
  REJECTED: 2,
  PENDING: 3,
};

function studentStatusRank(s: AdminStudentFeeRow): number {
  if (s.overdueCount > 0) return 0;
  if (s.submittedCount > 0) return 1;
  if (s.feesActive) return 2;
  return 3;
}

export function AdminFeesView() {
  const toast = useToast();
  const [data, setData] = useState<AdminFeeRecordsResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<"payments" | "students">("payments");
  const [studentSortKey, setStudentSortKey] = useState<StudentSortKey>("name");
  const [studentSortDir, setStudentSortDir] = useState<SortDirection>("asc");
  const [paymentSortKey, setPaymentSortKey] = useState<PaymentSortKey>("paidAt");
  const [paymentSortDir, setPaymentSortDir] = useState<SortDirection>("desc");

  const [editingStudent, setEditingStudent] = useState<AdminStudentFeeRow | null>(null);
  const [feeAmountInput, setFeeAmountInput] = useState("");
  const [feesActiveInput, setFeesActiveInput] = useState(true);
  const [feeStartDateInput, setFeeStartDateInput] = useState("2026-12-30");
  const [feeNotesInput, setFeeNotesInput] = useState("");
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<FeeReceiptView | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeeReceiptView | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (classFilter !== "all") params.set("classNumber", classFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);

      const res = await fetch(`/api/admin/fees?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load fee ledger.");
      }
      setData({
        students: json.students,
        payments: json.payments,
        summary: json.summary,
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Network error loading fee ledger.");
    } finally {
      setIsLoading(false);
    }
  }, [search, classFilter, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLedger();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadLedger]);

  const openEditFeeModal = (student: AdminStudentFeeRow) => {
    setEditingStudent(student);
    setFeeAmountInput(
      student.monthlyFeeAmount != null ? String(student.monthlyFeeAmount) : ""
    );
    setFeesActiveInput(student.feesActive);
    setFeeStartDateInput(formatDateInput(student.feeStartDate));
    setFeeNotesInput(student.feeNotes || "");
  };

  const handleSaveFeeConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    const trimmedAmount = feeAmountInput.trim();
    const parsedAmount = trimmedAmount === "" ? null : Number(trimmedAmount);
    if (parsedAmount !== null && (Number.isNaN(parsedAmount) || parsedAmount < 0)) {
      toast.error("Invalid fee amount", "Enter a positive monthly fee amount or leave blank.");
      return;
    }

    try {
      setIsSavingConfig(true);
      const res = await fetch(`/api/admin/students/${editingStudent.studentId}/fees`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthlyFeeAmount: parsedAmount,
          feesActive: feesActiveInput,
          feeStartDate: feeStartDateInput || "2026-12-30",
          feeNotes: feeNotesInput.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Could not update fee config", json.error || "Please try again.");
        return;
      }

      toast.success("Student fee updated", `${editingStudent.name}'s fee schedule saved.`);
      setEditingStudent(null);
      await loadLedger();
    } catch {
      toast.error("Could not update fee config", "Network error while saving fee settings.");
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleVerifyPayment = async (
    paymentId: string,
    status: "VERIFIED" | "REJECTED",
    notes?: string
  ) => {
    try {
      setVerifyingId(paymentId);
      const res = await fetch(`/api/admin/fees/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, notes: notes?.trim() || null }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Verification update failed", json.error || "Please try again.");
        return;
      }
      toast.success(
        status === "VERIFIED" ? "Payment verified" : "Payment rejected",
        `Receipt ${json.payment.receiptNumber} marked ${status}.`
      );
      setRejectTarget(null);
      setRejectNotes("");
      await loadLedger();
    } catch {
      toast.error("Verification update failed", "Network error while updating payment.");
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDeleteRejectedPayment = async () => {
    if (!deleteTarget) return;
    try {
      setDeletingId(deleteTarget.id);
      const res = await fetch(`/api/admin/fees/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Delete failed", json.error || "Could not delete rejected entry.");
        return;
      }
      toast.success(
        "Rejected entry deleted",
        `${deleteTarget.studentName}'s rejected fee report was removed.`
      );
      setDeleteTarget(null);
      await loadLedger();
    } catch {
      toast.error("Delete failed", "Network error while deleting rejected entry.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleStudentColumnSort = (key: StudentSortKey) => {
    if (studentSortKey === key) {
      setStudentSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setStudentSortKey(key);
      setStudentSortDir(key === "fee" ? "desc" : "asc");
    }
  };

  const sortedStudents = useMemo(() => {
    const list = [...(data?.students ?? [])];
    const dir = studentSortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      let cmp = 0;
      if (studentSortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (studentSortKey === "class") {
        cmp = (a.classNumber ?? 999) - (b.classNumber ?? 999);
        if (cmp === 0) cmp = a.className.localeCompare(b.className);
      } else if (studentSortKey === "fee") {
        cmp = (a.monthlyFeeAmount ?? -1) - (b.monthlyFeeAmount ?? -1);
      } else if (studentSortKey === "startDate") {
        cmp =
          new Date(a.feeStartDate).getTime() - new Date(b.feeStartDate).getTime();
      } else if (studentSortKey === "status") {
        cmp = studentStatusRank(a) - studentStatusRank(b);
      }
      if (cmp !== 0) return cmp * dir;
      return a.name.localeCompare(b.name) * dir;
    });
    return list;
  }, [data?.students, studentSortKey, studentSortDir]);

  const sortedPayments = useMemo(() => {
    const list = [...(data?.payments ?? [])];
    const dir = paymentSortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      let cmp = 0;
      if (paymentSortKey === "paidAt") {
        cmp = new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime();
      } else if (paymentSortKey === "amount") {
        cmp = a.amount - b.amount;
      } else if (paymentSortKey === "studentName") {
        cmp = a.studentName.localeCompare(b.studentName);
      } else if (paymentSortKey === "status") {
        cmp = PAYMENT_STATUS_RANK[a.status] - PAYMENT_STATUS_RANK[b.status];
      }
      if (cmp !== 0) return cmp * dir;
      return (new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
    });
    return list;
  }, [data?.payments, paymentSortKey, paymentSortDir]);

  const activeSortDir = activeTab === "payments" ? paymentSortDir : studentSortDir;
  const toggleActiveSortDir = () => {
    if (activeTab === "payments") {
      setPaymentSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setStudentSortDir((d) => (d === "asc" ? "desc" : "asc"));
    }
  };

  const renderSortIcon = (key: StudentSortKey) => {
    if (studentSortKey !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />;
    }
    return studentSortDir === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
    );
  };

  const summary = data?.summary ?? {
    totalStudents: 0,
    configuredStudents: 0,
    totalCollectedAmount: 0,
    pendingVerificationCount: 0,
    overdueStudentCount: 0,
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Fees"
        subtitle="Manage per-student monthly tuition schedules and verify UPI receipts."
        primaryAction={
          <button
            type="button"
            onClick={() => setActiveTab("students")}
            className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Student schedules</span>
          </button>
        }
        secondaryAction={
          <Link
            href="/admin/students"
            className="ml-adm-btn-secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 px-3.5 text-[13px]"
          >
            <span>All students</span>
          </Link>
        }
      />

      {/* 4-Card KPI Row */}
      <AdminKpiGrid
        items={[
          {
            label: "Configured",
            value: `${summary.configuredStudents} / ${summary.totalStudents}`,
            sublabel: "Active fee schedules",
            icon: <Users className="h-4 w-4" />,
          },
          {
            label: "Verified collection",
            value: formatCurrency(summary.totalCollectedAmount),
            sublabel: "Approved UPI & cash receipts",
            accent: "success",
            icon: <Wallet className="h-4 w-4" />,
          },
          {
            label: "Pending review",
            value: summary.pendingVerificationCount,
            sublabel: "Awaiting verification",
            accent: summary.pendingVerificationCount > 0 ? "gold" : "default",
            icon: <Clock className="h-4 w-4" />,
          },
          {
            label: "Overdue students",
            value: summary.overdueStudentCount,
            sublabel: "Past 30th due date",
            accent: summary.overdueStudentCount > 0 ? "danger" : "default",
            icon: <AlertTriangle className="h-4 w-4" />,
          },
        ]}
      />

      {/* Underline Tabs with Counts */}
      <AdminTabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as "payments" | "students")}
        tabs={[
          { id: "payments", label: "Receipts", count: data?.payments.length ?? 0 },
          { id: "students", label: "Schedules", count: data?.students.length ?? 0 },
        ]}
      />

      {/* Shared Filter Toolbar + Mobile Filter Sheet */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search student, roll number, ID or receipt..."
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
              { value: "SUBMITTED", label: "Submitted (Verify)" },
              { value: "VERIFIED", label: "Verified" },
              { value: "PENDING", label: "Pending due" },
              { value: "REJECTED", label: "Rejected" },
            ],
          },
          {
            id: "sort",
            label: activeTab === "payments" ? "Sort receipts by" : "Sort schedules by",
            value: activeTab === "payments" ? paymentSortKey : studentSortKey,
            onChange: (val) =>
              activeTab === "payments"
                ? setPaymentSortKey(val as PaymentSortKey)
                : setStudentSortKey(val as StudentSortKey),
            options:
              activeTab === "payments"
                ? [
                    { value: "paidAt", label: "Sort: Date Paid" },
                    { value: "amount", label: "Sort: Amount" },
                    { value: "studentName", label: "Sort: Student Name" },
                    { value: "status", label: "Sort: Status" },
                  ]
                : [
                    { value: "name", label: "Sort: Student Name" },
                    { value: "class", label: "Sort: Class" },
                    { value: "fee", label: "Sort: Monthly Fee" },
                    { value: "startDate", label: "Sort: Start Date" },
                    { value: "status", label: "Sort: Status" },
                  ],
          },
        ]}
        extraRight={
          <button
            type="button"
            onClick={toggleActiveSortDir}
            aria-label={`Sort direction: ${activeSortDir === "asc" ? "Ascending" : "Descending"}`}
            className="ml-adm-btn-secondary inline-flex h-11 items-center gap-1.5 px-3 text-[12px]"
          >
            {activeSortDir === "asc" ? (
              <ArrowUp className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
            ) : (
              <ArrowDown className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
            )}
            <span>{activeSortDir === "asc" ? "Asc" : "Desc"}</span>
          </button>
        }
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${statusFilter === "all" ? "All statuses" : statusFilter.toLowerCase()}`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
          setStatusFilter("all");
        }}
      />

      {/* Main Content Container */}
      <div className="ml-adm-card overflow-hidden">
        {isLoading ? (
          <LoadingState label="Loading fee ledger..." className="py-12" />
        ) : loadError || !data ? (
          <ErrorState
            title="Could not load fee ledger"
            description={loadError || "Please try again."}
            onRetry={() => void loadLedger()}
          />
        ) : activeTab === "payments" ? (
          sortedPayments.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--adm-border)] bg-[var(--adm-elevated)] text-[var(--adm-gold)]">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-[15px] font-bold text-[var(--adm-ink)]">
                  No receipts to verify
                </h2>
                <p className="text-[12px] text-[var(--adm-muted)] max-w-sm mx-auto">
                  Students who pay via UPI or cash will appear here for verification and PDF receipt confirmation.
                </p>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("students")}
                  className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
                >
                  <ArrowRight className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                  <span>View schedules</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--adm-divider)]">
              {sortedPayments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--adm-elevated)]/45 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[12px] font-bold text-[var(--adm-gold)] tabular-nums">
                        {payment.receiptNumber || "PENDING RECEIPT"}
                      </span>
                      <AdminStatusPill
                        tone={
                          payment.status === "VERIFIED"
                            ? "success"
                            : payment.status === "REJECTED"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {payment.status}
                      </AdminStatusPill>
                      <span className="text-[14px] font-bold text-[var(--adm-ink)] tabular-nums">
                        {formatCurrency(payment.amount, payment.currency)}
                      </span>
                    </div>
                    <p className="text-[13px] text-[var(--adm-ink)]">
                      <strong>{payment.studentName}</strong> ({payment.studentCode} · {payment.className}) ·{" "}
                      {payment.label}
                    </p>
                    <p className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                      {payment.paymentMethod || "UPI"} ·{" "}
                      {payment.utrReference ? `UTR: ${payment.utrReference}` : "No UTR entered"} · Paid{" "}
                      {formatDateLabel(payment.paidAt)}
                    </p>
                    {payment.notes && (
                      <p className="text-[12px] text-[var(--adm-danger-fg)]">
                        Admin note: {payment.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {payment.status === "SUBMITTED" && (
                      <>
                        <button
                          type="button"
                          disabled={verifyingId !== null || deletingId !== null}
                          onClick={() => void handleVerifyPayment(payment.id, "VERIFIED")}
                          className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verify</span>
                        </button>
                        <button
                          type="button"
                          disabled={verifyingId !== null || deletingId !== null}
                          onClick={() => {
                            setRejectTarget(payment);
                            setRejectNotes(payment.notes || "");
                          }}
                          className="ml-adm-btn-danger inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {payment.status === "REJECTED" && (
                      <button
                        type="button"
                        disabled={verifyingId !== null || deletingId !== null}
                        onClick={() => setDeleteTarget(payment)}
                        className="ml-adm-btn-danger inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : sortedStudents.length === 0 ? (
          <EmptyState
            compact
            icon={<Users className="h-5 w-5" />}
            title="No students match your filter"
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleStudentColumnSort("name")}
                        className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] hover:text-[var(--adm-ink)]"
                      >
                        <span>Student</span>
                        {renderSortIcon("name")}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleStudentColumnSort("class")}
                        className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] hover:text-[var(--adm-ink)]"
                      >
                        <span>Class</span>
                        {renderSortIcon("class")}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleStudentColumnSort("fee")}
                        className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] hover:text-[var(--adm-ink)]"
                      >
                        <span>Monthly fee</span>
                        {renderSortIcon("fee")}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleStudentColumnSort("startDate")}
                        className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] hover:text-[var(--adm-ink)]"
                      >
                        <span>Start date</span>
                        {renderSortIcon("startDate")}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleStudentColumnSort("status")}
                        className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] hover:text-[var(--adm-ink)]"
                      >
                        <span>Status</span>
                        {renderSortIcon("status")}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3">Next due</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedStudents.map((student) => (
                    <tr key={student.studentId} className="ml-adm-row">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[var(--adm-ink)]">{student.name}</p>
                        <p className="font-mono text-[11px] text-[var(--adm-muted)] tabular-nums">
                          {student.studentCode} · {student.rollNumber}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[var(--adm-ink)]">
                        {student.className}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-[var(--adm-ink)] tabular-nums">
                        {student.monthlyFeeAmount != null
                          ? formatCurrency(student.monthlyFeeAmount, student.feeCurrency)
                          : "Not set"}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--adm-muted)] tabular-nums">
                        {formatDateLabel(student.feeStartDate)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <AdminStatusPill tone={student.feesActive ? "success" : "neutral"}>
                            {student.feesActive ? "Active" : "Paused"}
                          </AdminStatusPill>
                          {student.overdueCount > 0 && (
                            <AdminStatusPill tone="danger">{student.overdueCount} overdue</AdminStatusPill>
                          )}
                          {student.submittedCount > 0 && (
                            <AdminStatusPill tone="warning">{student.submittedCount} verify</AdminStatusPill>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] tabular-nums">
                        {student.nextDueCycle
                          ? `${student.nextDueCycle.label} (${formatDateLabel(student.nextDueCycle.dueDate)})`
                          : "Up to date"}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <AdminRecordActionMenu
                          contextTitle={student.name}
                          contextSubtitle={`${student.className} · ${student.monthlyFeeAmount != null ? formatCurrency(student.monthlyFeeAmount, student.feeCurrency) : "Fee not configured"}`}
                          actions={[
                            {
                              id: "edit-fee",
                              label: "Configure tuition fee",
                              onClick: () => openEditFeeModal(student),
                            },
                            {
                              id: "profile",
                              label: "Open student profile",
                              href: `/admin/students/${student.studentId}`,
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Schedule Cards (< md) */}
            <div className="md:hidden divide-y divide-[var(--adm-divider)]">
              {sortedStudents.map((student) => (
                <div key={student.studentId} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[var(--adm-ink)] truncate">
                        {student.name}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--adm-muted)]">
                        {student.studentCode} · {student.className}
                      </p>
                    </div>
                    <AdminStatusPill tone={student.feesActive ? "success" : "neutral"}>
                      {student.feesActive ? "Active" : "Paused"}
                    </AdminStatusPill>
                  </div>

                  <div className="flex items-center justify-between text-[12px] pt-0.5">
                    <span className="text-[var(--adm-muted)]">Monthly fee</span>
                    <span className="font-mono font-bold text-[var(--adm-ink)] tabular-nums">
                      {student.monthlyFeeAmount != null
                        ? formatCurrency(student.monthlyFeeAmount, student.feeCurrency)
                        : "Not set"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--adm-muted)]">Next due</span>
                    <span className="text-[var(--adm-ink)] tabular-nums">
                      {student.nextDueCycle
                        ? `${student.nextDueCycle.label} (${formatDateLabel(student.nextDueCycle.dueDate)})`
                        : "Up to date"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => openEditFeeModal(student)}
                      className="text-[12px] font-semibold text-[var(--adm-gold)] min-h-[44px] inline-flex items-center"
                    >
                      Configure schedule →
                    </button>
                    <AdminRecordActionMenu
                      contextTitle={student.name}
                      contextSubtitle={student.className}
                      actions={[
                        {
                          id: "edit-fee",
                          label: "Configure tuition fee",
                          onClick: () => openEditFeeModal(student),
                        },
                        {
                          id: "profile",
                          label: "Open student profile",
                          href: `/admin/students/${student.studentId}`,
                        },
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <p className="text-[11px] text-[var(--adm-muted)]">
        Fee schedules are due on the 30th of every month (starting Dec 30, 2026) and routed to UPI ID{" "}
        <code className="font-mono text-[var(--adm-gold)]">ohola@axisb</code>.
      </p>

      {/* Edit Student Fee Modal */}
      <Modal
        isOpen={!!editingStudent}
        onClose={() => !isSavingConfig && setEditingStudent(null)}
        dismissible={!isSavingConfig}
        title={
          editingStudent
            ? `Configure Tuition Fee — ${editingStudent.name}`
            : "Configure Tuition Fee"
        }
        description="Monthly dues generate on the 30th of each month starting from the billing start date."
        size="md"
      >
        <form onSubmit={handleSaveFeeConfig} className="space-y-4">
          <Input
            label="Monthly Tuition Fee (INR)"
            type="number"
            min="0"
            step="1"
            placeholder="e.g. 2500 (leave blank to unset)"
            value={feeAmountInput}
            onChange={(e) => setFeeAmountInput(e.target.value)}
            disabled={isSavingConfig}
          />

          <Input
            label="Billing Start Date"
            type="date"
            value={feeStartDateInput}
            onChange={(e) => setFeeStartDateInput(e.target.value)}
            disabled={isSavingConfig}
          />

          <label className="ml-glass-card-flat flex min-h-[44px] items-center gap-2.5 rounded-control border border-ink-200 px-3 py-2 text-body-sm font-semibold text-ink-900">
            <input
              type="checkbox"
              checked={feesActiveInput}
              onChange={(e) => setFeesActiveInput(e.target.checked)}
              disabled={isSavingConfig}
            />
            <span>Fee billing active for this student</span>
          </label>

          <Input
            label="Admin Fee Notes (Optional)"
            placeholder="e.g. Sibling discount applied"
            value={feeNotesInput}
            onChange={(e) => setFeeNotesInput(e.target.value)}
            disabled={isSavingConfig}
          />

          <div className="flex justify-end gap-2 border-t border-ink-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingStudent(null)}
              disabled={isSavingConfig}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingConfig}>
              Save Fee Schedule
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reject Receipt Modal */}
      <Modal
        isOpen={!!rejectTarget}
        onClose={() => !verifyingId && setRejectTarget(null)}
        dismissible={!verifyingId}
        title="Reject Fee Payment Receipt"
        description={
          rejectTarget
            ? `${rejectTarget.studentName} — ${rejectTarget.receiptNumber}`
            : undefined
        }
        size="sm"
      >
        {rejectTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifyPayment(rejectTarget.id, "REJECTED", rejectNotes);
            }}
            className="space-y-4"
          >
            <Input
              label="Reason shown to student"
              placeholder="e.g. UTR mismatch — please retry UPI payment"
              value={rejectNotes}
              onChange={(e) => setRejectNotes(e.target.value)}
              disabled={verifyingId !== null}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectTarget(null)}
                disabled={verifyingId !== null}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                isLoading={verifyingId === rejectTarget.id}
              >
                Reject Receipt
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Rejected Fee Entry Confirmation Modal */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => !deletingId && setDeleteTarget(null)}
        dismissible={!deletingId}
        title="Delete Rejected Fee Report"
        description={
          deleteTarget
            ? `${deleteTarget.studentName} — ${deleteTarget.label} (${formatCurrency(deleteTarget.amount, deleteTarget.currency)})`
            : undefined
        }
        size="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-control border border-danger-border bg-danger-bg p-3 text-body-sm text-danger-fg">
              This permanently removes the rejected payment report from the ledger and logs an audit entry. The student&apos;s billing cycle remains payable.
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingId !== null}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                isLoading={deletingId === deleteTarget.id}
                onClick={() => void handleDeleteRejectedPayment()}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete Rejected Entry
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
