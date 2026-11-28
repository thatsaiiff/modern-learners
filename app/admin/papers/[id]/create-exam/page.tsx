"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  FileText,
  ArrowLeft,
  Users,
  AlertCircle,
  Search,
  Info,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SymbioteToggle } from "@/components/ui/symbiote-toggle";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PaperMeta {
  id: string;
  paperCode: string;
  title: string;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes?: number;
  class: { classNumber: number; name: string };
  subject: { name: string; code: string };
}

interface StudentItem {
  id: string;
  studentCode: string;
  name: string;
  rollNumber: string;
  className: string;
}

const REASON_PRESETS = [
  "Absent during preparation period",
  "Medical leave",
  "Joined after examination registration",
  "Not eligible for this assessment",
];

export default function CreateExamFromPaperPage() {
  const params = useParams();
  const router = useRouter();
  const paperId = params.id as string;

  const [paper, setPaper] = useState<PaperMeta | null>(null);
  const [examTitle, setExamTitle] = useState("");
  const [classNumber, setClassNumber] = useState<number>(8);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [passingPercentage, setPassingPercentage] = useState(80);
  const [allowedAttempts, setAllowedAttempts] = useState(1);
  const [startAt, setStartAt] = useState("");
  const [loginDeadline, setLoginDeadline] = useState("");
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [negativeMarkValue, setNegativeMarkValue] = useState(0.25);
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeOptions, setRandomizeOptions] = useState(false);

  // Student Roster state
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [eligibilityMap, setEligibilityMap] = useState<
    Record<string, { isEligible: boolean; reason: string }>
  >({});
  const [search, setSearch] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPaperAndRoster = useCallback(
    async (targetClassNum?: number) => {
      try {
        setIsLoading(true);
        const res = await fetch(`/api/papers/${paperId}`);
        const data = await res.json();

        if (data.success) {
          const p = data.paper;
          setPaper(p);
          const currentClass = targetClassNum || p.class.classNumber;
          setClassNumber(currentClass);
          setExamTitle(`${p.title} Assessment`);
          setDurationMinutes(p.durationMinutes || 60);

          const now = new Date();
          const startStr = now.toISOString().slice(0, 16);
          const deadlineStr = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
          setStartAt(startStr);
          setLoginDeadline(deadlineStr);

          // Fetch enrolled students for this class
          const stuRes = await fetch(`/api/students?classNumber=${currentClass}&status=ACTIVE&limit=100`);
          const stuData = await stuRes.json();

          if (stuData.success) {
            setStudents(stuData.students);
            const initMap: Record<string, { isEligible: boolean; reason: string }> = {};
            stuData.students.forEach((s: StudentItem) => {
              initMap[s.id] = { isEligible: true, reason: "" }; // default all eligible
            });
            setEligibilityMap(initMap);
          }
        }
      } catch {
        setErrorMsg("Failed to load question paper data.");
      } finally {
        setIsLoading(false);
      }
    },
    [paperId]
  );

  useEffect(() => {
    loadPaperAndRoster();
  }, [loadPaperAndRoster]);

  const handleClassChange = (newClass: number) => {
    setClassNumber(newClass);
    loadPaperAndRoster(newClass);
  };

  const toggleStudent = (studentId: string) => {
    setEligibilityMap((prev) => {
      const current = prev[studentId] || { isEligible: true, reason: "" };
      const nextEligible = !current.isEligible;
      return {
        ...prev,
        [studentId]: {
          isEligible: nextEligible,
          reason: nextEligible ? "" : current.reason || REASON_PRESETS[0],
        },
      };
    });
  };

  const updateReason = (studentId: string, reason: string) => {
    setEligibilityMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        reason,
      },
    }));
  };

  const selectAll = () => {
    setEligibilityMap((prev) => {
      const updated = { ...prev };
      students.forEach((s) => {
        updated[s.id] = { isEligible: true, reason: "" };
      });
      return updated;
    });
  };

  const deselectAll = () => {
    setEligibilityMap((prev) => {
      const updated = { ...prev };
      students.forEach((s) => {
        updated[s.id] = { isEligible: false, reason: prev[s.id]?.reason || REASON_PRESETS[0] };
      });
      return updated;
    });
  };

  const eligibleCount = useMemo(() => {
    return Object.values(eligibilityMap).filter((e) => e.isEligible).length;
  }, [eligibilityMap]);

  const ineligibleCount = students.length - eligibleCount;

  const filteredStudents = useMemo(() => {
    if (!search.trim()) return students;
    const q = search.trim().toLowerCase();
    return students.filter(
      (s) => s.name.toLowerCase().includes(q) || s.rollNumber.toLowerCase().includes(q)
    );
  }, [students, search]);

  const handleCreateAndAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const payloadEligibility = students.map((s) => {
      const item = eligibilityMap[s.id] || { isEligible: true, reason: "" };
      return {
        studentId: s.id,
        isEligible: item.isEligible,
        ineligibilityReason: item.isEligible ? null : item.reason.trim(),
      };
    });

    // Verify reasons for ineligible students
    const missingReason = payloadEligibility.find(
      (item) => !item.isEligible && (!item.ineligibilityReason || !item.ineligibilityReason.trim())
    );

    if (missingReason) {
      const stu = students.find((s) => s.id === missingReason.studentId);
      setErrorMsg(`Please provide a reason explaining why ${stu?.name || "the student"} is not eligible.`);
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/papers/${paperId}/create-exam`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: examTitle.trim(),
          classNumber,
          durationMinutes,
          passingPercentage,
          allowedAttempts,
          startAt: startAt ? new Date(startAt).toISOString() : undefined,
          loginDeadline: loginDeadline ? new Date(loginDeadline).toISOString() : undefined,
          negativeMarkingEnabled: negativeMarking,
          negativeMarkValue: negativeMarking ? negativeMarkValue : 0,
          randomizeQuestions,
          randomizeOptions,
          studentEligibility: payloadEligibility,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Failed to create and assign exam.");
        setIsSubmitting(false);
        return;
      }

      router.push(`/admin/exams/${data.exam.id}`);
    } catch {
      setErrorMsg("Network error.");
      setIsSubmitting(false);
    }
  };

  if (isLoading || !paper) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
        <div className="h-10 w-10 border-4 border-brand-600 border-t-transparent rounded-pill animate-spin" />
        <p className="text-body-sm font-semibold text-ink-500">Preparing exam creation console...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Breadcrumb */}
      <div>
        <Link
          href={`/admin/papers/${paperId}`}
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Question Paper {paper.paperCode}
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title sm:text-title-lg font-black text-ink-900 tracking-tight flex items-center">
            <Plus className="h-6 w-6 mr-2 text-brand-600" />
            Create & Assign Exam from Question Paper
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Source Paper: <strong className="text-brand-700">{paper.paperCode}</strong> ({paper.title}) • {paper.totalQuestions} Questions • {paper.totalMarks} Marks
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-control bg-danger-bg border border-danger-border p-4 flex items-start space-x-2 text-body-sm text-danger-fg font-medium">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-danger-fg" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleCreateAndAssign} className="space-y-6">
        {/* Step 1: Exam Configuration */}
        <Card>
          <CardHeader className="p-5 border-b border-ink-100">
            <CardTitle className="text-body-md font-bold flex items-center">
              <FileText className="h-4 w-4 mr-2 text-brand-600" />
              1. Examination Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Exam Display Title *
                </label>
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Target Class *
                </label>
                <select
                  value={classNumber}
                  onChange={(e) => handleClassChange(parseInt(e.target.value, 10))}
                  className="h-11 w-full rounded-control border border-ink-300 bg-surface-raised px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                >
                  <option value={6}>Class 6</option>
                  <option value={7}>Class 7</option>
                  <option value={8}>Class 8</option>
                  <option value={9}>Class 9</option>
                  <option value={10}>Class 10</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Duration (Minutes) *
                </label>
                <input
                  type="number"
                  min="5"
                  max="300"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(parseInt(e.target.value, 10) || 60)}
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 font-mono text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Passing Percentage (%) *
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={passingPercentage}
                  onChange={(e) => setPassingPercentage(parseFloat(e.target.value) || 80)}
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 font-mono text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Allowed Attempts *
                </label>
                <select
                  value={allowedAttempts}
                  onChange={(e) => setAllowedAttempts(parseInt(e.target.value, 10))}
                  className="h-11 w-full rounded-control border border-ink-300 bg-surface-raised px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                >
                  <option value={1}>1 Attempt (Standard)</option>
                  <option value={2}>2 Attempts</option>
                  <option value={3}>3 Attempts</option>
                  <option value={5}>5 Attempts (Practice)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Available From (Start Time) *
                </label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
                  Login Window Closes *
                </label>
                <input
                  type="datetime-local"
                  value={loginDeadline}
                  onChange={(e) => setLoginDeadline(e.target.value)}
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>
            </div>

            {/* Advanced Options */}
            <div className="pt-3 border-t border-ink-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex items-center justify-between gap-2 p-3 rounded-control border border-ink-200 bg-surface-sunken/50 text-body-sm">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <SymbioteToggle
                    checked={negativeMarking}
                    ariaLabel="Negative Marking"
                    width="3.25rem"
                    onChange={(checked) => setNegativeMarking(checked)}
                  />
                  <span className="font-semibold text-ink-900">Negative Marking</span>
                </label>
                {negativeMarking && (
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={negativeMarkValue}
                    onChange={(e) => setNegativeMarkValue(parseFloat(e.target.value) || 0)}
                    className="h-7 w-16 px-1.5 font-mono text-body-sm rounded border border-ink-300 bg-surface-raised"
                  />
                )}
              </div>

              <label className="flex items-center justify-between gap-2.5 p-3 rounded-control border border-ink-200 bg-surface-sunken/50 cursor-pointer text-body-sm">
                <span className="font-semibold text-ink-900">Randomize Questions</span>
                <SymbioteToggle
                  checked={randomizeQuestions}
                  ariaLabel="Randomize Questions"
                  width="3.25rem"
                  onChange={(checked) => setRandomizeQuestions(checked)}
                />
              </label>

              <label className="flex items-center justify-between gap-2.5 p-3 rounded-control border border-ink-200 bg-surface-sunken/50 cursor-pointer text-body-sm">
                <span className="font-semibold text-ink-900">Randomize Options</span>
                <SymbioteToggle
                  checked={randomizeOptions}
                  ariaLabel="Randomize Options"
                  width="3.25rem"
                  onChange={(checked) => setRandomizeOptions(checked)}
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Step 2: Student Eligibility Roster */}
        <Card>
          <CardHeader className="p-5 border-b border-ink-100 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-body-md font-bold flex items-center">
                  <Users className="h-4 w-4 mr-2 text-brand-600" />
                  2. Class {classNumber} Student Eligibility Roster ({students.length} Enrolled)
                </CardTitle>
                <p className="text-body-sm text-ink-500 mt-0.5">
                  All students are eligible by default. Uncheck any student who should not attempt this exam and provide a reason.
                </p>
              </div>

              <div className="flex items-center space-x-2 text-body-sm font-bold shrink-0">
                <span className="px-3 py-1 rounded-base bg-success-bg text-success-fg border border-success-border">
                  Eligible: {eligibleCount}
                </span>
                <span className="px-3 py-1 rounded-base bg-warning-bg text-warning-fg border border-warning-border">
                  Ineligible: {ineligibleCount}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between pt-2 border-t border-ink-100">
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-3 h-4 w-4 text-ink-400" />
                <input
                  type="text"
                  placeholder="Search students..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 rounded-base border border-ink-300 text-body-sm focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div className="flex space-x-2 text-body-sm self-end sm:self-auto">
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-body-sm text-brand-600 hover:text-brand-950 font-semibold"
                >
                  Select All
                </button>
                <span className="text-ink-300">|</span>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="text-body-sm text-ink-500 hover:text-ink-900 font-semibold"
                >
                  Deselect All
                </button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-body-sm text-ink-400">
                No active students found in Class {classNumber}.
              </div>
            ) : (
              <div className="divide-y divide-ink-100 max-h-96 overflow-y-auto">
                {filteredStudents.map((stu) => {
                  const item = eligibilityMap[stu.id] || { isEligible: true, reason: "" };
                  const isEligible = item.isEligible;
                  const reason = item.reason;

                  return (
                    <div
                      key={stu.id}
                      className={`p-4 transition space-y-3 ${
                        isEligible ? "bg-surface-raised hover:bg-surface-sunken/70" : "bg-warning-bg/20"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <label className="flex items-start space-x-3 cursor-pointer min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isEligible}
                            onChange={() => toggleStudent(stu.id)}
                            className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500 mt-1"
                          />
                          <div className="min-w-0 flex-1">
                            <span
                              className={`font-bold text-body ${
                                isEligible ? "text-ink-900" : "text-ink-500 line-through"
                              }`}
                            >
                              {stu.name}
                            </span>
                            <p className="text-body-sm text-ink-500 font-mono tabular-nums">
                              Roll: <strong className="text-ink-900">{stu.rollNumber}</strong> • ID:{" "}
                              <span className="text-brand-600 font-bold">{stu.studentCode}</span>
                            </p>
                          </div>
                        </label>

                        <div>
                          {isEligible ? (
                            <Badge variant="success">Eligible</Badge>
                          ) : (
                            <Badge variant="warning">Not Eligible</Badge>
                          )}
                        </div>
                      </div>

                      {!isEligible && (
                        <div className="p-3.5 rounded-control bg-warning-bg/80 border border-warning-border text-body-sm space-y-2 animate-fade-in">
                          <span className="font-bold text-warning-fg flex items-center">
                            <Info className="h-3.5 w-3.5 mr-1 text-warning-fg" />
                            Reason for Ineligibility *
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {REASON_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => updateReason(stu.id, preset)}
                                className={`px-2.5 py-1 rounded-base text-body-sm font-semibold transition ${
                                  reason === preset
                                    ? "bg-warning-fg text-white shadow-raised"
                                    : "bg-surface-raised text-ink-700 border border-warning-border hover:bg-warning-bg"
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            placeholder="Enter specific reason..."
                            value={reason}
                            onChange={(e) => updateReason(stu.id, e.target.value)}
                            className={`h-9 w-full rounded-base border px-3 text-body-sm text-ink-900 bg-surface-raised focus:outline-none ${
                              !reason.trim()
                                ? "border-danger-border focus:border-danger-fg"
                                : "border-ink-300 focus:border-brand-600"
                            }`}
                            required
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Submit Action Bar */}
        <div className="rounded-panel bg-surface-raised border border-ink-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-body font-bold text-ink-900 block">
              Ready to Create Exam Instance
            </span>
            <p className="text-body-sm text-ink-500">
              Class {classNumber} • {students.length} Enrolled ({eligibleCount} eligible, {ineligibleCount} ineligible)
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <Link href={`/admin/papers/${paperId}`}>
              <Button type="button" variant="outline" disabled={isSubmitting}>
                Cancel
              </Button>
            </Link>
            <Button
              type="submit"
              className="bg-brand-600 hover:bg-brand-700 font-bold shadow-lifted"
              isLoading={isSubmitting}
              disabled={isSubmitting || students.length === 0}
            >
              Create & Assign Exam to Class
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
