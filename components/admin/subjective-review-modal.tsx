"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SubjectiveAnswerPanel } from "./subjective-answer-panel";
import type { SubjectiveReviewBundle } from "@/lib/services/subjective-review-bundle.service";

/**
 * AI-01I B2 — the subjective review decision surface.
 *
 * The exact `evaluationId` shown to the teacher is the one submitted with every
 * action, so the review is always bound to the evaluation that was displayed.
 * The UI never re-derives or re-selects an evaluation; the server re-validates
 * currentness independently and remains authoritative.
 */

type Bundle = SubjectiveReviewBundle;
type Action = "APPROVED" | "MODIFIED" | "REJECTED";

const MIN_REASON_LENGTH = 3;

interface CriteriaEvaluation {
  criterionId?: string;
  title?: string;
  maxMarks?: number;
  awardedMarks?: number;
  evidenceQuote?: string | null;
  reasoning?: string;
}

interface Deduction {
  category?: string;
  pointsDeducted?: number;
  explanation?: string;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function isStaleMessage(message: string) {
  return /SUPERSEDED_EVALUATION|NO_REVIEWABLE_EVALUATION|not the current extraction/i.test(message);
}

function isDuplicateMessage(message: string) {
  return /already reviewed/i.test(message);
}

export function SubjectiveReviewModal({
  isOpen,
  onClose,
  submissionId,
}: {
  isOpen: boolean;
  onClose: () => void;
  submissionId: string | null;
}) {
  const router = useRouter();

  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [isLoadingBundle, setIsLoadingBundle] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [action, setAction] = useState<Action | null>(null);
  const [marks, setMarks] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Reset per open so state never leaks between submissions.
  React.useEffect(() => {
    if (!isOpen || !submissionId) return;
    let cancelled = false;

    setBundle(null);
    setAction(null);
    setMarks("");
    setReason("");
    setError(null);
    setSuccess(null);
    setIsLoadingBundle(true);
    setLoadError(null);

    (async () => {
      try {
        const res = await fetch(`/api/admin/submissions/${submissionId}/review-bundle`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.success) {
          setLoadError(data?.error || "Could not load this submission.");
          return;
        }
        setBundle(data.bundle as Bundle);
      } catch {
        if (!cancelled) setLoadError("Could not load this submission.");
      } finally {
        if (!cancelled) setIsLoadingBundle(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, submissionId]);

  const maxMarks = bundle?.question.maxMarks ?? 0;
  const proposed = bundle?.evaluation?.proposedMarks ?? null;
  const review = bundle?.review ?? null;
  const alreadyReviewed = review != null;
  const canAct = !!bundle && bundle.reviewable && !alreadyReviewed && !isSubmitting;

  const marksNumber = Number(marks);
  const marksValid =
    marks.trim() !== "" && Number.isFinite(marksNumber) && marksNumber >= 0 && marksNumber <= maxMarks;
  const reasonValid = reason.trim().length >= MIN_REASON_LENGTH;

  const actionReady =
    !action ||
    (action === "APPROVED" ||
      (action === "MODIFIED" && marksValid) ||
      (action === "REJECTED" && reasonValid));

  async function submit() {
    if (!bundle || !submissionId || !action || !actionReady) return;
    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/reviews/${submissionId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          // The exact evaluation the teacher is looking at.
          evaluationId: bundle.evaluation?.id,
          officialMarks: action === "APPROVED" ? (proposed ?? 0) : action === "MODIFIED" ? marksNumber : 0,
          maxMarks,
          reason: reason.trim() || undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data?.error || "Could not save this review.");
        return;
      }

      setSuccess("Review saved. The official result has been updated.");
      // Re-read server state rather than fabricating official values locally.
      router.refresh();
      setTimeout(() => {
        onClose();
      }, 900);
    } catch {
      setError("Could not save this review.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => undefined : onClose}
      title="Review Subjective Answer"
      description="Judge the AI proposal and set the official mark for this question."
    >
      <div className="max-h-[75vh] overflow-y-auto space-y-4 pr-1">
        {isLoadingBundle ? (
          <p className="inline-flex items-center py-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Loading submission…
          </p>
        ) : loadError ? (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{loadError}</p>
        ) : bundle ? (
          <>
            <div className="rounded-xl border-2 border-slate-200 p-3 space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Question</p>
              <p className="text-sm text-slate-900 whitespace-pre-wrap break-words">
                {bundle.question.text || "Question text unavailable."}
              </p>
              <p className="text-xs text-slate-500">
                Maximum marks: {maxMarks}
                {bundle.question.type ? ` · ${bundle.question.type}` : ""}
              </p>
            </div>

            <SubjectiveAnswerPanel bundle={bundle} />

            {/* AI PROPOSAL — explicitly not official */}
            <section className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-indigo-800">
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  AI proposed
                </p>
                <Badge variant="info">Not official</Badge>
              </div>

              {bundle.evaluation ? (
                <>
                  <p className="text-2xl font-extrabold text-indigo-900">
                    {bundle.evaluation.proposedMarks}
                    <span className="text-base font-bold text-indigo-400"> / {bundle.evaluation.maxMarks}</span>
                  </p>
                  <p className="text-[11px] text-indigo-700">
                    Confidence {(bundle.evaluation.confidence * 100).toFixed(0)}%
                    {bundle.evaluation.legibility ? ` · Legibility ${bundle.evaluation.legibility}` : ""}
                  </p>
                  <p className="text-xs text-slate-800">{bundle.evaluation.positiveFeedback}</p>

                  {bundle.evaluation.improvementSuggestions.length > 0 ? (
                    <div className="rounded-lg bg-white/70 p-2">
                      <p className="text-[11px] font-bold uppercase text-slate-500">Suggestions</p>
                      <ul className="mt-1 list-disc pl-4 text-[11px] text-slate-700 space-y-0.5">
                        {bundle.evaluation.improvementSuggestions.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {asArray<CriteriaEvaluation>(bundle.evaluation.criteriaEvaluations).length > 0 ? (
                    <div className="rounded-lg bg-white/70 p-2 space-y-2">
                      <p className="text-[11px] font-bold uppercase text-slate-500">Criteria &amp; evidence</p>
                      {asArray<CriteriaEvaluation>(bundle.evaluation.criteriaEvaluations).map((c, i) => (
                        <div key={i} className="text-[11px] text-slate-700 border-l-2 border-indigo-200 pl-2">
                          <p className="font-semibold">
                            {c.title ?? c.criterionId ?? `Criterion ${i + 1}`} — {c.awardedMarks ?? 0} / {c.maxMarks ?? 0}
                          </p>
                          {c.evidenceQuote ? <p className="italic text-slate-600">“{c.evidenceQuote}”</p> : null}
                          {c.reasoning ? <p className="text-slate-600">{c.reasoning}</p> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {asArray<Deduction>(bundle.evaluation.deductions).length > 0 ? (
                    <div className="rounded-lg bg-rose-50/70 p-2">
                      <p className="text-[11px] font-bold uppercase text-rose-600">Deductions</p>
                      <ul className="mt-1 list-disc pl-4 text-[11px] text-rose-700">
                        {asArray<Deduction>(bundle.evaluation.deductions).map((d, i) => (
                          <li key={i}>
                            {d.category ?? "OTHER"} (−{d.pointsDeducted ?? 0}): {d.explanation}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {asArray<unknown>(bundle.evaluation.uncertainties).length > 0 ? (
                    <div className="rounded-lg bg-amber-50 p-2">
                      <p className="text-[11px] font-bold uppercase text-amber-700">Flagged uncertainties</p>
                      <ul className="mt-1 list-disc pl-4 text-[11px] text-amber-800">
                        {asArray<string>(bundle.evaluation.uncertainties).map((u, i) => (
                          <li key={i}>{u}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <p className="break-all font-mono text-[10px] text-indigo-400">
                    evaluationId: {bundle.evaluation.id}
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-700">
                  No AI proposal is available for this answer. You can still set the official mark manually.
                </p>
              )}
            </section>

            {/* TEACHER OFFICIAL */}
            {alreadyReviewed ? (
              <section className="rounded-xl border-2 border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Teacher official
                </p>
                <p className="text-2xl font-extrabold text-emerald-900">
                  {review?.officialMarks}
                  <span className="text-base font-bold text-emerald-500"> / {review?.maxMarks}</span>
                </p>
                <p className="text-[11px] text-emerald-800">
                  {review?.action}
                  {review?.marksModified ? " · adjusted by teacher" : ""}
                  {typeof review?.scoreDelta === "number" ? ` · change ${review.scoreDelta}` : ""}
                </p>
                {review?.teacherNotes ? (
                  <p className="text-xs text-slate-700">Reason: {review.teacherNotes}</p>
                ) : null}
                <p className="text-[11px] text-slate-500">
                  This answer has already been reviewed and cannot be changed.
                </p>
              </section>
            ) : null}

            {error ? (
              <div className="space-y-2">
                <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>
                {isStaleMessage(error) ? (
                  <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                    This evaluation is no longer current. Reload and review the latest evaluation. The
                    review was not saved and nothing was retried automatically.
                  </p>
                ) : null}
                {isDuplicateMessage(error) ? (
                  <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                    This answer was reviewed by someone else while you were working. Reload to see the
                    saved decision.
                  </p>
                ) : null}
              </div>
            ) : null}

            {success ? (
              <p className="inline-flex items-center rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4 mr-2" /> {success}
              </p>
            ) : null}

            {!bundle.reviewable && !alreadyReviewed ? (
              <p className="inline-flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
                <span>
                  {bundle.reviewBlockReason ||
                    "This evaluation cannot be reviewed in its current state."}
                </span>
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      {/* Sticky decision area keeps the primary actions reachable on a phone. */}
      {bundle && !alreadyReviewed ? (
        <div className="sticky bottom-0 -mx-4 mt-4 border-t-2 border-slate-100 bg-white px-4 py-3 space-y-3">
          {action === "MODIFIED" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="subjective-official-marks"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Official marks (0 – {maxMarks})
              </label>
              <input
                id="subjective-official-marks"
                type="number"
                inputMode="decimal"
                min={0}
                max={maxMarks}
                step="0.5"
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                className={`flex h-11 w-full rounded-xl border-2 bg-white px-3 text-sm text-slate-900 ${
                  marksValid || marks === "" ? "border-slate-300" : "border-rose-500"
                }`}
              />
              {!marksValid && marks !== "" ? (
                <p className="text-xs text-rose-600">
                  Enter a value between 0 and {maxMarks}.
                </p>
              ) : null}
            </div>
          ) : null}

          {action === "REJECTED" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="subjective-reject-reason"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Reason for rejection
              </label>
              <textarea
                id="subjective-reject-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                className={`w-full rounded-xl border-2 bg-white p-3 text-sm text-slate-900 ${
                  reasonValid || reason === "" ? "border-slate-300" : "border-rose-500"
                }`}
                placeholder="Explain why this answer is being rejected"
              />
              {!reasonValid && reason !== "" ? (
                <p className="text-xs text-rose-600">Please give at least 3 characters.</p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => setAction(action === "APPROVED" ? null : "APPROVED")}
              disabled={!canAct || (action !== null && action !== "APPROVED")}
              className={`h-11 ${action === "APPROVED" ? "bg-emerald-600" : ""}`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Approve AI marks
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAction(action === "MODIFIED" ? null : "MODIFIED")}
              disabled={!canAct || (action !== null && action !== "MODIFIED")}
              className="h-11"
            >
              Change marks
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAction(action === "REJECTED" ? null : "REJECTED")}
              disabled={!canAct || (action !== null && action !== "REJECTED")}
              className="h-11 text-rose-700 border-rose-200 hover:bg-rose-50"
            >
              <XCircle className="h-3.5 w-3.5 mr-1.5" /> Reject
            </Button>
          </div>

          {action ? (
            <Button
              type="button"
              size="sm"
              onClick={submit}
              disabled={!actionReady || isSubmitting}
              className="h-11 w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Saving…
                </>
              ) : (
                "Confirm decision"
              )}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
