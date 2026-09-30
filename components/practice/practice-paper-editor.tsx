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
import {
  TYPES,
  emptyQuestion,
  toDraft,
  toPayload,
  moveQuestion,
  reconcileQuestions,
  isOptionType,
  setSingleCorrect,
  toggleCorrect,
  withNumericalValue,
  type Draft,
} from "./editor-state";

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
 *
 * B6.2 — two structural changes, both of which fix real bugs:
 *
 *   1. STATE RECONCILIATION (B2). Every authoring mutation now returns the
 *      server's authoritative ordered question list, and this component replaces
 *      its local state with it on success. Previously add/edit/remove called
 *      `router.refresh()` and left `useState` untouched, so the list stayed stale
 *      and the next reorder sent a stale id permutation that the service
 *      (correctly) rejected. Local state is now derived from the server on every
 *      success and left completely untouched on failure.
 *   2. PURE SERIALIZATION (C4/C5/C6). All draft<->payload logic lives in
 *      `./editor-state`, which has no React or Prisma dependency and is
 *      regression-tested directly, rather than being locked inside this
 *      component.
 */

type AuthoredQuestion = {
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
};

interface PaperInfo {
  id: string;
  title: string;
  practiceCode: string;
  status: string;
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
      // B2: adopt the server's authoritative list. `call` returns null on
      // failure, so a failed add leaves local state exactly as it was.
      setQuestions((prev) => reconcileQuestions(prev, data.questions));
      setAdding(false);
      flash("Question added");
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
      setQuestions((prev) => reconcileQuestions(prev, data.questions));
      setEditing(null);
      flash("Question updated");
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Remove this question? Existing attempts keep their own copy.")) return;
    const data = await call(`/api/practice/papers/${paper.id}/questions/${id}`, "DELETE");
    if (data) {
      // B2: the server list already excludes the removed question and carries
      // the renumbered orderNumbers, so the next reorder sends current ids.
      setQuestions((prev) => reconcileQuestions(prev, data.questions));
      flash("Question removed");
    }
  };

  const move = async (index: number, delta: number) => {
    // B2: `moveQuestion` returns the reordered list AND the exact permutation to
    // send from the same computation, so the payload can no longer be built from
    // a different (possibly stale) source than the list that is rendered.
    const moved = moveQuestion(questions, index, delta);
    if (!moved) return;

    const data = await call(`/api/practice/papers/${paper.id}/questions/reorder`, "POST", {
      questionIds: moved.questionIds,
    });
    if (data) {
      // Server order wins, so the displayed orderNumber matches the row values.
      setQuestions((prev) => reconcileQuestions(prev, data.questions));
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

      {isOptionType(draft.type) && (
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
                {/*
                  B6.2 (C5): a `multiple_correct` question needs a CHECKBOX so a
                  second correct option can be selected at all. `mcq` keeps the
                  radio, and the radio group is still scoped per option set so
                  two MCQs on the same page cannot share a group.
                */}
                <input
                  type={draft.type === "multiple_correct" ? "checkbox" : "radio"}
                  name={
                    draft.type === "multiple_correct"
                      ? undefined
                      : `correct-${editing ?? "new"}`
                  }
                  checked={o.correct}
                  onChange={() => {
                    setDraft({
                      ...draft,
                      options:
                        draft.type === "multiple_correct"
                          ? toggleCorrect(draft.options, i)
                          : setSingleCorrect(draft.options, i),
                    });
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
            onChange={(e) =>
              // B6.2 (C4): change ONLY the value. The previous handler rebuilt
              // the answer as `{ value, tolerance: 0 }`, silently destroying a
              // non-zero tolerance on every keystroke.
              setDraft({
                ...draft,
                answer: withNumericalValue(draft.answer, Number(e.target.value)),
              })
            }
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
