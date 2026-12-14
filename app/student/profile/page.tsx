"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  Save,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { ProfilePhoto } from "@/components/student/profile-photo";
import { playSoothingChime } from "@/lib/ui-sound";

interface StudentProfileData {
  student: {
    id: string;
    studentCode: string;
    name: string;
    email: string | null;
    phone: string | null;
    hasAvatar: boolean;
    className: string;
    classNumber: number | null;
    rollNumber: string;
  };
  pendingRequest: {
    requestId: string;
    requested: { name?: string; phone?: string | null; email?: string | null };
    requestedAt: string;
  } | null;
  autoApprove: boolean;
}

export default function StudentProfilePage() {
  const router = useRouter();
  const [data, setData] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "pending" | "err"; text: string } | null>(
    null
  );

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/student/profile");
      const json = await res.json();
      if (res.ok && json.success) {
        setData(json);
        setName(json.student.name || "");
        setPhone(json.student.phone || "");
        setEmail(json.student.email || "");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, email }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not submit profile update.");
      }
      playSoothingChime("success");
      setData(json);
      setFeedback({
        kind: json.status === "APPROVED" ? "ok" : "pending",
        text: json.message,
      });
      if (json.status === "APPROVED") {
        router.refresh();
      }
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not save profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [changingPin, setChangingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(oldPin) || !/^\d{4}$/.test(newPin)) {
      setPinMsg({ kind: "err", text: "Both current and new PINs must be 4 digits." });
      return;
    }
    if (newPin !== confirmPin) {
      setPinMsg({ kind: "err", text: "New PIN and confirmation do not match." });
      return;
    }
    setChangingPin(true);
    setPinMsg(null);
    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "change_pin", oldPin, newPin }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not change PIN.");
      }
      playSoothingChime("success");
      setOldPin("");
      setNewPin("");
      setConfirmPin("");
      setPinMsg({ kind: "ok", text: json.message || "PIN updated!" });
    } catch (err) {
      setPinMsg({ kind: "err", text: err instanceof Error ? err.message : "Failed to update PIN." });
    } finally {
      setChangingPin(false);
    }
  }

  if (loading || !data) {
    return <LoadingState label="Loading your profile settings..." />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/student"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Dashboard
        </Link>
        <h1 className="text-title-lg font-extrabold text-ink-900 tracking-tight">
          My Profile &amp; Photo Settings
        </h1>
        <p className="text-body-sm text-ink-500 mt-1">
          Upload your profile photograph or update your name, mobile number, and email address.
        </p>
      </div>

      {/* Photo & Academic Identity */}
      <Card>
        <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-3">
            <div>
              <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
                {data.student.className} · Roll {data.student.rollNumber} · {data.student.studentCode}
              </p>
              <h2 className="text-title-sm font-extrabold text-ink-900 mt-0.5">
                {data.student.name}
              </h2>
            </div>
            <ProfilePhoto editable size="lg" fallbackSeed={data.student.name} />
          </div>
          <Badge variant={data.autoApprove ? "success" : "info"}>
            {data.autoApprove ? "Auto-Approve Active" : "Admin Review Required"}
          </Badge>
        </CardContent>
      </Card>

      {/* Pending Change Banner */}
      {data.pendingRequest && (
        <Card className="bg-surface-sunken">
          <CardContent className="p-4 flex items-start gap-3">
            <Clock className="h-5 w-5 text-warning-fg shrink-0 mt-0.5" />
            <div className="text-body-sm space-y-1">
              <p className="font-bold text-ink-900">
                Pending Admin Approval (Submitted{" "}
                {new Date(data.pendingRequest.requestedAt).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                })}
                )
              </p>
              <p className="text-ink-600">
                Requested:{" "}
                {data.pendingRequest.requested.name
                  ? `Name → ${data.pendingRequest.requested.name} `
                  : ""}
                {data.pendingRequest.requested.phone !== undefined
                  ? `· Mobile → ${data.pendingRequest.requested.phone || "Removed"} `
                  : ""}
                {data.pendingRequest.requested.email !== undefined
                  ? `· Email → ${data.pendingRequest.requested.email || "Removed"}`
                  : ""}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Edit Name / Phone / Email Form */}
      <Card>
        <CardHeader className="p-5 pb-2">
          <CardTitle className="text-body-md font-bold text-ink-900">
            Update Contact &amp; Name
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            {feedback && (
              <div
                className={`rounded-control p-3 text-body-sm font-medium flex items-center gap-2 ${
                  feedback.kind === "err"
                    ? "bg-danger-bg text-danger-fg"
                    : feedback.kind === "ok"
                    ? "bg-success-bg text-success-fg"
                    : "bg-warning-bg text-warning-fg"
                }`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-label font-semibold text-ink-700 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" /> Full Name
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                maxLength={80}
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-label font-semibold text-ink-700 flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" /> Mobile Number (for WhatsApp &amp; alerts)
              </label>
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
              />
            </div>

            <div className="space-y-1">
              <label className="text-label font-semibold text-ink-700 flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> Email Address
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
              />
            </div>

            <Button type="submit" isLoading={saving} className="w-full sm:w-auto">
              <Save className="h-4 w-4 mr-1.5" />
              {data.autoApprove ? "Save Profile Changes" : "Request Profile Update"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Change 4-Digit Login PIN */}
      <Card>
        <CardHeader className="p-5 pb-2">
          <CardTitle className="text-body-md font-bold text-ink-900">
            Security · Change 4-Digit Login PIN
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={handlePinSubmit} className="space-y-4">
            {pinMsg && (
              <div
                className={`rounded-control p-3 text-body-sm font-medium ${
                  pinMsg.kind === "err" ? "bg-danger-bg text-danger-fg" : "bg-success-bg text-success-fg"
                }`}
              >
                {pinMsg.text}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-label font-semibold text-ink-700">Old 4-Digit PIN</label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={oldPin}
                  onChange={(e) => setOldPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-label font-semibold text-ink-700">New 4-Digit PIN</label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-label font-semibold text-ink-700">Confirm New PIN</label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  required
                />
              </div>
            </div>
            <Button type="submit" isLoading={changingPin} variant="secondary">
              Update Login PIN
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
