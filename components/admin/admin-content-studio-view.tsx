"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Film,
  Flag,
  Link2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  Users,
  Video,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Modal } from "@/components/ui/modal";
import { SymbioteToggle } from "@/components/ui/symbiote-toggle";
import { useToast } from "@/components/ui/toast";

interface ContentItemView {
  id: string;
  title: string;
  sourceType: "YOUTUBE_SHORT" | "INSTAGRAM_REEL" | "TEACHER_UPLOAD";
  sourceUrl: string | null;
  channelTitle: string | null;
  classNumber: number;
  subjectName: string;
  chapterName: string;
  status: "PENDING_REVIEW" | "PUBLISHED" | "REJECTED";
  relevanceScore: number;
  accuracyScore: number;
  safetyScore: number;
  qualityScore: number;
  ageScore: number;
  totalScore: number;
  aiVerdictReason: string | null;
  likesCount: number;
  savesCount: number;
  viewsCount: number;
}

interface StudioDashboardData {
  counts: {
    discovered: number;
    published: number;
    pendingReview: number;
    rejected: number;
  };
  syllabusCoverage: Array<{
    subject: string;
    publishedCount: number;
    uniqueChapters: number;
    coveragePercent: number;
  }>;
  pendingItems: ContentItemView[];
  publishedItems: ContentItemView[];
  rejectedItems: ContentItemView[];
  channels: Array<{
    id: string;
    platform: string;
    channelIdentifier: string;
    displayName: string;
    defaultSubject: string | null;
    isBlocked: boolean;
  }>;
  reports: Array<{
    id: string;
    reason: string;
    createdAt: string;
    content: { id: string; title: string; subjectName: string; classNumber: number };
    student: { id: string; name: string; studentCode: string } | null;
  }>;
  students: Array<{
    id: string;
    name: string;
    studentCode: string;
    classNumber: number | null;
    learnFeedEnabled: boolean;
  }>;
}

const ICSE_SUBJECTS = [
  "Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Computer Applications",
];

