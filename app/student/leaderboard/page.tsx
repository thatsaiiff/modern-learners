"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { ArrowLeft, Award, ChevronDown, Crown, Eye, Lock, Sparkles, TrendingUp, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import {
  LeaderboardType,
  type LeaderboardAwards,
  type PeerTestResultSummary,
} from "@/lib/services/leaderboard.service";
import { AchievementsShowcase } from "@/components/student/achievements-showcase";

interface LeaderboardEntry {
  rank: number;
  studentId: string;
  studentCode: string;
  name: string;
  rollNumber: string;
  className: string;
  classNumber: number;
  eligibleTestsCount: number;
  passRate: number | null;
  totalMarks: number;
  averagePercentage: number | null;
  primaryValue: number;
  isSelf: boolean;
  homeworkAssignedCount?: number;
  homeworkCompletedCount?: number;
  homeworkCompletionRate?: number;
  individualTestResults?: PeerTestResultSummary[];
  canViewIndividualTests?: boolean;
  bscScore?: number;
  studyMinutes?: number;
  attendanceRate?: number | null;
  practiceSessionsDone?: number;
  improvementPercent?: number | null;
  trophiesEarnedCount?: number;
  trophies?: Array<{ id: string; title: string; tier: string; assetPath: string }>;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .slice(0, 2)
    .join("");
}

function formatHomeworkMeta(completed = 0, assigned = 0): string {
  if (!assigned) return "No homework assigned";
  return `${completed} of ${assigned} homework completed`;
}

