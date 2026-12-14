"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Award,
  BookOpen,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  FileText,
  History,
  KeyRound,
  Pencil,
  Phone,
  Trophy,
  Wallet,
} from "lucide-react";
import { EditStudentModal } from "@/components/admin/edit-student-modal";
import { ResetPinModal } from "@/components/admin/reset-pin-modal";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  AdminKpiGrid,
  AdminPageHeader,
  AdminStatusPill,
} from "@/components/admin/v3-ui";

interface EnrollmentDetail {
  id: string;
  rollNumber: string;
  status: string;
  createdAt: string;
  class: { name: string; classNumber: number };
  academicSession: { name: string };
}

interface MovementDetail {
  id: string;
  movementType: string;
  reason: string | null;
  createdAt: string;
}

interface ResultDetail {
  id: string;
}

interface StudentDetailData {
  id: string;
  studentCode: string;
  name: string;
  status: string;
  phone: string | null;
  dateOfBirth: string | null;
  joinedAt: string;
  activeEnrollment?: {
    id: string;
    rollNumber: string;
    class?: { name: string };
  };
  enrollments: EnrollmentDetail[];
  academicMovements: MovementDetail[];
  results: ResultDetail[];
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function StudentDetailPage() {
  const params = useParams();
  const id = params.id as string;

  const [student, setStudent] = useState<StudentDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isResetPinOpen, setIsResetPinOpen] = useState(false);

