"use client";

import React, { useState, useEffect } from "react";
import {
  Settings,
  ShieldCheck,
  Award,
  BookOpen,
  Sliders,
  CheckCircle2,
  Save,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { SymbioteToggle } from "@/components/ui/symbiote-toggle";
import { SystemConfig } from "@/lib/services/settings.service";
import type { AiQuotaConfig } from "@/lib/services/ai-quota.service";
import { MultiAttemptRule } from "@prisma/client";

export default function AdminSettingsPage() {
  const [activeTab, setActiveTab] = useState<"general" | "grading" | "examRules" | "privacy">("general");
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [aiQuota, setAiQuota] = useState<AiQuotaConfig>({
    quotasEnabled: true,
    dailyTutorLimit: 25,
    dailySyllabusUploadsLimit: 5,
    monthlyBudgetUsd: 25,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadSettings() {
      try {
        setIsLoading(true);
        const [res, aiRes] = await Promise.all([
          fetch("/api/admin/settings"),
          fetch("/api/admin/ai-usage"),
        ]);
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Could not load settings.");
        }
        setErrorMsg(null);
        setConfig(data.settings);
        try {
          const aiJson = await aiRes.json();
          if (aiRes.ok && aiJson.success && aiJson.data?.config) {
            setAiQuota(aiJson.data.config);
          }
        } catch {
          // Non-fatal: defaults remain displayed
        }
      } catch (err) {
        // Rendered as a banner below. Without this the page would show an EMPTY
        // configuration form, which reads as "everything is set to nothing" and
        // invites a save that overwrites real settings with blanks.
        setErrorMsg(err instanceof Error ? err.message : "Could not load settings.");
      } finally {
        setIsLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;

    try {
      setIsSaving(true);
      setErrorMsg(null);
      setSaveSuccess(null);

      const [res, aiRes] = await Promise.all([
        fetch("/api/admin/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(config),
        }),
        fetch("/api/admin/ai-usage", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(aiQuota),
        }),
      ]);

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Failed to update settings.");
        setIsSaving(false);
        return;
      }
      if (!aiRes.ok) {
        const aiErr = await aiRes.json().catch(() => ({}));
        setErrorMsg(aiErr.error || "Saved system rules, but AI quota save failed.");
        setIsSaving(false);
        return;
      }

      setSaveSuccess(data.message);
      setIsSaving(false);
      setTimeout(() => setSaveSuccess(null), 3000);
    } catch {
      setErrorMsg("Network error.");
      setIsSaving(false);
    }
  };

  if (isLoading || !config) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
        <div className="h-10 w-10 border-4 border-brand-600 border-t-transparent rounded-pill animate-spin" />
        <p className="text-body-sm font-semibold text-ink-500">Loading system settings...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-title-lg font-extrabold text-ink-900 tracking-tight flex items-center">
            <Settings className="h-6 w-6 mr-2 text-brand-600" />
            System & Academic Settings
          </h2>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Centralized database-backed configuration for branding, grading, exam rules, and privacy
          </p>
        </div>

        <Button
          onClick={handleSave}
          isLoading={isSaving}
          disabled={isSaving}
          className="space-x-1.5 bg-brand-600 hover:bg-brand-700"
        >
          <Save className="h-4 w-4" />
          <span>Save Configuration</span>
        </Button>
      </div>

      {/* Notifications */}
      {saveSuccess && (
        <div className="rounded-control bg-success-bg border border-success-border p-4 flex items-start space-x-2 text-body-sm text-success-fg">
          <CheckCircle2 className="h-4 w-4 text-success-fg shrink-0 mt-0.5" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-control bg-danger-bg border border-danger-border p-4 flex items-start space-x-2 text-body-sm text-danger-fg">
          <AlertCircle className="h-4 w-4 text-danger-fg shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 bg-ink-100/70 rounded-panel">
        <button
          type="button"
          onClick={() => setActiveTab("general")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            activeTab === "general"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Academy & System</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("grading")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            activeTab === "grading"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <Award className="h-4 w-4" />
          <span>Grading & Passing</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("examRules")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            activeTab === "examRules"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <BookOpen className="h-4 w-4" />
          <span>Exam Rules</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("privacy")}
          className={`py-2.5 px-3 rounded-control text-body-sm font-bold transition-all flex items-center justify-center space-x-1.5 ${
            activeTab === "privacy"
              ? "bg-surface-raised text-brand-700 shadow-sm"
              : "text-ink-500 hover:text-ink-900"
          }`}
        >
          <Sliders className="h-4 w-4" />
          <span>Privacy & Display</span>
        </button>
      </div>

      {/* Form Content */}
      <form onSubmit={handleSave} className="space-y-6">
        {/* Tab 1: General & Academy Branding */}
        {activeTab === "general" && (
          <Card>
            <CardHeader className="p-5 border-b border-ink-100">
              <CardTitle className="text-body-md font-bold flex items-center">
                <ShieldCheck className="h-4 w-4 mr-2 text-brand-600" />
                Academy & Institution Branding
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-body-sm font-semibold text-ink-700">Official Academy Name</label>
                <input
                  type="text"
                  value={config.system.academyName}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      system: { ...config.system, academyName: e.target.value },
                    })
                  }
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-body-sm font-semibold text-ink-700">Brand Subtitle / Tagline</label>
                <input
                  type="text"
                  value={config.system.brandSubtitle}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      system: { ...config.system, brandSubtitle: e.target.value },
                    })
                  }
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-ink-700">Contact Email</label>
                  <input
                    type="email"
                    value={config.system.contactEmail}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        system: { ...config.system, contactEmail: e.target.value },
                      })
                    }
                    className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-ink-700">Contact Phone</label>
                  <input
                    type="text"
                    value={config.system.contactPhone}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        system: { ...config.system, contactPhone: e.target.value },
                      })
                    }
                    className="h-11 w-full rounded-control border border-ink-300 px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tab 2: Grading & Passing Thresholds */}
        {activeTab === "grading" && (
          <Card>
            <CardHeader className="p-5 border-b border-ink-100">
              <CardTitle className="text-body-md font-bold flex items-center">
                <Award className="h-4 w-4 mr-2 text-brand-600" />
                Grading Tiers & Passing Percentage
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="space-y-1.5 max-w-xs">
                <label className="block text-body-sm font-semibold text-ink-700">
                  Default Passing Percentage (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={config.grading.defaultPassingPercentage}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      grading: {
                        ...config.grading,
                        defaultPassingPercentage: parseFloat(e.target.value) || 80,
                      },
                    })
                  }
                  className="h-11 w-full rounded-control border border-ink-300 px-3.5 font-mono text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  required
                />
                <p className="text-body-sm text-ink-400">Standard Modern Learners threshold is 80%</p>
              </div>

              <div className="space-y-2 pt-2">
                <label className="block text-body-sm font-semibold text-ink-700">
                  Standard Grade Ranges Mapping
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  {config.grading.defaultGradingTiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-control border border-ink-200 bg-surface-sunken text-center text-body-sm space-y-1"
                    >
                      <p className="font-mono font-bold text-ink-900">
                        {tier.min}% – {tier.max}%
                      </p>
                      <p className="font-semibold text-brand-700">{tier.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tab 3: Exam Rules */}
        {activeTab === "examRules" && (
          <Card>
            <CardHeader className="p-5 border-b border-ink-100">
              <CardTitle className="text-body-md font-bold flex items-center">
                <BookOpen className="h-4 w-4 mr-2 text-brand-600" />
                Examination Default Rules
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-ink-700">
                    Default Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min="5"
                    max="300"
                    value={config.examRules.defaultDurationMinutes}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        examRules: {
                          ...config.examRules,
                          defaultDurationMinutes: parseInt(e.target.value, 10) || 60,
                        },
                      })
                    }
                    className="h-11 w-full rounded-control border border-ink-300 px-3.5 font-mono text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-ink-700">
                    Official Attempt Selection Rule
                  </label>
                  <select
                    value={config.examRules.defaultMultiAttemptRule}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        examRules: {
                          ...config.examRules,
                          defaultMultiAttemptRule: e.target.value as MultiAttemptRule,
                        },
                      })
                    }
                    className="h-11 w-full rounded-control border border-ink-300 bg-surface-raised px-3.5 text-body text-ink-900 focus:border-brand-600 focus:outline-none"
                  >
                    <option value="BEST">Best Score (Highest %)</option>
                    <option value="LATEST">Latest Attempt</option>
                    <option value="FIRST">First Attempt</option>
                    <option value="TEACHER_SELECTED">Teacher Selected</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 space-y-4">
                <div className="p-4 rounded-control border border-ink-200 bg-surface-sunken flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-body-sm font-bold text-ink-900 block">
                      Auto-Evaluate Subjective Answers on Submit
                    </span>
                    <span className="text-label text-ink-500 block">
                      Automatically generate advisory AI mark proposals when a student submits typed subjective answers. Teacher review is still required before official publication.
                    </span>
                  </div>
                  <SymbioteToggle
                    checked={config.examRules.autoEvaluateSubjective}
                    ariaLabel="Auto-evaluate subjective answers on submit"
                    onChange={(checked) =>
                      setConfig({
                        ...config,
                        examRules: {
                          ...config.examRules,
                          autoEvaluateSubjective: checked,
                        },
                      })
                    }
                  />
                </div>

                <div className="p-4 rounded-control border border-ink-200 bg-surface-sunken space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <span className="text-body-sm font-bold text-ink-900 block">
                        Enforce Per-Student AI Quotas (Phase AI-01K)
                      </span>
                      <span className="text-label text-ink-500 block">
                        Rate-limit daily student AI Tutor questions &amp; syllabus uploads via OmniRoute
                      </span>
                    </div>
                    <SymbioteToggle
                      checked={aiQuota.quotasEnabled}
                      ariaLabel="Enforce per-student AI quotas"
                      onChange={(checked) => setAiQuota({ ...aiQuota, quotasEnabled: checked })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-label font-bold text-ink-700 mb-1">
                        Daily Tutor Queries / Student
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={aiQuota.dailyTutorLimit}
                        onChange={(e) =>
                          setAiQuota({ ...aiQuota, dailyTutorLimit: parseInt(e.target.value, 10) || 25 })
                        }
                        className="h-11 w-full rounded-control border px-3 font-mono text-body-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-label font-bold text-ink-700 mb-1">
                        Daily Syllabus Uploads / Student
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={aiQuota.dailySyllabusUploadsLimit}
                        onChange={(e) =>
                          setAiQuota({
                            ...aiQuota,
                            dailySyllabusUploadsLimit: parseInt(e.target.value, 10) || 5,
                          })
                        }
                        className="h-11 w-full rounded-control border px-3 font-mono text-body-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-label font-bold text-ink-700 mb-1">
                        Monthly AI Budget Cap (USD)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        step="1"
                        value={aiQuota.monthlyBudgetUsd}
                        onChange={(e) =>
                          setAiQuota({ ...aiQuota, monthlyBudgetUsd: parseFloat(e.target.value) || 25 })
                        }
                        className="h-11 w-full rounded-control border px-3 font-mono text-body-sm"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tab 4: Privacy & Display Controls */}
        {activeTab === "privacy" && (
          <Card>
            <CardHeader className="p-5 border-b border-ink-100">
              <CardTitle className="text-body-md font-bold flex items-center">
                <Sliders className="h-4 w-4 mr-2 text-brand-600" />
                Public Leaderboard & Privacy Settings
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-3">
              <label className="flex items-center justify-between gap-4 p-3.5 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
                <div>
                  <span className="font-bold text-body-sm text-ink-900 block">Enable Public Leaderboards</span>
                  <span className="text-body-sm text-ink-500">Allow students to view class rankings</span>
                </div>
                <SymbioteToggle
                  checked={config.privacy.leaderboardEnabled}
                  ariaLabel="Enable Public Leaderboards"
                  onChange={(checked) =>
                    setConfig({
                      ...config,
                      privacy: { ...config.privacy, leaderboardEnabled: checked },
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between gap-4 p-3.5 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
                <div>
                  <span className="font-bold text-body-sm text-ink-900 block">Display Student Names</span>
                  <span className="text-body-sm text-ink-500">Show names instead of masked anonymous IDs</span>
                </div>
                <SymbioteToggle
                  checked={config.privacy.showName}
                  ariaLabel="Display Student Names"
                  onChange={(checked) =>
                    setConfig({
                      ...config,
                      privacy: { ...config.privacy, showName: checked },
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between gap-4 p-3.5 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
                <div>
                  <span className="font-bold text-body-sm text-ink-900 block">Display Roll Numbers</span>
                  <span className="text-body-sm text-ink-500">Show academic roll numbers</span>
                </div>
                <SymbioteToggle
                  checked={config.privacy.showRollNumber}
                  ariaLabel="Display Roll Numbers"
                  onChange={(checked) =>
                    setConfig({
                      ...config,
                      privacy: { ...config.privacy, showRollNumber: checked },
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between gap-4 p-3.5 rounded-control border border-ink-200 cursor-pointer hover:bg-surface-sunken">
                <div>
                  <span className="font-bold text-body-sm text-ink-900 block">Display Total Marks</span>
                  <span className="text-body-sm text-ink-500">Show accumulated score values</span>
                </div>
                <SymbioteToggle
                  checked={config.privacy.showMarks}
                  ariaLabel="Display Total Marks"
                  onChange={(checked) =>
                    setConfig({
                      ...config,
                      privacy: { ...config.privacy, showMarks: checked },
                    })
                  }
                />
              </label>
            </CardContent>
          </Card>
        )}
      </form>
    </div>
  );
}
