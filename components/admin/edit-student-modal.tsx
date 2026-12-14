"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle, CheckCircle2 } from "lucide-react";

interface EditStudentModalProps {
  isOpen: boolean;
  studentId: string | null;
  currentName: string;
  studentCode: string;
  rollNumber: string;
  currentPhone?: string | null;
  currentMonthlyFeeAmount?: number | null;
  currentFeesActive?: boolean;
  currentFeeStartDate?: string | null;
  currentFeeNotes?: string | null;
  onClose: () => void;
  onSuccess: (updatedName: string) => void;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return "2026-12-30";
  return iso.slice(0, 10);
}

export function EditStudentModal({
  isOpen,
  studentId,
  currentName,
  studentCode,
  rollNumber,
  currentPhone,
  currentMonthlyFeeAmount,
  currentFeesActive = true,
  currentFeeStartDate,
  currentFeeNotes,
  onClose,
  onSuccess,
}: EditStudentModalProps) {
  const [name, setName] = useState(currentName);
  const [phone, setPhone] = useState(currentPhone || "");
  const [monthlyFeeAmount, setMonthlyFeeAmount] = useState(
    currentMonthlyFeeAmount != null ? String(currentMonthlyFeeAmount) : ""
  );
  const [feesActive, setFeesActive] = useState(currentFeesActive);
  const [feeStartDate, setFeeStartDate] = useState(
    toDateInputValue(currentFeeStartDate)
  );
  const [feeNotes, setFeeNotes] = useState(currentFeeNotes || "");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setName(currentName);
    setPhone(currentPhone || "");
    setMonthlyFeeAmount(
      currentMonthlyFeeAmount != null ? String(currentMonthlyFeeAmount) : ""
    );
    setFeesActive(currentFeesActive);
    setFeeStartDate(toDateInputValue(currentFeeStartDate));
    setFeeNotes(currentFeeNotes || "");
    setError(null);
    setSuccessMsg(null);
  }, [
    currentName,
    currentPhone,
    currentMonthlyFeeAmount,
    currentFeesActive,
    currentFeeStartDate,
    currentFeeNotes,
    isOpen,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) return;
    setError(null);
    setSuccessMsg(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Student name is required.");
      return;
    }

    const trimmedFee = monthlyFeeAmount.trim();
    const parsedFee = trimmedFee === "" ? null : Number(trimmedFee);
    if (parsedFee !== null && (Number.isNaN(parsedFee) || parsedFee < 0)) {
      setError("Monthly tuition fee must be 0 or higher.");
      return;
    }

    try {
      setIsLoading(true);
      const res = await fetch(`/api/students/${studentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          phone: phone.trim() || null,
          monthlyFeeAmount: parsedFee,
          feesActive,
          feeStartDate: feeStartDate || "2026-12-30",
          feeNotes: feeNotes.trim() || null,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.error || "Failed to update student name.");
        setIsLoading(false);
        return;
      }

      setSuccessMsg("Student name updated successfully.");
      setIsLoading(false);
      onSuccess(trimmedName);
      setTimeout(() => {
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
      title="Edit Student & Fee Settings"
      description="Update student details and monthly tuition fee settings. Permanent Student ID and roll number remain protected."
    >
      {error && (
        <div className="mb-4 rounded-base bg-danger-bg border border-danger-border p-3 flex items-start space-x-2 text-body-sm text-danger-fg">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 rounded-base bg-success-bg border border-success-border p-3 flex items-start space-x-2 text-body-sm text-success-fg">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Read-Only Protected Metadata */}
        <div className="grid grid-cols-2 gap-3 p-3 rounded-control bg-surface-sunken border border-ink-200 text-body-sm">
          <div>
            <span className="text-body-sm text-ink-500 font-medium block">Permanent ID</span>
            <span className="font-mono font-bold text-brand-700">{studentCode || "—"}</span>
          </div>
          <div>
            <span className="text-body-sm text-ink-500 font-medium block">Roll Number</span>
            <span className="font-mono font-bold text-ink-900">{rollNumber || "—"}</span>
          </div>
        </div>

        {/* Editable Name */}
        <Input
          label="Student Full Name *"
          placeholder="e.g. Rahul Sharma"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={isLoading}
          required
        />

        {/* Optional Phone */}
        <Input
          label="Contact Phone (Optional)"
          placeholder="e.g. 9876543210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          disabled={isLoading}
        />

        {/* Monthly Tuition Fee Configuration */}
        <div className="space-y-3 rounded-control border border-ink-200 bg-surface-sunken/70 p-3.5">
          <p className="text-label font-bold uppercase tracking-wider text-ink-700">
            Monthly Tuition Fee (Due 30th of each month)
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Monthly Fee (INR)"
              type="number"
              min="0"
              step="1"
              placeholder="e.g. 2500"
              value={monthlyFeeAmount}
              onChange={(e) => setMonthlyFeeAmount(e.target.value)}
              disabled={isLoading}
            />
            <Input
              label="Billing Start Date"
              type="date"
              value={feeStartDate}
              onChange={(e) => setFeeStartDate(e.target.value)}
              disabled={isLoading}
            />
          </div>
          <label className="flex min-h-[44px] items-center gap-2.5 rounded-control border border-ink-200 bg-surface-raised px-3 py-2 text-body-sm font-semibold text-ink-900">
            <input
              type="checkbox"
              checked={feesActive}
              onChange={(e) => setFeesActive(e.target.checked)}
              disabled={isLoading}
            />
            <span>Fee billing active (student can pay via Google Pay / UPI)</span>
          </label>
          <Input
            label="Fee Notes (Optional)"
            placeholder="e.g. Scholarship / batch note"
            value={feeNotes}
            onChange={(e) => setFeeNotes(e.target.value)}
            disabled={isLoading}
          />
        </div>

        <div className="flex justify-end space-x-2 pt-4 border-t border-ink-100">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isLoading} disabled={isLoading || !name.trim()}>
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
