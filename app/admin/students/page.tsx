"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Users, UserPlus, GraduationCap, Wallet } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AddStudentModal } from "@/components/admin/add-student-modal";
import { ResetPinModal } from "@/components/admin/reset-pin-modal";
import { EditStudentModal } from "@/components/admin/edit-student-modal";
import {
  AdminProfileRequestsPanel,
  AdminWhatsAppWorkspace,
  useStudentOpsData,
} from "@/components/admin/admin-profile-and-reminders";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminPaginationFooter,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

interface StudentItem {
  id: string;
  studentCode: string;
  name: string;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  phone: string | null;
  dateOfBirth: string | null;
  joinedAt: string;
  rollNumber: string;
  className: string;
  classNumber: number | null;
  sessionName: string;
  enrollmentId: string | null;
  monthlyFeeAmount?: number | null;
  feeCurrency?: string;
  feesActive?: boolean;
  feeNotes?: string | null;
  feeStartDate?: string | null;
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function StudentsManagementPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<"directory" | "requests" | "messaging">("directory");
  const ops = useStudentOpsData();

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modals & confirmation dialogs
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [resetPinStudent, setResetPinStudent] = useState<{ id: string; name: string } | null>(null);
  const [editStudent, setEditStudent] = useState<StudentItem | null>(null);
  const [statusTarget, setStatusTarget] = useState<StudentItem | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const fetchStudents = useCallback(async (page = 1) => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "20",
      });

      if (search.trim()) params.append("search", search.trim());
      if (classFilter !== "all") params.append("classNumber", classFilter);
      if (statusFilter !== "all") params.append("status", statusFilter);

      const res = await fetch(`/api/students?${params.toString()}`);
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load students.");
      }

      setLoadError(null);
      setStudents(data.students);
      setPagination(data.pagination);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load students.");
    } finally {
      setIsLoading(false);
    }
  }, [search, classFilter, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStudents(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchStudents]);

  const confirmStatusToggle = async () => {
    if (!statusTarget) return;
    const nextStatus = statusTarget.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setTogglingStatus(true);
    try {
      const res = await fetch(`/api/students/${statusTarget.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not update the student status.");
      }
      toast.success("Status updated", `${statusTarget.name} marked ${nextStatus.toLowerCase()}.`);
      setStatusTarget(null);
      await fetchStudents(pagination.page);
    } catch (err) {
      toast.error(
        "Could not update status",
        err instanceof Error ? err.message : "Please try again.",
      );
    } finally {
      setTogglingStatus(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* V4 Header (Figma 27-2 / 27-367) */}
      <AdminPageHeader
        title="Students"
        subtitle="Manage enrollment, profile approvals, and WhatsApp student communication."
        primaryAction={
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Add student</span>
          </button>
        }
        secondaryAction={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Link
              href="/admin/students/promotion"
              className="ml-adm-btn-secondary inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 px-3.5 text-[12px]"
            >
              <GraduationCap className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
              <span>Promotion</span>
            </Link>
            <Link
              href="/admin/fees"
              className="ml-adm-btn-secondary inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 px-3.5 text-[12px]"
            >
              <Wallet className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
              <span>Fees</span>
            </Link>
          </div>
        }
      />

      {/* Separated V4 Workspace Tabs */}
      <AdminTabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as typeof activeTab)}
        tabs={[
          { id: "directory", label: "Directory", count: pagination.total },
          { id: "requests", label: "Requests", count: ops.requests.length },
          { id: "messaging", label: "Messaging", count: ops.waLogs.length },
        ]}
      />

      {activeTab === "directory" && (
        <div className="space-y-4">
          <AdminFilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search name, roll number or ID..."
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
                  { value: "INACTIVE", label: "Inactive" },
                ],
              },
            ]}
            summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${statusFilter === "all" ? "All statuses" : statusFilter.toLowerCase()} (${pagination.total} students)`}
            onReset={() => {
              setSearch("");
              setClassFilter("all");
              setStatusFilter("all");
            }}
          />

          <div className="ml-adm-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
              <span className="text-[13px] font-bold text-[var(--adm-ink)] tabular-nums">
                {pagination.total} student{pagination.total === 1 ? "" : "s"}
              </span>
              {pagination.total > 0 && (
                <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
              )}
            </div>

            {isLoading ? (
              <LoadingState label="Loading students list..." className="py-12" />
            ) : loadError ? (
              <ErrorState
                title="Could not load students"
                description={loadError}
                onRetry={() => void fetchStudents(1)}
                retryLabel="Retry"
              />
            ) : students.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6 text-[var(--adm-muted)]" aria-hidden="true" />}
                title="No students found"
                description="Add your first student or adjust the active directory filters."
              />
            ) : (
              <>
                {/* Desktop Directory Table (Figma 27-2) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                      <tr>
                        <th scope="col" className="px-4 py-3">Student</th>
                        <th scope="col" className="px-4 py-3">ID / Roll</th>
                        <th scope="col" className="px-4 py-3">Class</th>
                        <th scope="col" className="px-4 py-3">Monthly fee</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                        <th scope="col" className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((student) => (
                        <tr key={student.id} className="ml-adm-row">
                          <td className="px-4 py-3">
                            <Link
                              href={`/admin/students/${student.id}`}
                              className="flex items-center gap-3 group"
                            >
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]">
                                {initialsFromName(student.name)}
                              </span>
                              <div className="min-w-0">
                                <span className="font-semibold text-[var(--adm-ink)] group-hover:text-[var(--adm-gold)] block truncate">
                                  {student.name}
                                </span>
                                <span className="text-[11px] text-[var(--adm-muted)]">
                                  Session {student.sessionName}
                                </span>
                              </div>
                            </Link>
                          </td>
                          <td className="px-4 py-3 font-mono text-[12px] tabular-nums">
                            <span className="font-semibold text-[var(--adm-gold)] block">
                              {student.studentCode}
                            </span>
                            <span className="text-[11px] text-[var(--adm-muted)]">
                              {student.rollNumber}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[var(--adm-ink)]">{student.className}</td>
                          <td className="px-4 py-3 font-semibold text-[var(--adm-ink)] tabular-nums">
                            {student.monthlyFeeAmount != null ? (
                              <>
                                ₹{student.monthlyFeeAmount.toLocaleString("en-IN")}
                                {student.feesActive === false && (
                                  <span className="ml-1 text-[11px] text-[var(--adm-muted)]">(Paused)</span>
                                )}
                              </>
                            ) : (
                              <span className="text-[var(--adm-muted)] font-normal">Not set</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <AdminStatusPill tone={student.status === "ACTIVE" ? "success" : "danger"}>
                              {student.status === "ACTIVE" ? "Active" : "Inactive"}
                            </AdminStatusPill>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <AdminRecordActionMenu
                              contextTitle={student.name}
                              contextSubtitle={`${student.className} · ${student.studentCode} · ${student.rollNumber}`}
                              actions={[
                                {
                                  id: "profile",
                                  label: "Open full profile",
                                  href: `/admin/students/${student.id}`,
                                },
                                {
                                  id: "syllabus",
                                  label: "Track syllabus",
                                  href: `/admin/syllabus?studentId=${student.id}`,
                                },
                                {
                                  id: "edit",
                                  label: "Edit student & fee",
                                  onClick: () => setEditStudent(student),
                                },
                                {
                                  id: "pin",
                                  label: "Reset login PIN",
                                  onClick: () => setResetPinStudent({ id: student.id, name: student.name }),
                                },
                                {
                                  id: "toggle-status",
                                  label: student.status === "ACTIVE" ? "Deactivate account" : "Reactivate account",
                                  destructive: student.status === "ACTIVE",
                                  onClick: () => setStatusTarget(student),
                                },
                              ]}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Vertical Directory Cards (Figma 27-367) */}
                <div className="md:hidden divide-y divide-[var(--adm-divider)]">
                  {students.map((student) => (
                    <div key={student.id} className="p-4 flex items-start justify-between gap-3">
                      <Link href={`/admin/students/${student.id}`} className="flex items-start gap-3 min-w-0 flex-1">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)] mt-0.5">
                          {initialsFromName(student.name)}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[14px] font-semibold text-[var(--adm-ink)] truncate">
                              {student.name}
                            </p>
                            <AdminStatusPill tone={student.status === "ACTIVE" ? "success" : "danger"}>
                              {student.status === "ACTIVE" ? "Active" : "Inactive"}
                            </AdminStatusPill>
                          </div>
                          <p className="text-[12px] text-[var(--adm-muted)]">
                            {student.className} ·{" "}
                            <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                              {student.monthlyFeeAmount != null
                                ? `₹${student.monthlyFeeAmount.toLocaleString("en-IN")}`
                                : "Fee unset"}
                            </span>
                          </p>
                          <p className="text-[11px] font-mono text-[var(--adm-muted)] tabular-nums">
                            {student.studentCode} · {student.rollNumber}
                          </p>
                        </div>
                      </Link>
                      <AdminRecordActionMenu
                        contextTitle={student.name}
                        contextSubtitle={`${student.className} · ${student.studentCode}`}
                        actions={[
                          {
                            id: "profile",
                            label: "Open full profile",
                            href: `/admin/students/${student.id}`,
                          },
                          {
                            id: "syllabus",
                            label: "Track syllabus",
                            href: `/admin/syllabus?studentId=${student.id}`,
                          },
                          {
                            id: "edit",
                            label: "Edit student & fee",
                            onClick: () => setEditStudent(student),
                          },
                          {
                            id: "pin",
                            label: "Reset login PIN",
                            onClick: () => setResetPinStudent({ id: student.id, name: student.name }),
                          },
                          {
                            id: "toggle-status",
                            label: student.status === "ACTIVE" ? "Deactivate account" : "Reactivate account",
                            destructive: student.status === "ACTIVE",
                            onClick: () => setStatusTarget(student),
                          },
                        ]}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            <AdminPaginationFooter
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              limit={pagination.limit}
              onPageChange={(p) => void fetchStudents(p)}
            />
          </div>
        </div>
      )}

      {activeTab === "requests" && (
        <AdminProfileRequestsPanel
          requests={ops.requests}
          autoApprove={ops.autoApprove}
          busyId={ops.busyId}
          onToggleAutoApprove={ops.toggleAutoApprove}
          onResolveRequest={ops.resolveRequest}
        />
      )}

      {activeTab === "messaging" && (
        <AdminWhatsAppWorkspace
          waStatus={ops.waStatus}
          targetsByCat={ops.targetsByCat}
          templates={ops.templates}
          setTemplates={ops.setTemplates}
          waLogs={ops.waLogs}
          phoneNumberIdInput={ops.phoneNumberIdInput}
          setPhoneNumberIdInput={ops.setPhoneNumberIdInput}
          templateNameInput={ops.templateNameInput}
          setTemplateNameInput={ops.setTemplateNameInput}
          savingWaConfig={ops.savingWaConfig}
          sendingReminders={ops.sendingReminders}
          dispatchConfirmed={ops.dispatchConfirmed}
          onToggleWhatsAppGlobal={ops.toggleWhatsAppGlobal}
          onSaveWhatsAppCloudConfig={ops.saveWhatsAppCloudConfig}
          onQueueCategory={ops.queueCategoryReminders}
          onRunAllAutomations={ops.runAllAutomations}
        />
      )}

      {/* Account Activation / Deactivation Confirmation */}
      <Modal
        isOpen={!!statusTarget}
        onClose={() => !togglingStatus && setStatusTarget(null)}
        title={statusTarget?.status === "ACTIVE" ? "Deactivate student?" : "Reactivate student?"}
        description={
          statusTarget?.status === "ACTIVE"
            ? `${statusTarget.name} will no longer be able to sign in or take official examinations.`
            : `Restore active portal and exam access for ${statusTarget?.name ?? "this student"}.`
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={togglingStatus}
            onClick={() => setStatusTarget(null)}
            className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-4 text-[13px]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={togglingStatus}
            onClick={() => void confirmStatusToggle()}
            className="ml-adm-btn-primary inline-flex min-h-[44px] items-center px-4 text-[13px]"
          >
            {statusTarget?.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
          </button>
        </div>
      </Modal>

      <AddStudentModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSuccess={() => void fetchStudents(1)}
      />

      <EditStudentModal
        isOpen={!!editStudent}
        studentId={editStudent?.id || null}
        currentName={editStudent?.name || ""}
        studentCode={editStudent?.studentCode || ""}
        rollNumber={editStudent?.rollNumber || ""}
        currentPhone={editStudent?.phone}
        currentMonthlyFeeAmount={editStudent?.monthlyFeeAmount ?? null}
        currentFeesActive={editStudent?.feesActive ?? true}
        currentFeeStartDate={editStudent?.feeStartDate ?? null}
        currentFeeNotes={editStudent?.feeNotes ?? null}
        onClose={() => setEditStudent(null)}
        onSuccess={() => void fetchStudents(pagination.page)}
      />

      <ResetPinModal
        isOpen={!!resetPinStudent}
        studentId={resetPinStudent?.id || null}
        studentName={resetPinStudent?.name || null}
        onClose={() => setResetPinStudent(null)}
        onSuccess={() => void fetchStudents(pagination.page)}
      />
    </div>
  );
}
