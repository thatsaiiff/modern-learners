"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Trophy,
  SlidersHorizontal,
  Award,
  TrendingUp,
  Percent,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableStateRow } from "@/components/admin/table-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { LeaderboardType, LeaderboardPrivacySettings } from "@/lib/services/leaderboard.service";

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
}

export default function AdminLeaderboardPage() {
  const [type, setType] = useState<LeaderboardType>("AVERAGE_PERCENTAGE");
  const [classFilter, setClassFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [entries, setEntries] = useState<LeaderboardItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  /** Load failure, surfaced rather than swallowed into the console. */
  const [loadError, setLoadError] = useState<string | null>(null);

  // Privacy Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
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

  const fetchLeaderboard = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams({ type });
      if (classFilter !== "all") params.append("classNumber", classFilter);
      if (subjectFilter !== "all") params.append("subjectCode", subjectFilter);

      const res = await fetch(`/api/leaderboards?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.data) {
        setEntries(data.data.entries || []);
        if (data.data.privacySettings) {
          setSettings(data.data.privacySettings);
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load the leaderboard.");
    } finally {
      setIsLoading(false);
    }
  }, [type, classFilter, subjectFilter]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <Trophy className="h-6 w-6 mr-2 text-warning-fg" />
            Academic Leaderboards
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Normalized competition rankings across Average Percentage, Pass Rate, and Total Marks
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsSettingsOpen(true)}
            className="space-x-1.5"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Privacy & Display Controls</span>
          </Button>
        </div>
      </div>

      {/* Leaderboard Type Tabs */}
      <div className="grid grid-cols-3 gap-2 p-1.5 bg-ink-100/70 rounded-panel max-w-xl">
        <button
          type="button"
          onClick={() => setType("AVERAGE_PERCENTAGE")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            type === "AVERAGE_PERCENTAGE"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <Percent className="h-4 w-4" />
          <span>Average %</span>
        </button>

        <button
          type="button"
          onClick={() => setType("PASS_RATE")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            type === "PASS_RATE"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <TrendingUp className="h-4 w-4" />
          <span>Pass Rate</span>
        </button>

        <button
          type="button"
          onClick={() => setType("TOTAL_MARKS")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            type === "TOTAL_MARKS"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <Award className="h-4 w-4" />
          <span>Total Marks</span>
        </button>
      </div>

      {/* Filters Card */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
          <div className="flex flex-wrap gap-2">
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

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="h-10 rounded-base border border-ink-300 bg-surface-raised px-3 text-body-sm text-ink-700 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">All Subjects</option>
              <option value="PHY">Physics</option>
              <option value="MAT">Mathematics</option>
              <option value="CHEM">Chemistry</option>
              <option value="BIO">Biology</option>
              <option value="COMP">Computer Applications</option>
            </select>
          </div>

          <div className="text-body-sm text-ink-500 font-medium">
            Eligible Ranked Students: <strong>{entries.length}</strong>
          </div>
        </CardContent>
      </Card>

      {/* Leaderboard Table */}
      <Card>
        <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body font-bold text-ink-900">
            {type === "AVERAGE_PERCENTAGE"
              ? "Average Percentage Standings"
              : type === "PASS_RATE"
              ? "Pass Rate Standings"
              : "Total Marks Standings"}
          </CardTitle>
          <Badge variant="info">Competition Rank (1224)</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-sm sm:text-body text-ink-500">
              <thead className="bg-surface-sunken text-body-sm font-semibold text-ink-500 uppercase tracking-wider border-b border-ink-200">
                <tr>
                  <th scope="col" className="px-4 py-3.5 text-center w-16">Rank</th>
                  <th scope="col" className="px-4 py-3.5">Student</th>
                  <th scope="col" className="px-4 py-3.5">Roll No</th>
                  <th scope="col" className="px-4 py-3.5">Class</th>
                  <th scope="col" className="px-4 py-3.5">Tests</th>
                  <th scope="col" className="px-4 py-3.5 font-bold text-brand-700">
                    {type === "AVERAGE_PERCENTAGE"
                      ? "Average %"
                      : type === "PASS_RATE"
                      ? "Pass Rate %"
                      : "Total Marks"}
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right">Pass Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {isLoading ? (
                  <TableStateRow colSpan={7} variant="loading" title="Computing leaderboard standings..." />
                ) : loadError ? (
                  <TableStateRow
                    colSpan={7}
                    variant="error"
                    title="Could not load leaderboard"
                    description={loadError}
                    onRetry={() => void fetchLeaderboard()}
                  />
                ) : entries.length === 0 ? (
                  <TableStateRow colSpan={7} variant="empty" title="No ranked students yet" description="Students will appear here as soon as official examination results exist." />
                ) : (
                  entries.map((item) => (
                    <tr key={item.studentId} className="hover:bg-surface-sunken/70 transition">
                      <td className="px-4 py-3.5 text-center font-bold">
                        {item.rank === 1 ? (
                          <span className="inline-flex items-center justify-center h-7 w-7 rounded-pill bg-warning-bg text-warning-fg text-body-sm font-black shadow-raised">
                            🥇
                          </span>
                        ) : item.rank === 2 ? (
                          <span className="inline-flex items-center justify-center h-7 w-7 rounded-pill bg-ink-100 text-ink-900 text-body-sm font-black">
                            🥈
                          </span>
                        ) : item.rank === 3 ? (
                          <span className="inline-flex items-center justify-center h-7 w-7 rounded-pill bg-warning-bg text-warning-fg border border-warning-border text-body-sm font-black">
                            🥉
                          </span>
                        ) : (
                          <span className="text-ink-500 font-mono text-body-sm">#{item.rank}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-bold text-ink-900 block">{item.name}</span>
                        <span className="font-mono text-body-sm text-brand-600">{item.studentCode}</span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-body-sm font-medium text-ink-700">
                        {item.rollNumber}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-ink-900">{item.className}</td>
                      <td className="px-4 py-3.5 text-ink-500 font-medium">
                        {item.eligibleTestsCount} tests
                      </td>
                      <td className="px-4 py-3.5 font-black text-body text-brand-700">
                        {type === "AVERAGE_PERCENTAGE"
                          ? `${item.averagePercentage}%`
                          : type === "PASS_RATE"
                          ? `${item.passRate}%`
                          : item.totalMarks}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-success-fg">
                        {item.passRate}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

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
            <label className="flex items-center justify-between p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">Enable Public Leaderboard</span>
                <span className="text-body-sm text-ink-500">Allow students to view rankings</span>
              </div>
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">Show Student Names</span>
                <span className="text-body-sm text-ink-500">Display names instead of &quot;Student #Rank&quot;</span>
              </div>
              <input
                type="checkbox"
                checked={settings.showName}
                onChange={(e) => setSettings({ ...settings, showName: e.target.checked })}
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">Show Roll Numbers</span>
                <span className="text-body-sm text-ink-500">Display academic roll numbers</span>
              </div>
              <input
                type="checkbox"
                checked={settings.showRollNumber}
                onChange={(e) => setSettings({ ...settings, showRollNumber: e.target.checked })}
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
              <div>
                <span className="font-bold text-body-sm text-ink-900 block">Show Total Marks</span>
                <span className="text-body-sm text-ink-500">Display raw accumulated marks</span>
              </div>
              <input
                type="checkbox"
                checked={settings.showMarks}
                onChange={(e) => setSettings({ ...settings, showMarks: e.target.checked })}
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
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