  const loadStudent = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`/api/students/${id}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Student not found.");
      }
      setErrorMsg(null);
      setStudent(data.student);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error loading student details.");
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadStudent();
  }, [loadStudent]);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <LoadingState label="Loading student profile..." />
      </div>
    );
  }

  if (errorMsg || !student) {
    return (
      <ErrorState
        title="Student not found"
        description={errorMsg || "Unable to load this student record."}
        onRetry={() => void loadStudent()}
        retryLabel="Retry"
      />
    );
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        backHref="/admin/students"
        backLabel="Back to directory"
        title={student.name}
        subtitle={`${student.studentCode} · Roll ${student.activeEnrollment?.rollNumber || "N/A"} · ${student.activeEnrollment?.class?.name || "Unassigned"}`}
        primaryAction={
          <button
            type="button"
            onClick={() => setIsEditOpen(true)}
            className="ml-adm-btn-primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 px-4 text-[13px]"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit account</span>
          </button>
        }
        secondaryAction={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setIsResetPinOpen(true)}
              className="ml-adm-btn-secondary inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 px-3.5 text-[12px]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
              <span>Reset PIN</span>
            </button>
            <Link
              href={`/admin/students/${student.id}/report-card`}
              className="ml-adm-btn-secondary inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 px-3.5 text-[12px]"
            >
              <FileText className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
              <span>Report card</span>
            </Link>
          </div>
        }
      />

      {/* Profile Identity Strip (Figma 27-1082 / 27-1276) */}
      <div className="ml-adm-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-12 w-12 shrink-0 rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[var(--adm-gold)] flex items-center justify-center text-[15px] font-bold">
            {initialsFromName(student.name)}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-bold text-[var(--adm-ink)] truncate">
                {student.name}
              </span>
              <AdminStatusPill tone={student.status === "ACTIVE" ? "success" : "danger"}>
                {student.status === "ACTIVE" ? "Active" : student.status}
              </AdminStatusPill>
            </div>
            <p className="text-[12px] text-[var(--adm-muted)] font-mono tabular-nums">
              {student.studentCode} · Roll {student.activeEnrollment?.rollNumber || "N/A"}
            </p>
          </div>
        </div>

        {student.phone && (
          <div className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3 py-2 text-[12px] font-medium text-[var(--adm-ink)] tabular-nums self-start sm:self-center">
            <Phone className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
            <span>{student.phone}</span>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <AdminKpiGrid
        columns={4}
        items={[
          {
            label: "Official tests",
            value: student.results.length,
            sublabel: "Completed assessments",
            icon: <Award className="h-4 w-4" />,
          },
          {
            label: "Enrollments",
            value: student.enrollments.length,
            sublabel: student.activeEnrollment?.class?.name || "Unassigned",
            icon: <Calendar className="h-4 w-4" />,
          },
          {
            label: "Joined",
            value: new Date(student.joinedAt).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }),
            sublabel: "Tuition onboarding",
            icon: <CheckCircle2 className="h-4 w-4" />,
          },
          {
            label: "Account status",
            value: student.status === "ACTIVE" ? "Active" : student.status,
            sublabel: "Portal sign-in state",
            accent: student.status === "ACTIVE" ? "success" : "danger",
          },
        ]}
      />

      {/* Quick Module Links (Syllabus, Results, BSC, Attendance, Fees) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { label: "Syllabus", href: `/admin/syllabus?studentId=${student.id}`, Icon: BookOpen },
          { label: "Results", href: "/admin/results", Icon: Award },
          { label: "BSC & Trophies", href: "/admin/leaderboard", Icon: Trophy },
          { label: "Attendance", href: "/admin/attendance", Icon: CalendarCheck2 },
          { label: "Fee ledger", href: "/admin/fees", Icon: Wallet },
        ].map(({ label, href, Icon }) => (
          <Link
            key={label}
            href={href}
            className="ml-adm-card px-3.5 py-3 flex items-center gap-2.5 text-[13px] font-semibold text-[var(--adm-ink)] hover:border-[var(--adm-gold-border)] hover:bg-[var(--adm-elevated)] transition-colors"
          >
            <Icon className="h-4 w-4 text-[var(--adm-gold)] shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Session History */}
        <div className="ml-adm-card overflow-hidden">
          <div className="border-b border-[var(--adm-divider)] px-4 py-3 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
              Academic session history
            </h2>
          </div>
          <div className="divide-y divide-[var(--adm-divider)]">
            {student.enrollments.map((enr) => (
              <div key={enr.id} className="p-4 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-[13px] font-semibold text-[var(--adm-ink)]">
                    {enr.class.name} · Session {enr.academicSession.name}
                  </p>
                  <p className="text-[12px] font-mono text-[var(--adm-muted)] tabular-nums">
                    Roll {enr.rollNumber} · Enrolled{" "}
                    {new Date(enr.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <AdminStatusPill tone={enr.status === "ACTIVE" ? "success" : "neutral"}>
                  {enr.status}
                </AdminStatusPill>
              </div>
            ))}
          </div>
        </div>

        {/* Movement Log */}
        <div className="ml-adm-card overflow-hidden">
          <div className="border-b border-[var(--adm-divider)] px-4 py-3 flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
              Promotion &amp; rollback log
            </h2>
          </div>
          {student.academicMovements.length === 0 ? (
            <p className="p-6 text-center text-[13px] text-[var(--adm-muted)]">
              No promotion or rollback movements recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--adm-divider)]">
              {student.academicMovements.map((move) => (
                <div key={move.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <AdminStatusPill tone={move.movementType === "PROMOTION" ? "gold" : "neutral"}>
                      {move.movementType}
                    </AdminStatusPill>
                    <span className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                      {new Date(move.createdAt).toLocaleDateString("en-IN")}
                    </span>
                  </div>
                  {move.reason && (
                    <p className="text-[12px] text-[var(--adm-ink)] pt-1">{move.reason}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <EditStudentModal
        isOpen={isEditOpen}
        studentId={student.id}
        currentName={student.name}
        studentCode={student.studentCode}
        rollNumber={student.activeEnrollment?.rollNumber || ""}
        currentPhone={student.phone}
        onClose={() => setIsEditOpen(false)}
        onSuccess={(updatedName) => {
          setStudent((prev) => (prev ? { ...prev, name: updatedName } : null));
        }}
      />

      <ResetPinModal
        isOpen={isResetPinOpen}
        studentId={student.id}
        studentName={student.name}
        onClose={() => setIsResetPinOpen(false)}
        onSuccess={() => void loadStudent()}
      />
    </div>
  );
}
