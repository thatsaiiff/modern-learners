"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { Download, Loader2, Users } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import {
  AdminFilterToolbar,
  AdminPageHeader,
  AdminStatusPill,
} from "@/components/admin/v3-ui";

interface StudentReportItem {
  id: string;
  studentCode: string;
  name: string;
  rollNumber: string;
  className: string;
  classNumber: number;
}

const EXPORT_DATASETS = [
  {
    key: "results",
    title: "Examination results",
    description: "Official scores, grades, normalized percentages, and submission timestamps.",
    cta: "Export results · CSV",
    href: "/api/reports/export/csv?type=results",
  },
  {
    key: "attendance",
    title: "Attendance records",
    description: "Session presence logs, student check-in sources, and teacher remarks.",
    cta: "Export attendance · CSV",
    href: "/api/reports/export/csv?type=attendance",
  },
  {
    key: "fees",
    title: "Tuition fee ledger",
    description: "Monthly fee obligations, UTR references, receipts, and approval status.",
    cta: "Export fee ledger · CSV",
    href: "/api/reports/export/csv?type=fees",
  },
] as const;

export default function AdminReportsDashboardPage() {
  const [classFilter, setClassFilter] = useState("8");
  const [search, setSearch] = useState("");
  const [students, setStudents] = useState<StudentReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const fetchStudents = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams({
        classNumber: classFilter,
        status: "ACTIVE",
      });
      const res = await fetch(`/api/students?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load students.");
      }

      setLoadError(null);
      setStudents(data.students);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load students.");
    } finally {
      setIsLoading(false);
    }
  }, [classFilter]);

  useEffect(() => {
    void fetchStudents();
  }, [fetchStudents]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q),
    );
  }, [students, search]);

  const triggerDownloadFeedback = (key: string) => {
    setDownloadingKey(key);
    setTimeout(() => {
      setDownloadingKey((prev) => (prev === key ? null : prev));
    }, 1400);
  };

  return (
    <div className="space-y-6">
      {/* V4 Header (Figma 27-3884 / 27-4136) */}
      <AdminPageHeader
        title="Reports & exports"
        subtitle="Download academic and operational datasets, or open printable individual report cards."
      />

      {/* Data Exports Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">Data exports</h2>
          <AdminStatusPill>CSV</AdminStatusPill>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {EXPORT_DATASETS.map((ds) => {
            const busy = downloadingKey === ds.key;
            return (
              <div key={ds.key} className="ml-adm-card p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[14px] font-bold text-[var(--adm-ink)]">{ds.title}</p>
                  <p className="text-[12px] text-[var(--adm-muted)] leading-relaxed">
                    {ds.description}
                  </p>
                </div>
                <a
                  href={ds.href}
                  download
                  onClick={() => triggerDownloadFeedback(ds.key)}
                  className="ml-adm-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-3.5 text-[12px]"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--adm-gold)]" aria-hidden="true" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[var(--adm-gold)]" aria-hidden="true" />
                  )}
                  <span>{busy ? "Preparing CSV..." : ds.cta}</span>
                </a>
              </div>
            );
          })}
        </div>
      </div>

      {/* Printable Report Cards Section */}
      <div className="space-y-3">
        <div>
          <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
            Student report cards
          </h2>
          <p className="text-[12px] text-[var(--adm-muted)]">
            Select a class to open individual printable report cards.
          </p>
        </div>

        <AdminFilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search student name, roll number or ID..."
          selects={[
            {
              id: "class",
              label: "Class",
              value: classFilter,
              onChange: setClassFilter,
              options: [
                { value: "6", label: "Class 6" },
                { value: "7", label: "Class 7" },
                { value: "8", label: "Class 8" },
                { value: "9", label: "Class 9" },
                { value: "10", label: "Class 10" },
              ],
            },
          ]}
          summaryText={`Class ${classFilter} · ${filteredStudents.length} active student${filteredStudents.length === 1 ? "" : "s"}`}
          onReset={() => {
            setSearch("");
            setClassFilter("8");
          }}
        />

        <div className="ml-adm-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
            <span className="text-[13px] font-bold text-[var(--adm-ink)]">
              Class {classFilter} roster
            </span>
            <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
              {filteredStudents.length} student{filteredStudents.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                <tr>
                  <th scope="col" className="px-4 py-3">Roll no</th>
                  <th scope="col" className="px-4 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Student ID</th>
                  <th scope="col" className="px-4 py-3">Class</th>
                  <th scope="col" className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[13px] text-[var(--adm-muted)]">
                      Loading class roster...
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr>
                    <td colSpan={5} className="p-4">
                      <ErrorState
                        title="Could not load students"
                        description={loadError}
                        onRetry={() => void fetchStudents()}
                        retryLabel="Retry"
                      />
                    </td>
                  </tr>
                ) : filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-4 text-center text-[var(--adm-muted)]">
                      <Users className="h-7 w-7 mx-auto mb-2 opacity-70" aria-hidden="true" />
                      <p className="font-semibold text-[14px] text-[var(--adm-ink)]">
                        No students enrolled
                      </p>
                      <p className="text-[12px] mt-0.5">
                        Enroll students in Class {classFilter} to generate report cards.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((stu) => (
                    <tr key={stu.id} className="ml-adm-row">
                      <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[var(--adm-ink)] tabular-nums">
                        {stu.rollNumber}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[var(--adm-ink)]">{stu.name}</td>
                      <td className="px-4 py-3 font-mono text-[12px] text-[var(--adm-gold)] tabular-nums">
                        {stu.studentCode}
                      </td>
                      <td className="px-4 py-3 text-[var(--adm-muted)]">{stu.className}</td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/admin/students/${stu.id}/report-card`}
                          className="inline-flex min-h-[44px] items-center text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
                        >
                          Open report card →
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (Figma 27-4136) */}
          <div className="md:hidden divide-y divide-[var(--adm-divider)]">
            {isLoading ? (
              <p className="py-10 text-center text-[13px] text-[var(--adm-muted)]">
                Loading class roster...
              </p>
            ) : loadError ? (
              <div className="p-4">
                <ErrorState
                  title="Could not load students"
                  description={loadError}
                  onRetry={() => void fetchStudents()}
                  retryLabel="Retry"
                />
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="py-10 px-4 text-center text-[13px] text-[var(--adm-muted)]">
                No students in Class {classFilter}.
              </div>
            ) : (
              filteredStudents.map((stu) => (
                <div key={stu.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--adm-ink)] truncate">
                      {stu.name}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--adm-muted)] tabular-nums">
                      {stu.studentCode} · Roll {stu.rollNumber}
                    </p>
                  </div>
                  <Link
                    href={`/admin/students/${stu.id}/report-card`}
                    className="min-h-[44px] inline-flex items-center text-[12px] font-semibold text-[var(--adm-gold)] shrink-0"
                  >
                    Open report →
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
