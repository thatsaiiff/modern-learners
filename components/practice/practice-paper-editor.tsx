"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

/**
 * B5 C3 — question editor.
 *
 * Mobile-first and deliberately minimal: view / add / edit / remove / reorder /
 * duplicate. This is NOT a question-bank redesign; the official Question Bank
 * (`/admin/questions`) and the exam-paper flows are untouched.
 *
 * Questions arrive as the AUTHORED view (including the answer key) because the
 * server component that renders this page authorised the owner. The attempt
 * delivery path remains separately sanitized and is not reachable from here.
 */

interface AuthoredQuestion {
  id: string;
  orderNumber: number;
  marks: number;
  authored: {
    type?: string;
    marks?: number;
    difficulty?: string;
    topic?: string | null;
    question?: { text?: string };
    options?: Array<{ id: string; text: string; correct: boolean }>;
    answer?: unknown;
    explanation?: string | null;
  };
}

interface PaperInfo {
  id: string;
  title: string;
  practiceCode: string;
  status: string;
}

const TYPES = ["mcq", "true_false", "multiple_correct", "numerical"] as const;

function emptyQuestion() {
  return {
    type: "mcq",
    difficulty: "medium",
    marks: 1,
    text: "",
    options: [
      { id: "A", text: "", correct: true },
      { id: "B", text: "", correct: false },
    ],
    answer: true as unknown,
  };
}

type Draft = ReturnType<typeof emptyQuestion>;

function toDraft(q: AuthoredQuestion): Draft {
  const a = q.authored;
  return {
    type: typeof a.type === "string" ? a.type : "mcq",
    difficulty: typeof a.difficulty === "string" ? a.difficulty : "medium",
    marks: typeof a.marks === "number" ? a.marks : 1,
    text: a.question?.text ?? "",
    options:
      Array.isArray(a.options) && a.options.length >= 2
        ? a.options.map((o) => ({ id: o.id, text: o.text, correct: Boolean(o.correct) }))
        : emptyQuestion().options,
    answer: a.answer ?? true,
  };
}

/** Builds the authored payload the API expects (validator decides validity). */
function toPayload(d: Draft) {
  const base: Record<string, unknown> = {
    type: d.type,
    difficulty: d.difficulty,
    marks: Number(d.marks),
    question: { text: d.text },
    topic: null,
  };
  if (d.type === "mcq" || d.type === "multiple_correct") {
    base.options = d.options.map((o) => ({ id: o.id, text: o.text, correct: o.correct }));
  } else if (d.type === "true_false") {
    base.answer = d.answer === true || d.answer === "true";
  } else {
    const val = typeof d.answer === "object" && d.answer !== null ? (d.answer as { value?: unknown }) : {};
    base.answer = { value: Number(val.value ?? 0), tolerance: 0 };
  }
  return base;
}

