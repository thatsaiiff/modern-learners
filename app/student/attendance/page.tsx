"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  CalendarCheck2,
  ArrowLeft,
  CheckCircle2,
  Clock,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { playSoothingChime } from "@/lib/ui-sound";

interface AttendanceSummaryData {
  studentInfo: {
    id: string;
    name: string;
    studentCode: string;
    rollNumber: string;
    className: string;
  };
  summary: {
    attendancePercentage: number;
    totalSessions: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    isLowAttendance: boolean;
  };
  activeCheckInSession: {
    id: string;
    title: string;
    endTime: string;
  } | null;
  selfCheckInAvailable?: boolean;
  todayKey?: string;
  todayRecord?: {
    id: string;
    sessionId: string;
    sessionTitle: string;
    status: "PRESENT" | "ABSENT" | "LATE";
    method: string;
    markedAt: string;
    remarks?: string;
  } | null;
  recentRecords: Array<{
    id: string;
    sessionId: string;
    sessionTitle: string;
    className: string;
    date: string;
    status: "PRESENT" | "ABSENT" | "LATE";
    method: string;
    markedAt: string;
    remarks?: string;
  }>;
}

export default function StudentAttendancePage() {
  const [data, setData] = useState<AttendanceSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [checkInError, setCheckInError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/student/attendance");
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (err) {
      console.error("Failed to load attendance:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const handleCheckIn = async () => {
    try {
      setIsCheckingIn(true);
      setCheckInMsg(null);
      setCheckInError(null);

      const res = await fetch("/api/student/attendance/check-in", {
        method: "POST",
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setCheckInError(json.error || "Check-in failed.");
        setIsCheckingIn(false);
        return;
      }

      setCheckInMsg(json.message);
      playSoothingChime("success");
      setIsCheckingIn(false);
      loadAttendance();
    } catch {
      setCheckInError("Network error during check-in.");
      setIsCheckingIn(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
        <div className="h-10 w-10 border-4 border-brand-600 border-t-transparent rounded-pill animate-spin" />
        <p className="text-body-sm font-semibold text-ink-500">Loading attendance records...</p>
      </div>
    );
  }

  const summary = data?.summary || {
    attendancePercentage: 100,
    totalSessions: 0,
    presentCount: 0,
    lateCount: 0,
    absentCount: 0,
    isLowAttendance: false,
  };
  const records = data?.recentRecords || [];
  const activeCheckIn = data?.activeCheckInSession;
  const todayRecord = data?.todayRecord;
  const todayKey = data?.todayKey;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Link
          href="/student"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Dashboard
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
              <CalendarCheck2 className="h-6 w-6 mr-2 text-brand-600" />
              My Attendance Records
            </h2>
            <p className="text-body-sm sm:text-body text-ink-500 mt-1">
              Tuition class presence log, student check-in and monthly attendance rates
            </p>
          </div>
        </div>
      </div>

      {/* Daily Self Check-In Card (always available today unless teacher already locked/overrode) */}
      <Card className={todayRecord ? "border-success-border" : "border-ink-200"}>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {todayRecord ? (
              <Badge variant={todayRecord.status === "ABSENT" ? "danger" : "success"}>
                Today: {todayRecord.status}
              </Badge>
            ) : (
              <Badge variant="info">{activeCheckIn ? "Check-in window open" : "Daily self check-in"}</Badge>
            )}
            <h2 className="mt-1.5 text-title-sm font-bold text-ink-900">
              {todayRecord
                ? todayRecord.sessionTitle
                : activeCheckIn
                  ? activeCheckIn.title
                  : `Mark Today's Attendance${todayKey ? ` (${todayKey})` : ""}`}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-body-sm text-ink-500">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {todayRecord ? (
                <>
                  Recorded at{" "}
                  <span className="font-semibold tabular-nums text-ink-700">
                    {new Date(todayRecord.markedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>{" "}
                  ·{" "}
                  {todayRecord.method === "STUDENT_CHECKIN"
                    ? "Self check-in logged"
                    : "Verified by teacher"}
                </>
              ) : activeCheckIn ? (
                <>
                  Window open until{" "}
                  <span className="font-semibold tabular-nums">
                    {new Date(activeCheckIn.endTime).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </>
              ) : (
                "Tap below to mark yourself Present for today's class. Teacher can review & adjust anytime."
              )}
            </p>
          </div>

          <div className="shrink-0">
            {todayRecord ? (
              <div className="inline-flex items-center gap-2 rounded-control border border-success-border bg-success-bg px-3.5 py-2 text-body-sm font-semibold text-success-fg">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Attendance Logged</span>
              </div>
            ) : (
              <Button
                onClick={handleCheckIn}
                isLoading={isCheckingIn}
                disabled={isCheckingIn}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Mark Present Today
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Check In Alerts */}
      {checkInMsg && (
        <div className="rounded-control bg-success-bg border border-success-border p-4 flex items-start space-x-2 text-body-sm text-success-fg">
          <CheckCircle2 className="h-4 w-4 text-success-fg shrink-0 mt-0.5" />
          <span>{checkInMsg}</span>
        </div>
      )}

      {checkInError && (
        <div className="rounded-control bg-danger-bg border border-danger-border p-4 flex items-start space-x-2 text-body-sm text-danger-fg">
          <AlertCircle className="h-4 w-4 text-danger-fg shrink-0 mt-0.5" />
          <span>{checkInError}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Attendance Rate
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div
              className={`text-title-lg sm:text-display font-black ${
                summary.attendancePercentage >= 80
                  ? "text-success-fg"
                  : summary.attendancePercentage >= 60
                  ? "text-warning-fg"
                  : "text-danger-fg"
              }`}
            >
              {summary.attendancePercentage}%
            </div>
            <p className="text-body-sm text-ink-400">Target: ≥75%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Present
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg sm:text-display font-black text-success-fg">
              {summary.presentCount}
            </div>
            <p className="text-body-sm text-ink-400">Classes attended</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Late
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg sm:text-display font-black text-warning-fg">
              {summary.lateCount}
            </div>
            <p className="text-body-sm text-ink-400">Late arrivals</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Absent
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg sm:text-display font-black text-danger-fg">
              {summary.absentCount}
            </div>
            <p className="text-body-sm text-ink-400">Missed classes</p>
          </CardContent>
        </Card>
      </div>

      {/* Attendance Log Table */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body font-bold text-ink-900">
            Attendance Log ({records.length} sessions)
          </CardTitle>
          <Badge variant="info">{data?.studentInfo.className}</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th className="px-4 py-3.5">Session Title</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Method</th>
                  <th className="px-4 py-3.5">Marked At</th>
                  <th className="px-4 py-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {records.length === 0 ? (
                  /*
                    A table row, not the `EmptyState` primitive: that renders a
                    <div>, which is invalid inside a <tbody>. This is the same
                    honest empty state in the only markup the context allows.
                  */
                  <tr>
                    <td colSpan={5} className="py-10 text-center">
                      <p className="text-body font-semibold text-ink-700">
                        No attendance sessions recorded yet
                      </p>
                      <p className="mt-1 text-body-sm text-ink-500">
                        When your tuition classes are marked, your attendance log appears here.
                      </p>
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr
                      key={r.id}
                      className="transition-colors duration-fast ease-base hover:bg-surface-sunken"
                    >
                      <td className="px-4 py-3.5 font-bold text-ink-900">{r.sessionTitle}</td>
                      <td className="px-4 py-3.5 text-body-sm tabular-nums text-ink-500">
                        {new Date(r.date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3.5 text-body-sm text-ink-500">
                        {r.method === "STUDENT_CHECKIN" ? (
                          <Badge variant="info">Self check-in</Badge>
                        ) : (
                          <span className="text-ink-400">Teacher marked</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-body-sm tabular-nums text-ink-500">
                        {new Date(r.markedAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Badge
                          variant={
                            r.status === "PRESENT"
                              ? "success"
                              : r.status === "LATE"
                              ? "warning"
                              : "danger"
                          }
                        >
                          {r.status}
                        </Badge>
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