export default function StudentLeaderboardPage() {
  const [type, setType] = useState<LeaderboardType>("BSC");
  const [scope, setScope] = useState<"all" | "my_class">("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [myPosition, setMyPosition] = useState<LeaderboardEntry | null>(null);
  const [overallLeader, setOverallLeader] = useState<LeaderboardEntry | null>(null);
  const [awards, setAwards] = useState<LeaderboardAwards | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedPeerTests, setSelectedPeerTests] = useState<LeaderboardEntry | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchLeaderboard = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams({ type });
      if (scope === "my_class" && myPosition?.classNumber) {
        params.append("classNumber", String(myPosition.classNumber));
      }
      if (subjectFilter !== "all") params.append("subjectCode", subjectFilter);

      const res = await fetch(`/api/leaderboards?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.data) {
        setEntries(data.data.entries || []);
        setMyPosition(data.data.myPosition || null);
        setOverallLeader(data.data.overallLeader || null);
        setAwards(data.data.awards || null);
      }
    } catch (err) {
      console.error("Failed to load leaderboard:", err);
    } finally {
      setIsLoading(false);
    }
  }, [type, scope, subjectFilter, myPosition?.classNumber]);

  useEffect(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  const metricString = (entry: LeaderboardEntry) => {
    if (type === "BSC") return `${entry.bscScore ?? entry.primaryValue ?? 0}`;
    if (type === "AVERAGE_PERCENTAGE") return `${entry.averagePercentage ?? 0}%`;
    if (type === "PASS_RATE") return `${entry.passRate ?? 0}%`;
    return `${entry.totalMarks}`;
  };

  const metricBarWidth = (entry: LeaderboardEntry) => {
    if (type === "BSC") return Math.max(0, Math.min(100, entry.bscScore ?? entry.primaryValue ?? 0));
    if (type === "AVERAGE_PERCENTAGE") return Math.max(0, Math.min(100, entry.averagePercentage ?? 0));
    if (type === "PASS_RATE") return Math.max(0, Math.min(100, entry.passRate ?? 0));
    const maxLeader = Math.max(1, overallLeader?.totalMarks ?? entry.totalMarks ?? 1);
    return Math.max(0, Math.min(100, Math.round((entry.totalMarks / maxLeader) * 100)));
  };

  const toggleExpand = (studentId: string) => {
    setExpandedIds((prev) => ({ ...prev, [studentId]: !prev[studentId] }));
  };

  const myClassLabel = myPosition ? `Class ${myPosition.classNumber}` : "My class";

  return (
    <div className="ml-lb mx-auto max-w-[1200px] pb-12 space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <Link
          href="/student"
          className="inline-flex items-center text-[13px] font-medium text-[var(--lb-muted)] hover:text-[var(--lb-text)] transition"
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back to Workspace
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] ml-lb-gold">
              ACADEMIC PERFORMANCE
            </p>
            <h1 className="text-[30px] sm:text-[38px] font-bold tracking-[-0.04em] leading-[1.1] mt-1">
              Leaderboard
            </h1>
            <p className="text-[13px] text-[var(--lb-muted)] mt-1">
              Official tests · Normalized average scores &amp; class standing
            </p>
          </div>

          {/* Quiet Compact Metric & Subject Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="ml-lb-seg inline-flex rounded-[10px] p-1 gap-1" role="group" aria-label="Metric type">
              {(
                [
                  { id: "BSC", label: "Balance Score (BSC)" },
                  { id: "AVERAGE_PERCENTAGE", label: "Average %" },
                  { id: "PASS_RATE", label: "Pass Rate" },
                  { id: "TOTAL_MARKS", label: "Total Marks" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setType(tab.id)}
                  className={`ml-lb-seg-btn rounded-[7px] px-2.5 py-1.5 text-[12px] font-semibold min-h-[34px] ${
                    type === tab.id ? "is-active" : ""
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter by subject"
              className="h-[40px] rounded-[10px] border border-[var(--lb-line)] bg-[var(--lb-surface)] px-3 text-[12px] font-medium text-[var(--lb-text)] focus:outline-none"
            >
              <option value="all">All subjects</option>
              <option value="PHY">Physics</option>
              <option value="MAT">Mathematics</option>
              <option value="CHEM">Chemistry</option>
              <option value="BIO">Biology</option>
              <option value="COMP">Computer Applications</option>
            </select>
          </div>
        </div>
      </div>

      {/* Top Two Summary Cards: Your Standing & School Leader */}
      {(myPosition || overallLeader) && (
        <section className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4">
          {myPosition && (
            <article className="ml-lb-card ml-lb-personal p-5 sm:p-6 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold tracking-tight">Your standing</h2>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] ml-lb-gold">
                  {myPosition.className}
                </span>
              </div>

              <div className="flex items-center gap-7 my-4">
                <div>
                  <span className="block text-[12px] text-[var(--lb-muted)]">School rank</span>
                  <strong className="font-numeric text-[34px] sm:text-[38px] font-bold leading-none tracking-[-0.04em] ml-lb-gold mt-1 block">
                    #{myPosition.rank}
                  </strong>
                </div>
                <div className="border-l border-[var(--lb-line)] pl-6">
                  <span className="block text-[12px] text-[var(--lb-muted)]">
                    {type === "BSC"
                      ? "Balance Score (BSC)"
                      : type === "AVERAGE_PERCENTAGE"
                      ? "Average score"
                      : type === "PASS_RATE"
                      ? "Pass rate"
                      : "Total marks"}
                  </span>
                  <strong className="font-numeric text-[34px] sm:text-[38px] font-bold leading-none tracking-[-0.04em] mt-1 block">
                    {metricString(myPosition)}
                  </strong>
                </div>

                <a
                  href="#achievements"
                  aria-label="Open Hall of Achievements"
                  className="ml-auto ml-trophy-shine shrink-0 inline-flex items-center justify-center rounded-full p-1 transition-transform duration-200 hover:scale-105"
                >
                  <img
                    src={
                      myPosition.trophies?.[0]?.assetPath ??
                      "/achievements/v1/academic_elite.svg"
                    }
                    alt="Trophy emblem"
                    className="h-14 w-14 sm:h-16 sm:w-16 object-contain drop-shadow-md"
                  />
                </a>
              </div>

              <div className="h-[5px] w-full rounded-full bg-[var(--lb-line)] overflow-hidden my-2">
                <div
                  className="h-full rounded-full bg-[var(--lb-gold)] transition-all duration-300"
                  style={{ width: `${metricBarWidth(myPosition)}%` }}
                />
              </div>

              <p className="text-[12px] text-[var(--lb-muted)] mt-1">
                {myPosition.eligibleTestsCount} official test{myPosition.eligibleTestsCount === 1 ? "" : "s"} ·{" "}
                {formatHomeworkMeta(myPosition.homeworkCompletedCount, myPosition.homeworkAssignedCount)}
              </p>
            </article>
          )}

          {overallLeader && (
            <article className="ml-lb-card p-5 sm:p-6 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold tracking-tight">
                  {type === "BSC" ? "BSC Top Rank · Highest Honour" : "School leader"}
                </h2>
                <span className="inline-flex items-center gap-1 text-[12px] font-bold ml-lb-gold">
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" /> #1
                </span>
              </div>

              <div className="flex items-center gap-3.5 my-4">
                <div className="h-11 w-11 rounded-full ml-lb-soft-badge flex items-center justify-center shrink-0">
                  <Crown className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <strong className="block text-[19px] font-bold tracking-tight truncate">
                    {overallLeader.name} {overallLeader.isSelf ? "· You" : ""}
                  </strong>
                  <span className="text-[12px] text-[var(--lb-muted)]">
                    {overallLeader.className} · {overallLeader.eligibleTestsCount} official test
                    {overallLeader.eligibleTestsCount === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="ml-auto font-numeric text-[30px] sm:text-[34px] font-bold tracking-[-0.04em] ml-lb-gold shrink-0">
                  {metricString(overallLeader)}
                </div>
              </div>

              <p className="text-[12px] text-[var(--lb-muted)]">
                {type === "BSC"
                  ? "Combined Homework, Attendance, Practice, Study Time & Exam Mastery"
                  : `Highest recorded ${type === "PASS_RATE" ? "pass rate" : type === "TOTAL_MARKS" ? "total score" : "average score"}`}
              </p>
            </article>
          )}
        </section>
      )}

      {/* Special Honour Awards Strip */}
      {awards && (awards.bscTop || awards.academicLeader || awards.topPerformer || awards.topInTotalMarks || awards.topImprover) && (
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {awards.bscTop && (
            <div className="ml-lb-card ml-lb-personal p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider ml-lb-gold">
                  BSC Top Rank
                </span>
                <Trophy className="h-3.5 w-3.5 ml-lb-gold" />
              </div>
              <p className="text-sm font-bold truncate">{awards.bscTop.name}</p>
              <p className="font-numeric text-xl font-bold ml-lb-gold">
                {awards.bscTop.bscScore ?? 0} pts
              </p>
            </div>
          )}

          {awards.academicLeader && (
            <div className="ml-lb-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--lb-muted)]">
                  Academic leader
                </span>
                <Crown className="h-3.5 w-3.5 ml-lb-gold" />
              </div>
              <p className="text-sm font-bold truncate">{awards.academicLeader.name}</p>
              <p className="font-numeric text-xl font-bold">
                {awards.academicLeader.averagePercentage ?? 0}%
              </p>
            </div>
          )}

          {awards.topPerformer && (
            <div className="ml-lb-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--lb-muted)]">
                  Top performer
                </span>
                <Sparkles className="h-3.5 w-3.5 ml-lb-gold" />
              </div>
              <p className="text-sm font-bold truncate">{awards.topPerformer.name}</p>
              <p className="font-numeric text-xl font-bold">
                {awards.topPerformer.passRate ?? 0}% pass
              </p>
            </div>
          )}

          {awards.topInTotalMarks && (
            <div className="ml-lb-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--lb-muted)]">
                  Top in total marks
                </span>
                <Award className="h-3.5 w-3.5 ml-lb-gold" />
              </div>
              <p className="text-sm font-bold truncate">{awards.topInTotalMarks.name}</p>
              <p className="font-numeric text-xl font-bold">
                {awards.topInTotalMarks.totalMarks} pts
              </p>
            </div>
          )}

          {awards.topImprover && (
            <div className="ml-lb-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  Top improver
                </span>
                <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <p className="text-sm font-bold truncate">{awards.topImprover.name}</p>
              <p className="font-numeric text-xl font-bold text-emerald-400">
                +{awards.topImprover.improvementPercent ?? 0}%
              </p>
            </div>
          )}
        </section>
      )}

      {/* School Rankings Table (Desktop) + Expandable Compact Rows (Mobile & All Screens) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-bold tracking-tight">School rankings</h2>
            <p className="text-[12px] text-[var(--lb-muted)]">
              {scope === "all"
                ? "All classes · official results"
                : `${myClassLabel} · school ranks retained`}
            </p>
          </div>

          <div className="ml-lb-seg inline-flex rounded-[10px] p-1 gap-1" role="group" aria-label="Ranking scope">
            <button
              type="button"
              onClick={() => setScope("all")}
              aria-pressed={scope === "all"}
              className={`ml-lb-seg-btn rounded-[7px] px-3 py-1.5 text-[12px] font-semibold min-h-[36px] ${
                scope === "all" ? "is-active" : ""
              }`}
            >
              All classes
            </button>
            <button
              type="button"
              onClick={() => setScope("my_class")}
              aria-pressed={scope === "my_class"}
              disabled={!myPosition}
              className={`ml-lb-seg-btn rounded-[7px] px-3 py-1.5 text-[12px] font-semibold min-h-[36px] disabled:opacity-40 ${
                scope === "my_class" ? "is-active" : ""
              }`}
            >
              {myClassLabel}
            </button>
          </div>
        </div>

        <div className="ml-lb-card overflow-hidden">
          {/* Header Row */}
          <div className="ml-lb-row grid grid-cols-[34px_minmax(0,1fr)_72px_34px] md:grid-cols-[56px_minmax(150px,1.7fr)_0.7fr_0.8fr_0.75fr_0.9fr_38px] items-center gap-2 md:gap-3 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--lb-muted)]">
            <span>Rank</span>
            <span>Student</span>
            <span className="hidden md:block">Class</span>
            <span className="hidden md:block">Homework</span>
            <span className="hidden md:block">Tests</span>
            <span className="text-right md:text-left">Score</span>
            <span />
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-[13px] text-[var(--lb-muted)]">
              Loading official standings...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-1">
              <p className="text-[15px] font-semibold">No ranked peers yet</p>
              <p className="text-[12px] text-[var(--lb-muted)]">
                Complete assigned exams to earn your official standing.
              </p>
            </div>
          ) : (
            entries.map((item) => {
              const isOpen = Boolean(expandedIds[item.studentId]);
              const hwAssigned = item.homeworkAssignedCount ?? 0;
              const hwDone = item.homeworkCompletedCount ?? 0;
              const hwDisplay = hwAssigned > 0 ? `${item.homeworkCompletionRate ?? 0}%` : "—";
              const barPct = metricBarWidth(item);

              return (
                <div key={item.studentId} className={`ml-lb-row ${item.isSelf ? "is-you" : ""}`}>
                  <div className="grid grid-cols-[34px_minmax(0,1fr)_72px_34px] md:grid-cols-[56px_minmax(150px,1.7fr)_0.7fr_0.8fr_0.75fr_0.9fr_38px] items-center gap-2 md:gap-3 px-4 py-3">
                    <span
                      className={`font-numeric text-[14px] font-bold ${
                        item.rank === 1 ? "ml-lb-gold" : ""
                      }`}
                    >
                      {String(item.rank).padStart(2, "0")}
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedPeerTests(item)}
                      className="flex items-center gap-2.5 min-w-0 text-left group"
                    >
                      <span className="h-8 w-8 rounded-full ml-lb-soft-badge inline-flex items-center justify-center text-[11px] font-bold shrink-0">
                        {getInitials(item.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] sm:text-[14px] font-semibold truncate group-hover:text-[var(--lb-gold)] transition-colors">
                          {item.name}
                          {item.isSelf && (
                            <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wider ml-lb-gold">
                              · You
                            </span>
                          )}
                        </div>
                        <span className="block md:hidden text-[11px] text-[var(--lb-muted)] truncate">
                          {item.className} · {item.trophiesEarnedCount ?? 0} trophies · {item.eligibleTestsCount} test
                          {item.eligibleTestsCount === 1 ? "" : "s"}
                        </span>
                      </div>
                    </button>

                    <span className="hidden md:block text-[13px] text-[var(--lb-muted)]">
                      {item.className}
                    </span>

                    <span className="hidden md:block text-[13px] text-[var(--lb-muted)] font-numeric">
                      {hwDisplay}
                    </span>

                    <span className="hidden md:block text-[13px] text-[var(--lb-muted)] font-numeric">
                      {item.eligibleTestsCount}
                    </span>

                    <div className="text-right md:text-left">
                      <span className="font-numeric text-[14px] font-bold block">
                        {metricString(item)}
                      </span>
                      <div className="h-[4px] w-12 md:w-20 ml-auto md:ml-0 rounded-full bg-[var(--lb-line)] mt-1 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--lb-gold)]"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`Details for ${item.name}`}
                      onClick={() => toggleExpand(item.studentId)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--lb-muted)] hover:bg-[var(--lb-soft)] hover:text-[var(--lb-gold)] transition"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  </div>

                  {isOpen && (
                    <div className="px-4 pb-4 pl-[50px] md:pl-[72px] text-[12px] text-[var(--lb-muted)] space-y-2 ml-ios-page-enter">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          Homework:{" "}
                          {hwAssigned > 0
                            ? `${hwDone} of ${hwAssigned} completed (${item.homeworkCompletionRate ?? 0}%)`
                            : "Not assigned"}
                        </span>
                        <span>
                          {item.eligibleTestsCount} official test{item.eligibleTestsCount === 1 ? "" : "s"}
                        </span>
                        {typeof item.bscScore === "number" && (
                          <span>
                            BSC: <strong className="text-[var(--lb-text)]">{item.bscScore}</strong> ·{" "}
                            Att {item.attendanceRate !== null && item.attendanceRate !== undefined ? `${item.attendanceRate}%` : "—"} ·{" "}
                            Practice {item.practiceSessionsDone ?? 0} ·{" "}
                            Study {item.studyMinutes ?? 0}m
                          </span>
                        )}
                        {item.isSelf && item.rollNumber && (
                          <span className="font-mono text-[var(--lb-text)]">Your Roll: {item.rollNumber}</span>
                        )}
                      </div>

                      {item.canViewIndividualTests && item.individualTestResults ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedPeerTests(item)}
                          className="h-8 px-3 text-[12px] font-semibold"
                        >
                          <Eye className="h-3.5 w-3.5 mr-1.5" />
                          Check Class Test Breakdown ({item.individualTestResults.length})
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] opacity-80">
                          <Lock className="h-3 w-3" />
                          Individual results shared within classmate cohorts
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          <div className="border-t border-[var(--lb-line)] px-4 py-3 text-[12px] text-[var(--lb-muted)]">
            {entries.length} visible student record{entries.length === 1 ? "" : "s"} · school rank order
          </div>
        </div>

        <p className="text-[11px] text-[var(--lb-muted)]">
          Scores compare normalized percentages and weighted Balance Score Card metrics. Student roll numbers remain private to their owner.
        </p>
      </section>

      {/* Gaming-style Achievements Vault & Badges Earned Showcase */}
      <AchievementsShowcase />

      {/* Peer Trophies & Academic Performance Modal */}
      <Modal
        isOpen={Boolean(selectedPeerTests)}
        onClose={() => setSelectedPeerTests(null)}
        title={`${selectedPeerTests?.name ?? ""} · Rank #${selectedPeerTests?.rank ?? ""} (${selectedPeerTests?.className ?? ""})`}
      >
        {selectedPeerTests && (
          <div className="space-y-4 max-h-[72vh] overflow-y-auto">
            {/* Academic KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lb-muted)]">
                  Balance Score
                </span>
                <p className="font-numeric text-lg font-bold ml-lb-gold">
                  {selectedPeerTests.bscScore ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lb-muted)]">
                  Exam Average
                </span>
                <p className="font-numeric text-lg font-bold">
                  {selectedPeerTests.averagePercentage ?? 0}%
                </p>
              </div>
              <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lb-muted)]">
                  Homework
                </span>
                <p className="font-numeric text-lg font-bold">
                  {selectedPeerTests.homeworkCompletionRate ?? 0}%
                </p>
              </div>
              <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lb-muted)]">
                  Attendance
                </span>
                <p className="font-numeric text-lg font-bold">
                  {selectedPeerTests.attendanceRate !== null &&
                  selectedPeerTests.attendanceRate !== undefined
                    ? `${selectedPeerTests.attendanceRate}%`
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lb-muted)]">
                  Practice Drills
                </span>
                <p className="font-numeric text-lg font-bold">
                  {selectedPeerTests.practiceSessionsDone ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lb-muted)]">
                  Study Time
                </span>
                <p className="font-numeric text-lg font-bold">
                  {selectedPeerTests.studyMinutes ?? 0}m
                </p>
              </div>
            </div>

            {/* Trophies Earned */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--lb-muted)]">
                  Trophies Earned ({selectedPeerTests.trophiesEarnedCount ?? selectedPeerTests.trophies?.length ?? 0})
                </p>
              </div>
              {!selectedPeerTests.trophies || selectedPeerTests.trophies.length === 0 ? (
                <p className="text-xs text-[var(--lb-muted)]">
                  No trophies unlocked yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedPeerTests.trophies.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-2 rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface)] px-2.5 py-1.5"
                    >
                      <img src={t.assetPath} alt={t.title} className="h-7 w-7 object-contain" />
                      <div>
                        <p className="text-[11px] font-bold leading-tight">{t.title}</p>
                        <p className="text-[9px] text-[var(--lb-muted)]">{t.tier}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Class Test Results Breakdown (if permitted) */}
            {selectedPeerTests.canViewIndividualTests && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--lb-muted)]">
                  Official Test Results ({selectedPeerTests.individualTestResults?.length ?? 0})
                </p>
                {!selectedPeerTests.individualTestResults ||
                selectedPeerTests.individualTestResults.length === 0 ? (
                  <p className="text-xs text-[var(--lb-muted)]">No official test results recorded yet.</p>
                ) : (
                  selectedPeerTests.individualTestResults.map((res) => (
                    <div
                      key={res.resultId}
                      className="p-3 rounded-control ml-by-row flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-body-sm font-bold text-ink-900">{res.examTitle}</p>
                        <p className="text-caption text-ink-500">
                          {res.subjectName} ·{" "}
                          {new Date(res.publishedAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-body-sm font-extrabold ml-lb-gold block">
                          {res.rawMarks} / {res.totalMarks} ({res.percentage}%)
                        </span>
                        <Badge variant={res.passed ? "success" : "danger"}>
                          {res.passed ? "Pass" : "Fail"}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
