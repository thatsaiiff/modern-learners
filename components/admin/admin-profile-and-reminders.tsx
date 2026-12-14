"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Check,
  CheckCircle2,
  FileText,
  ImageOff,
  Loader2,
  MessageCircle,
  Send,
  Settings2,
  UserCheck,
  X,
} from "lucide-react";
import { SymbioteToggle } from "@/components/ui/symbiote-toggle";
import { useToast } from "@/components/ui/toast";
import { AdminStatusPill, AdminTabs } from "@/components/admin/v3-ui";

export interface ProfileRequestItem {
  requestId: string;
  studentId: string;
  studentCode: string;
  className: string;
  rollNumber: string;
  current: { name: string; phone: string | null; email: string | null };
  requested: { name?: string; phone?: string | null; email?: string | null };
  requestedAt: string;
}

export type ReminderCategory =
  | "MISSING_PHOTO"
  | "MISSING_SYLLABUS"
  | "PENDING_HOMEWORK"
  | "MONTHLY_REPORT";

export interface WhatsAppStatusView {
  enabled: boolean;
  monthlyUsed: number;
  monthlyLimit: number;
  remaining: number;
  monthKey: string;
  tokenConfigured: boolean;
  phoneNumberIdConfigured: boolean;
  phoneNumberId: string | null;
  templateName: string | null;
  adminAlertPhone: string;
}

export interface ReminderTarget {
  studentId: string;
  studentCode: string;
  name: string;
  className: string;
  rollNumber: string;
  phone: string | null;
  whatsappUrl: string | null;
}

export interface WhatsAppDeliveryLogView {
  id: string;
  noticeId: string;
  metaMessageId: string | null;
  recipient: string;
  recipientName: string;
  subject: string;
  status: "SENT" | "FAILED";
  templateName: string | null;
  error: string | null;
  createdAt: string;
}

