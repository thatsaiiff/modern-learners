"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileCode,
  ClipboardPaste,
  Upload,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  Plus,
  X,
  Play,
  Eye,
  Trophy,
  Lock,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { useToast } from "@/components/ui/toast";
import {
  TYPE_LABELS,
  seedDrafts,
  applyTypeChoice,
  collectIssues,
  canCreate,
  buildCreatePayload,
  candidatesFor,
  describeBlocker,
  deriveImportStep,
  isStepComplete,
  IMPORT_STEP_LABELS,
  type Drafts,
} from "@/lib/practice-import-ui";
import type {
  DetectablePracticeType,
  DetectedQuestion,
} from "@/lib/services/practice-import-detection.service";

/**
 * P2d — student HTML Practice import.
 *
 * Flow: paste/upload → preview → resolve → create.
 *
 * NOTHING here parses, classifies, or sanitises. The server does all of it and
 * this page renders its verdict. In particular:
 *
 *   - An ambiguous question is NEVER pre-selected. It renders as an explicit
 *     choice, because silently defaulting it is the exact failure this flow
 *     exists to prevent.
 *   - Marks are the server's value, shown as-is. When the author declared none,
 *     the student is told it was defaulted rather than being given an invented
 *     number.
 *   - The create button stays disabled until every question is genuinely ready,
 *     and the server re-validates all of it regardless.
 *
 * The student-facing success state deliberately contains NO answer key.
 */

type Step = "input" | "preview" | "created";

interface PreviewResponse {
  success: boolean;
  error?: string;
  title: string;
  questions: DetectedQuestion[];
  warnings: string[];
  ambiguousCount: number;
  ambiguous: Array<{ index: number; candidates: DetectablePracticeType[]; reason: string }>;
  canCreate: boolean;
  message: string;
}

interface CreatedPaper {
  id: string;
  practiceCode: string;
  title: string;
  totalQuestions: number;
  totalMarks: number;
}

const DEFAULT_DURATION = 60;

