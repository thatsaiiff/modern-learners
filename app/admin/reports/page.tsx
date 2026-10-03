"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  Download,
  Users,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface StudentReportItem {
  id: string;
  studentCode: string;
  name: string;
  rollNumber: string;
  className: string;
  classNumber: number;
}

export default function AdminReportsDashboardPage() {
  const [classFilter, setClassFilter] = useState("8");
  const [students, setStudents] = useState<StudentReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  /** Load failure, surfaced rather than swallowed into the console. */
  const [loadError, setLoadError] = useState<string | null>(null);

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
    fetchStudents();
  }, [fetchStudents]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
          <FileSpreadsheet className="h-6 w-6 mr-2 text-brand-600" />
          Academic Reports & Export Center
        </h2>
        <p className="text-body-sm sm:text-body text-ink-500 mt-1">
          Generate individual printable report cards, export full exam result datasets and attendance spreadsheets
        </p>
      </div>

      {/* Export Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Results CSV Export */}
        <Card className="border-brand-100 hover:border-brand-200 transition">
          <CardHeader className="p-5 pb-2">
            <CardTitle className="text-body-md font-bold flex items-center">
              <Download className="h-5 w-5 mr-2 text-brand-600" />
              Examination Results Dataset (CSV)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            <p className="text-body-sm text-ink-500">
              Download complete raw records of all official exam submissions with student IDs, marks, percentages, and grades.
            </p>
            <a href="/api/reports/export/csv?type=results" download>
              <Button size="sm" className="bg-brand-600 hover:bg-brand-700 space-x-1.5">
                <Download className="h-4 w-4" />
                <span>Export Exam Results (CSV)</span>
              </Button>
            </a>
          </CardContent>
        </Card>

        {/* Attendance CSV Export */}
        <Card className="border-success-border hover:border-success-border transition">
          <CardHeader className="p-5 pb-2">
            <CardTitle className="text-body-md font-bold flex items-center">
              <Download className="h-5 w-5 mr-2 text-success-fg" />
              Attendance Records Dataset (CSV)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            <p className="text-body-sm text-ink-500">
              Download session-by-session presence logs with check-in methods, timestamps, and teacher remarks.
            </p>
            <a href="/api/reports/export/csv?type=attendance" download>
              <Button size="sm" className="bg-success-fg hover:bg-success-fg space-x-1.5">
                <Download className="h-4 w-4" />
                <span>Export Attendance Log (CSV)</span>
              </Button>
            </a>
          </CardContent>
        </Card>
      </div>

      {/* Printable Report Cards Roster */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-body-md font-bold flex items-center">
              <Printer className="h-5 w-5 mr-2 text-brand-600" />
              Printable Student Report Cards Roster
            </CardTitle>
            <p className="text-body-sm text-ink-400 mt-0.5">
              Select class to generate official individual student report cards
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-body-sm font-semibold text-ink-500">Select Class:</span>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-10 rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="6">Class 6</option>
              <option value="7">Class 7</option>
              <option value="8">Class 8</option>
              <option value="9">Class 9</option>
              <option value="10">Class 10</option>
            </select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th scope="col" className="px-4 py-3.5">Roll No</th>
                  <th scope="col" className="px-4 py-3.5">Student Name</th>
                  <th scope="col" className="px-4 py-3.5">Student ID</th>
                  <th scope="col" className="px-4 py-3.5">Class</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-body-sm text-ink-500">
                      Loading class roster...
                    </td>
                  </tr>
                ) : loadError ? (
                  <ErrorState
                    title="Could not load students"
                    description={loadError}
                    onRetry={() => void fetchStudents()}
                    retryLabel="Retry"
                  />
                ) : students.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-ink-500">
                      <Users className="h-8 w-8 mx-auto text-ink-300 mb-2" />
                      <p className="font-semibold text-body text-ink-700">No students enrolled</p>
                      <p className="text-body-sm text-ink-400 mt-0.5">
                        Enroll students in Class {classFilter} to generate report cards.
                      </p>
                    </td>
                  </tr>
                ) : (
                  students.map((stu) => (
                    <tr key={stu.id} className="hover:bg-surface-sunken/70 transition">
                      <td className="px-4 py-3.5 font-mono text-body-sm font-bold text-ink-900">
                        {stu.rollNumber}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-ink-900">{stu.name}</td>
                      <td className="px-4 py-3.5 font-mono text-body-sm text-brand-700">
                        {stu.studentCode}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-ink-700">{stu.className}</td>
                      <td className="px-4 py-3.5 text-right">
                        <Link href={`/admin/students/${stu.id}/report-card`}>
                          <Button size="sm" variant="outline" className="text-body-sm h-8 space-x-1">
                            <Printer className="h-3.5 w-3.5 text-brand-600" />
                            <span>Open Report Card</span>
                          </Button>
                        </Link>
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
