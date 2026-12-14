"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Upload,
  FileText,
  Download,
  Code2,
  CheckCircle2,
  AlertCircle,
  Plus,
  Eye,
  Loader2,
  BookOpen,
} from "lucide-react";
import { AdminPageHeader, AdminStatusPill } from "@/components/admin/v3-ui";
import type { ImportPreviewResult } from "@/lib/services/exam-importer.service";

const SUBJECT_OPTIONS = [
  "Physics",
  "Mathematics",
  "Chemistry",
  "Biology",
  "Computer Applications",
  "History & Civics",
  "Geography",
  "English Literature",
];

type DifficultyOption = "mixed" | "easy" | "medium" | "hard";
type GenerationMode = "topics_and_notes" | "convert_source_text";

interface CountConfig {
  mcq: number;
  true_false: number;
  fill_in_blank: number;
  numerical: number;
  short_answer: number;
  long_answer: number;
  multiple_correct: number;
}

const PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  counts: CountConfig;
  duration: number;
}> = [
  {
    id: "icse-balanced",
    label: "Balanced (14 Qs)",
    desc: "8 MCQ · 4 Short · 2 Long",
    counts: { mcq: 8, true_false: 0, fill_in_blank: 0, numerical: 0, short_answer: 4, long_answer: 2, multiple_correct: 0 },
    duration: 45,
  },
  {
    id: "icse-40m",
    label: "ICSE 40-Mark (19 Qs)",
    desc: "10 MCQ · 2 Num · 5 Short · 2 Long",
    counts: { mcq: 10, true_false: 0, fill_in_blank: 0, numerical: 2, short_answer: 5, long_answer: 2, multiple_correct: 0 },
    duration: 60,
  },
  {
    id: "objective-drill",
    label: "Objective Drill (20 Qs)",
    desc: "15 MCQ · 3 T/F · 2 Fill",
    counts: { mcq: 15, true_false: 3, fill_in_blank: 2, numerical: 0, short_answer: 0, long_answer: 0, multiple_correct: 0 },
    duration: 30,
  },
  {
    id: "subjective-focus",
    label: "Subjective (9 Qs)",
    desc: "6 Short · 3 Long",
    counts: { mcq: 0, true_false: 0, fill_in_blank: 0, numerical: 0, short_answer: 6, long_answer: 3, multiple_correct: 0 },
    duration: 60,
  },
];

