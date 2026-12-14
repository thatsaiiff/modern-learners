"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileImage,
  FileText,
  ListChecks,
  Lock,
  Play,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";

interface CompletedTopicItem {
  id: string;
  planId: string;
  planTitle: string;
  subjectName: string;
  unitName: string | null;
  title: string;
  completedAt: string | null;
  completionRecency: "COMPLETED_JUST_NOW" | "MARKED_COMPLETED";
  completedLabel: "Completed just now" | "Marked completed";
  hasGeneratedPaper: boolean;
}

interface GeneratedPaperResult {
  id: string;
  practiceCode: string;
  title: string;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
}

interface PracticeExamGeneratorProps {
  initialTopicParam?: string | null;
  onGenerated: () => Promise<void>;
  onStartPaper: (paperId: string) => Promise<void>;
  compactSheet?: boolean;
}

export function PracticeExamGenerator({
  initialTopicParam,
  onGenerated,
  onStartPaper,
  compactSheet = false,
}: PracticeExamGeneratorProps) {
  const toast = useToast();
  const refFileInput = useRef<HTMLInputElement>(null);

  const [completedTopics, setCompletedTopics] = useState<CompletedTopicItem[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [sourceMode, setSourceMode] = useState<"custom" | "syllabus">("custom");

  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [chapterTitle, setChapterTitle] = useState<string>(initialTopicParam || "");
  const [subjectName, setSubjectName] = useState<string>("");
  const [questionCount, setQuestionCount] = useState<number>(8);
  const [durationMinutes, setDurationMinutes] = useState<number>(25);
  const [studentPrompt, setStudentPrompt] = useState<string>("");
  const [referenceText, setReferenceText] = useState<string>("");
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [shareWithClass, setShareWithClass] = useState<boolean>(false);

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [justGenerated, setJustGenerated] = useState<GeneratedPaperResult | null>(null);

  const examplePromptText = chapterTitle.trim()
    ? `Generate an ICSE board-pattern practice exam for "${chapterTitle.trim()}" focused on past-year ICSE board questions and the most important questions likely to come in the examination. (Tip: For better clarity, attach your previous school/board question paper below if available.)`
    : `Generate an ICSE board-pattern practice exam for my completed chapter focused on past-year ICSE board questions and high-probability examination questions. (For better clarity, attach a previous question paper if available.)`;

  useEffect(() => {
    let active = true;
    fetch("/api/practice/syllabus-topics")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.topics) return;
        const list = data.topics as CompletedTopicItem[];
        setCompletedTopics(list);

        if (initialTopicParam) {
          const matched = list.find(
            (t) => t.title.toLowerCase() === initialTopicParam.toLowerCase()
          );
          if (matched) {
            setSourceMode("syllabus");
            setSelectedTopicId(matched.id);
            setChapterTitle(matched.title);
            setSubjectName(matched.subjectName);
          }
        } else if (list.length > 0 && !chapterTitle) {
          setSelectedTopicId(list[0].id);
          setChapterTitle(list[0].title);
          setSubjectName(list[0].subjectName);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingTopics(false);
      });
    return () => {
      active = false;
    };
  }, [initialTopicParam]);

  const selectTopic = (t: CompletedTopicItem) => {
    setSelectedTopicId(t.id);
    setChapterTitle(t.title);
    setSubjectName(t.subjectName);
    setErrorMsg(null);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const chapter = chapterTitle.trim();
    if (!chapter) {
      setErrorMsg("Select a completed syllabus topic or enter a chapter name.");
      return;
    }

    try {
      setGenerating(true);
      const formData = new FormData();
      formData.append("chapterTitle", chapter);
      if (subjectName.trim()) formData.append("subjectName", subjectName.trim());
      if (selectedTopicId) formData.append("topicId", selectedTopicId);
      formData.append("questionCount", String(questionCount));
      formData.append("durationMinutes", String(durationMinutes));
      if (studentPrompt.trim()) formData.append("studentPrompt", studentPrompt.trim());
      if (referenceText.trim()) formData.append("referenceText", referenceText.trim());
      formData.append("shareWithClass", String(shareWithClass));
      if (referenceFile) formData.append("referenceFile", referenceFile);

      const res = await fetch("/api/practice/generate", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not generate examination paper.");
      }

      setJustGenerated(json.paper);
      toast.success(
        "ICSE Practice Paper Generated",
        `${json.paper.title} (${json.paper.totalQuestions} questions, ${json.paper.totalMarks} marks)`
      );
      await onGenerated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate paper.";
      setErrorMsg(msg);
      toast.error("Generation failed", msg);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className={compactSheet ? "space-y-4" : "ml-studio-card p-5 space-y-5"}>
      {/* Source Mode Selector: Custom Topic vs My Syllabus */}
      <div>
        <p className="text-[12px] font-bold mb-2">Choose a chapter source</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={sourceMode === "custom"}
            onClick={() => {
              setSourceMode("custom");
              setSelectedTopicId("");
            }}
            className={`min-h-[52px] rounded-[10px] border px-3 py-2 text-left text-[13px] font-semibold flex items-center gap-2 transition ${
              sourceMode === "custom"
                ? "border-[var(--st-gold)] bg-[var(--st-soft)] text-[var(--st-gold)]"
                : "border-[var(--st-line)] bg-[var(--st-bg)] text-[var(--st-muted)]"
            }`}
          >
            <FileText className="h-4 w-4 shrink-0" />
            <span>Custom topic</span>
          </button>

          <button
            type="button"
            aria-pressed={sourceMode === "syllabus"}
            onClick={() => setSourceMode("syllabus")}
            className={`min-h-[52px] rounded-[10px] border px-3 py-2 text-left text-[13px] font-semibold flex items-center gap-2 transition ${
              sourceMode === "syllabus"
                ? "border-[var(--st-gold)] bg-[var(--st-soft)] text-[var(--st-gold)]"
                : "border-[var(--st-line)] bg-[var(--st-bg)] text-[var(--st-muted)]"
            }`}
          >
            <ListChecks className="h-4 w-4 shrink-0" />
            <span>My syllabus ({completedTopics.length})</span>
          </button>
        </div>
      </div>

      {/* Synced Syllabus Picker (only when My Syllabus selected) */}
      {sourceMode === "syllabus" && (
        <div className="space-y-2">
          {loadingTopics ? (
            <p className="text-[12px] text-[var(--st-muted)]">Checking completed syllabus chapters…</p>
          ) : completedTopics.length === 0 ? (
            <div className="rounded-[10px] border border-[var(--st-line)] p-3 text-[12px] text-[var(--st-muted)]">
              No chapters marked complete yet.{" "}
              <Link href="/student/syllabus" className="font-bold text-[var(--st-gold)] underline">
                Open Study Planner
              </Link>{" "}
              or switch to Custom topic.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
              {completedTopics.map((t) => {
                const selected =
                  selectedTopicId === t.id || chapterTitle.toLowerCase() === t.title.toLowerCase();
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTopic(t)}
                    className={`rounded-[10px] border p-2.5 text-left transition ${
                      selected
                        ? "border-[var(--st-gold)] bg-[var(--st-soft)]"
                        : "border-[var(--st-line)] bg-[var(--st-bg)] hover:border-[var(--st-gold)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[var(--st-muted)]">
                      <span className="inline-flex items-center gap-1 text-[var(--st-gold)]">
                        <CheckCircle2 className="h-3 w-3" /> {t.completedLabel}
                      </span>
                      <span className="truncate">{t.subjectName}</span>
                    </div>
                    <p className="text-[13px] font-bold mt-1 truncate">{t.title}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Just-generated launch banner */}
      {justGenerated && (
        <div className="ml-ios-page-enter ml-glass-card-flat flex flex-col gap-3 rounded-panel border border-success-border bg-success-bg p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-body-sm font-extrabold text-success-fg">
              Paper Ready: {justGenerated.title}
            </p>
            <p className="text-label font-semibold text-ink-700 mt-0.5 tabular-nums">
              {justGenerated.practiceCode} · {justGenerated.totalQuestions} questions ·{" "}
              {justGenerated.totalMarks} marks · {justGenerated.durationMinutes} min
            </p>
          </div>
          <Button onClick={() => void onStartPaper(justGenerated.id)} className="shrink-0 gap-1.5">
            <Play className="h-4 w-4" aria-hidden="true" />
            Enter Session
          </Button>
        </div>
      )}

      <form onSubmit={handleGenerate} className="space-y-4">
        {errorMsg && (
          <div className="rounded-control border border-danger-border bg-danger-bg p-3 text-body-sm font-semibold text-danger-fg">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="block text-[12px] font-semibold mb-1.5">Subject</label>
          <input
            type="text"
            placeholder="e.g. Chemistry, Physics, Mathematics"
            value={subjectName}
            onChange={(e) => setSubjectName(e.target.value)}
            className="h-11 w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] px-3 text-[14px]"
          />
        </div>

        <div>
          <label className="block text-[12px] font-semibold mb-1.5">
            Chapter / topic <span className="text-[var(--st-gold)]">*</span>
          </label>
          <input
            type="text"
            placeholder="e.g. Atomic Structure, Heat, Mensuration"
            value={chapterTitle}
            onChange={(e) => {
              setChapterTitle(e.target.value);
              setSelectedTopicId("");
            }}
            className="h-11 w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] px-3 text-[14px]"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-semibold mb-1.5">Questions</label>
            <select
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="h-11 w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] px-3 text-[14px] font-semibold"
            >
              <option value={5}>5</option>
              <option value={8}>8</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={20}>20</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-semibold mb-1.5">Timer</label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="h-11 w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] px-3 text-[14px] font-semibold"
            >
              <option value={15}>15 min</option>
              <option value={25}>25 min</option>
              <option value={40}>40 min</option>
              <option value={60}>60 min</option>
            </select>
          </div>
        </div>

        {/* Collapsible Advanced Options (Collapsed by default!) */}
        <details className="rounded-[11px] border border-[var(--st-line)] overflow-hidden">
          <summary className="flex items-center justify-between px-3.5 py-3 text-[13px] font-semibold cursor-pointer list-none">
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[var(--st-muted)]" />
              Advanced options <span className="text-[var(--st-muted)] font-normal">(optional)</span>
            </span>
            <ChevronDown className="h-4 w-4 text-[var(--st-muted)]" />
          </summary>

          <div className="px-3.5 pb-4 pt-1 space-y-3 border-t border-[var(--st-line)]">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-[12px] font-semibold">Custom AI instructions</label>
                <button
                  type="button"
                  onClick={() => setStudentPrompt(examplePromptText)}
                  className="text-[11px] font-semibold text-[var(--st-gold)] hover:underline"
                >
                  Use ICSE example prompt
                </button>
              </div>
              <textarea
                rows={2}
                placeholder="Add focus areas or question types…"
                value={studentPrompt}
                onChange={(e) => setStudentPrompt(e.target.value)}
                className="w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] px-3 py-2 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Attach a previous paper</label>
              <input
                ref={refFileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,.txt,.html"
                onChange={(e) => setReferenceFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => refFileInput.current?.click()}
                >
                  <FileImage className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Attach file
                </Button>
                {referenceFile && (
                  <Badge variant="outline" className="gap-1">
                    {referenceFile.name}
                    <button
                      type="button"
                      onClick={() => {
                        setReferenceFile(null);
                        if (refFileInput.current) refFileInput.current.value = "";
                      }}
                      aria-label="Remove attached reference file"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
              </div>
            </div>

            {!referenceFile && (
              <div>
                <label className="block text-[12px] font-semibold mb-1">
                  Or paste sample questions
                </label>
                <textarea
                  rows={2}
                  placeholder="Paste reference questions here…"
                  value={referenceText}
                  onChange={(e) => setReferenceText(e.target.value)}
                  className="w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] px-3 py-2 text-[13px]"
                />
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-[12px] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={shareWithClass}
                onChange={(e) => setShareWithClass(e.target.checked)}
                className="rounded border-[var(--st-line)]"
              />
              Share generated paper with classmates
            </label>
          </div>
        </details>

        <p className="flex items-start gap-2 text-[12px] text-[var(--st-muted)]">
          <Lock className="h-4 w-4 text-[var(--st-gold)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Exam Lock applies after you choose Start answering, not while setting up a paper.
          </span>
        </p>

        <button
          type="submit"
          disabled={generating || !chapterTitle.trim()}
          className="ml-studio-primary-btn w-full min-h-[48px] rounded-[11px] font-bold text-[14px] inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{generating ? "Generating ICSE Paper…" : "Generate practice paper →"}</span>
        </button>
      </form>
    </div>
  );
}
