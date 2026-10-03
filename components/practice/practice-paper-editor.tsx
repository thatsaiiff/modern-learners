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
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import {
  TYPES,
  emptyQuestion,
  toDraft,
  toPayload,
  moveQuestion,
  reconcileQuestions,
  isOptionType,
  isBlankType,
  isSubjectiveType,
  isKnownType,
  isAuthorableType,
  readAcceptedAnswerRows,
  withAcceptedAnswer,
  addAcceptedAnswer,
  removeAcceptedAnswer,
  setSingleCorrect,
  toggleCorrect,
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

  /** Question awaiting delete confirmation. Null when the dialog is closed. */
  const [pendingRemoval, setPendingRemoval] = useState<AuthoredQuestion | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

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

  /**
   * Remove, behind a Modal confirmation.
   *
   * This was a `window.confirm`, a blocking browser dialog. DESIGN.md section 9.1
   * treats those as an error/reporting channel to be removed, and practically it
   * cannot be styled, carries no focus management, and interrupts on mobile with a
   * dialog the app has no control over. The copy is preserved exactly, because the
   * reassurance that existing attempts keep their own copy is the part a student
   * needs before agreeing.
   */
  const remove = async (id: string) => {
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

  /**
   * B4 — switching type clears what the new type cannot hold, so the draft never
   * carries options into a blank or a written answer. Mirrors the same rule the
   * wizard applies, so the two authoring paths behave identically.
   */
  const applyType = (current: Draft, next: string): Draft => {
    const base: Draft = { ...current, type: next };
    if (!isOptionType(next)) base.options = [];
    if (!isBlankType(next)) base.answer = null;
    if (isBlankType(next)) base.answer = [];
    return base;
  };

  const renderFields = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-body-sm font-bold text-ink-500 mb-1">Type</label>
          <Select
            value={isAuthorableType(draft.type) ? draft.type : ""}
            onChange={(e) => {
              if (!isAuthorableType(e.target.value)) return;
              setDraft(applyType(draft, e.target.value));
            }}
            aria-label="Question type"
          >
            {/*
              A legacy type is shown as a disabled option rather than silently
              absent, so opening an old paper explains WHY its type cannot be
              changed instead of appearing to have no selection.
            */}
            {!isAuthorableType(draft.type) && (
              <option value="" disabled>
                {draft.type.replace(/_/g, " ")} (existing)
              </option>
            )}
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="block text-body-sm font-bold text-ink-500 mb-1">Marks</label>
          <Input
            type="number"
            step="0.5"
            min="0"
            value={draft.marks}
            onChange={(e) => setDraft({ ...draft, marks: Number(e.target.value) })}
            aria-label="Marks"
          />
        </div>
      </div>

      <div>
        <label className="block text-body-sm font-bold text-ink-500 mb-1">Question</label>
        <Textarea
          rows={2}
          value={draft.text}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          aria-label="Question text"
        />
      </div>

      {isOptionType(draft.type) && (
        <div className="space-y-2">
          <p className="text-body-sm font-bold text-ink-500">Options</p>
          {draft.options.map((o, i) => (
            <div key={o.id} className="flex items-center gap-2">
              <span className="w-6 text-body-sm font-bold text-ink-400">{o.id}</span>
              <Input
                value={o.text}
                aria-label={`Option ${o.id} text`}
                onChange={(e) => {
                  const opts = [...draft.options];
                  opts[i] = { ...opts[i], text: e.target.value };
                  setDraft({ ...draft, options: opts });
                }}
                size="sm"
              />
              <label className="flex items-center gap-1 text-body-sm font-bold text-ink-500">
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

      {/*
        FILL IN THE BLANK — accepted answers.

        Deterministic by construction: the shared blank grader compares the
        normalised student answer against this set exactly. There is no fuzzy
        matching and no hidden normalisation, so what is listed here is the whole
        of what is accepted.
      */}
      {isBlankType(draft.type) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-body-sm font-bold text-ink-700">Accepted answers</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(addAcceptedAnswer(draft))}>
              <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Add alternative
            </Button>
          </div>

          {readAcceptedAnswerRows(draft.answer).filter((a) => a.trim()).length === 0 && (
            <p className="text-body-sm font-semibold text-danger-fg">
              A blank needs at least one accepted answer, or it can never be marked.
            </p>
          )}

          <ul className="space-y-1.5">
            {readAcceptedAnswerRows(draft.answer).map((a, ai) => (
              <li key={ai} className="flex items-center gap-1.5">
                <Input
                  value={a}
                  aria-label={`Accepted answer ${ai + 1}`}
                  onChange={(e) => setDraft(withAcceptedAnswer(draft, ai, e.target.value))}
                  placeholder="An answer this blank accepts"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove accepted answer ${ai + 1}`}
                  onClick={() => setDraft(removeAcceptedAnswer(draft, ai))}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>

          <p className="text-body-sm text-ink-500">
            Marking is exact: the student&apos;s answer is compared against this list after
            trimming and ignoring capitalisation and surrounding punctuation. Anything not
            listed here is marked wrong.
          </p>
        </div>
      )}

      {/*
        SHORT / LONG ANSWER — configuration only.

        There is deliberately no answer control. Practice accepts a typed answer
        and records it, but it never runs the AI evaluator, so there is no key to
        configure here and none is stored. Saying so is better than showing an
        empty box that implies otherwise.
      */}
      {isSubjectiveType(draft.type) && (
        <div className="rounded-control border border-brand-100 bg-brand-50 p-3">
          <p className="text-body-sm font-semibold text-brand-950">Written answer</p>
          <p className="mt-1 text-body-sm text-brand-950">
            The student types their answer. Practice records it and leaves the scoring to you in
            the result view — it is not marked against a rubric, and it never affects your
            official results.
          </p>
        </div>
      )}

      {/*
        A legacy type. Its answer is NOT editable here (the controls for it were
        withdrawn in B6.2), but `toPayload` round-trips the stored answer
        unchanged, so saving an unrelated field cannot destroy it.
      */}
      {!isAuthorableType(draft.type) && isKnownType(draft.type) && (
        <div className="rounded-control border border-ink-200 bg-surface-sunken p-3">
          <p className="text-body-sm font-semibold text-ink-700">
            {draft.type.replace(/_/g, " ")} — existing question
          </p>
          <p className="mt-1 text-body-sm text-ink-500">
            This type is kept for papers created before typed questions existed. Its answer is
            preserved exactly and it remains attemptable; only the type picker offers the
            current set.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <Link href="/practice" className="inline-flex items-center gap-1.5 text-body-sm font-bold text-ink-500">
          <ArrowLeft className="h-3.5 w-3.5" /> My Practice
        </Link>
        <Button variant="outline" size="sm" onClick={() => void duplicate()} disabled={busy}>
          <Copy className="h-3.5 w-3.5 mr-1" /> Duplicate
        </Button>
      </div>

      <header>
        <h1 className="text-title-sm font-extrabold text-ink-900 truncate">{paper.title}</h1>
        <p className="text-body-sm text-ink-500 font-semibold mt-0.5">
          {paper.practiceCode} • {questions.length} question{questions.length === 1 ? "" : "s"}
        </p>
      </header>

      {archived && (
        <div className="rounded-control border border-warning-border bg-warning-bg p-3.5">
          <p className="flex items-start gap-2 text-body-sm font-semibold text-warning-fg">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            This paper is archived. It can be read, but not changed or attempted.
          </p>
        </div>
      )}

      {error && (
        <p className="flex items-start gap-2 text-body-sm font-semibold text-danger-fg">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {error}
        </p>
      )}
      {notice && (
        <p className="flex items-center gap-2 text-body-sm font-semibold text-success-fg">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {notice}
        </p>
      )}

      {adding && (
        <Card>
          <CardHeader className="p-3 border-b border-ink-100">
            <CardTitle className="text-body font-bold">New question</CardTitle>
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
              <CardHeader className="p-3 border-b border-ink-100">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-body-sm font-bold text-ink-900 flex items-center gap-1.5">
                    <span className="text-brand-600">Q{i + 1}</span>
                    <span className="text-label uppercase text-ink-400">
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
                      onClick={() => setPendingRemoval(q)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-danger-fg" />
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
                      className="text-body-sm text-ink-700 [&_p]:my-1"
                      dangerouslySetInnerHTML={{ __html: text }}
                    />
                    {opts.length > 0 && (
                      <ul className="space-y-0.5">
                        {opts.map((o) => (
                          <li key={o.id} className="text-body-sm text-ink-500">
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
        <p className="flex items-center justify-center gap-2 text-body-sm text-ink-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Saving...
        </p>
      )}

      <Modal
        isOpen={pendingRemoval !== null}
        onClose={() => (confirmBusy ? undefined : setPendingRemoval(null))}
        title="Remove this question?"
        description="This removes it from the paper."
      >
        <div className="space-y-4">
          <p className="text-body text-ink-700">
            Any attempts already started keep their own copy of this question, so their answers are
            unaffected.
          </p>
          {pendingRemoval && (
            <p
              className="rounded-control border border-ink-200 bg-surface-sunken p-3 text-body-sm text-ink-700"
              dangerouslySetInnerHTML={{ __html: pendingRemoval.authored.question?.text ?? "" }}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={confirmBusy}
              onClick={() => setPendingRemoval(null)}
            >
              Keep question
            </Button>
            <Button
              variant="danger"
              isLoading={confirmBusy}
              disabled={confirmBusy}
              onClick={async () => {
                if (!pendingRemoval) return;
                setConfirmBusy(true);
                try {
                  await remove(pendingRemoval.id);
                  setPendingRemoval(null);
                } finally {
                  setConfirmBusy(false);
                }
              }}
            >
              Remove question
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
