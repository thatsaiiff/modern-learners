"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { SlidersHorizontal, CheckCircle2, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SymbioteToggle } from "@/components/ui/symbiote-toggle";
import { Modal } from "@/components/ui/modal";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  LeaderboardType,
  LeaderboardPrivacySettings,
} from "@/lib/services/leaderboard.service";
import {
  ACHIEVEMENT_CATALOG,
  TROPHY_COLLECTIONS,
  type TrophyCollectionCode,
} from "@/lib/achievements/catalog";
import {
  AdminFilterToolbar,
  AdminKpiGrid,
  AdminPageHeader,
  AdminRecordActionMenu,
  AdminStatusPill,
  AdminTabs,
} from "@/components/admin/v3-ui";

interface TrophyPreviewItem {
  id: string;
  title: string;
  tier: string;
  assetPath: string;
}

interface LeaderboardItem {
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
  bscScore?: number;
  homeworkCompletionRate?: number;
  attendanceRate?: number | null;
  practiceSessionsDone?: number;
  studyMinutes?: number;
  trophiesEarnedCount?: number;
  trophies?: TrophyPreviewItem[];
}

type PrimaryTab = "academic" | "bsc" | "badges";

export default function AdminLeaderboardPage() {
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>("academic");
  const [academicSort, setAcademicSort] = useState<Exclude<LeaderboardType, "BSC">>("AVERAGE_PERCENTAGE");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [collectionFilter, setCollectionFilter] = useState<"ALL" | TrophyCollectionCode>("ALL");
  const [tierFilter, setTierFilter] = useState<string>("ALL");

  const [entries, setEntries] = useState<LeaderboardItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modals: Privacy Controls, Methodology, Student Trophies Drawer, Catalogue Preview
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const [inspectStudent, setInspectStudent] = useState<LeaderboardItem | null>(null);

  const [settings, setSettings] = useState<LeaderboardPrivacySettings>({
    enabled: true,
    showName: true,
    showRollNumber: true,
    showMarks: true,
    showPassRate: true,
    showClass: true,
  });
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);

  const effectiveApiType: LeaderboardType =
    primaryTab === "academic" ? academicSort : "BSC";

  const fetchLeaderboard = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const params = new URLSearchParams({ type: effectiveApiType });
      if (classFilter !== "all") params.append("classNumber", classFilter);
      if (subjectFilter !== "all") params.append("subjectCode", subjectFilter);

      const res = await fetch(`/api/leaderboards?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        throw new Error(data.error || "Could not load leaderboard.");
      }
      setEntries(data.data.entries || []);
      if (data.data.privacySettings) {
        setSettings(data.data.privacySettings);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load leaderboard.");
    } finally {
      setIsLoading(false);
    }
  }, [effectiveApiType, classFilter, subjectFilter]);

  useEffect(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (q) {
        const hay = `${item.name} ${item.studentCode} ${item.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, search]);

  // Academic tab highest metric
  const highestAverage = useMemo(() => {
    if (filteredEntries.length === 0) return "—";
    if (academicSort === "TOTAL_MARKS") {
      return `${Math.max(...filteredEntries.map((e) => e.totalMarks))}`;
    }
    if (academicSort === "PASS_RATE") {
      return `${Math.max(...filteredEntries.map((e) => e.passRate ?? 0))}%`;
    }
    return `${Math.max(...filteredEntries.map((e) => e.averagePercentage ?? 0))}%`;
  }, [filteredEntries, academicSort]);

  // BSC metrics (only real connected numbers)
  const bscAverage = useMemo(() => {
    const vals = filteredEntries
      .map((e) => e.bscScore)
      .filter((v): v is number => typeof v === "number");
    if (vals.length === 0) return "—";
    return (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
  }, [filteredEntries]);

  // Achievement Trophies metrics (filtering per student's real trophies)
  const badgeRows = useMemo(() => {
    return filteredEntries
      .map((e) => {
        const list = (e.trophies ?? []).filter((t) => {
          if (tierFilter !== "ALL" && t.tier !== tierFilter) return false;
          if (collectionFilter !== "ALL") {
            const def = ACHIEVEMENT_CATALOG.find(
              (c) => c.id === t.id || c.name.toLowerCase() === t.title.toLowerCase(),
            );
            if (def && def.collection !== collectionFilter) return false;
          }
          return true;
        });
        return { student: e, matchingTrophies: list };
      })
      .filter((r) => r.matchingTrophies.length > 0 || (collectionFilter === "ALL" && tierFilter === "ALL"))
      .sort((a, b) => b.matchingTrophies.length - a.matchingTrophies.length);
  }, [filteredEntries, tierFilter, collectionFilter]);

  const totalTrophiesEarned = useMemo(
    () => badgeRows.reduce((sum, r) => sum + r.matchingTrophies.length, 0),
    [badgeRows],
  );
  const studentsAwardedCount = useMemo(
    () => badgeRows.filter((r) => r.matchingTrophies.length > 0).length,
    [badgeRows],
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSavingSettings(true);
      const res = await fetch("/api/leaderboards/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (data.success) {
        setSettingsSavedMsg(true);
        setTimeout(() => {
          setSettingsSavedMsg(false);
          setIsSettingsOpen(false);
        }, 1200);
      }
    } catch (err) {
      console.error("Failed to save settings:", err);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const initials = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("");

  return (
    <div className="space-y-5">
      {/* Header (Figma 2-3151 / 2-3705 / 3-31) */}
      <AdminPageHeader
        title="Leaderboards"
        subtitle="Academic competition rankings, Balanced Score Card (BSC) standings and 100-trophy achievements."
        secondaryAction={
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="ml-adm-btn-secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-3.5 text-[13px]"
          >
            <SlidersHorizontal className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <span>Privacy controls</span>
          </button>
        }
      />

      {/* Primary Underline Tabs: Academic | BSC ranking | Badges */}
      <AdminTabs
        activeId={primaryTab}
        onChange={(id) => setPrimaryTab(id as PrimaryTab)}
        tabs={[
          { id: "academic", label: "Academic" },
          { id: "bsc", label: "BSC ranking" },
          { id: "badges", label: "Trophies" },
        ]}
      />

      {/* Shared Search & Filter Bar */}
      <AdminFilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search student name or ID..."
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
            id: "subject",
            label: "Subject",
            value: subjectFilter,
            onChange: setSubjectFilter,
            options: [
              { value: "all", label: "All subjects" },
              { value: "PHY", label: "Physics" },
              { value: "MAT", label: "Mathematics" },
              { value: "CHEM", label: "Chemistry" },
              { value: "BIO", label: "Biology" },
              { value: "COMP", label: "Computer Applications" },
            ],
          },
          ...(primaryTab === "badges"
            ? [
                {
                  id: "collection",
                  label: "Collection",
                  value: collectionFilter,
                  onChange: (v: string) =>
                    setCollectionFilter(v as "ALL" | TrophyCollectionCode),
                  options: [
                    { value: "ALL", label: "All collections (A–J)" },
                    ...(Object.keys(TROPHY_COLLECTIONS) as TrophyCollectionCode[]).map((c) => ({
                      value: c,
                      label: `${c}: ${TROPHY_COLLECTIONS[c].name}`,
                    })),
                  ],
                },
                {
                  id: "tier",
                  label: "Rarity tier",
                  value: tierFilter,
                  onChange: setTierFilter,
                  options: [
                    { value: "ALL", label: "All rarities" },
                    { value: "Bronze", label: "Bronze" },
                    { value: "Silver", label: "Silver" },
                    { value: "Gold", label: "Gold" },
                    { value: "Platinum", label: "Platinum" },
                    { value: "Crystal", label: "Crystal" },
                  ],
                },
              ]
            : []),
        ]}
        summaryText={`${classFilter === "all" ? "All classes" : `Class ${classFilter}`} · ${filteredEntries.length} students`}
        onReset={() => {
          setSearch("");
          setClassFilter("all");
          setSubjectFilter("all");
          setCollectionFilter("ALL");
          setTierFilter("ALL");
        }}
      />

      {/* Tab-Specific View */}
      {primaryTab === "academic" && (
        <>
          {/* Secondary Pill Sort Chips (Figma 2-3151) */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "AVERAGE_PERCENTAGE", label: "Average %" },
                { id: "PASS_RATE", label: "Pass rate" },
                { id: "TOTAL_MARKS", label: "Total marks" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={academicSort === chip.id}
                onClick={() => setAcademicSort(chip.id)}
                className="ml-adm-pill min-h-[44px] rounded-full px-4 text-[12px] font-semibold"
              >
                {chip.label}
              </button>
            ))}
          </div>

          <AdminKpiGrid
            columns={2}
            items={[
              {
                label: "Eligible students",
                value: filteredEntries.length,
                sublabel: "Competition ranking (1224 ties preserved)",
              },
              {
                label:
                  academicSort === "TOTAL_MARKS"
                    ? "Highest total marks"
                    : academicSort === "PASS_RATE"
                      ? "Highest pass rate"
                      : "Highest average",
                value: highestAverage,
                accent: "gold",
                sublabel: "Top active benchmark",
              },
            ]}
          />

          <div className="ml-adm-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
              <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                Academic standings
              </h2>
              <span className="text-[12px] text-[var(--adm-muted)] tabular-nums">
                {filteredEntries.length} eligible
              </span>
            </div>

            {isLoading ? (
              <LoadingState label="Computing leaderboard standings..." className="py-10" />
            ) : loadError ? (
              <ErrorState
                title="Could not load leaderboard"
                description={loadError}
                onRetry={() => void fetchLeaderboard()}
              />
            ) : filteredEntries.length === 0 ? (
              <div className="py-12 px-4 text-center text-[13px] text-[var(--adm-muted)]">
                No ranked students yet for this filter.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                      <tr>
                        <th scope="col" className="px-4 py-3">Rank</th>
                        <th scope="col" className="px-4 py-3">Student</th>
                        <th scope="col" className="px-4 py-3">Average</th>
                        <th scope="col" className="px-4 py-3">Tests</th>
                        <th scope="col" className="px-4 py-3">Pass rate</th>
                        <th scope="col" className="px-4 py-3">Trophies</th>
                        <th scope="col" className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEntries.map((item) => (
                        <tr key={item.studentId} className="ml-adm-row">
                          <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[var(--adm-gold)] tabular-nums">
                            {String(item.rank).padStart(2, "0")}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-border)] bg-[var(--adm-elevated)] text-[11px] font-bold text-[var(--adm-gold)]">
                                {initials(item.name)}
                              </span>
                              <div>
                                <p className="font-semibold text-[var(--adm-ink)]">{item.name}</p>
                                <p className="font-mono text-[11px] text-[var(--adm-muted)]">
                                  {item.className} · {item.studentCode}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-bold text-[var(--adm-ink)] tabular-nums">
                            {item.averagePercentage !== null ? `${item.averagePercentage}%` : "—"}
                          </td>
                          <td className="px-4 py-3.5 text-[var(--adm-muted)] tabular-nums">
                            {item.eligibleTestsCount}
                          </td>
                          <td className="px-4 py-3.5 text-[var(--adm-success-fg)] font-semibold tabular-nums">
                            {item.passRate !== null ? `${item.passRate}%` : "—"}
                          </td>
                          <td className="px-4 py-3.5 tabular-nums">
                            <AdminStatusPill tone="gold">
                              {item.trophiesEarnedCount ?? item.trophies?.length ?? 0}
                            </AdminStatusPill>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <AdminRecordActionMenu
                              contextTitle={item.name}
                              contextSubtitle={`Rank #${item.rank} · ${item.className}`}
                              actions={[
                                {
                                  id: "trophies",
                                  label: "View trophies & breakdown",
                                  onClick: () => setInspectStudent(item),
                                },
                                {
                                  id: "profile",
                                  label: "Open student profile",
                                  href: `/admin/students/${item.studentId}`,
                                },
                              ]}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Ranked List */}
                <div className="md:hidden divide-y divide-[var(--adm-divider)]">
                  {filteredEntries.map((item) => (
                    <button
                      key={item.studentId}
                      type="button"
                      onClick={() => setInspectStudent(item)}
                      className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--adm-elevated)]/45 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-[13px] font-bold text-[var(--adm-gold)] tabular-nums shrink-0">
                          {String(item.rank).padStart(2, "0")}
                        </span>
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-border)] bg-[var(--adm-elevated)] text-[11px] font-bold text-[var(--adm-gold)]">
                          {initials(item.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[var(--adm-ink)] truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-[var(--adm-muted)]">
                            {item.className} · {item.eligibleTestsCount} tests
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-[14px] font-bold text-[var(--adm-ink)]">
                          {academicSort === "TOTAL_MARKS"
                            ? item.totalMarks
                            : academicSort === "PASS_RATE"
                              ? `${item.passRate ?? 0}%`
                              : `${item.averagePercentage ?? 0}%`}
                        </p>
                        <p className="text-[11px] text-[var(--adm-gold)]">
                          {item.trophiesEarnedCount ?? item.trophies?.length ?? 0} trophies
                        </p>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="border-t border-[var(--adm-divider)] px-4 py-2.5 text-[11px] text-[var(--adm-muted)]">
                  Competition ranking · ties preserved
                </div>
              </>
            )}
          </div>
        </>
      )}

      {primaryTab === "bsc" && (
        <>
          <AdminKpiGrid
            columns={2}
            items={[
              { label: "Eligible students", value: filteredEntries.length },
              {
                label: "BSC average",
                value: bscAverage,
                accent: "gold",
                sublabel: "Weighted across HW, Attendance, Study Time, Exams & Practice",
              },
            ]}
          />

          <div className="ml-adm-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
              <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">BSC standings</h2>
              <button
                type="button"
                onClick={() => setMethodologyOpen(true)}
                className="text-[12px] font-semibold text-[var(--adm-gold)] hover:underline min-h-[44px] inline-flex items-center"
              >
                View BSC methodology
              </button>
            </div>

            {isLoading ? (
              <LoadingState label="Loading BSC scores..." className="py-10" />
            ) : filteredEntries.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-[14px] font-bold text-[var(--adm-ink)]">
                  No BSC scores match this filter
                </p>
                <button
                  type="button"
                  onClick={() => setMethodologyOpen(true)}
                  className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-4 text-[13px]"
                >
                  View BSC methodology
                </button>
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                      <tr>
                        <th scope="col" className="px-4 py-3">Rank</th>
                        <th scope="col" className="px-4 py-3">Student</th>
                        <th scope="col" className="px-4 py-3">BSC score</th>
                        <th scope="col" className="px-4 py-3">Homework</th>
                        <th scope="col" className="px-4 py-3">Attendance</th>
                        <th scope="col" className="px-4 py-3">Practice / Study</th>
                        <th scope="col" className="px-4 py-3">Trophies</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEntries.map((item) => (
                        <tr key={item.studentId} className="ml-adm-row">
                          <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[var(--adm-gold)] tabular-nums">
                            {String(item.rank).padStart(2, "0")}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-[var(--adm-ink)]">{item.name}</p>
                            <p className="text-[11px] text-[var(--adm-muted)]">
                              {item.className} · {item.studentCode}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-bold text-[var(--adm-gold)] tabular-nums">
                            {item.bscScore ?? 0}
                          </td>
                          <td className="px-4 py-3.5 tabular-nums text-[var(--adm-ink)]">
                            {item.homeworkCompletionRate ?? 0}%
                          </td>
                          <td className="px-4 py-3.5 tabular-nums text-[var(--adm-ink)]">
                            {item.attendanceRate !== null && item.attendanceRate !== undefined
                              ? `${item.attendanceRate}%`
                              : "—"}
                          </td>
                          <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)] tabular-nums">
                            {item.practiceSessionsDone ?? 0} drills · {item.studyMinutes ?? 0}m
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => setInspectStudent(item)}
                              className="min-h-[44px] inline-flex items-center"
                            >
                              <AdminStatusPill tone="gold">
                                {item.trophiesEarnedCount ?? item.trophies?.length ?? 0} earned
                              </AdminStatusPill>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-[var(--adm-divider)]">
                  {filteredEntries.map((item) => (
                    <button
                      key={item.studentId}
                      type="button"
                      onClick={() => setInspectStudent(item)}
                      className="w-full p-4 flex items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-[var(--adm-ink)] truncate">
                          {String(item.rank).padStart(2, "0")} · {item.name}
                        </p>
                        <p className="text-[11px] text-[var(--adm-muted)] tabular-nums">
                          {item.className} · HW {item.homeworkCompletionRate ?? 0}% · Study{" "}
                          {item.studyMinutes ?? 0}m
                        </p>
                      </div>
                      <span className="text-[15px] font-bold text-[var(--adm-gold)] tabular-nums shrink-0">
                        {item.bscScore ?? 0}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}

      {primaryTab === "badges" && (
        <>
          <AdminKpiGrid
            columns={2}
            items={[
              {
                label: "Earned trophies",
                value: totalTrophiesEarned,
                accent: "gold",
                sublabel: "Across matching student records",
              },
              {
                label: "Students awarded",
                value: studentsAwardedCount,
                sublabel: `Out of ${filteredEntries.length} active students`,
              },
            ]}
          />

          <div className="ml-adm-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
              <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                Student achievements
              </h2>
              <button
                type="button"
                onClick={() => setCatalogueOpen(true)}
                className="text-[12px] font-semibold text-[var(--adm-gold)] hover:underline min-h-[44px] inline-flex items-center"
              >
                Open trophy catalogue (100)
              </button>
            </div>

            {isLoading ? (
              <LoadingState label="Loading achievement records..." className="py-10" />
            ) : badgeRows.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Trophy className="h-7 w-7 mx-auto text-[var(--adm-muted)]" />
                <p className="text-[14px] font-bold text-[var(--adm-ink)]">
                  No matching trophies found
                </p>
                <button
                  type="button"
                  onClick={() => setCatalogueOpen(true)}
                  className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center px-4 text-[13px]"
                >
                  Open trophy catalogue
                </button>
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="ml-adm-table-head text-[11px] font-semibold uppercase tracking-[0.08em]">
                      <tr>
                        <th scope="col" className="px-4 py-3">Student</th>
                        <th scope="col" className="px-4 py-3">Earned</th>
                        <th scope="col" className="px-4 py-3">Latest award</th>
                        <th scope="col" className="px-4 py-3">Rarity</th>
                        <th scope="col" className="px-4 py-3">Collection</th>
                        <th scope="col" className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {badgeRows.map(({ student, matchingTrophies }) => {
                        const latest = matchingTrophies[0];
                        const latestDef = latest
                          ? ACHIEVEMENT_CATALOG.find(
                              (c) =>
                                c.id === latest.id ||
                                c.name.toLowerCase() === latest.title.toLowerCase(),
                            )
                          : undefined;
                        return (
                          <tr key={student.studentId} className="ml-adm-row">
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-[var(--adm-ink)]">{student.name}</p>
                              <p className="text-[11px] text-[var(--adm-muted)]">
                                {student.className} · {student.studentCode}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 font-bold text-[var(--adm-gold)] tabular-nums">
                              {matchingTrophies.length} / 100
                            </td>
                            <td className="px-4 py-3.5">
                              {latest ? (
                                <div className="flex items-center gap-2">
                                  <img
                                    src={latest.assetPath}
                                    alt={latest.title}
                                    className="h-6 w-6 object-contain"
                                  />
                                  <span className="font-medium text-[var(--adm-ink)]">
                                    {latest.title}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[var(--adm-muted)]">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              {latest ? (
                                <AdminStatusPill tone="gold">{latest.tier}</AdminStatusPill>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-[12px] text-[var(--adm-muted)]">
                              {latestDef ? latestDef.collectionName : "—"}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <AdminRecordActionMenu
                                contextTitle={student.name}
                                contextSubtitle={`${matchingTrophies.length} trophies earned`}
                                actions={[
                                  {
                                    id: "inspect",
                                    label: "View all earned trophies",
                                    onClick: () => setInspectStudent(student),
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-[var(--adm-divider)]">
                  {badgeRows.map(({ student, matchingTrophies }) => {
                    const latest = matchingTrophies[0];
                    return (
                      <button
                        key={student.studentId}
                        type="button"
                        onClick={() => setInspectStudent(student)}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-[var(--adm-ink)] truncate">
                            {student.name}
                          </p>
                          <p className="text-[11px] text-[var(--adm-muted)] truncate">
                            {latest ? `Latest: ${latest.title} (${latest.tier})` : "No trophies earned yet"}
                          </p>
                        </div>
                        <AdminStatusPill tone="gold">
                          <span className="tabular-nums">{matchingTrophies.length}</span>
                        </AdminStatusPill>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* Inspect Student Trophies Modal */}
      <Modal
        isOpen={Boolean(inspectStudent)}
        onClose={() => setInspectStudent(null)}
        title={inspectStudent ? `${inspectStudent.name} · Academic & Trophies` : ""}
        description={
          inspectStudent
            ? `${inspectStudent.className} · BSC ${inspectStudent.bscScore ?? 0} · ${inspectStudent.trophiesEarnedCount ?? inspectStudent.trophies?.length ?? 0} Trophies`
            : undefined
        }
      >
        {inspectStudent && (
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] p-2.5">
                <span className="text-[10px] uppercase text-[var(--adm-muted)]">BSC</span>
                <p className="font-bold text-[16px] text-[var(--adm-gold)] tabular-nums">
                  {inspectStudent.bscScore ?? 0}
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] p-2.5">
                <span className="text-[10px] uppercase text-[var(--adm-muted)]">Avg %</span>
                <p className="font-bold text-[16px] text-[var(--adm-ink)] tabular-nums">
                  {inspectStudent.averagePercentage ?? 0}%
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] p-2.5">
                <span className="text-[10px] uppercase text-[var(--adm-muted)]">Homework</span>
                <p className="font-bold text-[16px] text-[var(--adm-ink)] tabular-nums">
                  {inspectStudent.homeworkCompletionRate ?? 0}%
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--adm-muted)]">
                Earned Trophies ({inspectStudent.trophies?.length ?? 0})
              </p>
              {!inspectStudent.trophies || inspectStudent.trophies.length === 0 ? (
                <p className="text-xs text-[var(--adm-muted)]">
                  No trophies awarded yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inspectStudent.trophies.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-2.5 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] p-2.5"
                    >
                      <img src={t.assetPath} alt={t.title} className="h-8 w-8 object-contain" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--adm-ink)] truncate">
                          {t.title}
                        </p>
                        <p className="text-[10px] text-[var(--adm-gold)]">{t.tier} Trophy</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* BSC Methodology Modal */}
      <Modal
        isOpen={methodologyOpen}
        onClose={() => setMethodologyOpen(false)}
        title="Balance Score Card (BSC) Methodology"
        description="Composite school standing combining 5 weighted pillars."
      >
        <div className="space-y-3 text-[13px] text-[var(--adm-ink)]">
          <p className="text-[var(--adm-muted)]">
            The BSC formula remains fixed and evaluates verified student performance across:
          </p>
          <ul className="space-y-1.5 list-disc pl-5 text-[12px]">
            <li>Official Examination Average &amp; Class Ranks</li>
            <li>Homework Completion Rate (48-hour cycle)</li>
            <li>Attendance Percentage (Self Check-in &amp; Teacher Marked)</li>
            <li>Verified Study Time (Shorts, Tutor &amp; Syllabus Planner)</li>
            <li>Practice Studio Drills Completed</li>
          </ul>
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => setMethodologyOpen(false)}
              className="ml-adm-btn-secondary min-h-[44px] px-4 text-[13px]"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* Canonical 100-Trophy Catalogue Modal */}
      <Modal
        isOpen={catalogueOpen}
        onClose={() => setCatalogueOpen(false)}
        title="Canonical 100-Trophy Catalogue"
        description="Collections A–J across Bronze, Silver, Gold, Platinum and Crystal tiers."
        size="lg"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[65vh] overflow-y-auto pr-1">
          {ACHIEVEMENT_CATALOG.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2.5 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] p-2.5"
            >
              <img src={item.assetPath} alt={item.name} className="h-9 w-9 shrink-0 object-contain" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--adm-ink)] truncate">
                  #{item.ordinal} · {item.name}
                </p>
                <p className="text-[11px] text-[var(--adm-muted)] truncate">{item.criterion}</p>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Privacy Settings Modal */}
      <Modal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        title="Leaderboard Privacy & Display Settings"
        description="Configure what student peers can see on their public leaderboard view."
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          {settingsSavedMsg && (
            <div className="rounded-base bg-success-bg border border-success-border p-3 text-body-sm text-success-fg flex items-center">
              <CheckCircle2 className="h-4 w-4 mr-1.5" />
              Settings updated successfully.
            </div>
          )}

          <div className="space-y-3 pt-2">
            <label className="flex items-center justify-between gap-4 p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">
                  Enable Public Leaderboard
                </span>
                <span className="text-body-sm text-ink-500">Allow students to view rankings</span>
              </div>
              <SymbioteToggle
                checked={settings.enabled}
                ariaLabel="Enable Public Leaderboard"
                onChange={(checked) => setSettings({ ...settings, enabled: checked })}
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">
                  Show Student Names
                </span>
                <span className="text-body-sm text-ink-500">
                  Display names instead of &quot;Student #Rank&quot;
                </span>
              </div>
              <SymbioteToggle
                checked={settings.showName}
                ariaLabel="Show Student Names"
                onChange={(checked) => setSettings({ ...settings, showName: checked })}
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">
                  Show Roll Numbers
                </span>
                <span className="text-body-sm text-ink-500">Display academic roll numbers</span>
              </div>
              <SymbioteToggle
                checked={settings.showRollNumber}
                ariaLabel="Show Roll Numbers"
                onChange={(checked) => setSettings({ ...settings, showRollNumber: checked })}
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">
                  Show Total Marks
                </span>
                <span className="text-body-sm text-ink-500">Display raw accumulated marks</span>
              </div>
              <SymbioteToggle
                checked={settings.showMarks}
                ariaLabel="Show Total Marks"
                onChange={(checked) => setSettings({ ...settings, showMarks: checked })}
              />
            </label>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-ink-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSettingsOpen(false)}
              disabled={isSavingSettings}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isSavingSettings} disabled={isSavingSettings}>
              Save Settings
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