export function useStudentOpsData() {
  const toast = useToast();
  const [requests, setRequests] = useState<ProfileRequestItem[]>([]);
  const [autoApprove, setAutoApprove] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [waLogs, setWaLogs] = useState<WhatsAppDeliveryLogView[]>([]);
  const [templates, setTemplates] = useState<Record<ReminderCategory, string>>({
    MISSING_PHOTO: "",
    MISSING_SYLLABUS: "",
    PENDING_HOMEWORK: "",
    MONTHLY_REPORT: "",
  });
  const [targetsByCat, setTargetsByCat] = useState<Record<ReminderCategory, ReminderTarget[]>>({
    MISSING_PHOTO: [],
    MISSING_SYLLABUS: [],
    PENDING_HOMEWORK: [],
    MONTHLY_REPORT: [],
  });
  const [waStatus, setWaStatus] = useState<WhatsAppStatusView | null>(null);
  const [phoneNumberIdInput, setPhoneNumberIdInput] = useState("");
  const [templateNameInput, setTemplateNameInput] = useState("");
  const [savingWaConfig, setSavingWaConfig] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [dispatchConfirmed, setDispatchConfirmed] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [reqRes, remRes] = await Promise.all([
        fetch("/api/admin/profile-requests"),
        fetch("/api/admin/reminders"),
      ]);
      if (reqRes.ok) {
        const rJson = await reqRes.json();
        setRequests(rJson.requests || []);
        setAutoApprove(rJson.autoApprove !== false);
      }
      if (remRes.ok) {
        const remJson = await remRes.json();
        if (remJson.templates) setTemplates(remJson.templates);
        if (remJson.targets) setTargetsByCat(remJson.targets);
        if (Array.isArray(remJson.whatsappLogs)) setWaLogs(remJson.whatsappLogs);
        if (remJson.whatsappStatus) {
          setWaStatus(remJson.whatsappStatus);
          setPhoneNumberIdInput(remJson.whatsappStatus.phoneNumberId || "");
          setTemplateNameInput(remJson.whatsappStatus.templateName || "");
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function toggleAutoApprove(next: boolean) {
    setAutoApprove(next);
    const res = await fetch("/api/admin/profile-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ autoApprove: next }),
    });
    if (res.ok) {
      toast.success(
        next ? "Auto-approve enabled for student profile updates" : "Admin approval required for profile changes",
      );
    }
  }

  async function resolveRequest(requestId: string, decision: "APPROVE" | "REJECT") {
    setBusyId(requestId);
    try {
      const res = await fetch("/api/admin/profile-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, decision }),
      });
      if (res.ok) {
        toast.success(decision === "APPROVE" ? "Profile update approved" : "Profile update rejected");
        void loadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function toggleWhatsAppGlobal(next: boolean) {
    setWaStatus((prev) => (prev ? { ...prev, enabled: next } : prev));
    const res = await fetch("/api/admin/reminders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    });
    if (res.ok) {
      const j = await res.json();
      if (j.whatsappStatus) setWaStatus(j.whatsappStatus);
      toast.success(next ? "WhatsApp automation active" : "All WhatsApp notifications paused");
    }
  }

  async function saveWhatsAppCloudConfig() {
    setSavingWaConfig(true);
    try {
      const res = await fetch("/api/admin/reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumberId: phoneNumberIdInput.trim(),
          templateName: templateNameInput.trim(),
        }),
      });
      if (res.ok) {
        const j = await res.json();
        if (j.whatsappStatus) setWaStatus(j.whatsappStatus);
        toast.success("Meta WhatsApp Cloud API settings saved");
      }
    } finally {
      setSavingWaConfig(false);
    }
  }

  async function queueCategoryReminders(category: ReminderCategory) {
    setSendingReminders(true);
    setDispatchConfirmed(null);
    try {
      const res = await fetch("/api/admin/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          template: templates[category],
          force: true,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const msg = `Queued ${json.queued} reminder(s)${
          json.whatsappGatewayConfigured ? " via Cloud API" : " for manual links"
        }`;
        setDispatchConfirmed(msg);
        toast.success(msg);
        void loadAll();
      } else {
        throw new Error(json.error || "Failed to send reminders");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not queue reminders");
    } finally {
      setSendingReminders(false);
    }
  }

  async function runAllAutomations() {
    setSendingReminders(true);
    setDispatchConfirmed(null);
    try {
      const res = await fetch("/api/admin/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_all" }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const s = json.summary || {};
        const totalQ =
          Number(s.syllabus?.queued || 0) +
          Number(s.homework?.queued || 0) +
          Number(s.photo?.queued || 0) +
          Number(s.monthly?.queued || 0);
        const msg = `Campaign run complete: ${totalQ} dispatch(es) queued`;
        setDispatchConfirmed(msg);
        toast.success(msg);
        void loadAll();
      } else {
        throw new Error(json.error || "Automation run failed");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not run automations");
    } finally {
      setSendingReminders(false);
    }
  }

  return {
    loading,
    requests,
    autoApprove,
    busyId,
    waLogs,
    templates,
    setTemplates,
    targetsByCat,
    waStatus,
    phoneNumberIdInput,
    setPhoneNumberIdInput,
    templateNameInput,
    setTemplateNameInput,
    savingWaConfig,
    sendingReminders,
    dispatchConfirmed,
    toggleAutoApprove,
    resolveRequest,
    toggleWhatsAppGlobal,
    saveWhatsAppCloudConfig,
    queueCategoryReminders,
    runAllAutomations,
  };
}

/** V4 Profile Requests Workspace (separated from Directory per Figma 27-512 / 27-682) */
export function AdminProfileRequestsPanel({
  requests,
  autoApprove,
  busyId,
  onToggleAutoApprove,
  onResolveRequest,
}: {
  requests: ProfileRequestItem[];
  autoApprove: boolean;
  busyId: string | null;
  onToggleAutoApprove: (next: boolean) => Promise<void>;
  onResolveRequest: (id: string, decision: "APPROVE" | "REJECT") => Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <div className="ml-adm-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-[var(--adm-ink)]">
              Profile update requests ({requests.length})
            </h2>
          </div>
          <p className="text-[12px] text-[var(--adm-muted)]">
            Approve or reject student name, phone, and email updates, or enable automatic approval.
          </p>
        </div>
        <div className="flex items-center gap-3 self-end sm:self-center">
          <span className="text-[12px] font-semibold text-[var(--adm-ink)]">Auto-approve</span>
          <SymbioteToggle
            checked={autoApprove}
            onChange={(v: boolean) => void onToggleAutoApprove(v)}
            ariaLabel="Auto-approve student profile changes"
          />
        </div>
      </div>

      <div className="ml-adm-card overflow-hidden">
        {requests.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1.5">
            <CheckCircle2 className="h-7 w-7 mx-auto text-[var(--adm-muted)]" aria-hidden="true" />
            <p className="text-[14px] font-semibold text-[var(--adm-ink)]">Queue is clear</p>
            <p className="text-[12px] text-[var(--adm-muted)]">
              No pending student profile change requests right now.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--adm-divider)]">
            {requests.map((r) => (
              <div
                key={r.requestId}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-[var(--adm-ink)]">
                      {r.current.name}
                    </span>
                    <AdminStatusPill>{r.className}</AdminStatusPill>
                    <span className="text-[11px] font-mono text-[var(--adm-muted)] tabular-nums">
                      Roll {r.rollNumber}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--adm-muted)] space-y-0.5">
                    {r.requested.name && (
                      <p>
                        Name: <span className="line-through opacity-75">{r.current.name}</span>{" "}
                        <span className="text-[var(--adm-gold)] font-semibold">→ {r.requested.name}</span>
                      </p>
                    )}
                    {r.requested.phone !== undefined && (
                      <p>
                        Phone: <span className="opacity-75">{r.current.phone || "None"}</span>{" "}
                        <span className="text-[var(--adm-gold)] font-semibold">
                          → {r.requested.phone || "Removed"}
                        </span>
                      </p>
                    )}
                    {r.requested.email !== undefined && (
                      <p>
                        Email: <span className="opacity-75">{r.current.email || "None"}</span>{" "}
                        <span className="text-[var(--adm-gold)] font-semibold">
                          → {r.requested.email || "Removed"}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === r.requestId}
                    onClick={() => void onResolveRequest(r.requestId, "APPROVE")}
                    className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
                  >
                    {busyId === r.requestId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.requestId}
                    onClick={() => void onResolveRequest(r.requestId, "REJECT")}
                    aria-label={`Reject profile request for ${r.current.name}`}
                    className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1 px-3.5 text-[12px]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const REMINDER_CATEGORIES: Array<{ id: ReminderCategory; label: string }> = [
  { id: "PENDING_HOMEWORK", label: "Pending homework (Roll + PIN)" },
  { id: "MONTHLY_REPORT", label: "Monthly report" },
  { id: "MISSING_SYLLABUS", label: "Missing syllabus" },
  { id: "MISSING_PHOTO", label: "Missing photo" },
];

/** V4 WhatsApp & Messaging Workspace (Campaign Review · Templates · Delivery Logs · Settings) */
export function AdminWhatsAppWorkspace({
  waStatus,
  targetsByCat,
  templates,
  setTemplates,
  waLogs,
  phoneNumberIdInput,
  setPhoneNumberIdInput,
  templateNameInput,
  setTemplateNameInput,
  savingWaConfig,
  sendingReminders,
  dispatchConfirmed,
  onToggleWhatsAppGlobal,
  onSaveWhatsAppCloudConfig,
  onQueueCategory,
  onRunAllAutomations,
}: {
  waStatus: WhatsAppStatusView | null;
  targetsByCat: Record<ReminderCategory, ReminderTarget[]>;
  templates: Record<ReminderCategory, string>;
  setTemplates: React.Dispatch<React.SetStateAction<Record<ReminderCategory, string>>>;
  waLogs: WhatsAppDeliveryLogView[];
  phoneNumberIdInput: string;
  setPhoneNumberIdInput: (v: string) => void;
  templateNameInput: string;
  setTemplateNameInput: (v: string) => void;
  savingWaConfig: boolean;
  sendingReminders: boolean;
  dispatchConfirmed: string | null;
  onToggleWhatsAppGlobal: (next: boolean) => Promise<void>;
  onSaveWhatsAppCloudConfig: () => Promise<void>;
  onQueueCategory: (cat: ReminderCategory) => Promise<void>;
  onRunAllAutomations: () => Promise<void>;
}) {
  const [subView, setSubView] = useState<"campaigns" | "templates" | "logs" | "settings">("campaigns");
  const [activeCategory, setActiveCategory] = useState<ReminderCategory>("PENDING_HOMEWORK");

  const activeTargets = targetsByCat[activeCategory] || [];
  const totalQueuedTargets = REMINDER_CATEGORIES.reduce(
    (sum, c) => sum + (targetsByCat[c.id]?.length ?? 0),
    0,
  );

  return (
    <div className="space-y-4">
      <div className="ml-adm-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-[var(--adm-ink)]">
              WhatsApp messaging &amp; automation
            </h2>
            <AdminStatusPill tone={waStatus?.enabled === false ? "danger" : "success"}>
              {waStatus?.enabled === false ? "Paused" : "Active"}
            </AdminStatusPill>
          </div>
          <p className="text-[12px] text-[var(--adm-muted)] tabular-nums">
            {waStatus?.monthlyUsed ?? 0} / {waStatus?.monthlyLimit ?? 1000} free monthly dispatches used · Alerts sent to {waStatus?.adminAlertPhone ?? "7686870870"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dispatchConfirmed && (
            <AdminStatusPill tone="success">{dispatchConfirmed}</AdminStatusPill>
          )}
          <button
            type="button"
            disabled={sendingReminders}
            onClick={() => void onRunAllAutomations()}
            className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12px]"
          >
            {sendingReminders && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>Run auto campaign</span>
          </button>
          <button
            type="button"
            disabled={sendingReminders}
            onClick={() => void onQueueCategory(activeCategory)}
            className="ml-adm-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[12px]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Send to {activeTargets.length}</span>
          </button>
        </div>
      </div>

      <AdminTabs
        activeId={subView}
        onChange={(id) => setSubView(id as typeof subView)}
        tabs={[
          { id: "campaigns", label: "Campaign review", count: totalQueuedTargets },
          { id: "templates", label: "Message templates", count: REMINDER_CATEGORIES.length },
          { id: "logs", label: "Delivery logs", count: waLogs.length },
          { id: "settings", label: "Automation settings" },
        ]}
      />

      {subView === "campaigns" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {REMINDER_CATEGORIES.map((cat) => {
              const count = targetsByCat[cat.id]?.length ?? 0;
              const selected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`ml-adm-card p-3.5 text-left transition-colors ${
                    selected
                      ? "border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)]"
                      : "hover:bg-[var(--adm-elevated)]"
                  }`}
                >
                  <p className="text-[11px] font-medium text-[var(--adm-muted)]">{cat.label}</p>
                  <p className="text-[22px] font-bold text-[var(--adm-ink)] tabular-nums mt-1">
                    {count}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="ml-adm-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--adm-divider)] px-4 py-3">
              <h3 className="text-[14px] font-bold text-[var(--adm-ink)]">
                Target audience ({activeTargets.length})
              </h3>
              <button
                type="button"
                onClick={() => setSubView("templates")}
                className="text-[12px] font-semibold text-[var(--adm-gold)] hover:underline"
              >
                Edit message template →
              </button>
            </div>
            {activeTargets.length === 0 ? (
              <div className="py-10 px-4 text-center text-[13px] text-[var(--adm-muted)]">
                All active students are up to date in this category.
              </div>
            ) : (
              <div className="divide-y divide-[var(--adm-divider)]">
                {activeTargets.map((t) => (
                  <div
                    key={t.studentId}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[var(--adm-ink)] truncate">
                        {t.name}
                      </p>
                      <p className="text-[12px] text-[var(--adm-muted)]">
                        {t.className} · {t.rollNumber} · {t.phone || "No mobile"}
                      </p>
                    </div>
                    {t.whatsappUrl ? (
                      <a
                        href={t.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-adm-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-3 text-[12px] shrink-0"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-[var(--adm-success-fg)]" aria-hidden="true" />
                        <span>Open chat</span>
                      </a>
                    ) : (
                      <AdminStatusPill>
                        <ImageOff className="h-3 w-3 mr-1 inline" aria-hidden="true" />
                        No phone
                      </AdminStatusPill>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subView === "templates" && (
        <div className="ml-adm-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
            <h3 className="text-[14px] font-bold text-[var(--adm-ink)]">
              Reminder templates
            </h3>
          </div>
          <div className="space-y-4">
            {REMINDER_CATEGORIES.map((cat) => (
              <div key={cat.id} className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--adm-ink)]">
                  {cat.label} <span className="text-[var(--adm-muted)]">(supports {"{name}"})</span>
                </label>
                <textarea
                  rows={2}
                  value={templates[cat.id]}
                  onChange={(e) =>
                    setTemplates((prev) => ({ ...prev, [cat.id]: e.target.value }))
                  }
                  className="w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3 py-2 text-[13px] text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === "logs" && (
        <div className="ml-adm-card overflow-hidden">
          <div className="border-b border-[var(--adm-divider)] px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-bold text-[var(--adm-ink)]">
                WhatsApp delivery ledger
              </h3>
              <p className="text-[11px] text-[var(--adm-muted)]">
                Admin-only Meta Cloud API log (message IDs are isolated from students).
              </p>
            </div>
            <AdminStatusPill>{waLogs.length} entries</AdminStatusPill>
          </div>
          {waLogs.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--adm-muted)]">
              No Meta Cloud API WhatsApp dispatches logged yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--adm-divider)]">
              {waLogs.map((log) => (
                <div key={log.id} className="px-4 py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--adm-ink)]">
                      {log.recipientName}{" "}
                      <span className="text-[12px] font-normal text-[var(--adm-muted)]">
                        ({log.recipient})
                      </span>
                    </span>
                    <AdminStatusPill tone={log.status === "SENT" ? "success" : "danger"}>
                      {log.status}
                    </AdminStatusPill>
                  </div>
                  <p className="text-[12px] text-[var(--adm-muted)] truncate">{log.subject}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--adm-muted)]">
                    <span className="font-mono truncate max-w-[280px]">
                      Msg ID: {log.metaMessageId || "N/A"}
                    </span>
                    <span className="tabular-nums">
                      {new Date(log.createdAt).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  {log.error && (
                    <p className="text-[11px] text-[var(--adm-danger-fg)] truncate">{log.error}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subView === "settings" && (
        <div className="ml-adm-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--adm-divider)] pb-3.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
                <h3 className="text-[14px] font-bold text-[var(--adm-ink)]">
                  Global WhatsApp Cloud dispatch
                </h3>
              </div>
              <p className="text-[12px] text-[var(--adm-muted)]">
                Pause or resume automated notifications across homework, syllabus, and monthly reports.
              </p>
            </div>
            <SymbioteToggle
              checked={waStatus?.enabled !== false}
              onChange={(v: boolean) => void onToggleWhatsAppGlobal(v)}
              ariaLabel="Enable or stop all WhatsApp notifications"
            />
          </div>

          {waStatus && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[var(--adm-muted)]">Monthly free quota usage</span>
                <span className="font-semibold text-[var(--adm-ink)] tabular-nums">
                  {waStatus.monthlyUsed} / {waStatus.monthlyLimit}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--adm-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--adm-gold)] transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((waStatus.monthlyUsed / waStatus.monthlyLimit) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <input
              value={phoneNumberIdInput}
              onChange={(e) => setPhoneNumberIdInput(e.target.value)}
              placeholder="Meta Phone Number ID"
              className="h-11 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3 text-[13px] text-[var(--adm-ink)] placeholder:text-[var(--adm-muted)] focus:border-[var(--adm-gold)] focus:outline-none"
            />
            <input
              value={templateNameInput}
              onChange={(e) => setTemplateNameInput(e.target.value)}
              placeholder="Template Name (optional)"
              className="h-11 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-bg)] px-3 text-[13px] text-[var(--adm-ink)] placeholder:text-[var(--adm-muted)] focus:border-[var(--adm-gold)] focus:outline-none"
            />
            <button
              type="button"
              disabled={savingWaConfig}
              onClick={() => void onSaveWhatsAppCloudConfig()}
              className="ml-adm-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 text-[13px]"
            >
              {savingWaConfig && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Save Meta ID</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Backwards-compatible wrapper */
export function AdminProfileRequestsAndReminders() {
  const ops = useStudentOpsData();
  return (
    <div className="space-y-4">
      <AdminProfileRequestsPanel
        requests={ops.requests}
        autoApprove={ops.autoApprove}
        busyId={ops.busyId}
        onToggleAutoApprove={ops.toggleAutoApprove}
        onResolveRequest={ops.resolveRequest}
      />
      <AdminWhatsAppWorkspace
        waStatus={ops.waStatus}
        targetsByCat={ops.targetsByCat}
        templates={ops.templates}
        setTemplates={ops.setTemplates}
        waLogs={ops.waLogs}
        phoneNumberIdInput={ops.phoneNumberIdInput}
        setPhoneNumberIdInput={ops.setPhoneNumberIdInput}
        templateNameInput={ops.templateNameInput}
        setTemplateNameInput={ops.setTemplateNameInput}
        savingWaConfig={ops.savingWaConfig}
        sendingReminders={ops.sendingReminders}
        dispatchConfirmed={ops.dispatchConfirmed}
        onToggleWhatsAppGlobal={ops.toggleWhatsAppGlobal}
        onSaveWhatsAppCloudConfig={ops.saveWhatsAppCloudConfig}
        onQueueCategory={ops.queueCategoryReminders}
        onRunAllAutomations={ops.runAllAutomations}
      />
    </div>
  );
}