export function AdminContentStudioView() {
  const toast = useToast();
  const [data, setData] = useState<StudioDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"pending" | "published" | "rejected" | "reports" | "controls">(
    "pending",
  );

  // Ingestion modal state
  const [ingestOpen, setIngestOpen] = useState(false);
  const [ingestMode, setIngestMode] = useState<
    "discover_youtube" | "youtube_url" | "instagram_url" | "upload_video"
  >("discover_youtube");
  const [submitting, setSubmitting] = useState(false);

  const [classNumber, setClassNumber] = useState(9);
  const [subjectName, setSubjectName] = useState("Physics");
  const [chapterName, setChapterName] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [captionInput, setCaptionInput] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);

  // Add channel form
  const [channelIdInput, setChannelIdInput] = useState("");
  const [channelNameInput, setChannelNameInput] = useState("");

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/content-studio", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load Content Studio.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Content Studio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleReview = async (
    id: string,
    action: "approve" | "reject" | "unpublish",
  ) => {
    const res = await fetch(`/api/admin/content-studio/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Failed to update item.");
      return;
    }
    toast.success(
      action === "approve"
        ? "Published to Modern Learn"
        : action === "unpublish"
          ? "Moved back to Pending Review"
          : "Rejected and removed from feed",
    );
    await loadDashboard();
  };

  const handleBulkApproveHighScore = async () => {
    if (!data) return;
    const eligible = data.pendingItems.filter((i) => i.totalScore >= 85).map((i) => i.id);
    if (eligible.length === 0) {
      toast.error("No pending items scoring >= 85% to bulk approve.");
      return;
    }
    const res = await fetch("/api/admin/content-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bulk_approve", ids: eligible }),
    });
    if (res.ok) {
      toast.success(`Approved ${eligible.length} items.`);
      await loadDashboard();
    }
  };

  const handleIngestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);

      if (ingestMode === "upload_video") {
        if (!videoFile) throw new Error("Choose an MP4, WebM, or MOV video file.");
        const form = new FormData();
        form.append("file", videoFile);
        form.append("classNumber", String(classNumber));
        form.append("subjectName", subjectName);
        form.append("chapterName", chapterName || subjectName);
        form.append("title", titleInput || videoFile.name.replace(/\.[^.]+$/, ""));
        form.append("description", captionInput);

        const res = await fetch("/api/admin/content-studio/ingest", {
          method: "POST",
          body: form,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Video upload failed.");
        toast.success(
          `Uploaded "${json.item.title}" (${json.item.status === "PUBLISHED" ? "Auto-published" : "Queued for review"})`,
        );
      } else if (ingestMode === "discover_youtube") {
        const res = await fetch("/api/admin/content-studio/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "discover_youtube",
            classNumber,
            subjectName,
            chapterHint: chapterName || undefined,
            maxResults: 5,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "YouTube discovery failed.");
        toast.success(
          `Discovered ${json.discoveredCount} new videos (${json.autoPublishedCount} auto-published, ${json.pendingReviewCount} pending review).`,
        );
      } else if (ingestMode === "youtube_url") {
        const res = await fetch("/api/admin/content-studio/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "youtube_url",
            url: urlInput,
            classNumber,
            subjectName,
            chapterName: chapterName || undefined,
            titleOverride: titleInput || undefined,
            notesOverride: captionInput || undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "YouTube import failed.");
        toast.success(
          json.deduplicated
            ? "Already in Content Studio (deduplicated)."
            : `Screened at ${json.item.totalScore}% (${json.item.status})`,
        );
      } else {
        const res = await fetch("/api/admin/content-studio/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "instagram_url",
            url: urlInput,
            title: titleInput,
            caption: captionInput || undefined,
            classNumber,
            subjectName,
            chapterName: chapterName || subjectName,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Instagram Reel import failed.");
        toast.success(
          json.deduplicated
            ? "Already in Content Studio (deduplicated)."
            : `Instagram Reel screened at ${json.item.totalScore}% (${json.item.status})`,
        );
      }

      setIngestOpen(false);
      setUrlInput("");
      setTitleInput("");
      setCaptionInput("");
      setVideoFile(null);
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ingest failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStudentAccess = async (studentId: string, enabled: boolean) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.map((s) =>
              s.id === studentId ? { ...s, learnFeedEnabled: enabled } : s,
            ),
          }
        : prev,
    );
    const res = await fetch("/api/admin/content-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_student_access", studentId, enabled }),
    });
    if (res.ok) {
      toast.success(enabled ? "Modern Learn enabled for student" : "Modern Learn disabled for student");
    } else {
      toast.error("Failed to update access.");
      await loadDashboard();
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelIdInput.trim() || !channelNameInput.trim()) return;
    const res = await fetch("/api/admin/content-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_channel",
        platform: "YOUTUBE",
        channelIdentifier: channelIdInput.trim(),
        displayName: channelNameInput.trim(),
        defaultSubject: subjectName,
      }),
    });
    if (res.ok) {
      toast.success("Channel whitelisted");
      setChannelIdInput("");
      setChannelNameInput("");
      await loadDashboard();
    }
  };

  const handleToggleChannelBlock = async (channelId: string, isBlocked: boolean) => {
    const res = await fetch("/api/admin/content-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_channel_block", channelId, isBlocked }),
    });
    if (res.ok) {
      toast.success(isBlocked ? "Channel blocked" : "Channel restored");
      await loadDashboard();
    }
  };

  const handleResolveReport = async (reportId: string, unpublishContent: boolean) => {
    const res = await fetch("/api/admin/content-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resolve_report", reportId, unpublishContent }),
    });
    if (res.ok) {
      toast.success(unpublishContent ? "Content unpublished & report resolved" : "Report dismissed");
      await loadDashboard();
    }
  };

  if (loading && !data) {
    return <LoadingState label="Loading Content Studio..." />;
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Could not load Content Studio"
        description={error || "Unexpected error"}
        onRetry={loadDashboard}
      />
    );
  }

  const queueItems =
    tab === "pending"
      ? data.pendingItems
      : tab === "published"
        ? data.publishedItems
        : data.rejectedItems;

  return (
    <div className="space-y-6 pb-10">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label font-semibold uppercase tracking-[0.2em] text-amber-500">
            MINDORA · ADMINISTRATION
          </p>
          <h1 className="text-title-lg font-extrabold tracking-tight text-ink-900 flex items-center gap-2.5 mt-1">
            <Film className="h-6 w-6 text-amber-500" />
            <span>Content Studio</span>
          </h1>
          <p className="text-body-sm text-ink-500 mt-1">
            AI-screened syllabus reels across YouTube Discovery, Instagram embeds, and Teacher uploads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboard}>
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setIngestMode("discover_youtube");
              setIngestOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Ingest / Discover Content
          </Button>
        </div>
      </div>

      {/* 4 KPI Cards (Screenshot 5 layout) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Discovered content
            </p>
            <p className="text-display font-extrabold tabular-nums text-ink-900">
              {data.counts.discovered}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Published
            </p>
            <p className="text-display font-extrabold tabular-nums text-emerald-500">
              {data.counts.published}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Pending review
            </p>
            <p className="text-display font-extrabold tabular-nums text-amber-500">
              {data.counts.pendingReview}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
              Rejected
            </p>
            <p className="text-display font-extrabold tabular-nums text-rose-500">
              {data.counts.rejected}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Syllabus Coverage Card */}
      <Card>
        <CardHeader className="p-5 pb-3">
          <CardTitle className="text-title-sm font-bold">Syllabus coverage</CardTitle>
        </CardHeader>
        <CardContent className="p-5 pt-0 space-y-3.5">
          {data.syllabusCoverage.map((row) => (
            <div key={row.subject} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-ink-900">{row.subject}</span>
                <span className="text-ink-500 tabular-nums">
                  {row.coveragePercent}% ({row.publishedCount} reels · {row.uniqueChapters} chapters)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
                <div
                  className="h-full rounded-full bg-[#D9BC85] transition-all duration-500"
                  style={{ width: `${Math.max(2, row.coveragePercent)}%` }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Moderation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "pending", label: `Pending approval (${data.pendingItems.length})` },
            { id: "published", label: `Published (${data.publishedItems.length})` },
            { id: "rejected", label: `Rejected (${data.rejectedItems.length})` },
            { id: "reports", label: `Reports (${data.reports.length})` },
            { id: "controls", label: "Channels & Access" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-[10px] px-3.5 py-2 text-xs font-semibold border transition ${
                tab === t.id
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
                  : "border-ink-200 bg-surface-raised text-ink-500 hover:text-ink-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "pending" && data.pendingItems.length > 0 && (
          <Button variant="outline" size="sm" onClick={handleBulkApproveHighScore}>
            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
            Bulk Approve &ge; 85%
          </Button>
        )}
      </div>

      {/* Queue Views */}
      {(tab === "pending" || tab === "published" || tab === "rejected") && (
        <div className="space-y-3">
          {queueItems.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-ink-500">
                No items in this queue. Use &ldquo;Ingest / Discover Content&rdquo; to discover YouTube Shorts, add Instagram Reels, or upload videos.
              </CardContent>
            </Card>
          ) : (
            queueItems.map((item) => (
              <Card key={item.id}>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" size="sm">
                          {item.sourceType === "YOUTUBE_SHORT"
                            ? "YouTube"
                            : item.sourceType === "INSTAGRAM_REEL"
                              ? "Instagram"
                              : "Teacher Upload"}
                        </Badge>
                        <span className="text-xs font-semibold text-ink-500">
                          Class {item.classNumber} · {item.subjectName} · {item.chapterName}
                        </span>
                      </div>
                      <h3 className="text-body font-bold text-ink-900">{item.title}</h3>
                      {item.aiVerdictReason && (
                        <p className="text-xs text-ink-500">{item.aiVerdictReason}</p>
                      )}
                      <p className="text-[11px] text-ink-500 tabular-nums">
                        AI Gate Breakdown — Syllabus: {item.relevanceScore}% · Accuracy:{" "}
                        {item.accuracyScore}% · Safety: {item.safetyScore}% · Quality:{" "}
                        {item.qualityScore}% · Age: {item.ageScore}%
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-extrabold tabular-nums text-amber-500">
                        {Math.round(item.totalScore)}%
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    {item.status !== "REJECTED" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleReview(item.id, "reject")}
                      >
                        Reject
                      </Button>
                    )}
                    {item.status === "PUBLISHED" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleReview(item.id, "unpublish")}
                      >
                        Unpublish
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => handleReview(item.id, "approve")}
                      >
                        Approve &amp; Publish
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Reports View */}
      {tab === "reports" && (
        <div className="space-y-3">
          {data.reports.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-ink-500">
                Zero unresolved student content reports.
              </CardContent>
            </Card>
          ) : (
            data.reports.map((rep) => (
              <Card key={rep.id}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-500">
                      <Flag className="h-3.5 w-3.5" />
                      <span>Reported by {rep.student?.name || "Student"}</span>
                    </div>
                    <p className="text-sm font-bold text-ink-900">
                      {rep.content.title} (Class {rep.content.classNumber} · {rep.content.subjectName})
                    </p>
                    <p className="text-xs text-ink-500">{rep.reason}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleResolveReport(rep.id, false)}
                    >
                      Dismiss
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleResolveReport(rep.id, true)}
                    >
                      Unpublish Reel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Channels & Per-Student Access View */}
      {tab === "controls" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader className="p-5 pb-3">
              <CardTitle className="text-title-sm font-bold flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-500" />
                Trusted Channels &amp; Blocklist
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-4">
              <form onSubmit={handleAddChannel} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={channelIdInput}
                  onChange={(e) => setChannelIdInput(e.target.value)}
                  placeholder="@ChannelHandle"
                  className="rounded-control border border-ink-200 px-3 py-2 text-xs"
                />
                <input
                  value={channelNameInput}
                  onChange={(e) => setChannelNameInput(e.target.value)}
                  placeholder="Display name"
                  className="rounded-control border border-ink-200 px-3 py-2 text-xs"
                />
                <Button type="submit" size="sm">
                  Add Channel
                </Button>
              </form>

              <div className="divide-y divide-ink-200">
                {data.channels.length === 0 ? (
                  <p className="text-xs text-ink-500 py-3">
                    No custom creators added yet.
                  </p>
                ) : (
                  data.channels.map((ch) => (
                    <div key={ch.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-ink-900">{ch.displayName}</p>
                        <p className="text-ink-500">{ch.channelIdentifier}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleToggleChannelBlock(ch.id, !ch.isBlocked)}
                      >
                        {ch.isBlocked ? "Unblock" : "Block"}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-5 pb-3">
              <CardTitle className="text-title-sm font-bold flex items-center gap-2">
                <Users className="h-4 w-4 text-amber-500" />
                Student Modern Learn Access
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-0 divide-y divide-ink-200 max-h-[380px] overflow-y-auto">
              {data.students.map((st) => (
                <div key={st.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink-900">{st.name}</p>
                    <p className="text-[11px] text-ink-500">
                      {st.studentCode} {st.classNumber ? `· Class ${st.classNumber}` : ""}
                    </p>
                  </div>
                  <SymbioteToggle
                    checked={st.learnFeedEnabled}
                    ariaLabel={`Toggle Modern Learn for ${st.name}`}
                    onChange={(checked) => handleToggleStudentAccess(st.id, checked)}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Multi-Source Ingestion Modal */}
      <Modal
        isOpen={ingestOpen}
        onClose={() => setIngestOpen(false)}
        title="Ingest Educational Reels"
        description="Discover ICSE videos with YouTube Data API, paste Instagram Reels, or upload teacher clips."
      >
        <form onSubmit={handleIngestSubmit} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: "discover_youtube", label: "Auto YouTube", icon: Search },
              { id: "youtube_url", label: "YouTube URL", icon: Video },
              { id: "instagram_url", label: "Instagram Reel", icon: Link2 },
              { id: "upload_video", label: "Upload MP4", icon: Upload },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setIngestMode(m.id as typeof ingestMode)}
                  className={`flex flex-col items-center gap-1 rounded-control border p-2.5 text-[11px] font-bold transition ${
                    ingestMode === m.id
                      ? "border-amber-500 bg-amber-500/10 text-amber-500"
                      : "border-ink-200 text-ink-500"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-600 mb-1">Class</label>
              <select
                value={classNumber}
                onChange={(e) => setClassNumber(Number(e.target.value))}
                className="w-full h-10 rounded-control border border-ink-200 px-3 text-xs"
              >
                {[6, 7, 8, 9, 10].map((c) => (
                  <option key={c} value={c}>
                    Class {c} (ICSE)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-600 mb-1">Subject</label>
              <select
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full h-10 rounded-control border border-ink-200 px-3 text-xs"
              >
                {ICSE_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-600 mb-1">
              Chapter / Topic {ingestMode === "discover_youtube" ? "(optional hint)" : "*"}
            </label>
            <input
              value={chapterName}
              onChange={(e) => setChapterName(e.target.value)}
              placeholder="e.g. Laws of Motion or Nested Loops"
              className="w-full h-10 rounded-control border border-ink-200 px-3 text-xs"
            />
          </div>

          {(ingestMode === "youtube_url" || ingestMode === "instagram_url") && (
            <div>
              <label className="block text-xs font-semibold text-ink-600 mb-1">
                {ingestMode === "youtube_url" ? "YouTube / Shorts URL *" : "Instagram Reel URL *"}
              </label>
              <input
                required
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={
                  ingestMode === "youtube_url"
                    ? "https://youtube.com/shorts/..."
                    : "https://www.instagram.com/reel/..."
                }
                className="w-full h-10 rounded-control border border-ink-200 px-3 text-xs"
              />
            </div>
          )}

          {ingestMode !== "discover_youtube" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-ink-600 mb-1">
                  Title {ingestMode === "instagram_url" ? "*" : "(optional override)"}
                </label>
                <input
                  required={ingestMode === "instagram_url"}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Newton's second law in 45 seconds"
                  className="w-full h-10 rounded-control border border-ink-200 px-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-600 mb-1">
                  Concept summary / caption (helps AI screening)
                </label>
                <textarea
                  value={captionInput}
                  onChange={(e) => setCaptionInput(e.target.value)}
                  rows={2}
                  className="w-full rounded-control border border-ink-200 p-2.5 text-xs"
                />
              </div>
            </>
          )}

          {ingestMode === "upload_video" && (
            <div>
              <label className="block text-xs font-semibold text-ink-600 mb-1">
                Vertical Video File (MP4, WebM, MOV · max 35 MB) *
              </label>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                className="block w-full text-xs"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIngestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              {submitting ? "Screening with AI..." : "Screen & Ingest"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
