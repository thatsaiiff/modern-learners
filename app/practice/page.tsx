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
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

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
  className: string | null;
  subjectName: string | null;
  attemptsCount: number;
  resultsCount: number;
  lastAttemptStatus: string | null;
  lastResultId: string | null;
}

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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  // B6.3.1: the per-question exclusion report. Rendered explicitly so a skipped
  // question is never a silent loss.
  const [excluded, setExcluded] = useState<ExcludedQuestion[]>([]);

  const [startingPaperId, setStartingPaperId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);

      const [papersRes, historyRes] = await Promise.all([
        fetch("/api/practice/papers"),
        fetch("/api/practice/attempts"),
      ]);

      const papersBody = await papersRes.json();
      const historyBody = await historyRes.json();

      if (!papersRes.ok || !papersBody.success) {
        throw new Error(papersBody.error || "Could not load practice papers.");
      }
      if (!historyRes.ok || !historyBody.success) {
        throw new Error(historyBody.error || "Could not load practice history.");
      }

      setPapers(papersBody.papers ?? []);
      setHistory(historyBody.history ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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

      try {
        setImporting(true);
        const res = await fetch("/api/practice/papers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ htmlContent }),
        });
        const body = await res.json();

        if (!res.ok || !body.success) {
          setImportError(body.error || "Import failed.");
          return;
        }

        setImportMessage(body.message);
        setExcluded(Array.isArray(body.excluded) ? body.excluded : []);
        setFileName(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        await load();
      } catch {
        setImportError("Network error during import.");
      } finally {
        setImporting(false);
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

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">My Practice</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Upload a practice paper, attempt it at your own pace, and see your scores.
          Practice never affects your official results or rankings.
        </p>
      </header>

      {/* Upload */}
      <Card>
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center gap-2">
          <Upload className="h-4 w-4 text-indigo-600 shrink-0" />
          <CardTitle className="text-sm font-bold text-slate-800">Upload Practice Paper</CardTitle>
        </CardHeader>
        <CardContent className="p-4 space-y-3">
          <p className="text-xs text-slate-500">
            Upload an HTML practice paper file. It stays private to you.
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
              isLoading={importing}
              disabled={importing}
            >
              <FileCode className="h-4 w-4 mr-2" />
              Choose HTML file
            </Button>
            {fileName && !importing && (
              <span className="text-xs text-slate-600 truncate max-w-[200px]">{fileName}</span>
            )}
          </div>

          {importing && (
            <p className="flex items-center gap-2 text-xs text-indigo-600 font-semibold">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Validating and importing...
            </p>
          )}
          {importError && (
            <p className="flex items-start gap-2 text-xs text-rose-700 font-semibold">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              {importError}
            </p>
          )}
          {importMessage && (
            <p className="flex items-start gap-2 text-xs text-emerald-700 font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              {importMessage}
            </p>
          )}
          {excluded.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
              <p className="flex items-start gap-2 text-[11px] font-bold text-amber-800">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                {excluded.length} question{excluded.length === 1 ? "" : "s"} skipped — Practice can only
                grade multiple choice, true/false and numerical questions.
              </p>
              <ul className="mt-1.5 space-y-1 pl-5">
                {excluded.map((e) => (
                  <li key={`${e.questionNumber}-${e.customId}`} className="text-[11px] text-amber-900">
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

      {/* Papers */}
      <Card>
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-indigo-600" />
            <CardTitle className="text-sm font-bold text-slate-800">My Papers</CardTitle>
          </div>
          <Badge variant="info">{papers.length}</Badge>
        </CardHeader>
        <CardContent className="p-4">
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500 py-4 justify-center">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading papers...
            </p>
          ) : loadError ? (
            <div className="space-y-3 py-2">
              <p className="text-xs text-rose-700 font-semibold">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            </div>
          ) : papers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No practice papers yet. Upload an HTML file to get started.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {papers.map((paper) => {
                const inProgress = paper.lastAttemptStatus === "IN_PROGRESS";
                return (
                  <li
                    key={paper.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {paper.title}
                        </h3>
                        <Badge variant="outline">{paper.practiceCode}</Badge>
                        {paper.status !== "ACTIVE" && (
                          <Badge variant="warning">{paper.status}</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-500 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <ListChecks className="h-3 w-3" />
                          {paper.totalQuestions} question{paper.totalQuestions === 1 ? "" : "s"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Trophy className="h-3 w-3" />
                          {paper.totalMarks} marks
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {paper.durationMinutes} min
                        </span>
                        {paper.subjectName && <span>{paper.subjectName}</span>}
                        {paper.className && <span>{paper.className}</span>}
                      </div>

                      {paper.lastResultId && (
                        <Link
                          href={`/practice/result/${paper.lastResultId}`}
                          className="inline-flex items-center gap-1 mt-2 text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          <History className="h-3 w-3" />
                          View last result
                        </Link>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {paper.status === "ACTIVE" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => router.push(`/practice/paper/${paper.id}`)}
                        >
                          <Pencil className="h-3.5 w-3.5 mr-1.5" />
                          Edit
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => void startAttempt(paper.id)}
                        isLoading={startingPaperId === paper.id}
                        disabled={startingPaperId === paper.id || paper.status !== "ACTIVE"}
                      >
                        <Play className="h-3.5 w-3.5 mr-1.5" />
                        {inProgress ? "Resume" : "Start"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* History */}
      <Card>
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-600" />
            <CardTitle className="text-sm font-bold text-slate-800">Attempt History</CardTitle>
          </div>
          <Badge variant="info">{history.length}</Badge>
        </CardHeader>
        <CardContent className="p-4">
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500 py-4 justify-center">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading history...
            </p>
          ) : history.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No completed attempts yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {history.map((row) => (
                <li key={row.resultId}>
                  <Link
                    href={`/practice/result/${row.resultId}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 hover:border-indigo-300 hover:bg-indigo-50/40 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {row.paperTitle}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Attempt {row.attemptNumber} • {row.correctCount} correct,{" "}
                        {row.wrongCount} wrong, {row.unansweredCount} skipped
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold text-slate-900 tabular-nums">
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
