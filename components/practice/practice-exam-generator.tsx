"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  CheckCircle2,
  FileImage,
  Play,
  BookOpen,
  Clock,
  Wand2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
}

export function PracticeExamGenerator({
  initialTopicParam,
  onGenerated,
  onStartPaper,
}: PracticeExamGeneratorProps) {
  const toast = useToast();
  const refFileInput = useRef<HTMLInputElement>(null);

  const [completedTopics, setCompletedTopics] = useState<CompletedTopicItem[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(true);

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
    <Card className="overflow-hidden border-brand-200/60">
      <CardContent className="p-4 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-pill border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-label font-bold text-brand-700">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ICSE Board Past-Paper &amp; Predicted Exam Studio</span>
            </div>
            <h2 className="mt-2 text-title-sm font-extrabold text-ink-900 sm:text-title">
              Generate Examination Practice Paper
            </h2>
            <p className="mt-0.5 text-body-sm text-ink-500">
              Chapters marked completed in your Syllabus appear automatically below with ICSE board past questions and high-yield exam topics.
            </p>
          </div>
          <Link
            href="/student/syllabus"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-control border border-ink-200 px-3 py-2 text-label font-bold text-ink-700 hover:bg-surface-sunken transition"
          >
            <BookOpen className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
            Manage Syllabus
          </Link>
        </div>

        {/* Auto-synced Completed Syllabus Topics */}
        <div className="space-y-2">
          <p className="text-label font-bold uppercase tracking-wider text-ink-500">
            Completed in Your Syllabus
          </p>
          {loadingTopics ? (
            <p className="text-body-sm text-ink-500">Checking your completed syllabus chapters…</p>
          ) : completedTopics.length === 0 ? (
            <div className="ml-glass-card-flat rounded-control border border-ink-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-body-sm text-ink-500">
                No syllabus topics marked completed yet. Mark any chapter completed in{" "}
                <Link href="/student/syllabus" className="font-bold text-brand-600 hover:underline">
                  Syllabus Tracker
                </Link>{" "}
                or type a chapter name below to generate right now.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {completedTopics.map((t) => {
                const selected = selectedTopicId === t.id || chapterTitle.toLowerCase() === t.title.toLowerCase();
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTopic(t)}
                    className={`ml-glass-card-flat ml-glass-card-interactive flex flex-col items-start gap-1.5 rounded-control border p-3 text-left transition ${
                      selected
                        ? "border-brand-500 ring-2 ring-brand-500/25"
                        : "border-ink-200"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <Badge
                        variant={
                          t.completionRecency === "COMPLETED_JUST_NOW" ? "success" : "info"
                        }
                        size="sm"
                      >
                        <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        {t.completedLabel}
                      </Badge>
                      <span className="truncate text-label font-semibold text-ink-500">
                        {t.subjectName}
                      </span>
                    </div>
                    <p className="text-body-sm font-bold text-ink-900 line-clamp-1">
                      {t.title}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Just-generated launch banner */}
        {justGenerated && (
          <div className="ml-ios-page-enter ml-glass-card-flat flex flex-col gap-3 rounded-panel border border-success-border bg-success-bg p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-body-sm font-extrabold text-success-fg">
                Examination Paper Ready: {justGenerated.title}
              </p>
              <p className="text-label font-semibold text-ink-700 mt-0.5 tabular-nums">
                {justGenerated.practiceCode} · {justGenerated.totalQuestions} questions ·{" "}
                {justGenerated.totalMarks} marks · Scheduled {justGenerated.durationMinutes} min
              </p>
            </div>
            <Button onClick={() => void onStartPaper(justGenerated.id)} className="shrink-0 gap-1.5">
              <Play className="h-4 w-4" aria-hidden="true" />
              Enter Examination Session
            </Button>
          </div>
        )}

        {/* Generator Form */}
        <form onSubmit={handleGenerate} className="space-y-4">
          {errorMsg && (
            <div className="rounded-control border border-danger-border bg-danger-bg p-3 text-body-sm font-semibold text-danger-fg">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="block text-label font-bold text-ink-700 mb-1">
                Chapter / Topic (e.g. Atomic Structure) *
              </label>
              <input
                type="text"
                placeholder="e.g. Atomic Structure, Refraction of Light..."
                value={chapterTitle}
                onChange={(e) => {
                  setChapterTitle(e.target.value);
                  setSelectedTopicId("");
                }}
                className="h-11 w-full rounded-control border px-3 text-body-sm font-semibold"
                required
              />
            </div>

            <div>
              <label className="block text-label font-bold text-ink-700 mb-1">
                Subject
              </label>
              <input
                type="text"
                placeholder="e.g. Chemistry, Physics"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="h-11 w-full rounded-control border px-3 text-body-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-label font-bold text-ink-700 mb-1">
                  Questions
                </label>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="h-11 w-full rounded-control border px-2.5 text-body-sm font-semibold"
                >
                  <option value={5}>5 Qs</option>
                  <option value={8}>8 Qs</option>
                  <option value={10}>10 Qs</option>
                  <option value={12}>12 Qs</option>
                  <option value={15}>15 Qs</option>
                </select>
              </div>
              <div>
                <label className="block text-label font-bold text-ink-700 mb-1">
                  Timer
                </label>
                <select
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="h-11 w-full rounded-control border px-2.5 text-body-sm font-semibold"
                >
                  <option value={15}>15 min</option>
                  <option value={25}>25 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                </select>
              </div>
            </div>
          </div>

          {/* Example Prompt Box + Reference Previous Paper Optional Attachment */}
          <div className="ml-glass-card-flat rounded-panel border border-ink-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-label font-bold uppercase tracking-wider text-brand-600">
                AI Prompt &amp; Optional Previous Question Paper Reference
              </p>
              <button
                type="button"
                onClick={() => setStudentPrompt(examplePromptText)}
                className="inline-btn text-label font-bold text-brand-600 hover:underline"
              >
                Use ICSE Example Prompt
              </button>
            </div>

            <p className="text-label text-ink-500">
              <strong>Example Prompt:</strong>{" "}
              <span className="italic">{examplePromptText}</span>
            </p>

            <textarea
              rows={2}
              placeholder="Customize prompt or keep blank to auto-target ICSE board past & important questions. For better clarity, attach a previous question paper below if available..."
              value={studentPrompt}
              onChange={(e) => setStudentPrompt(e.target.value)}
              className="w-full rounded-control border px-3 py-2 text-body-sm"
            />

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={refFileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.txt,.html"
                  onChange={(e) => setReferenceFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => refFileInput.current?.click()}
                >
                  <FileImage className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Attach Previous Question Paper (Optional)
                </Button>
                {referenceFile && (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-brand-200 bg-brand-50 px-2.5 py-1 text-label font-semibold text-brand-700">
                    {referenceFile.name}
                    <button
                      type="button"
                      onClick={() => {
                        setReferenceFile(null);
                        if (refFileInput.current) refFileInput.current.value = "";
                      }}
                      className="inline-btn ml-1"
                      aria-label="Remove attached reference file"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-label font-semibold text-ink-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareWithClass}
                  onChange={(e) => setShareWithClass(e.target.checked)}
                  className="rounded border-ink-300"
                />
                Share generated paper with classmates
              </label>
            </div>

            {!referenceFile && (
              <details className="text-label text-ink-500">
                <summary className="cursor-pointer font-semibold hover:text-ink-900">
                  Or paste sample text from a previous question paper (optional)
                </summary>
                <textarea
                  rows={2}
                  placeholder="Paste text/questions from a previous paper for pattern matching..."
                  value={referenceText}
                  onChange={(e) => setReferenceText(e.target.value)}
                  className="mt-2 w-full rounded-control border px-3 py-2 text-body-sm"
                />
              </details>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-1.5 text-label text-ink-500">
              <Clock className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
              Once you enter Start Answering Mode on a generated paper, strict Exam Lock keeps you focused until submission.
            </p>
            <Button
              type="submit"
              isLoading={generating}
              disabled={generating || !chapterTitle.trim()}
              className="gap-2"
            >
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              {generating ? "Generating ICSE Paper…" : "Generate Examination Paper"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
