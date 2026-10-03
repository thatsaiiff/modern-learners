"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { FileText, Upload, Eye, Plus, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ExamItem {
  id: string;
  title: string;
  class: { classNumber: number; name: string };
  subject: { name: string; code: string };
  chapter: { name: string } | null;
  durationMinutes: number;
  totalMarks: number;
  passingPercentage: number;
  status: "DRAFT" | "PUBLISHED" | "ACTIVE" | "CLOSED" | "ARCHIVED";
  createdAt: string;
  _count: {
    examQuestions: number;
    assignments: number;
    attempts: number;
  };
}

export default function ExamsListPage() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [classFilter, setClassFilter] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  /** Load failure, surfaced rather than swallowed into the console. */
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchExams = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (classFilter !== "all") params.append("classNumber", classFilter);

      const res = await fetch(`/api/exams?${params.toString()}`);
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load exams.");
      }

      setLoadError(null);
      setExams(data.exams);

    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load exams.");
    } finally {
      setIsLoading(false);
    }
  }, [classFilter]);

  useEffect(() => {
    fetchExams();
  }, [fetchExams]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <FileText className="h-6 w-6 mr-2 text-brand-600" />
            Examinations Manager
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Browse created, imported and assigned examination papers
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Link href="/admin/exams/import">
            <Button size="sm" className="space-x-1.5 bg-brand-600 hover:bg-brand-700">
              <Upload className="h-4 w-4" />
              <span>Import HTML Exam</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="p-4 flex justify-between items-center">
          <div className="flex items-center space-x-3">
            <span className="text-body-sm font-semibold text-ink-500">Filter by Class:</span>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-10 rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Classes</option>
              <option value="6">Class 6</option>
              <option value="7">Class 7</option>
              <option value="8">Class 8</option>
              <option value="9">Class 9</option>
              <option value="10">Class 10</option>
            </select>
          </div>

          <div className="text-body-sm text-ink-500 font-medium">
            Total Exams: <strong>{exams.length}</strong>
          </div>
        </CardContent>
      </Card>

      {/* Exams Grid / Table */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100">
          <CardTitle className="text-body font-bold text-ink-900">Available Exams</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th scope="col" className="px-4 py-3.5">Exam Title</th>
                  <th scope="col" className="px-4 py-3.5">Class & Subject</th>
                  <th scope="col" className="px-4 py-3.5">Questions</th>
                  <th scope="col" className="px-4 py-3.5">Marks</th>
                  <th scope="col" className="px-4 py-3.5">Duration</th>
                  <th scope="col" className="px-4 py-3.5">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-body-sm text-ink-500">
                      Loading exams...
                    </td>
                  </tr>
                ) : loadError ? (
                  <ErrorState
                    title="Could not load exams"
                    description={loadError}
                    onRetry={() => void fetchExams()}
                    retryLabel="Retry"
                  />
                ) : exams.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-ink-500">
                      <BookOpen className="h-8 w-8 mx-auto text-ink-300 mb-2" />
                      <p className="font-semibold text-body text-ink-700">No exams found</p>
                      <p className="text-body-sm text-ink-400 mt-0.5">
                        Import an HTML question paper to create your first exam.
                      </p>
                      <Link href="/admin/exams/import" className="inline-block mt-3">
                        <Button size="sm" variant="outline">
                          <Plus className="h-4 w-4 mr-1" />
                          Import HTML Exam
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ) : (
                  exams.map((exam) => (
                    <tr key={exam.id} className="hover:bg-surface-sunken/70 transition">
                      <td className="px-4 py-3.5">
                        <span className="font-bold text-ink-900 block">{exam.title}</span>
                        {exam.chapter && (
                          <span className="text-body-sm text-ink-400">{exam.chapter.name}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant="info">Class {exam.class.classNumber}</Badge>
                        <span className="text-body-sm text-ink-700 ml-2 font-medium">
                          {exam.subject.name}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-ink-900">
                        {exam._count.examQuestions} Qs
                      </td>
                      <td className="px-4 py-3.5 font-bold text-ink-900">{exam.totalMarks}</td>
                      <td className="px-4 py-3.5 text-body-sm text-ink-500">
                        {exam.durationMinutes} mins
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={
                            exam.status === "ACTIVE"
                              ? "success"
                              : exam.status === "PUBLISHED"
                              ? "info"
                              : "default"
                          }
                        >
                          {exam.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1">
                        <Link href={`/admin/exams/${exam.id}`}>
                          <button aria-label="View Exam Details & Question Snapshots"
                            title="View Exam Details & Question Snapshots"
                            className="p-1.5 rounded-base text-ink-500 hover:text-brand-600 hover:bg-brand-50 transition"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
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
