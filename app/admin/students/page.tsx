"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Search,
  KeyRound,
  Eye,
  Pencil,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AddStudentModal } from "@/components/admin/add-student-modal";
import { ResetPinModal } from "@/components/admin/reset-pin-modal";
import { EditStudentModal } from "@/components/admin/edit-student-modal";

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
}

export default function StudentsManagementPage() {
  const toast = useToast();
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  /** Load failure, surfaced rather than swallowed into the console. */
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [resetPinStudent, setResetPinStudent] = useState<{ id: string; name: string } | null>(null);
  const [editStudent, setEditStudent] = useState<StudentItem | null>(null);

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
      fetchStudents(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchStudents]);

  const toggleStudentStatus = async (student: StudentItem) => {
    const nextStatus = student.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    const confirmMsg =
      nextStatus === "INACTIVE"
        ? `Are you sure you want to deactivate ${student.name}? Deactivated students cannot login to write exams.`
        : `Reactivate ${student.name}?`;

    if (!confirm(confirmMsg)) return;

    try {
      const res = await fetch(`/api/students/${student.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not update the student status.");
      }
      toast.success("Status updated", "The change is saved.");
      await fetchStudents(pagination.page);
    } catch (err) {
      // A status toggle that fails silently is a trap: the row still shows the old
      // status with no indication that nothing happened.
      toast.error(
        "Could not update status",
        err instanceof Error ? err.message : "Please try again."
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <Users className="h-6 w-6 mr-2 text-brand-600" />
            Student Management
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Enrolled students across Class 6–10 with permanent IDs and academic roll numbers
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Link href="/admin/students/promotion">
            <Button variant="outline" size="sm" className="space-x-1.5">
              <GraduationCap className="h-4 w-4 text-brand-600" />
              <span>Promotion & Rollback</span>
            </Button>
          </Link>
          <Button size="sm" onClick={() => setIsAddOpen(true)} className="space-x-1.5">
            <UserPlus className="h-4 w-4" />
            <span>Add Student</span>
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-ink-400" />
            <input
              type="text"
              placeholder="Search by name, roll number (e.g. 08-2627-001) or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-11 pl-10 pr-4 rounded-base border border-ink-300 text-body focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-11 rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Classes</option>
              <option value="6">Class 6</option>
              <option value="7">Class 7</option>
              <option value="8">Class 8</option>
              <option value="9">Class 9</option>
              <option value="10">Class 10</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 rounded-base border border-ink-300 bg-surface-raised px-3 text-body text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Students List — Hybrid Desktop Table & Mobile Touch Cards */}
      <Card>
        <CardHeader className="p-4 sm:p-5 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body font-bold text-ink-900">
            Total Students: <span className="tabular-nums">{pagination.total}</span>
          </CardTitle>
          {pagination.total > 0 && (
            <span className="text-body-sm text-ink-400 tabular-nums font-medium">
              Page {pagination.page} of {pagination.totalPages}
            </span>
          )}
        </CardHeader>
        <CardContent className="p-0">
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
              icon={<Users className="h-6 w-6 text-ink-300" aria-hidden="true" />}
              title="No students found"
              description="Add your first student to begin managing tuition classes."
            />
          ) : (
            <>
              {/* Mobile Touch Cards (< md) */}
              <div className="md:hidden divide-y divide-ink-100">
                {students.map((student) => (
                  <div key={student.id} className="p-4 space-y-3 hover:bg-surface-sunken/70 transition">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex items-center space-x-2">
                          <h4 className="font-bold text-body text-ink-900 truncate">{student.name}</h4>
                          {student.status === "ACTIVE" ? (
                            <Badge variant="success">Active</Badge>
                          ) : (
                            <Badge variant="danger">Inactive</Badge>
                          )}
                        </div>
                        <p className="text-body-sm text-ink-500 font-mono tabular-nums">
                          ID: <span className="text-brand-600 font-bold">{student.studentCode}</span> • Roll: {student.rollNumber}
                        </p>
                        <p className="text-body-sm text-ink-400">
                          {student.className} • Session {student.sessionName}
                        </p>
                      </div>
                    </div>

                    {/* Action Buttons with 44px min touch targets */}
                    <div className="flex items-center justify-end space-x-1.5 pt-1 border-t border-ink-100">
                      <Link href={`/admin/students/${student.id}`}>
                        <Button size="sm" variant="outline" className="h-9 px-3 text-body-sm space-x-1">
                          <Eye className="h-3.5 w-3.5 text-brand-600" />
                          <span>Profile</span>
                        </Button>
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditStudent(student)}
                        className="h-9 px-3 text-body-sm space-x-1"
                      >
                        <Pencil className="h-3.5 w-3.5 text-brand-600" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setResetPinStudent({ id: student.id, name: student.name })}
                        className="h-9 px-2.5 text-body-sm text-warning-fg"
                        title="Reset PIN"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleStudentStatus(student)}
                        className={`h-9 px-2.5 text-body-sm ${
                          student.status === "ACTIVE"
                            ? "text-danger-fg hover:bg-danger-bg"
                            : "text-success-fg hover:bg-success-bg"
                        }`}
                        title={student.status === "ACTIVE" ? "Deactivate" : "Activate"}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
                  <thead className="bg-surface-sunken text-body-sm font-bold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                    <tr>
                      <th scope="col" className="px-4 py-3.5">Student ID</th>
                      <th scope="col" className="px-4 py-3.5">Student Name</th>
                      <th scope="col" className="px-4 py-3.5">Roll Number</th>
                      <th scope="col" className="px-4 py-3.5">Class</th>
                      <th scope="col" className="px-4 py-3.5">Session</th>
                      <th scope="col" className="px-4 py-3.5">Status</th>
                      <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {students.map((student) => (
                      <tr key={student.id} className="hover:bg-surface-sunken/70 transition">
                        <td className="px-4 py-3.5 font-mono text-body-sm font-bold text-brand-700 tabular-nums">
                          {student.studentCode}
                        </td>
                        <td className="px-4 py-3.5 font-bold text-ink-900">{student.name}</td>
                        <td className="px-4 py-3.5 font-mono text-body-sm font-medium text-ink-700 tabular-nums">
                          {student.rollNumber}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-ink-900">{student.className}</td>
                        <td className="px-4 py-3.5 text-body-sm text-ink-500">{student.sessionName}</td>
                        <td className="px-4 py-3.5">
                          {student.status === "ACTIVE" ? (
                            <Badge variant="success">Active</Badge>
                          ) : (
                            <Badge variant="danger">Inactive</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right space-x-1">
                          <Link href={`/admin/students/${student.id}`}>
                            <button aria-label="View Full Profile & History"
                              title="View Full Profile & History"
                              className="p-2 rounded-base text-ink-500 hover:text-brand-600 hover:bg-brand-50 transition min-h-11 min-w-11"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </Link>
                          <button
                            onClick={() => setEditStudent(student)}
                            title="Edit Student Name"
                            className="p-2 rounded-base text-ink-500 hover:text-brand-600 hover:bg-brand-50 transition min-h-11 min-w-11"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() =>
                              setResetPinStudent({ id: student.id, name: student.name })
                            }
                            title="Reset PIN"
                            className="p-2 rounded-base text-ink-500 hover:text-warning-fg hover:bg-warning-bg transition min-h-11 min-w-11"
                          >
                            <KeyRound className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => toggleStudentStatus(student)}
                            title={
                              student.status === "ACTIVE"
                                ? "Deactivate Student"
                                : "Reactivate Student"
                            }
                            className={`p-2 rounded-base transition min-h-11 min-w-11 ${
                              student.status === "ACTIVE"
                                ? "text-ink-400 hover:text-danger-fg hover:bg-danger-bg"
                                : "text-success-fg hover:bg-success-bg"
                            }`}
                          >
                            <ShieldAlert className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination Controls */}
          {pagination.totalPages > 1 && (
            <div className="p-4 border-t border-ink-100 flex items-center justify-between">
              <span className="text-body-sm text-ink-500">
                Showing {(pagination.page - 1) * pagination.limit + 1} to{" "}
                {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
                {pagination.total} students
              </span>
              <div className="flex space-x-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagination.page <= 1}
                  onClick={() => fetchStudents(pagination.page - 1)}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" /> Prev
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => fetchStudents(pagination.page + 1)}
                >
                  Next <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Student Modal */}
      <AddStudentModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSuccess={() => fetchStudents(1)}
      />

      {/* Edit Student Modal */}
      <EditStudentModal
        isOpen={!!editStudent}
        studentId={editStudent?.id || null}
        currentName={editStudent?.name || ""}
        studentCode={editStudent?.studentCode || ""}
        rollNumber={editStudent?.rollNumber || ""}
        currentPhone={editStudent?.phone}
        onClose={() => setEditStudent(null)}
        onSuccess={() => fetchStudents(pagination.page)}
      />

      {/* Reset PIN Modal */}
      <ResetPinModal
        isOpen={!!resetPinStudent}
        studentId={resetPinStudent?.id || null}
        studentName={resetPinStudent?.name || null}
        onClose={() => setResetPinStudent(null)}
        onSuccess={() => fetchStudents(pagination.page)}
      />
    </div>
  );
}
