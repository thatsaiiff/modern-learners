"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCode,
  History,
  ListChecks,
  Lock,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { PracticeExamGenerator } from "@/components/practice/practice-exam-generator";

interface ExcludedQuestion {
  questionNumber: number;
  customId: string;
  type: string;
  reason: string;
}

interface PaperSummary {
  id: string;
  practiceCode: string;
  title: string;
  description: string | null;
  chapter: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  status: string;
  visibility: string;
  className: string | null;
  subjectName: string | null;
  attemptsCount: number;
  resultsCount: number;
  lastAttemptStatus: string | null;
  lastResultId: string | null;
}

interface ClassPaperSummary {
  id: string;
  practiceCode: string;
  title: string;
  description: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  className: string | null;
  ownerDisplayName: string | null;
  createdAt: string;
  questionTypes: string[];
}

type LibraryTab = "mine" | "class";

interface HistoryRow {
  resultId: string;
  paperId: string;
  paperTitle: string;
  practiceCode: string;
  attemptNumber: number;
  percentage: number;
  grade: string;
  performanceLabel: string;
  passed: boolean;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  createdAt: string;
}

export default function MyPracticePage() {
  const router = useRouter();
  const [initialTopicParam, setInitialTopicParam] = useState<string | null>(null);
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<"file" | "paste">("file");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("topic");
      if (t) {
        setInitialTopicParam(t);
        setIsCreateOpen(true);
      }
    }
  }, []);

  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [classPapers, setClassPapers] = useState<ClassPaperSummary[]>([]);
  const [tab, setTab] = useState<LibraryTab>("mine");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [pasteHtml, setPasteHtml] = useState("");
  const [excluded, setExcluded] = useState<ExcludedQuestion[]>([]);

  const [startingPaperId, setStartingPaperId] = useState<string | null>(null);
  const [changingVisibility, setChangingVisibility] = useState<string | null>(null);
  const [changeVisibilityError, setChangeVisibilityError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);

      const [papersRes, historyRes, classRes] = await Promise.all([
        fetch("/api/practice/papers"),
        fetch("/api/practice/attempts"),
        fetch("/api/practice/papers/class-shared"),
      ]);

      const papersBody = await papersRes.json();
      const historyBody = await historyRes.json();
      let classBody: { success?: boolean; papers?: ClassPaperSummary[] } = {};
      try {
        classBody = await classRes.json();
      } catch {
        classBody = {};
      }

      if (!papersRes.ok || !papersBody.success) {
        throw new Error(papersBody.error || "Could not load practice papers.");
      }
      if (!historyRes.ok || !historyBody.success) {
        throw new Error(historyBody.error || "Could not load practice history.");
      }

      setPapers(papersBody.papers ?? []);
      setHistory(historyBody.history ?? []);
      setClassPapers(classBody.success ? (classBody.papers ?? []) : []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitRawHtml = async (htmlContent: string) => {
    try {
      setImporting(true);
      setImportError(null);
      setImportMessage(null);
      const res = await fetch("/api/practice/papers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ htmlContent }),
      });
      const body = await res.json();

      if (!res.ok || !body.success) {
        setImportError(body.error || "Import failed.");
        return false;
      }

      setImportMessage(body.message);
      setExcluded(Array.isArray(body.excluded) ? body.excluded : []);
      setPasteHtml("");
      setIsImportOpen(false);
      await load();
      return true;
    } catch {
      setImportError("Network error during import.");
      return false;
    } finally {
      setImporting(false);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setImportError(null);
    setImportMessage(null);
    setExcluded([]);

    const reader = new FileReader();
    reader.onerror = () => setImportError("Could not read that file.");
    reader.onload = async () => {
      const htmlContent = String(reader.result ?? "");
      if (!htmlContent.trim()) {
        setImportError("That file appears to be empty.");
        return;
      }
      const ok = await submitRawHtml(htmlContent);
      if (ok) {
        setFileName(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.readAsText(file);
  };

  const startAttempt = async (paperId: string) => {
    try {
      setStartingPaperId(paperId);
      const res = await fetch("/api/practice/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paperId }),
      });
      const body = await res.json();

      if (!res.ok || !body.success) {
        throw new Error(body.error || "Could not start attempt.");
      }
      router.push(`/practice/${body.attempt.attempt.id}`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not start attempt.");
    } finally {
      setStartingPaperId(null);
    }
  };

  const changeVisibility = async (
    paperId: string,
    next: "PRIVATE" | "SHARED_CLASS"
  ) => {
    const previous = papers.find((p) => p.id === paperId);
    const previousVisibility = previous?.visibility;

    setChangeVisibilityError(null);

    setPapers((prev) => prev.map((p) => (p.id === paperId ? { ...p, visibility: next } : p)));
    if (next === "PRIVATE") {
      setClassPapers((prev) => prev.filter((c) => c.id !== paperId));
    }

    try {
      setChangingVisibility(paperId);
      const res = await fetch(`/api/practice/papers/${paperId}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: next }),
      });
      const body = await res.json();

      if (!res.ok || !body.success) {
        throw new Error(body.error || "Could not change visibility.");
      }

      setPapers((prev) =>
        prev.map((p) =>
          p.id === paperId
            ? { ...p, visibility: body.paper?.visibility ?? previousVisibility ?? p.visibility }
            : p
        )
      );

      toast.success(
        next === "SHARED_CLASS" ? "Shared with your class" : "Made private",
        previous?.title ?? "Your practice paper"
      );
    } catch (err) {
      if (previousVisibility) {
        setPapers((prev) =>
          prev.map((p) => (p.id === paperId ? { ...p, visibility: previousVisibility } : p))
        );
      }

      const message = err instanceof Error ? err.message : "Could not change visibility.";
      setChangeVisibilityError(message);
      toast.error("Could not change visibility", message);
    } finally {
      setChangingVisibility(null);
    }
  };

  return (
    <div className="ml-studio mx-auto max-w-[1160px] pb-16 space-y-7">
      {/* Studio Intro Header */}
      <header className="space-y-2">
        <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--st-gold)]">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          INDEPENDENT LEARNING
        </p>
        <h1 className="font-serif text-[36px] sm:text-[48px] font-normal leading-[1.07] tracking-[-0.03em] text-[var(--st-ink)]">
          Practice Studio
        </h1>
        <p className="text-[14px] sm:text-[15px] text-[var(--st-muted)] max-w-xl">
          Build confidence, one paper at a time. Practise any chapter at your own pace.
        </p>
      </header>

      {/* Primary Two Actions: Create a practice paper + Import a paper */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
        <div className="ml-studio-hero p-6 sm:p-7 flex flex-col items-start justify-between min-h-[210px]">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--st-gold)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI-ASSISTED PRACTICE
            </p>
            <h2 className="font-serif text-[25px] sm:text-[29px] font-normal leading-[1.15] mt-2.5 text-[var(--st-ink)]">
              Create a practice paper
            </h2>
            <p className="text-[13px] sm:text-[14px] text-[var(--st-muted)] max-w-sm mt-2">
              Choose a chapter and get an ICSE-style paper tailored to your learning.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="ml-studio-primary-btn mt-5 inline-flex items-center gap-2.5 rounded-[10px] px-4 py-2.5 min-h-[44px] text-[13px] font-bold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create paper</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="ml-studio-card p-6 flex flex-col items-start justify-between">
          <div>
            <div className="h-10 w-10 rounded-[11px] border border-[var(--st-line)] bg-[var(--st-soft)] text-[var(--st-gold)] inline-flex items-center justify-center">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-[18px] font-bold tracking-tight mt-3.5 text-[var(--st-ink)]">
              Import a paper
            </h3>
            <p className="text-[13px] text-[var(--st-muted)] mt-1">
              Upload a file or paste an existing HTML question paper.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--st-line)] bg-[var(--st-bg)] px-4 py-2.5 min-h-[44px] text-[13px] font-semibold text-[var(--st-ink)] hover:border-[var(--st-gold)] transition"
            >
              <Upload className="h-4 w-4 text-[var(--st-gold)]" aria-hidden="true" />
              <span>Import paper</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {importError && (
        <ErrorState compact title="Import failed" description={importError} />
      )}

      {importMessage && (
        <div className="flex items-start gap-2 rounded-control border border-success-border bg-success-bg p-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-fg" aria-hidden="true" />
          <p className="text-body-sm font-semibold text-success-fg">{importMessage}</p>
        </div>
      )}

      {excluded.length > 0 && (
        <div className="rounded-control border border-warning-border bg-warning-bg p-3">
          <p className="text-body-sm font-bold text-warning-fg">
            {excluded.length} question{excluded.length === 1 ? "" : "s"} skipped
          </p>
          <p className="mt-0.5 text-body-sm text-warning-fg">
            These could not be added. Import HTML can bring them in as typed questions.
          </p>
          <ul className="mt-2 space-y-1 pl-5">
            {excluded.map((e) => (
              <li key={`${e.questionNumber}-${e.customId}`} className="text-body-sm text-warning-fg">
                <span className="font-bold">
                  Q{e.questionNumber} ({e.customId})
                </span>{" "}
                — {e.type}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Practice Library Section */}
      <section aria-labelledby="libraryTitle" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="libraryTitle"
            className="font-serif text-[25px] sm:text-[27px] font-normal tracking-tight text-[var(--st-ink)]"
          >
            Practice library
          </h2>
          <Link
            href="/student/syllabus"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--st-gold)] hover:underline"
          >
            <span>View syllabus</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="ml-studio-card overflow-hidden">
          <div className="border-b border-[var(--st-line)] px-5">
            <div role="tablist" aria-label="Practice library" className="flex gap-6">
              {(
                [
                  { key: "mine" as const, label: "My practice", count: papers.length },
                  { key: "class" as const, label: "Class practice", count: classPapers.length },
                ]
              ).map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className="ml-studio-tab inline-flex items-center gap-2 py-3.5 text-[13px] font-semibold transition"
                >
                  <span>{t.label}</span>
                  <span className="rounded-[5px] bg-[var(--st-sub)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--st-muted)]">
                    {t.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-8">
              <LoadingState label="Loading your practice papers..." />
            </div>
          ) : loadError ? (
            <div className="p-6">
              <ErrorState
                title="Could not load your practice papers"
                description={loadError}
                onRetry={() => void load()}
                retryLabel="Retry"
              />
            </div>
          ) : tab === "class" ? (
            classPapers.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6 text-[var(--st-gold)]" aria-hidden="true" />}
                title="No class practice papers are available yet"
                description="When someone in your class shares a paper with the class, it appears here. Papers shared with a different class, and private papers, never do."
                action={
                  <Button variant="outline" onClick={() => setTab("mine")}>
                    Go to My practice
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-[var(--st-line)]">
                {classPapers.map((paper) => (
                  <li key={paper.id} className="p-4 sm:px-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-[14px] font-bold text-[var(--st-ink)]">
                            {paper.title}
                          </h3>
                          <Badge variant="info">
                            <Users className="mr-1 h-3 w-3" aria-hidden="true" />
                            Class
                          </Badge>
                        </div>
                        <p className="mt-1 text-[12px] text-[var(--st-muted)]">
                          {paper.ownerDisplayName
                            ? `Shared by ${paper.ownerDisplayName}`
                            : "Shared by a classmate"}
                          {paper.className ? ` · ${paper.className}` : ""} ·{" "}
                          {paper.totalQuestions} Qs · {paper.totalMarks} marks · {paper.durationMinutes} min
                        </p>
                      </div>

                      <Button
                        size="sm"
                        onClick={() => void startAttempt(paper.id)}
                        isLoading={startingPaperId === paper.id}
                        disabled={startingPaperId === paper.id}
                      >
                        <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Start Practice
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : papers.length === 0 ? (
            <EmptyState
              icon={<ListChecks className="h-6 w-6 text-[var(--st-gold)]" aria-hidden="true" />}
              title="Create your first practice paper"
              description="Generate a tailored paper from your chapter or import an HTML question paper to attempt at your own pace."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--st-gold)] hover:underline"
                  >
                    <span>Create your first paper</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--st-line)]">
              {papers.map((paper) => {
                const inProgress = paper.lastAttemptStatus === "IN_PROGRESS";
                const isShared = paper.visibility === "SHARED_CLASS";
                const archived = paper.status !== "ACTIVE";

                return (
                  <li key={paper.id} className="p-4 sm:px-5 space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-[14px] font-bold text-[var(--st-ink)]">
                            {paper.title}
                          </h3>
                          <Badge variant="outline">{paper.practiceCode}</Badge>
                          {archived && <Badge variant="warning">Archived</Badge>}
                        </div>

                        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[12px] text-[var(--st-muted)] tabular-nums">
                          <span>
                            {paper.totalQuestions} question{paper.totalQuestions === 1 ? "" : "s"}
                          </span>
                          <span>· {paper.totalMarks} marks</span>
                          <span>· {paper.durationMinutes} min</span>
                          {paper.subjectName && <span>· {paper.subjectName}</span>}
                        </p>

                        <div className="mt-2 flex items-center gap-2">
                          {isShared ? (
                            <Badge variant="info">
                              <Users className="mr-1 h-3 w-3" aria-hidden="true" />
                              Class
                            </Badge>
                          ) : (
                            <Badge variant="outline">
                              <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                              Private
                            </Badge>
                          )}
                          <span className="text-[12px] text-[var(--st-muted)]">
                            {isShared
                              ? "Students in your current class can access this."
                              : "Only you can access this."}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {paper.lastResultId && (
                          <Link
                            href={`/practice/result/${paper.lastResultId}`}
                            className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--st-line)] px-3 py-1.5 text-[12px] font-semibold text-[var(--st-gold)] hover:border-[var(--st-gold)]"
                          >
                            <History className="h-3.5 w-3.5" aria-hidden="true" />
                            Result
                          </Link>
                        )}
                        {!archived && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => router.push(`/practice/paper/${paper.id}`)}
                          >
                            <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        )}
                        <Button
                          size="sm"
                          onClick={() => void startAttempt(paper.id)}
                          isLoading={startingPaperId === paper.id}
                          disabled={startingPaperId === paper.id || archived}
                        >
                          <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          {inProgress ? "Resume" : "Start"}
                        </Button>
                      </div>
                    </div>

                    {!archived && (
                      <div className="border-t border-[var(--st-line)] pt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          {changeVisibilityError && (
                            <p className="mb-1 text-body-sm font-semibold text-danger-fg" role="alert">
                              {changeVisibilityError}
                            </p>
                          )}
                          <p className="text-[11px] text-[var(--st-muted)]">
                            {isShared
                              ? "Your classmates can no longer find it if you switch back to Private. The paper itself is never deleted."
                              : "Students in your current class will be able to find and attempt this paper."}
                          </p>
                          {!paper.className && (
                            <p className="mt-0.5 text-[11px] text-warning-fg">
                              You need a class before you can share a paper.
                            </p>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0"
                          disabled={
                            changingVisibility === paper.id ||
                            (!isShared && !paper.className)
                          }
                          isLoading={changingVisibility === paper.id}
                          onClick={() =>
                            void changeVisibility(
                              paper.id,
                              isShared ? "PRIVATE" : "SHARED_CLASS"
                            )
                          }
                        >
                          {isShared ? (
                            <>
                              <Lock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                              Make private
                            </>
                          ) : (
                            <>
                              <Users className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                              Share with class
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <p className="inline-flex items-center gap-2 text-[12px] text-[var(--st-muted)]">
          <ShieldCheck className="h-4 w-4 text-[var(--st-gold)] shrink-0" aria-hidden="true" />
          <span>Practice does not affect your grades, ranking or attendance.</span>
        </p>
      </section>

      {/* Attempt History (Compact Progressive Disclosure) */}
      {!loading && !loadError && history.length > 0 && (
        <details className="ml-studio-card overflow-hidden">
          <summary className="px-5 py-3.5 flex items-center justify-between cursor-pointer list-none font-bold text-[14px] text-[var(--st-ink)]">
            <span className="inline-flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[var(--st-gold)]" aria-hidden="true" />
              Recent Practice Attempts ({history.length})
            </span>
            <span className="text-[12px] font-semibold text-[var(--st-gold)]">View history</span>
          </summary>
          <ul className="divide-y divide-[var(--st-line)] border-t border-[var(--st-line)]">
            {history.map((row) => (
              <li key={row.resultId}>
                <Link
                  href={`/practice/result/${row.resultId}`}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--st-soft)] transition"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-[var(--st-ink)]">
                      {row.paperTitle}
                    </p>
                    <p className="text-[12px] tabular-nums text-[var(--st-muted)]">
                      Attempt {row.attemptNumber} · {row.correctCount} correct · {row.wrongCount} wrong ·{" "}
                      {row.unansweredCount} skipped
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[14px] font-bold tabular-nums text-[var(--st-gold)]">
                      {row.percentage.toFixed(1)}%
                    </p>
                    <Badge variant={row.passed ? "success" : "danger"}>{row.grade}</Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Modal 1: Paper Builder Side Sheet */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create practice paper"
        description="Set the essentials. We'll generate an ICSE-style practice paper tailored to your chapter."
      >
        <PracticeExamGenerator
          compactSheet
          initialTopicParam={initialTopicParam}
          onGenerated={async () => {
            await load();
          }}
          onStartPaper={startAttempt}
        />
      </Modal>

      {/* Modal 2: Paper Import Sheet */}
      <Modal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        title="Import a paper"
        description="Upload an HTML file, paste HTML markup, or launch the full detection wizard."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={importMode === "file"}
              onClick={() => setImportMode("file")}
              className={`min-h-[48px] rounded-[10px] border px-3 py-2 text-[13px] font-semibold flex items-center justify-center gap-2 transition ${
                importMode === "file"
                  ? "border-[var(--st-gold)] bg-[var(--st-soft)] text-[var(--st-gold)]"
                  : "border-[var(--st-line)] bg-[var(--st-bg)] text-[var(--st-muted)]"
              }`}
            >
              <Upload className="h-4 w-4" />
              <span>Upload file</span>
            </button>
            <button
              type="button"
              aria-pressed={importMode === "paste"}
              onClick={() => setImportMode("paste")}
              className={`min-h-[48px] rounded-[10px] border px-3 py-2 text-[13px] font-semibold flex items-center justify-center gap-2 transition ${
                importMode === "paste"
                  ? "border-[var(--st-gold)] bg-[var(--st-soft)] text-[var(--st-gold)]"
                  : "border-[var(--st-line)] bg-[var(--st-bg)] text-[var(--st-muted)]"
              }`}
            >
              <FileCode className="h-4 w-4" />
              <span>Paste HTML</span>
            </button>
          </div>

          {importMode === "file" ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,text/html"
                onChange={handleFile}
                className="hidden"
                id="practice-file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="w-full rounded-[12px] border border-dashed border-[var(--st-line)] p-6 text-center hover:border-[var(--st-gold)] transition"
              >
                <Upload className="h-6 w-6 mx-auto text-[var(--st-gold)] mb-2" />
                <p className="text-[14px] font-semibold">
                  {importing ? "Validating & importing…" : fileName || "Choose an HTML file"}
                </p>
                <p className="text-[12px] text-[var(--st-muted)] mt-0.5">
                  HTML question papers with declared types
                </p>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={6}
                placeholder="Paste HTML markup for your practice paper..."
                value={pasteHtml}
                onChange={(e) => setPasteHtml(e.target.value)}
                className="w-full rounded-[9px] border border-[var(--st-line)] bg-[var(--st-bg)] p-3 font-mono text-[12px]"
              />
              <Button
                className="w-full"
                isLoading={importing}
                disabled={importing || !pasteHtml.trim()}
                onClick={() => void submitRawHtml(pasteHtml)}
              >
                Import pasted HTML
              </Button>
            </div>
          )}

          <div className="pt-2 border-t border-[var(--st-line)] flex items-center justify-between text-[12px]">
            <span className="text-[var(--st-muted)]">Need automatic question-type detection?</span>
            <Link href="/practice/import" className="font-bold text-[var(--st-gold)] hover:underline">
              Open Detection Wizard →
            </Link>
          </div>
        </div>
      </Modal>
    </div>
  );
}