export default function GenerateExamPaperPage() {
  const router = useRouter();

  const [classNumber, setClassNumber] = useState(8);
  const [subject, setSubject] = useState("Physics");
  const [customSubject, setCustomSubject] = useState("");
  const [title, setTitle] = useState("");
  const [chapter, setChapter] = useState("");
  const [topicsText, setTopicsText] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [instructions, setInstructions] = useState(
    "Attempt all questions. Show complete formula steps for numericals and structured answers."
  );
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [passingPercentage, setPassingPercentage] = useState(80);
  const [difficulty, setDifficulty] = useState<DifficultyOption>("mixed");
  const [generationMode, setGenerationMode] = useState<GenerationMode>("topics_and_notes");
  const [counts, setCounts] = useState<CountConfig>(PRESETS[0].counts);

  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [generatedHtml, setGeneratedHtml] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [modelMeta, setModelMeta] = useState<{ model: string; provider: string } | null>(null);

  const [addToQuestionBank, setAddToQuestionBank] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedPaper, setSavedPaper] = useState<{
    paperId: string;
    paperCode: string;
    message: string;
  } | null>(null);

  const parsedTopics = useMemo(
    () =>
      topicsText
        .split(/[\n,;]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    [topicsText]
  );

  const totalRequestedQuestions = useMemo(
    () =>
      counts.mcq +
      counts.true_false +
      counts.fill_in_blank +
      counts.numerical +
      counts.short_answer +
      counts.long_answer +
      counts.multiple_correct,
    [counts]
  );

  const estimatedTotalMarks = useMemo(
    () =>
      counts.mcq +
      counts.true_false +
      counts.fill_in_blank +
      counts.multiple_correct +
      counts.numerical * 2 +
      counts.short_answer * 3 +
      counts.long_answer * 5,
    [counts]
  );

  const effectiveSubject = subject === "__custom__" ? customSubject.trim() || "General" : subject;

  const handleLoadTextFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || "");
      setSourceText((prev) => (prev.trim() ? `${prev.trim()}\n\n${text}` : text));
    };
    reader.readAsText(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenError(null);
    setSaveError(null);
    setSavedPaper(null);

    if (!topicsText.trim() && !sourceText.trim()) {
      setGenError("Enter at least one topic or paste source notes / draft questions.");
      return;
    }

    if (totalRequestedQuestions < 1 || totalRequestedQuestions > 45) {
      setGenError("Total question count must be between 1 and 45.");
      return;
    }

    try {
      setIsGenerating(true);
      const res = await fetch("/api/exams/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || undefined,
          classNumber,
          subject: effectiveSubject,
          chapter: chapter.trim() || undefined,
          topicsText: topicsText.trim(),
          sourceText: sourceText.trim(),
          instructions: instructions.trim() || undefined,
          durationMinutes,
          passingPercentage,
          difficulty,
          generationMode,
          counts,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setGenError(data.error || "Could not generate examination paper.");
        return;
      }

      setGeneratedHtml(data.htmlContent);
      setPreview(data.preview);
      setModelMeta({
        model: data.generatedByModel || "auto",
        provider: data.provider || "omniroute",
      });
    } catch {
      setGenError("Network error while generating paper. Please retry.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSavePaper = async () => {
    if (!generatedHtml) return;
    setSaveError(null);

    try {
      setIsSaving(true);
      const res = await fetch("/api/exams/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          htmlContent: generatedHtml,
          addToQuestionBank,
          sourceTypeOverride: "AI_GENERATED",
          sourceMetaExtra: {
            generatedFrom: generationMode,
            topics: parsedTopics,
            hasSourceText: Boolean(sourceText.trim()),
            generatedByModel: modelMeta?.model ?? null,
            provider: modelMeta?.provider ?? null,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setSaveError(data.error || "Could not save generated paper.");
        return;
      }

      setSavedPaper({
        paperId: data.paperId || data.examId,
        paperCode: data.paperCode || "QP-000001",
        message: data.message,
      });
    } catch {
      setSaveError("Network error while saving question paper.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenInHtmlImporter = () => {
    if (!generatedHtml) return;
    try {
      window.sessionStorage.setItem("mindora_pending_exam_html", generatedHtml);
    } catch {
      // Ignore storage errors
    }
    router.push("/admin/exams/import");
  };

  const handleDownloadHtml = () => {
    if (!generatedHtml) return;
    const slug = (preview?.examSummary?.title || `${effectiveSubject}-class-${classNumber}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const blob = new Blob([generatedHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "mindora-exam-paper"}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateCount = (key: keyof CountConfig, val: string) => {
    const num = Number.parseInt(val || "0", 10);
    setCounts((prev) => ({
      ...prev,
      [key]: Number.isNaN(num) ? 0 : Math.max(0, Math.min(35, num)),
    }));
  };

  const INPUT_CLS =
    "w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] text-[var(--adm-ink)] placeholder:text-[var(--adm-muted)] focus:border-[var(--adm-gold)] focus:outline-none";

  return (
    <div className="space-y-5">
      <AdminPageHeader
        backHref="/admin/exams"
        backLabel="Back to Exams"
        title="Generate exam paper"
        subtitle="Create a structured ICSE-grade examination directly from syllabus topics and pasted notes, outlines, or draft text."
        secondaryAction={
          <Link
            href="/admin/exams/import"
            className="ml-adm-btn-secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 text-[13px]"
          >
            <Upload className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <span>Import HTML exam instead</span>
          </Link>
        }
      />

      {savedPaper && (
        <div className="ml-adm-card p-5 border border-[var(--adm-gold-border)] bg-[var(--adm-success-bg)] space-y-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-[var(--adm-success-fg)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-bold px-2 py-0.5 rounded bg-black/15 text-[var(--adm-success-fg)]">
                  {savedPaper.paperCode}
                </span>
                <h2 className="text-[15px] font-bold text-[var(--adm-success-fg)]">
                  Question Paper Saved Successfully
                </h2>
              </div>
              <p className="text-[13px] text-[var(--adm-success-fg)]">{savedPaper.message}</p>
              <div className="pt-2 flex flex-wrap gap-2">
                <Link
                  href={`/admin/papers/${savedPaper.paperId}/create-exam`}
                  className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Create &amp; Assign Exam</span>
                </Link>
                <Link
                  href={`/admin/papers/${savedPaper.paperId}`}
                  className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  <span>Preview Paper</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSavedPaper(null);
                    setGeneratedHtml(null);
                    setPreview(null);
                  }}
                  className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px]"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Generate Another</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {!savedPaper && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Form: Topics, Text & Mix */}
          <form onSubmit={handleGenerate} className="lg:col-span-6 space-y-4">
            <div className="ml-adm-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--adm-divider)] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                  <h2 className="text-[14px] font-bold text-[var(--adm-ink)]">
                    Topics &amp; Source Text Configuration
                  </h2>
                </div>
                <AdminStatusPill tone="gold">ICSE V1.0 Output</AdminStatusPill>
              </div>

              {/* Generation Mode Switch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGenerationMode("topics_and_notes")}
                  className={`text-left p-3 rounded-[10px] border transition ${
                    generationMode === "topics_and_notes"
                      ? "border-[var(--adm-gold)] bg-[var(--adm-gold)]/10 text-[var(--adm-ink)]"
                      : "border-[var(--adm-divider)] text-[var(--adm-muted)] hover:border-[var(--adm-ink)]/30"
                  }`}
                >
                  <div className="text-[12px] font-bold">From Topics &amp; Notes</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Author board-level questions grounded in topics &amp; text
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationMode("convert_source_text")}
                  className={`text-left p-3 rounded-[10px] border transition ${
                    generationMode === "convert_source_text"
                      ? "border-[var(--adm-gold)] bg-[var(--adm-gold)]/10 text-[var(--adm-ink)]"
                      : "border-[var(--adm-divider)] text-[var(--adm-muted)] hover:border-[var(--adm-ink)]/30"
                  }`}
                >
                  <div className="text-[12px] font-bold">Convert Pasted Questions</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Structure raw copied text into typed MCQs, rubrics &amp; marks
                  </div>
                </button>
              </div>

              {/* Class, Subject, Difficulty, Duration */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Class
                  </label>
                  <select
                    value={classNumber}
                    onChange={(e) => setClassNumber(Number(e.target.value))}
                    className={`${INPUT_CLS} min-h-[44px] px-2.5 text-[13px]`}
                  >
                    {[6, 7, 8, 9, 10].map((c) => (
                      <option key={c} value={c}>
                        Class {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 col-span-1 sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Subject
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className={`${INPUT_CLS} min-h-[44px] px-2.5 text-[13px]`}
                  >
                    {SUBJECT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                    <option value="__custom__">Other (Custom)...</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Difficulty
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyOption)}
                    className={`${INPUT_CLS} min-h-[44px] px-2.5 text-[13px]`}
                  >
                    <option value="mixed">Mixed</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>

              {subject === "__custom__" && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Custom Subject Name
                  </label>
                  <input
                    type="text"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    placeholder="e.g., Commercial Applications"
                    className={`${INPUT_CLS} min-h-[44px] px-3 text-[13px]`}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Exam Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Auto-generated if left blank"
                    className={`${INPUT_CLS} min-h-[44px] px-3 text-[13px]`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Chapter / Unit (Optional)
                  </label>
                  <input
                    type="text"
                    value={chapter}
                    onChange={(e) => setChapter(e.target.value)}
                    placeholder="e.g., Heat & Thermal Expansion"
                    className={`${INPUT_CLS} min-h-[44px] px-3 text-[13px]`}
                  />
                </div>
              </div>

              {/* Topics Input */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                  Syllabus Topics (comma or line separated)
                </label>
                <textarea
                  rows={3}
                  value={topicsText}
                  onChange={(e) => setTopicsText(e.target.value)}
                  placeholder="e.g., Units of heat, Temperature scales & Kelvin conversions, Bimetallic strip applications, Convection currents, Thermos flask"
                  className={`${INPUT_CLS} p-3 text-[13px] leading-relaxed`}
                />
                {parsedTopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {parsedTopics.slice(0, 12).map((t, idx) => (
                      <span
                        key={`${t}-${idx}`}
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border border-[var(--adm-divider)] text-[var(--adm-ink)] bg-white/5"
                      >
                        {t}
                      </span>
                    ))}
                    {parsedTopics.length > 12 && (
                      <span className="text-[11px] text-[var(--adm-muted)] self-center">
                        +{parsedTopics.length - 12} more
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Source Text / Notes / Drafts */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Reference Text, Notes or Draft Questions
                  </label>
                  <label className="cursor-pointer text-[11px] font-semibold text-[var(--adm-gold)] hover:underline">
                    <span>Load .txt / .md file</span>
                    <input
                      type="file"
                      accept=".txt,.md,.csv,.html"
                      onChange={handleLoadTextFile}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows={6}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder="Paste chapter notes, key formulas, textbook paragraphs, or raw questions you want included or formatted into an examination paper..."
                  className={`${INPUT_CLS} p-3 text-[13px] leading-relaxed`}
                />
                <p className="text-[11px] text-[var(--adm-muted)]">
                  {sourceText.length.toLocaleString()} / 24,000 characters · Provide topics, pasted text, or both.
                </p>
              </div>

              {/* Quick Question Mix Presets */}
              <div className="space-y-2 border-t border-[var(--adm-divider)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Question Mix &amp; Timing
                  </span>
                  <span className="text-[12px] font-bold text-[var(--adm-gold)] tabular-nums">
                    {totalRequestedQuestions} Qs · ~{estimatedTotalMarks} marks
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCounts(preset.counts);
                        setDurationMinutes(preset.duration);
                      }}
                      className="px-2.5 py-1.5 rounded-[8px] border border-[var(--adm-divider)] text-[11px] font-medium text-[var(--adm-muted)] hover:text-[var(--adm-ink)] hover:border-[var(--adm-gold)] transition"
                      title={preset.desc}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                  {(
                    [
                      ["mcq", "MCQ (1m)"],
                      ["short_answer", "Short (3m)"],
                      ["long_answer", "Long (5m)"],
                      ["numerical", "Num (2m)"],
                      ["true_false", "T / F (1m)"],
                      ["fill_in_blank", "Fill (1m)"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-1">
                      <label className="block text-[10px] font-semibold text-[var(--adm-muted)] truncate">
                        {label}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={35}
                        value={counts[key]}
                        onChange={(e) => updateCount(key, e.target.value)}
                        className={`${INPUT_CLS} min-h-[44px] px-2 text-[13px] tabular-nums`}
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                      Duration (minutes)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={180}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Math.max(10, Math.min(180, Number(e.target.value) || 60)))}
                      className={`${INPUT_CLS} min-h-[44px] px-2.5 text-[13px] tabular-nums`}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                      Passing Threshold (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={passingPercentage}
                      onChange={(e) => setPassingPercentage(Math.max(0, Math.min(100, Number(e.target.value) || 80)))}
                      className={`${INPUT_CLS} min-h-[44px] px-2.5 text-[13px] tabular-nums`}
                    />
                  </div>
                </div>

                <div className="space-y-1 pt-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--adm-muted)]">
                    Student Exam Instructions
                  </label>
                  <input
                    type="text"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className={`${INPUT_CLS} min-h-[44px] px-2.5 text-[12px]`}
                  />
                </div>
              </div>

              {genError && (
                <div className="p-3 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-danger-bg)] text-[var(--adm-danger-fg)] text-[12px] flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{genError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isGenerating || (!topicsText.trim() && !sourceText.trim())}
                className="ml-adm-btn-primary w-full min-h-[46px] inline-flex items-center justify-center gap-2 text-[13px] disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Generating Validated Exam Paper...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Generate Exam Paper Preview</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Right Panel: Validated Preview & Actions */}
          <div className="lg:col-span-6 space-y-4">
            {!preview || !preview.examSummary || !preview.sanitizedPayload ? (
              <div className="ml-adm-card p-8 text-center space-y-3 border-dashed">
                <BookOpen className="h-8 w-8 mx-auto text-[var(--adm-gold)] opacity-80" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-[15px] font-bold text-[var(--adm-ink)]">
                    Generated Paper Preview
                  </h3>
                  <p className="text-[12px] text-[var(--adm-muted)] max-w-md mx-auto leading-relaxed">
                    Every paper generated from topics or text is compiled into the validated{" "}
                    <code className="font-mono text-[var(--adm-gold)]">modern-learners-exam</code>{" "}
                    schema with server-verified marks, MCQs, and AI grading rubrics for subjective answers.
                  </p>
                </div>
                <p className="text-[11px] text-[var(--adm-muted)] pt-1">
                  Prefer uploading an existing file?{" "}
                  <Link href="/admin/exams/import" className="text-[var(--adm-gold)] font-semibold hover:underline">
                    Open HTML Exam Importer
                  </Link>
                </p>
              </div>
            ) : (
              <div className="ml-adm-card overflow-hidden">
                <div className="p-4 border-b border-[var(--adm-divider)] flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <AdminStatusPill tone="success">Schema Validated</AdminStatusPill>
                      {modelMeta && (
                        <AdminStatusPill>{modelMeta.model}</AdminStatusPill>
                      )}
                    </div>
                    <h2 className="text-[16px] font-bold text-[var(--adm-ink)] mt-1.5">
                      {preview.examSummary.title}
                    </h2>
                    <p className="text-[12px] text-[var(--adm-muted)]">
                      Class {preview.examSummary.classNumber} · {preview.examSummary.subject} ·{" "}
                      {preview.examSummary.chapter || "General"}
                    </p>
                  </div>
                </div>

                {/* Metrics Row */}
                <div className="grid grid-cols-4 divide-x divide-[var(--adm-divider)] border-b border-[var(--adm-divider)] text-center py-3">
                  <div>
                    <div className="text-[11px] text-[var(--adm-muted)]">Questions</div>
                    <div className="text-[16px] font-bold text-[var(--adm-ink)] tabular-nums">
                      {preview.examSummary.totalQuestions}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--adm-muted)]">Total Marks</div>
                    <div className="text-[16px] font-bold text-[var(--adm-gold)] tabular-nums">
                      {preview.examSummary.calculatedMarks}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--adm-muted)]">Duration</div>
                    <div className="text-[16px] font-bold text-[var(--adm-ink)] tabular-nums">
                      {preview.examSummary.durationMinutes}m
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--adm-muted)]">Pass %</div>
                    <div className="text-[16px] font-bold text-[var(--adm-ink)] tabular-nums">
                      {preview.examSummary.passingPercentage}%
                    </div>
                  </div>
                </div>

                {/* Question List Preview */}
                <div className="max-h-[480px] overflow-y-auto divide-y divide-[var(--adm-divider)]">
                  {preview.sanitizedPayload.questions.map((q, idx) => (
                    <div key={q.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-[var(--adm-gold)]">
                            Q{idx + 1}
                          </span>
                          <AdminStatusPill>{q.type.replace(/_/g, " ")}</AdminStatusPill>
                          {q.topic && (
                            <span className="text-[11px] text-[var(--adm-muted)] truncate max-w-[180px]">
                              {q.topic}
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] font-bold text-[var(--adm-ink)] tabular-nums">
                          {q.marks}m
                        </span>
                      </div>

                      <div
                        className="text-[13px] text-[var(--adm-ink)] leading-relaxed prose prose-sm max-w-none dark:prose-invert"
                        dangerouslySetInnerHTML={{ __html: q.question.text }}
                      />

                      {q.options && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {q.options.map((opt) => (
                            <div
                              key={opt.id}
                              className={`px-2.5 py-1.5 rounded-[8px] text-[12px] border ${
                                opt.correct
                                  ? "border-[var(--adm-gold-border)] bg-[var(--adm-success-bg)] text-[var(--adm-success-fg)] font-semibold"
                                  : "border-[var(--adm-divider)] text-[var(--adm-muted)]"
                              }`}
                            >
                              <span className="font-mono font-bold mr-1.5">{opt.id}.</span>
                              {opt.text}
                            </div>
                          ))}
                        </div>
                      )}

                      {(!q.options || q.options.length === 0) && q.answer !== undefined && (
                        <div className="text-[12px] text-[var(--adm-muted)] bg-white/5 px-2.5 py-1.5 rounded-[8px] border border-[var(--adm-divider)]">
                          <span className="font-semibold text-[var(--adm-gold)] mr-1">Answer Key:</span>
                          {typeof q.answer === "object"
                            ? JSON.stringify(q.answer)
                            : String(q.answer)}
                        </div>
                      )}

                      {q.evaluation?.rubric?.criteria && q.evaluation.rubric.criteria.length > 0 && (
                        <div className="text-[12px] text-[var(--adm-muted)] bg-white/5 px-2.5 py-2 rounded-[8px] border border-[var(--adm-divider)] space-y-1">
                          <div className="font-semibold text-[var(--adm-gold)]">
                            AI Evaluation Rubric ({q.evaluation.rubric.criteria.length} criteria):
                          </div>
                          {q.evaluation.rubric.criteria.map((c, cIdx) => (
                            <div key={c.id || cIdx} className="flex items-start justify-between gap-2 text-[11px]">
                              <span>• {typeof c === "string" ? c : c.title}</span>
                              {typeof c !== "string" && (
                                <span className="font-mono font-semibold text-[var(--adm-ink)] shrink-0">
                                  {c.maxMarks}m
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Save & Export Footer */}
                <div className="p-4 border-t border-[var(--adm-divider)] space-y-3 bg-black/10">
                  <label className="flex items-center gap-2 text-[12px] text-[var(--adm-ink)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={addToQuestionBank}
                      onChange={(e) => setAddToQuestionBank(e.target.checked)}
                      className="rounded border-[var(--adm-divider)] accent-[var(--adm-gold)]"
                    />
                    <span>Also add all generated questions into the reusable Question Bank</span>
                  </label>

                  {saveError && (
                    <div className="p-2.5 rounded-[8px] border border-[var(--adm-border)] bg-[var(--adm-danger-bg)] text-[var(--adm-danger-fg)] text-[12px]">
                      {saveError}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleSavePaper}
                      disabled={isSaving}
                      className="ml-adm-btn-primary flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 text-[13px] disabled:opacity-50"
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Saving Paper...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>Confirm &amp; Save Question Paper</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenInHtmlImporter}
                      className="ml-adm-btn-secondary min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-[12px]"
                      title="Edit raw HTML or inspect JSON before saving"
                    >
                      <Code2 className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                      <span>Edit HTML</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadHtml}
                      className="ml-adm-btn-secondary min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-[12px]"
                      title="Download generated .html paper"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>.html</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