export function PracticePaperEditor({
  paper,
  initialQuestions,
}: {
  paper: PaperInfo;
  initialQuestions: AuthoredQuestion[];
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState(initialQuestions);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyQuestion());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const archived = paper.status !== "ACTIVE";

  const flash = (m: string) => {
    setNotice(m);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const reload = async () => {
    router.refresh();
  };

  const call = async (url: string, method: string, body?: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Request failed");
      }
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const startAdd = () => {
    setDraft(emptyQuestion());
    setEditing(null);
    setAdding(true);
  };

  const startEdit = (q: AuthoredQuestion) => {
    setDraft(toDraft(q));
    setAdding(false);
    setEditing(q.id);
  };

  const saveAdd = async () => {
    const data = await call(`/api/practice/papers/${paper.id}/questions`, "POST", {
      question: toPayload(draft),
    });
    if (data) {
      setAdding(false);
      flash("Question added");
      await reload();
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const data = await call(
      `/api/practice/papers/${paper.id}/questions/${editing}`,
      "PATCH",
      { patch: toPayload(draft) }
    );
    if (data) {
      setEditing(null);
      flash("Question updated");
      await reload();
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Remove this question? Existing attempts keep their own copy.")) return;
    const data = await call(`/api/practice/papers/${paper.id}/questions/${id}`, "DELETE");
    if (data) {
      flash("Question removed");
      await reload();
    }
  };

  const move = async (index: number, delta: number) => {
    const ids = questions.map((q) => q.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    const next = [...ids];
    const tmp = next[target];
    next[target] = next[index];
    next[index] = tmp;

    const data = await call(`/api/practice/papers/${paper.id}/questions/reorder`, "POST", {
      questionIds: next,
    });
    if (data) {
      setQuestions((prev) => {
        const copy = [...prev];
        const moved = copy[index];
        copy[index] = copy[target];
        copy[target] = moved;
        return copy;
      });
      flash("Order saved");
    }
  };

  const duplicate = async () => {
    const data = await call(`/api/practice/papers/${paper.id}/duplicate`, "POST");
    if (data) {
      router.push(`/practice/paper/${data.paper.id}`);
    }
  };

  const renderFields = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Type</label>
          <select
            value={draft.type}
            onChange={(e) => setDraft({ ...draft, type: e.target.value })}
            className="w-full h-11 rounded-xl border border-slate-300 px-2 text-sm bg-white"
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Marks</label>
          <input
            type="number"
            step="0.5"
            min="0"
            value={draft.marks}
            onChange={(e) => setDraft({ ...draft, marks: Number(e.target.value) })}
            className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-600 mb-1">Question</label>
        <textarea
          rows={2}
          value={draft.text}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      {(draft.type === "mcq" || draft.type === "multiple_correct") && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-600">Options</p>
          {draft.options.map((o, i) => (
            <div key={o.id} className="flex items-center gap-2">
              <span className="w-6 text-xs font-bold text-slate-400">{o.id}</span>
              <input
                value={o.text}
                onChange={(e) => {
                  const opts = [...draft.options];
                  opts[i] = { ...opts[i], text: e.target.value };
                  setDraft({ ...draft, options: opts });
                }}
                className="flex-1 h-10 rounded-lg border border-slate-300 px-2 text-sm"
              />
              <label className="flex items-center gap-1 text-[11px] font-bold text-slate-600">
                <input
                  type="radio"
                  name={`correct-${editing ?? "new"}`}
                  checked={o.correct}
                  onChange={() => {
                    const opts = draft.options.map((x) => ({ ...x, correct: false }));
                    opts[i] = { ...opts[i], correct: true };
                    setDraft({ ...draft, options: opts });
                  }}
                />
                correct
              </label>
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              setDraft({
                ...draft,
                options: [
                  ...draft.options,
                  { id: String.fromCharCode(65 + draft.options.length), text: "", correct: false },
                ],
              })
            }
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> Add option
          </Button>
        </div>
      )}

      {draft.type === "true_false" && (
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Answer</label>
          <select
            value={draft.answer === true || draft.answer === "true" ? "true" : "false"}
            onChange={(e) => setDraft({ ...draft, answer: e.target.value === "true" })}
            className="w-full h-11 rounded-xl border border-slate-300 px-2 text-sm bg-white"
          >
            <option value="true">True</option>
            <option value="false">False</option>
          </select>
        </div>
      )}

      {draft.type === "numerical" && (
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Answer value</label>
          <input
            type="number"
            step="any"
            value={
              typeof draft.answer === "object" && draft.answer !== null
                ? String((draft.answer as { value?: number }).value ?? "")
                : ""
            }
            onChange={(e) => setDraft({ ...draft, answer: { value: Number(e.target.value), tolerance: 0 } })}
            className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
          />
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <Link href="/practice" className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
          <ArrowLeft className="h-3.5 w-3.5" /> My Practice
        </Link>
        <Button variant="outline" size="sm" onClick={() => void duplicate()} disabled={busy}>
          <Copy className="h-3.5 w-3.5 mr-1" /> Duplicate
        </Button>
      </div>

      <header>
        <h1 className="text-lg font-extrabold text-slate-900 truncate">{paper.title}</h1>
        <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
          {paper.practiceCode} • {questions.length} question{questions.length === 1 ? "" : "s"}
        </p>
      </header>

      {archived && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
          <p className="flex items-start gap-2 text-xs font-semibold text-amber-800">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            This paper is archived. It can be read, but not changed or attempted.
          </p>
        </div>
      )}

      {error && (
        <p className="flex items-start gap-2 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {error}
        </p>
      )}
      {notice && (
        <p className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {notice}
        </p>
      )}

      {adding && (
        <Card>
          <CardHeader className="p-3 border-b border-slate-100">
            <CardTitle className="text-sm font-bold">New question</CardTitle>
          </CardHeader>
          <CardContent className="p-3 space-y-3">
            {renderFields()}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void saveAdd()} isLoading={busy} disabled={busy}>
                Add question
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAdding(false)} disabled={busy}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2.5">
        {questions.map((q, i) => {
          const isEditing = editing === q.id;
          const text = q.authored.question?.text ?? "";
          const opts = q.authored.options ?? [];
          return (
            <Card key={q.id}>
              <CardHeader className="p-3 border-b border-slate-100">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="text-indigo-600">Q{i + 1}</span>
                    <span className="text-[10px] uppercase text-slate-400">
                      {String(q.authored.type ?? "")}
                    </span>
                    <Badge variant="outline">{q.marks}m</Badge>
                  </CardTitle>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Move up"
                      disabled={busy || archived || i === 0}
                      onClick={() => void move(i, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Move down"
                      disabled={busy || archived || i === questions.length - 1}
                      onClick={() => void move(i, 1)}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={isEditing ? "Collapse" : "Edit question"}
                      disabled={archived}
                      onClick={() => (isEditing ? setEditing(null) : startEdit(q))}
                    >
                      {isEditing ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <Pencil className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Remove question"
                      disabled={busy || archived}
                      onClick={() => void remove(q.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-3 space-y-2">
                {isEditing ? (
                  <>
                    {renderFields()}
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void saveEdit()} isLoading={busy} disabled={busy}>
                        Save
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setEditing(null)} disabled={busy}>
                        Cancel
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p
                      className="text-xs text-slate-700 [&_p]:my-1"
                      dangerouslySetInnerHTML={{ __html: text }}
                    />
                    {opts.length > 0 && (
                      <ul className="space-y-0.5">
                        {opts.map((o) => (
                          <li key={o.id} className="text-[11px] text-slate-500">
                            <span className="font-bold">{o.id}</span> {o.text}
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {!archived && !adding && (
        <Button variant="outline" className="w-full" onClick={startAdd} disabled={busy}>
          <Plus className="h-4 w-4 mr-2" /> Add question
        </Button>
      )}

      {busy && (
        <p className="flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
        </p>
      )}
    </div>
  );
}
