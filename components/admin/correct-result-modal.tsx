"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle2, ShieldAlert, Edit3, Ban, RotateCcw } from "lucide-react";

const REASON_PRESETS: Record<"CORRECT" | "VOID" | "RESTORE", readonly string[]> = {
  CORRECT: [
    "Already checked physically in copy; marks verified",
    "Handwritten answer verified by teacher",
    "Partial credit adjusted after rechecking",
    "Total marks recalculated after paper review",
  ],
  VOID: [
    "Approved retake attempt supersedes this paper",
    "Duplicate or invalidated exam attempt",
  ],
  RESTORE: [
    "Verified attempt restored to active record",
    "Void applied in error; restored by admin",
  ],
};

interface CorrectResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  resultId: string;
  studentName: string;
  examTitle: string;
  currentMarks: number;
  maximumMarks: number;
  currentStatus: "ACTIVE" | "VOIDED";
  actionType: "CORRECT" | "VOID" | "RESTORE";
  onSuccess: () => void;
}

export function CorrectResultModal({
  isOpen,
  onClose,
  resultId,
  studentName,
  examTitle,
  currentMarks,
  maximumMarks,
  currentStatus,
  actionType,
  onSuccess,
}: CorrectResultModalProps) {
  const [rawMarks, setRawMarks] = useState<number>(currentMarks);
  const [reason, setReason] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const isCorrection = actionType === "CORRECT";
  const isVoid = actionType === "VOID";
  const reasonPresets = REASON_PRESETS[actionType];

  useEffect(() => {
    if (!isOpen) return;
    setRawMarks(currentMarks);
    setReason("");
    setError(null);
    setSuccessMsg(null);
  }, [isOpen, currentMarks, actionType]);

  const modalTitle = isCorrection
    ? "Administrative Result Mark Correction"
    : isVoid
    ? "Void & Exclude Examination Result"
    : "Reactivate Examination Result";

  const modalDescription = isCorrection
    ? "Modify the student's official score. Percentage and grade will be recalculated automatically. An immutable audit record will be logged."
    : isVoid
    ? "Voiding excludes this attempt and score from all leaderboards, pass rates, and official analytics without physical deletion."
    : "Reactivate this examination result to ACTIVE status and re-include it in official academic metrics.";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length < 3) {
      setError("Please provide a justification reason (minimum 3 characters).");
      return;
    }

    if (isCorrection) {
      if (rawMarks < 0 || rawMarks > maximumMarks || isNaN(rawMarks)) {
        setError(`Score must be between 0 and ${maximumMarks}.`);
        return;
      }
    }

    try {
      setIsLoading(true);
      const res = await fetch(`/api/results/${resultId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: actionType,
          ...(isCorrection ? { rawMarks } : {}),
          reason: trimmedReason,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to update exam result.");
        setIsLoading(false);
        return;
      }

      setSuccessMsg(data.message || "Result updated successfully.");
      setIsLoading(false);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 500);
    } catch {
      setError("Network error. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      description={modalDescription}
    >
      {error && (
        <div className="mb-4 rounded-control bg-danger-bg border border-danger-border p-3 flex items-start space-x-2 text-body-sm text-danger-fg font-medium">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-danger-fg" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 rounded-control bg-success-bg border border-success-border p-3 flex items-start space-x-2 text-body-sm text-success-fg font-medium">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-success-fg" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Context Summary */}
        <div className="p-3.5 rounded-control bg-surface-sunken border border-ink-200 text-body-sm space-y-1.5">
          <div className="flex justify-between">
            <span className="text-ink-500">Student:</span>
            <strong className="text-ink-900 font-bold">{studentName}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-500">Exam:</span>
            <span className="text-ink-900 font-semibold">{examTitle}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-500">Current Score:</span>
            <span className="font-mono font-bold text-brand-700">
              {currentMarks} / {maximumMarks} ({((currentMarks / maximumMarks) * 100).toFixed(1)}%)
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-500">Current Status:</span>
            <span
              className={`px-2 py-0.5 rounded text-label font-bold ${
                currentStatus === "ACTIVE"
                  ? "bg-success-bg text-success-fg"
                  : "bg-danger-bg text-danger-fg"
              }`}
            >
              {currentStatus}
            </span>
          </div>
        </div>

        {/* Correction Marks Input */}
        {isCorrection && (
          <div className="space-y-1.5">
            <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
              Corrected Official Marks (Out of {maximumMarks}) *
            </label>
            <input
              type="number"
              step="0.25"
              min="0"
              max={maximumMarks}
              value={rawMarks}
              onChange={(e) => {
                const next = parseFloat(e.target.value);
                setRawMarks(Number.isNaN(next) ? 0 : next);
              }}
              className="h-11 w-full rounded-control border border-ink-300 bg-surface-raised px-3.5 font-mono text-body font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
              required
              disabled={isLoading}
            />
            <p className="text-body-sm text-ink-500">
              New percentage will be:{" "}
              <strong>{((rawMarks / Math.max(1, maximumMarks)) * 100).toFixed(2)}%</strong>
            </p>
          </div>
        )}

        {/* Void Warning */}
        {isVoid && (
          <div className="p-3.5 rounded-control border border-danger-border bg-danger-bg text-body-sm text-danger-fg space-y-1">
            <div className="font-bold flex items-center">
              <ShieldAlert className="h-4 w-4 mr-1 text-danger-fg" />
              Confirmation Notice
            </div>
            <p className="text-body-sm text-danger-fg">
              Voiding will exclude this attempt from pass rates, leaderboards, and report cards. The attempt and historical answers remain completely auditable.
            </p>
          </div>
        )}

        {/* Mandatory Reason */}
        <div className="space-y-2">
          <label className="block text-body-sm font-bold text-ink-700 uppercase tracking-wider">
            Mandatory Justification Reason *
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick reason suggestions">
            {reasonPresets.map((preset) => {
              const isSelected = reason.trim() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={isLoading}
                  onClick={() => setReason(preset)}
                  className={`rounded-control border px-2.5 py-1.5 text-left text-label font-semibold transition-colors duration-fast ease-base disabled:opacity-50 ${
                    isSelected
                      ? "border-brand-600 bg-brand-50 text-brand-700"
                      : "border-ink-200 bg-surface-sunken text-ink-700 hover:border-brand-500 hover:bg-brand-50 hover:text-brand-700"
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
          <textarea
            rows={3}
            placeholder={
              isCorrection
                ? "e.g. Administrative correction of unrecorded student answers due to initial system bug"
                : isVoid
                ? "e.g. Exam invalidated due to approved re-sit or administrative review"
                : "e.g. Reactivating verified attempt"
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-control border border-ink-300 bg-surface-raised p-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
            required
            disabled={isLoading}
          />
        </div>

        {/* Modal Actions */}
        <div className="flex justify-end space-x-2 pt-4 border-t border-ink-100">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            type="submit"
            isLoading={isLoading}
            disabled={isLoading || !reason.trim()}
            className={
              isVoid
                ? "bg-danger-fg hover:bg-danger-fg font-bold"
                : "bg-brand-600 hover:bg-brand-700 font-bold"
            }
          >
            {isCorrection ? (
              <>
                <Edit3 className="h-4 w-4 mr-1.5" />
                Apply Correction
              </>
            ) : isVoid ? (
              <>
                <Ban className="h-4 w-4 mr-1.5" />
                Void Result
              </>
            ) : (
              <>
                <RotateCcw className="h-4 w-4 mr-1.5" />
                Restore Result
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