export default function PracticeImportPage() {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("input");
  const [html, setHtml] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState(DEFAULT_DURATION);

  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedPaper | null>(null);
  const [error, setError] = useState<{ title: string; description: string } | null>(null);

  const issues = useMemo(
    () => (preview ? collectIssues(preview.questions, drafts) : []),
    [preview, drafts]
  );
  const ready = preview ? canCreate(preview.questions, drafts) : false;

  /**
   * The five-step indicator is derived, not tracked. A separate `step` counter
   * could drift from what the screen actually shows; deriving it means the
   * indicator cannot claim the student is on "Review" while blockers remain.
   */
  const activeStep = deriveImportStep({
    step,
    questions: preview?.questions.length ?? 0,
    ready,
  });

  const reset = useCallback(() => {
    setStep("input");
    setPreview(null);
    setDrafts({});
    setCreated(null);
    setError(null);
  }, []);

  // ── file upload ───────────────────────────────────────────────────────────
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError(null);

    const reader = new FileReader();
    reader.onerror = () => setError({ title: "Could not read that file", description: file.name });
    reader.onload = () => {
      const content = String(reader.result ?? "");
      if (!content.trim()) {
        setError({ title: "That file is empty", description: `${file.name} contained no text.` });
        return;
      }
      setHtml(content);
      toast.success("File loaded", `${file.name} is ready to preview.`);
    };
    reader.readAsText(file);
  };

  // ── preview ───────────────────────────────────────────────────────────────
  const runPreview = async () => {
    if (!html.trim()) {
      setError({
        title: "Nothing to preview",
        description: "Paste your HTML or choose an HTML file first.",
      });
      return;
    }

    try {
      setPreviewing(true);
      setError(null);

      const res = await fetch("/api/practice/papers/import-from-html", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", htmlContent: html }),
      });
      const body: PreviewResponse = await res.json();

      if (!res.ok || !body.success) {
        setError({
          title: "Could not read that document",
          description: body.error || "The server could not process this HTML.",
        });
        return;
      }

      setPreview(body);
      setDrafts(seedDrafts(body.questions));
      setTitle((t) => t.trim() || body.title || "My Practice Paper");
      setStep("preview");

      if (body.questions.length === 0) {
        setError({
          title: "No questions detected",
          description:
            body.warnings[0] ||
            "No question boundaries were found. Wrap each question in a data-question element, or use headings.",
        });
        return;
      }

      if (body.ambiguousCount > 0) {
        toast.warning(
          "Confirmation needed",
          `${body.ambiguousCount} question${body.ambiguousCount === 1 ? " needs" : "s need"} your confirmation.`
        );
      }
    } catch {
      setError({
        title: "Network error",
        description: "Could not reach the server. Check your connection and try again.",
      });
    } finally {
      setPreviewing(false);
    }
  };

  // ── create ────────────────────────────────────────────────────────────────
  const runCreate = async () => {
    if (!preview) return;

    const payload = buildCreatePayload({
      questions: preview.questions,
      drafts,
      title,
      durationMinutes: duration,
    });

    // A null payload means something is still unresolved. The server would
    // reject it too; refusing here is what keeps the button honest.
    if (!payload) {
      setError({
        title: "Not ready yet",
        description: "Resolve every highlighted question before creating this paper.",
      });
      return;
    }

    try {
      setCreating(true);
      setError(null);

      const res = await fetch("/api/practice/papers/import-from-html", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();

      if (!res.ok || !body.success) {
        setError({
          title: "Could not create this paper",
          description: body.error || "The server rejected this paper.",
        });
        return;
      }

      setCreated(body.paper);
      setStep("created");
      toast.success("Practice paper created", body.paper.title);
    } catch {
      setError({
        title: "Network error",
        description: "Could not reach the server. Your paper was not created.",
      });
    } finally {
      setCreating(false);
    }
  };

  // ── edit helpers ──────────────────────────────────────────────────────────
  const setMarks = (index: number, marks: number) =>
    setDrafts((d) => ({ ...d, [index]: { ...d[index], marks } }));

  const toggleCorrect = (index: number, oi: number) =>
    setDrafts((d) => {
      const cur = d[index];
      if (!cur) return d;
      const options = cur.options.map((o, i) =>
        i === oi ? { ...o, correct: !o.correct } : { ...o, correct: false }
      );
      // Toggling keeps the key set: only the correct FLAG moves, so choosing a
      // different correct option never renumbers the others.
      return { ...d, [index]: { ...cur, options } };
    });

  const setAcceptedAnswer = (index: number, ai: number, value: string) =>
    setDrafts((d) => {
      const cur = d[index];
      if (!cur) return d;
      const acceptedAnswers = cur.acceptedAnswers.map((a, i) => (i === ai ? value : a));
      return { ...d, [index]: { ...cur, acceptedAnswers } };
    });

  const addAcceptedAnswer = (index: number) =>
    setDrafts((d) => {
      const cur = d[index];
      if (!cur) return d;
      return { ...d, [index]: { ...cur, acceptedAnswers: [...cur.acceptedAnswers, ""] } };
    });

  const removeAcceptedAnswer = (index: number, ai: number) =>
    setDrafts((d) => {
      const cur = d[index];
      if (!cur) return d;
      return {
        ...d,
        [index]: { ...cur, acceptedAnswers: cur.acceptedAnswers.filter((_, i) => i !== ai) },
      };
    });

  // ── render ────────────────────────────────────────────────────────────────

  if (step === "created" && created) {
    return (
      <div className="space-y-5">
        <Card>
          <CardContent className="p-6 text-center space-y-4">
            <CheckCircle2 className="h-10 w-10 mx-auto text-success-fg" />
            <div>
              <h1 className="text-title font-extrabold text-ink-900">Practice paper created</h1>
              <p className="text-body text-ink-500 mt-1">{created.title}</p>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-left">
              <div className="rounded-base border border-ink-200 p-2.5">
                <dt className="text-body-sm font-bold text-ink-500 uppercase">Questions</dt>
                <dd className="text-body font-extrabold text-ink-900 mt-0.5">
                  {created.totalQuestions}
                </dd>
              </div>
              <div className="rounded-base border border-ink-200 p-2.5">
                <dt className="text-body-sm font-bold text-ink-500 uppercase">Marks</dt>
                <dd className="text-body font-extrabold text-ink-900 mt-0.5">
                  {created.totalMarks}
                </dd>
              </div>
              <div className="rounded-base border border-ink-200 p-2.5">
                <dt className="text-body-sm font-bold text-ink-500 uppercase">Visibility</dt>
                <dd className="mt-1">
                  <Badge variant="outline">
                    <Lock className="h-3 w-3 mr-1" />
                    Private
                  </Badge>
                </dd>
              </div>
              <div className="rounded-base border border-ink-200 p-2.5">
                <dt className="text-body-sm font-bold text-ink-500 uppercase">Code</dt>
                <dd className="text-body font-extrabold text-ink-900 mt-0.5 font-mono">
                  {created.practiceCode}
                </dd>
              </div>
            </dl>

            <p className="text-body-sm text-ink-500">
              This paper is private to you. Share it with your class from My Practice.
            </p>

            <div className="flex flex-wrap gap-2 justify-center">
              <Button onClick={() => router.push("/practice")}>
                <Play className="h-4 w-4 mr-1.5" />
                Start Practice
              </Button>
              <Button variant="outline" onClick={() => router.push(`/practice/paper/${created.id}`)}>
                <Eye className="h-4 w-4 mr-1.5" />
                View Practice
              </Button>
            </div>

            <Button variant="ghost" size="sm" onClick={reset}>
              Import another paper
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push("/practice")}
          aria-label="Back to My Practice"
          className="shrink-0 mt-0.5"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-title sm:text-title-lg font-extrabold text-ink-900">
            Import a Practice Paper
          </h1>
          <p className="text-body-sm sm:text-body text-ink-500 mt-1">
            Paste or upload an HTML document. Every question is detected automatically, and you
            confirm anything the importer cannot decide on its own.
          </p>
        </div>
      </header>

      {/*
        Step indicator. Compact by design: a marketing-style multi-page stepper
        would imply pages, and this wizard is one review surface.
      */}
      <nav aria-label="Import progress">
        <ol className="flex items-center gap-1.5">
          {([1, 2, 3, 4, 5] as const).map((s) => {
            const complete = isStepComplete(activeStep, s);
            const current = activeStep === s;
            return (
              <li key={s} className="flex min-w-0 flex-1 items-center gap-1.5">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span
                    className={`h-1 w-full rounded-pill transition-colors duration-base ease-base ${
                      complete || current ? "bg-brand-600" : "bg-ink-100"
                    }`}
                  />
                  <span
                    className={`truncate text-label font-bold uppercase tracking-wider ${
                      current ? "text-brand-700" : complete ? "text-ink-500" : "text-ink-400"
                    }`}
                  >
                    {IMPORT_STEP_LABELS[s]}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="sr-only-focusable" aria-live="polite">
          Step {activeStep} of 5: {IMPORT_STEP_LABELS[activeStep]}
        </p>
      </nav>

      {error && (
        <ErrorState
          title={error.title}
          description={error.description}
          onRetry={step === "input" ? () => void runPreview() : undefined}
          retryLabel="Try again"
        />
      )}

      {step === "input" && (
        <>
          <Card>
            <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center gap-2">
              <ClipboardPaste className="h-4 w-4 text-brand-600 shrink-0" />
              <CardTitle className="text-body font-bold text-ink-900">Paste your HTML</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <label htmlFor="practice-html" className="sr-only">
                Practice paper HTML
              </label>
              <textarea
                id="practice-html"
                value={html}
                onChange={(e) => setHtml(e.target.value)}
                placeholder={'<div data-question>\n  <p>Which is a capital?</p>\n  <ul>\n    <li data-correct="true">(a) Delhi</li>\n    <li>(b) Mumbai</li>\n  </ul>\n</div>'}
                rows={12}
                className="w-full rounded-base border border-ink-200 px-3 py-2 text-body-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                spellCheck={false}
              />

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.htm,text/html"
                  onChange={handleFile}
                  className="hidden"
                  id="practice-import-file"
                />
                <Button
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={previewing}
                >
                  <FileCode className="h-4 w-4 mr-2" />
                  Choose HTML file
                </Button>
                {fileName && (
                  <span className="text-body-sm text-ink-500 truncate max-w-[220px]">{fileName}</span>
                )}
              </div>

              <Button onClick={() => void runPreview()} disabled={previewing} isLoading={previewing}>
                {!previewing && <Upload className="h-4 w-4 mr-1.5" />}
                Preview questions
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center gap-2">
              <HelpCircle className="h-4 w-4 text-brand-600 shrink-0" />
              <CardTitle className="text-body font-bold text-ink-900">What gets detected</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <ul className="space-y-1.5 text-body-sm text-ink-500">
                {(
                  Object.keys(TYPE_LABELS) as DetectablePracticeType[]
                ).map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <Badge variant="info" className="shrink-0">
                      {TYPE_LABELS[t]}
                    </Badge>
                    <span className="pt-0.5">
                      {t === "mcq" && "A list of choices with one marked correct."}
                      {t === "fill_in_blank" && "Text containing a blank marker, like ______."}
                      {t === "short_answer" && "A written answer of a sentence or two."}
                      {t === "long_answer" && "An essay-style written answer."}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="rounded-base border border-warning-border bg-warning-bg p-3">
                <p className="flex items-start gap-2 text-body-sm font-bold text-warning-fg">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  Detection is a best guess, not a guarantee
                </p>
                <p className="text-body-sm text-warning-fg mt-1 leading-relaxed">
                  When the importer cannot decide a question&apos;s type — for example a written
                  answer with no marks to judge it by — it does <strong>not</strong> pick one for
                  you. It asks instead, and you choose. You always see every question before
                  anything is saved.
                </p>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {step === "preview" && preview && (
        <>
          <Card>
            <CardHeader className="p-4 border-b border-ink-100">
              <CardTitle className="text-body font-bold text-ink-900">Paper details</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <div>
                  <label
                    htmlFor="practice-title"
                    className="text-body-sm font-bold text-ink-500 uppercase"
                  >
                    Title
                  </label>
                  <input
                    id="practice-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-1 w-full rounded-base border border-ink-200 px-3 py-2 text-body focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="practice-duration"
                    className="text-body-sm font-bold text-ink-500 uppercase"
                  >
                    Minutes
                  </label>
                  <input
                    id="practice-duration"
                    type="number"
                    min={1}
                    max={300}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    className="mt-1 w-full rounded-base border border-ink-200 px-3 py-2 text-body focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-body-sm font-semibold text-ink-500">
                <Badge variant="info">{preview.questions.length} questions</Badge>
                <Badge variant="outline">
                  <Trophy className="h-3 w-3 mr-1" />
                  {preview.questions.reduce((s, q) => s + q.marks, 0)} marks
                </Badge>
                {preview.ambiguousCount > 0 && (
                  <Badge variant="warning">
                    <AlertTriangle className="h-3 w-3 mr-1" />
                    {preview.ambiguousCount} need confirmation
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>

          {!ready && issues.length > 0 && (
            <div className="rounded-base border border-warning-border bg-warning-bg p-3">
              <p className="text-body-sm font-bold text-warning-fg">
                {issues.length} question{issues.length === 1 ? "" : "s"} still need attention
              </p>
              <ul className="mt-1.5 space-y-0.5 pl-4">
                {issues.map((i) => (
                  <li key={i.questionIndex} className="text-body-sm text-warning-fg list-disc">
                    <span className="font-bold">Q{i.questionIndex}</span> —{" "}
                    {i.reasons.map(describeBlocker).join(" ")}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ul className="space-y-3">
            {preview.questions.map((q) => {
              const draft = drafts[q.index];
              const issue = issues.find((i) => i.questionIndex === q.index);
              const candidates = candidatesFor(q);
              const isAmbiguous = q.detected.kind === "ambiguous";

              return (
                <li key={q.index}>
                  <Card
                    className={
                      issue ? "border-warning-border" : undefined
                    }
                  >
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-body-sm font-extrabold text-ink-500">
                              Q{q.index}
                            </span>
                            {isAmbiguous ? (
                              <Badge variant="warning">
                                <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                                Ambiguous
                              </Badge>
                            ) : draft?.type ? (
                              <Badge variant="info">{TYPE_LABELS[draft.type]}</Badge>
                            ) : null}
                            {q.declaredMarks === null && (
                              <Badge variant="outline">Marks defaulted</Badge>
                            )}
                          </div>
                          <p
                            className="text-body text-ink-900 mt-1.5"
                            dangerouslySetInnerHTML={{ __html: q.text }}
                          />
                        </div>

                        <div className="shrink-0 w-20">
                          <label
                            htmlFor={`marks-${q.index}`}
                            className="text-label font-bold text-ink-500 uppercase block"
                          >
                            Marks
                          </label>
                          <input
                            id={`marks-${q.index}`}
                            type="number"
                            min={1}
                            max={100}
                            value={draft?.marks ?? q.marks}
                            onChange={(e) => setMarks(q.index, Number(e.target.value))}
                            className="mt-0.5 w-full rounded-md border border-ink-200 px-2 py-1 text-body-sm text-center focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                          />
                        </div>
                      </div>

                      {/* ── AMBIGUITY: an explicit choice, never a default ── */}
                      {isAmbiguous && (
                        <div
                          className="rounded-control border border-warning-border bg-warning-bg p-3.5"
                          role="group"
                          aria-label={`Choose the question type for question ${q.index}`}
                        >
                          <p className="text-body-sm font-bold text-warning-fg">
                            Question type needs your confirmation
                          </p>
                          <p className="mt-1 text-body-sm text-warning-fg">
                            {q.detected.kind === "ambiguous" ? q.detected.reason : ""}
                          </p>
                          {!draft?.type && (
                            <p className="mt-1.5 text-body-sm font-semibold text-warning-fg">
                              Not chosen yet — pick one below.
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {candidates.map((t) => (
                              <Button
                                key={t}
                                size="sm"
                                variant={draft?.type === t ? "primary" : "outline"}
                                onClick={() =>
                                  setDrafts((d) => applyTypeChoice(d, q.index, t))
                                }
                              >
                                {TYPE_LABELS[t]}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* ── MCQ options, with the correct one chosen explicitly ── */}
                      {draft?.type === "mcq" && (
                        <div className="space-y-1.5">
                          <p className="text-body-sm font-bold text-ink-500 uppercase">
                            Options — mark the correct one
                          </p>
                          {draft.options.map((o, oi) => (
                            <label
                              key={o.key}
                              className="flex items-start gap-2 rounded-base border border-ink-200 px-2.5 py-1.5 cursor-pointer hover:bg-surface-sunken"
                            >
                              <input
                                type="radio"
                                name={`correct-${q.index}`}
                                checked={o.correct}
                                onChange={() => toggleCorrect(q.index, oi)}
                                className="mt-0.5"
                              />
                              <span className="text-body-sm text-ink-700">
                                <span className="font-bold mr-1">{o.key}</span>
                                {o.text}
                              </span>
                            </label>
                          ))}
                          {draft.options.filter((o) => o.correct).length !== 1 && (
                            <p className="text-body-sm font-semibold text-danger-fg">
                              Exactly one option must be marked correct.
                            </p>
                          )}
                        </div>
                      )}

                      {/* ── fill-in-the-blank: the accepted answers it will be marked against ── */}
                      {draft?.type === "fill_in_blank" && (
                        <div className="space-y-1.5">
                          <p className="text-body-sm font-bold text-ink-500 uppercase">
                            Accepted answers
                          </p>
                          {draft.acceptedAnswers.map((a, ai) => (
                            <div key={ai} className="flex items-center gap-1.5">
                              <input
                                value={a}
                                onChange={(e) => setAcceptedAnswer(q.index, ai, e.target.value)}
                                placeholder="An answer this blank accepts"
                                aria-label={`Accepted answer ${ai + 1} for question ${q.index}`}
                                className="flex-1 rounded-md border border-ink-200 px-2.5 py-1.5 text-body-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                              />
                              <button
                                type="button"
                                onClick={() => removeAcceptedAnswer(q.index, ai)}
                                aria-label={`Remove accepted answer ${ai + 1} for question ${q.index}`}
                                className="p-1 text-ink-400 hover:text-danger-fg"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <Button size="sm" variant="ghost" onClick={() => addAcceptedAnswer(q.index)}>
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Add alternative
                          </Button>
                          {draft.acceptedAnswers.filter((a) => a.trim()).length === 0 && (
                            <p className="text-body-sm font-semibold text-danger-fg">
                              A blank needs at least one accepted answer, or it can never be marked.
                            </p>
                          )}
                        </div>
                      )}

                      {issue && (
                        <p className="text-body-sm font-semibold text-warning-fg">
                          {issue.reasons.map(describeBlocker).join(" ")}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>

          {preview.warnings.length > 0 && (
            <details className="rounded-base border border-ink-200 bg-surface-sunken p-3">
              <summary className="text-body-sm font-bold text-ink-700 cursor-pointer">
                {preview.warnings.length} importer note
                {preview.warnings.length === 1 ? "" : "s"}
              </summary>
              <ul className="mt-2 space-y-1 pl-4">
                {preview.warnings.map((w, i) => (
                  <li key={i} className="text-body-sm text-ink-500 list-disc">
                    {w}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {creating && <LoadingState label="Creating your practice paper..." compact />}

          {/*
            Sticky action bar. Opaque, not translucent (DESIGN.md section 2.1
            reserves blur for an open overlay), and offset by `bottom-16` on
            mobile so it clears StudentShell's fixed tab bar — `bottom-0` would
            park the Create button underneath it, where the shell paints over it
            at z-40 and the student cannot reach it.
          */}
          <div className="sticky bottom-16 z-20 flex flex-wrap gap-2 border-t border-ink-200 bg-surface-raised py-3 sm:bottom-0 sm:border-t-0 sm:bg-transparent sm:py-0">
            <Button
              onClick={() => void runCreate()}
              disabled={!ready || creating}
              isLoading={creating}
            >
              {!creating && <CheckCircle2 className="h-4 w-4 mr-1.5" />}
              Create Practice Paper
            </Button>
            <Button variant="outline" onClick={reset} disabled={creating}>
              Start over
            </Button>
          </div>

          {!ready && (
            <p className="text-body-sm text-ink-500 flex items-start gap-1.5">
              <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              Resolve every highlighted question to enable this button. Nothing is saved until you do.
            </p>
          )}
        </>
      )}
    </div>
  );
}