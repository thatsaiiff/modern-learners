"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";
import { PrintableReportCard } from "@/components/report/printable-report-card";
import { ReportCardData } from "@/lib/services/report.service";

export default function AdminStudentReportCardPage() {
  const toast = useToast();
  const params = useParams();
  const studentId = params.id as string;

  const [reportData, setReportData] = useState<ReportCardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Remark Modal
  const [isRemarkModalOpen, setIsRemarkModalOpen] = useState(false);
  const [remarkText, setRemarkText] = useState("");
  const [isSavingRemark, setIsSavingRemark] = useState(false);
  const [remarkSuccess, setRemarkSuccess] = useState<string | null>(null);

  const loadReportCard = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`/api/reports/student/${studentId}/card`);
      const data = await res.json();
      if (data.success) {
        setReportData(data.reportCard);
        setRemarkText(data.reportCard.teacherRemark?.remark || "");
      } else {
        setErrorMsg(data.error || "Failed to load report card.");
      }
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setIsLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadReportCard();
  }, [loadReportCard]);

  const handleSaveRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportData) return;

    try {
      setIsSavingRemark(true);
      setRemarkSuccess(null);

      const res = await fetch(`/api/reports/student/${studentId}/remark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: reportData.student.sessionName,
          remark: remarkText.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        // A remark the user typed is not lost on failure, so this is a toast and
        // not a modal: the modal stays open with the text still in it.
        toast.error("Could not save remarks", data.error || "Please try again.");
        setIsSavingRemark(false);
        return;
      }

      setRemarkSuccess("Remarks updated successfully.");
      setIsSavingRemark(false);
      setTimeout(() => {
        setIsRemarkModalOpen(false);
        loadReportCard();
      }, 1000);
    } catch {
      toast.error("Network error", "Your remark is still here — try again.");
      setIsSavingRemark(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
        <div className="h-10 w-10 border-4 border-brand-600 border-t-transparent rounded-pill animate-spin" />
        <p className="text-body-sm font-semibold text-ink-500">Generating report card...</p>
      </div>
    );
  }

  if (errorMsg || !reportData) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 bg-surface-raised rounded-panel border border-danger-border text-center space-y-4">
        <h3 className="font-bold text-body-md text-ink-900">Report Card Unavailable</h3>
        <p className="text-body-sm text-ink-500">{errorMsg}</p>
        <Link href={`/admin/students/${studentId}`}>
          <Button size="sm" variant="outline">
            Back to Student Profile
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print">
        <Link
          href={`/admin/students/${studentId}`}
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Student Profile
        </Link>
      </div>

      <PrintableReportCard
        data={reportData}
        isAdmin={true}
        onEditRemark={() => setIsRemarkModalOpen(true)}
      />

      {/* Teacher Remark Modal */}
      <Modal
        isOpen={isRemarkModalOpen}
        onClose={() => setIsRemarkModalOpen(false)}
        title="Edit Official Teacher Remarks"
        description={`Student: ${reportData.student.name} • Class: ${reportData.student.className}`}
      >
        <form onSubmit={handleSaveRemark} className="space-y-4">
          {remarkSuccess && (
            <div className="p-3 rounded-control bg-success-bg text-success-fg text-body-sm font-medium flex items-center">
              <CheckCircle2 className="h-4 w-4 mr-1.5 text-success-fg" />
              {remarkSuccess}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-body-sm font-semibold text-ink-700">
              Teacher Qualitative Remarks & Guidance *
            </label>
            <textarea
              rows={4}
              value={remarkText}
              onChange={(e) => setRemarkText(e.target.value)}
              placeholder="e.g. Demonstrates strong conceptual understanding in Physics and Chemistry numericals. Encourage regular practice in Biology diagrams..."
              className="w-full rounded-control border border-ink-300 p-3 text-body-sm text-ink-900 focus:border-brand-600 focus:outline-none"
              required
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsRemarkModalOpen(false)}
              disabled={isSavingRemark}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isSavingRemark} disabled={isSavingRemark}>
              Save Remarks
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
