"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileCode,
  Clock,
  ListChecks,
  Trophy,
  Play,
  Pencil,
  History,
  CheckCircle2,
  Lock,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { useToast } from "@/components/ui/toast";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PracticeExamGenerator } from "@/components/practice/practice-exam-generator";

/**
 * B6.3.1 — a question the Practice importer parsed but deliberately skipped.
 * Mirrors `ExcludedPracticeQuestion` in the service; declared locally because
 * this is a client component and the service is server-only.
 */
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
  /** B3 — PRIVATE (owner only) or SHARED_CLASS. Drives the visibility control. */
  visibility: string;
  className: string | null;
  subjectName: string | null;
  attemptsCount: number;
  resultsCount: number;
  lastAttemptStatus: string | null;
  lastResultId: string | null;
}

/**
 * A classmate's shared paper, as returned by /api/practice/papers/class-shared.
 * Deliberately carries no question text, snapshots, or answer keys — only types.
 */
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

  useEffect(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("topic");
      if (t) setInitialTopicParam(t);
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
  // B6.3.1: the per-question exclusion report. Rendered explicitly so a skipped
  // question is never a silent loss.
  const [excluded, setExcluded] = useState<ExcludedQuestion[]>([]);

  const [startingPaperId, setStartingPaperId] = useState<string | null>(null);
  const [changingVisibility, setChangingVisibility] = useState<string | null>(null);
  /** Inline failure for the visibility control, which a toast alone would hide. */
  const [changeVisibilityError, setChangeVisibilityError] = useState<string | null>(null);
  const [showLegacyImport, setShowLegacyImport] = useState(false);
  const [showPasteForm, setShowPasteForm] = useState(false);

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
      // Class-shared is an additional surface, not a load-bearing one: a failure
      // here must not blank out the student's own papers, which still work.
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
      setShowPasteForm(false);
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

  /**
   * B3 - PRIVATE <-> SHARED_CLASS, owner-only, enforced server-side.
   *
   * The change is applied optimistically so the control feels immediate, but the
   * update is ALWAYS re-derived from the server's own response and is ROLLED BACK
   * on failure. A failed share that left the card showing "Class" would be worse
   * than no optimistic update at all: the student would believe classmates can see
   * a paper they cannot. A failure restores the previous value exactly.
   */
  const changeVisibility = async (
    paperId: string,
    next: "PRIVATE" | "SHARED_CLASS"
  ) => {
    const previous = papers.find((p) => p.id === paperId);
    const previousVisibility = previous?.visibility;

    setChangeVisibilityError(null);

    // Optimistic, so the control responds immediately.
    setPapers((prev) => prev.map((p) => (p.id === paperId ? { ...p, visibility: next } : p)));
    if (next === "PRIVATE") {
      // Going private must remove it from the Class tab at once.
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

      // Re-derive from the server-confirmed value, never from what we asked for.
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
    <div className="space-y-5">
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-title-lg font-extrabold tracking-tight text-ink-900 sm:text-display">
            Practice
          </h1>
          <p className="mt-1 text-body-sm text-ink-500">
            Generate ICSE examination practice from completed syllabus chapters or build custom papers. Practice never affects official results, ranking or attendance.
          </p>
        </div>

        {/* Low-profile utility triggers for Import HTML & Paste HTML */}
        <div className="flex shrink-0 items-center gap-1.5 opacity-70 hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => {
              setShowLegacyImport((v) => !v);
              setShowPasteForm(false);
            }}
            className="inline-btn rounded-base border border-ink-200 px-2.5 py-1.5 text-label font-semibold text-ink-500 hover:text-ink-900 transition"
          >
            <Upload className="mr-1 inline h-3 w-3" aria-hidden="true" />
            Import
          </button>
          <button
            type="button"
            onClick={() => {
              setShowPasteForm((v) => !v);
              setShowLegacyImport(false);
            }}
            className="inline-btn rounded-base border border-ink-200 px-2.5 py-1.5 text-label font-semibold text-ink-500 hover:text-ink-900 transition"
          >
            <FileCode className="mr-1 inline h-3 w-3" aria-hidden="true" />
            Paste HTML
          </button>
        </div>
      </header>

      <PracticeExamGenerator
        initialTopicParam={initialTopicParam}
        onGenerated={load}
        onStartPaper={startAttempt}
      />

      {showPasteForm && (
        <Card>
          <CardHeader className="border-b border-ink-100 p-4">
            <CardTitle className="flex items-center justify-between text-body-sm font-bold text-ink-900">
              <span>Quick Paste HTML Paper</span>
              <Link href="/practice/import" className="text-label font-semibold text-brand-600 hover:underline">
                Open Full Detection Wizard
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-4">
            <textarea
              rows={4}
              placeholder="Paste HTML markup for your practice paper..."
              value={pasteHtml}
              onChange={(e) => setPasteHtml(e.target.value)}
              className="w-full rounded-control border p-2.5 font-mono text-label"
            />
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                isLoading={importing}
                disabled={importing || !pasteHtml.trim()}
                onClick={() => void submitRawHtml(pasteHtml)}
              >
                Import Pasted HTML
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowPasteForm(false)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {importError && (
        <ErrorState
          compact
          title="Import failed"
          description={importError}
        />
      )}

      {importMessage && (
        <div className="flex items-start gap-2 rounded-control border border-success-border bg-success-bg p-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-fg" aria-hidden="true" />
          <p className="text-body-sm font-semibold text-success-fg">{importMessage}</p>
        </div>
      )}

      {/*
        The pre-typed upload. Kept separate from the Import HTML wizard because it
        serves a genuinely different input: a file that already declares its
        question types, including the objective types the wizard does not detect.
        Collapsed by default so the primary path is not competing for attention.
      */}
      {showLegacyImport && (
        <Card>
          <CardHeader className="border-b border-ink-100 p-4">
            <CardTitle className="flex items-center gap-2 text-body-sm font-bold text-ink-900">
              <FileCode className="h-4 w-4 text-brand-600" aria-hidden="true" />
              Upload a paper that declares its own question types
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-4">
            <p className="text-body-sm text-ink-500">
              For papers with type markup already in the HTML. Without it, use{" "}
              <strong>Import HTML</strong> instead — that detects the type for you.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,text/html"
              onChange={handleFile}
              className="hidden"
              id="practice-file-input"
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                isLoading={importing}
              >
                Choose HTML file
              </Button>
              {fileName && !importing && (
                <span className="max-w-[220px] truncate text-body-sm text-ink-600">
                  {fileName}
                </span>
              )}
            </div>

            {importing && (
              <p className="text-body-sm font-semibold text-warning-fg">Validating and importing...</p>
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
          </CardContent>
        </Card>
      )}

      {/* ── Tabs ────────────────────────────────────────────────────────────── */}
      <div
        role="tablist"
        aria-label="Practice library"
        className="flex gap-1 rounded-panel bg-surface-sunken p-1"
      >
        {(
          [
            { key: "mine" as const, label: "My Practice", count: papers.length },
            { key: "class" as const, label: "Class Practice", count: classPapers.length },
          ]
        ).map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-control px-3 text-body-sm font-bold transition-colors duration-fast ease-base ${
              tab === t.key
                ? "ml-nav-active shadow-raised"
                : "ml-nav-link"
            }`}
          >
            {t.label}
            <span className="tabular-nums text-ink-400">{t.count}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading your practice papers..." />
      ) : loadError ? (
        <ErrorState
          title="Could not load your practice papers"
          description={loadError}
          onRetry={() => void load()}
          retryLabel="Retry"
        />
      ) : tab === "class" ? (
        <Card>
          <CardContent className="p-0">
            {classPapers.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6 text-ink-300" aria-hidden="true" />}
                title="No class practice papers are available yet"
                description="When someone in your class shares a paper with the class, it appears here. Papers shared with a different class, and private papers, never do."
                action={
                  <Button variant="outline" onClick={() => setTab("mine")}>
                    Go to My Practice
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-ink-100">
                {classPapers.map((paper) => (
                  <li key={paper.id} className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-body font-bold text-ink-900">
                            {paper.title}
                          </h3>
                          <Badge variant="info">
                            <Users className="mr-1 h-3 w-3" aria-hidden="true" />
                            Class
                          </Badge>
                        </div>

                        <p className="mt-1 text-body-sm text-ink-500">
                          {paper.ownerDisplayName
                            ? `Shared by ${paper.ownerDisplayName}`
                            : "Shared by a classmate"}
                          {paper.className ? ` · ${paper.className}` : ""}
                        </p>

                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-body-sm font-semibold tabular-nums text-ink-500">
                          <span className="inline-flex items-center gap-1">
                            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                            {paper.totalQuestions} question
                            {paper.totalQuestions === 1 ? "" : "s"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                            {paper.totalMarks} marks
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {paper.durationMinutes} min
                          </span>
                        </p>

                        {paper.questionTypes.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {paper.questionTypes.map((t) => (
                              <Badge key={t} variant="outline" size="sm">
                                {t.replace(/_/g, " ")}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>

                      <Button
                        className="shrink-0"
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
            )}
          </CardContent>
        </Card>
      ) : papers.length === 0 ? (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={<ListChecks className="h-6 w-6 text-ink-300" aria-hidden="true" />}
              title="Create your first practice paper"
              description="Import an HTML question paper and Modern Learners will detect the question types for you. You can then edit, share with your class, and attempt it at your own pace."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => router.push("/practice/import")}>Import HTML</Button>
                  <Button variant="outline" onClick={() => setShowLegacyImport(true)}>
                    Upload a file
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {papers.map((paper) => {
            const inProgress = paper.lastAttemptStatus === "IN_PROGRESS";
            const isShared = paper.visibility === "SHARED_CLASS";
            const archived = paper.status !== "ACTIVE";

            return (
              <li key={paper.id}>
                <Card>
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-body font-bold text-ink-900">
                            {paper.title}
                          </h3>
                          <Badge variant="outline">{paper.practiceCode}</Badge>
                          {archived && <Badge variant="warning">Archived</Badge>}
                        </div>

                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-body-sm font-semibold tabular-nums text-ink-500">
                          <span className="inline-flex items-center gap-1">
                            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                            {paper.totalQuestions} question
                            {paper.totalQuestions === 1 ? "" : "s"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                            {paper.totalMarks} marks
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {paper.durationMinutes} min
                          </span>
                          {paper.className && <span>{paper.className}</span>}
                          {paper.subjectName && <span>{paper.subjectName}</span>}
                        </p>

                        {/*
                          Visibility is stated with its CONSEQUENCE, not just its
                          name. "Private" on its own does not tell a student what
                          it means for them.
                        */}
                        <div className="mt-2 flex items-start gap-2">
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
                          <p className="text-body-sm text-ink-500">
                            {isShared
                              ? "Students in your current class can access this."
                              : "Only you can access this."}
                          </p>
                        </div>

                        {paper.lastResultId && (
                          <Link
                            href={`/practice/result/${paper.lastResultId}`}
                            className="mt-2 inline-flex min-h-9 items-center gap-1 text-body-sm font-bold text-brand-700 hover:underline"
                          >
                            <History className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                            View last result
                          </Link>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {!archived && (
                          <Button
                            variant="outline"
                            onClick={() => router.push(`/practice/paper/${paper.id}`)}
                          >
                            <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                        )}
                        <Button
                          onClick={() => void startAttempt(paper.id)}
                          isLoading={startingPaperId === paper.id}
                          disabled={startingPaperId === paper.id || archived}
                        >
                          <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          {inProgress ? "Resume" : "Start"}
                        </Button>
                      </div>
                    </div>

                    {/* ── Visibility control ──────────────────────────────────── */}
                    {!archived && (
                      <div className="mt-3 border-t border-ink-100 pt-3">
                        {changeVisibilityError && (
                          <p className="mb-2 text-body-sm font-semibold text-danger-fg" role="alert">
                            {changeVisibilityError}
                          </p>
                        )}
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-label font-bold uppercase tracking-wider text-ink-500">
                              Visibility
                            </p>
                            <p className="text-body-sm text-ink-500">
                              {isShared
                                ? "Your classmates can no longer find it if you switch back to Private. The paper itself is never deleted."
                                : "Students in your current class will be able to find and attempt this paper."}
                            </p>
                          </div>
                          <Button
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
                        {!paper.className && (
                          <p className="mt-1.5 text-body-sm text-warning-fg">
                            You need a class before you can share a paper.
                          </p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* ── Attempt history ─────────────────────────────────────────────────── */}
      {!loading && !loadError && history.length > 0 && (
        <section aria-labelledby="practice-history" className="space-y-3">
          <h2 id="practice-history" className="text-title-sm font-extrabold text-ink-900">
            Attempt History
            <span className="ml-2 text-body-sm font-semibold tabular-nums text-ink-500">
              {history.length}
            </span>
          </h2>

          <Card>
            <CardContent className="p-0">
              <ul className="divide-y divide-ink-100">
                {history.map((row) => (
                  <li key={row.resultId}>
                    <Link
                      href={`/practice/result/${row.resultId}`}
                      className="flex items-center justify-between gap-3 p-4 transition-colors duration-fast ease-base hover:bg-surface-sunken"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-body-sm font-bold text-ink-900">
                          {row.paperTitle}
                        </p>
                        <p className="mt-0.5 text-body-sm tabular-nums text-ink-500">
                          Attempt {row.attemptNumber} · {row.correctCount} correct,{" "}
                          {row.wrongCount} wrong, {row.unansweredCount} skipped
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-body font-extrabold tabular-nums text-ink-900">
                          {row.percentage.toFixed(1)}%
                        </p>
                        <Badge variant={row.passed ? "success" : "danger"} className="mt-0.5">
                          {row.grade}
                        </Badge>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
