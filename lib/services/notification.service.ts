import type { NoticeChannel, OutboundNotice, Prisma } from "@prisma/client";
import { StudentStatus } from "@prisma/client";
import { createTransport } from "nodemailer";
import prisma from "@/lib/prisma";

const WHATSAPP_ENABLED_KEY = "WHATSAPP_GLOBAL_ENABLED";
const WHATSAPP_USAGE_KEY = "WHATSAPP_MONTHLY_USAGE";
const WHATSAPP_CLOUD_KEY = "WHATSAPP_CLOUD_CONFIG";
const WHATSAPP_MONTHLY_LIMIT = 1000;
const ADMIN_ALERT_WHATSAPP = "+917686870870";

interface MonthlyWhatsAppUsage {
  monthKey: string;
  sentCount: number;
  warned850?: boolean;
  warned950?: boolean;
  warned1000?: boolean;
}

interface WhatsAppCloudConfig {
  phoneNumberId?: string;
  templateName?: string;
  graphVersion?: string;
}

function getCurrentMonthKey(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 7);
}

export interface WhatsAppSystemStatus {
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

export async function getWhatsAppStatus(): Promise<WhatsAppSystemStatus> {
  const monthKey = getCurrentMonthKey();
  const [enabledRow, usageRow, cloudRow] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: WHATSAPP_ENABLED_KEY } }).catch(() => null),
    prisma.systemSetting.findUnique({ where: { key: WHATSAPP_USAGE_KEY } }).catch(() => null),
    prisma.systemSetting.findUnique({ where: { key: WHATSAPP_CLOUD_KEY } }).catch(() => null),
  ]);

  const enabled = enabledRow ? enabledRow.value !== false : true;
  const rawUsage = (usageRow?.value ?? {}) as Partial<MonthlyWhatsAppUsage>;
  const monthlyUsed = rawUsage.monthKey === monthKey ? Number(rawUsage.sentCount || 0) : 0;
  const cloudCfg = (cloudRow?.value ?? {}) as WhatsAppCloudConfig;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || cloudCfg.phoneNumberId?.trim() || null;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim() || cloudCfg.templateName?.trim() || null;
  const tokenConfigured = Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim());

  return {
    enabled,
    monthlyUsed,
    monthlyLimit: WHATSAPP_MONTHLY_LIMIT,
    remaining: Math.max(0, WHATSAPP_MONTHLY_LIMIT - monthlyUsed),
    monthKey,
    tokenConfigured,
    phoneNumberIdConfigured: Boolean(phoneId),
    phoneNumberId: phoneId,
    templateName,
    adminAlertPhone: ADMIN_ALERT_WHATSAPP,
  };
}

export async function updateWhatsAppSettings(input: {
  enabled?: boolean;
  phoneNumberId?: string;
  templateName?: string;
}) {
  if (typeof input.enabled === "boolean") {
    await prisma.systemSetting.upsert({
      where: { key: WHATSAPP_ENABLED_KEY },
      update: { value: input.enabled },
      create: {
        key: WHATSAPP_ENABLED_KEY,
        value: input.enabled,
        description: "Global switch to enable or pause all outbound WhatsApp messages",
      },
    });
  }
  if (input.phoneNumberId !== undefined || input.templateName !== undefined) {
    const existing = await prisma.systemSetting.findUnique({ where: { key: WHATSAPP_CLOUD_KEY } }).catch(() => null);
    const prev = (existing?.value ?? {}) as WhatsAppCloudConfig;
    const next: WhatsAppCloudConfig = {
      ...prev,
      ...(input.phoneNumberId !== undefined ? { phoneNumberId: input.phoneNumberId.trim() } : {}),
      ...(input.templateName !== undefined ? { templateName: input.templateName.trim() } : {}),
    };
    await prisma.systemSetting.upsert({
      where: { key: WHATSAPP_CLOUD_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue },
      create: {
        key: WHATSAPP_CLOUD_KEY,
        value: next as unknown as Prisma.InputJsonValue,
        description: "Meta WhatsApp Cloud API phone number ID & optional template configuration",
      },
    });
  }
  return getWhatsAppStatus();
}

async function sendMetaWhatsAppPayload(params: {
  toE164: string;
  subject: string;
  message: string;
  token: string;
  phoneNumberId: string;
  templateName?: string | null;
  graphVersion?: string;
}) {
  const version = params.graphVersion || process.env.WHATSAPP_GRAPH_VERSION || "v21.0";
  const toDigits = params.toE164.replace(/^\+/, "");
  const cleanMsg = params.message.replace(/\s+/g, " ").trim().slice(0, 900);
  const cleanSubject = params.subject.replace(/\s+/g, " ").trim().slice(0, 120);

  const postToGraph = async (payload: Record<string, unknown>) => {
    const response = await fetch(`https://graph.facebook.com/${version}/${params.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.token}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      return { ok: false as const, status: response.status, errText };
    }
    const parsed = await response.json();
    if (!parsed.messages?.[0]?.id) {
      return { ok: false as const, status: 502, errText: "WhatsApp returned no message ID" };
    }
    return { ok: true as const, messageId: String(parsed.messages[0].id) };
  };

  const textPayload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toDigits,
    type: "text",
    text: {
      preview_url: false,
      body: `${params.subject}\n\n${params.message}`.slice(0, 3800),
    },
  };

  if (params.templateName) {
    const templateRes = await postToGraph({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toDigits,
      type: "template",
      template: {
        name: params.templateName,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: cleanSubject },
              { type: "text", text: cleanMsg },
            ],
          },
        ],
      },
    });
    if (templateRes.ok) return { messageId: templateRes.messageId, usedTemplate: params.templateName };

    // Fallback to free-form text if template is still PENDING approval (#132001 / #132000)
    const fallbackRes = await postToGraph(textPayload);
    if (fallbackRes.ok) return { messageId: fallbackRes.messageId, usedTemplate: null };

    throw new DeliveryError(
      `WhatsApp API HTTP ${templateRes.status}: ${templateRes.errText.slice(0, 140)}`
    );
  }

  const directRes = await postToGraph(textPayload);
  if (!directRes.ok) {
    throw new DeliveryError(
      `WhatsApp API HTTP ${directRes.status}${directRes.errText ? `: ${directRes.errText.slice(0, 140)}` : ""}`
    );
  }
  return { messageId: directRes.messageId, usedTemplate: null };
}

async function recordWhatsAppDeliveryAudit(entry: {
  noticeId: string;
  eventKey: string;
  recipient: string;
  subject: string;
  status: "SENT" | "FAILED";
  metaMessageId: string | null;
  templateName: string | null;
  error?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorRole: "SYSTEM",
        action: "WHATSAPP_MESSAGE_LOG",
        entityType: "OutboundNotice",
        entityId: entry.noticeId,
        newValue: {
          ...entry,
          loggedAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Non-blocking in mocked unit tests or log write edge cases
  }
}

export interface WhatsAppDeliveryLogItem {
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

/**
 * Admin-only WhatsApp delivery log including Meta message IDs (wamid.*).
 * Never expose via student endpoints.
 */
export async function getWhatsAppDeliveryLogs(limit = 50): Promise<WhatsAppDeliveryLogItem[]> {
  try {
    const rows = await prisma.auditLog.findMany({
      where: { action: "WHATSAPP_MESSAGE_LOG" },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    const phones = Array.from(
      new Set(
        rows
          .map((r) => String(((r.newValue ?? {}) as Record<string, unknown>).recipient || ""))
          .filter(Boolean)
          .map((p) => p.slice(-10))
      )
    );
    const students =
      phones.length > 0
        ? await prisma.student
            .findMany({
              where: { phone: { not: null } },
              select: { name: true, phone: true },
            })
            .catch(() => [])
        : [];
    const nameByDigits = new Map<string, string>();
    for (const st of students) {
      if (st.phone) nameByDigits.set(st.phone.replace(/\D/g, "").slice(-10), st.name);
    }
    return rows.map((r) => {
      const nv = (r.newValue ?? {}) as Record<string, unknown>;
      const rec = String(nv.recipient || "");
      const digits = rec.replace(/\D/g, "").slice(-10);
      const matchedName =
        rec === ADMIN_ALERT_WHATSAPP
          ? "Admin Alert (7686870870)"
          : nameByDigits.get(digits) || "Student / Applicant";
      return {
        id: r.id,
        noticeId: String(nv.noticeId || r.entityId || r.id),
        metaMessageId: nv.metaMessageId ? String(nv.metaMessageId) : null,
        recipient: rec,
        recipientName: matchedName,
        subject: String(nv.subject || "WhatsApp Message"),
        status: nv.status === "FAILED" ? "FAILED" : "SENT",
        templateName: nv.templateName ? String(nv.templateName) : null,
        error: nv.error ? String(nv.error) : null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  } catch {
    return [];
  }
}

type Contact = { email: string | null; phone: string | null; whatsappOptIn: boolean };
type Message = { subject: string; message: string };

export function normalizePhone(phone: string) {
  let digits = phone.replace(/[\s().-]/g, "");
  if (/^\d{10}$/.test(digits)) digits = "+91" + digits;
  if (/^91\d{10}$/.test(digits)) digits = "+" + digits;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export async function queueContactNotice(
  tx: Prisma.TransactionClient, eventKey: string, contact: Contact, content: Message
): Promise<string[]> {
  const recipients: { channel: NoticeChannel; recipient: string }[] = [];
  if (contact.email) recipients.push({ channel: "EMAIL", recipient: contact.email.trim().toLowerCase() });
  const phone = contact.whatsappOptIn && contact.phone && normalizePhone(contact.phone);
  if (phone) recipients.push({ channel: "WHATSAPP", recipient: phone });
  const ids: string[] = [];
  for (const { channel, recipient } of recipients) {
    const key = { eventKey, channel, recipient };
    const row = await tx.outboundNotice.upsert({
      where: { eventKey_channel_recipient: key }, create: { ...key, ...content }, update: {}, select: { id: true },
    });
    ids.push(row.id);
  }
  return ids;
}

export async function queueAdminNotice(tx: Prisma.TransactionClient, key: string, content: Message) {
  const admins = process.env.NOTIFICATION_ADMIN_EMAIL
    ? [{ email: process.env.NOTIFICATION_ADMIN_EMAIL }]
    : await tx.user.findMany({ where: { role: "ADMIN", isActive: true, email: { not: null } }, select: { email: true } });
  const ids: string[] = [];
  for (const admin of admins) {
    if (!admin.email || /@(example\.(com|org|net)|[^@]*\.local)$/i.test(admin.email)) continue;
    ids.push(...await queueContactNotice(tx, key + ":admin", { email: admin.email, phone: null, whatsappOptIn: false }, content));
  }
  return ids;
}

export async function queueFeeNotification(tx: Prisma.TransactionClient, input: {
  paymentId: string; studentId: string; event: "SUBMITTED" | "APPROVED" | "REJECTED"; detail: string; eventKey?: string;
}) {
  const student = await tx.student.findUniqueOrThrow({
    where: { id: input.studentId }, select: { name: true, email: true, phone: true, whatsappOptIn: true },
  });
  const key = `fee:${input.paymentId}:${input.event}:${input.eventKey ?? ""}`;
  const subject = { SUBMITTED: "Fee payment submitted", APPROVED: "Fee payment approved", REJECTED: "Fee payment declined" }[input.event];
  const ids = await queueContactNotice(tx, key, student, { subject, message: input.detail });
  if (input.event === "SUBMITTED") {
    ids.push(...await queueAdminNotice(tx, key, { subject: "Fee payment awaiting review",
      message: `${student.name} submitted a payment. Open the fee ledger to review their claim.` }));
  }
  return ids;
}

class DeliveryError extends Error {}

const DEFAULT_EMAIL_GINI_URL = "https://api.emailgini.com/v1/emails/send";

async function deliverViaEmailGini(row: OutboundNotice, apiKey: string) {
  const url = process.env.EMAIL_GINI_API_URL?.trim() || DEFAULT_EMAIL_GINI_URL;
  const from =
    process.env.EMAIL_GINI_FROM?.trim() ||
    process.env.GMAIL_USER?.trim() ||
    "noreply@modernlearners.in";

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "x-api-key": apiKey,
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        from,
        fromName: "Mindora",
        to: row.recipient,
        subject: row.subject,
        text: row.message,
        messageId: `<${row.id}@modernlearners.notifications>`,
      }),
    });
  } catch (err) {
    throw new DeliveryError(
      err instanceof Error ? `EmailGini request failed: ${err.message}` : "EmailGini request failed"
    );
  }

  if (!response.ok) {
    throw new DeliveryError(`EmailGini API returned HTTP ${response.status}`);
  }
}

async function deliverViaGmailSmtp(row: OutboundNotice, user: string, pass: string) {
  const mailer = createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 8000,
  });
  try {
    await mailer.sendMail({
      from: { name: "Mindora", address: user },
      to: row.recipient,
      subject: row.subject,
      messageId: `<${row.id}@modernlearners.notifications>`,
      text: row.message,
    });
  } finally {
    mailer.close();
  }
}

export async function deliver(row: OutboundNotice) {
  if (row.channel === "EMAIL") {
    const giniKey = process.env.EMAIL_GINI_API_KEY?.trim();
    const gmailUser = process.env.GMAIL_USER?.trim();
    const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

    if (giniKey) {
      try {
        await deliverViaEmailGini(row, giniKey);
        return;
      } catch (error) {
        if (!gmailUser || !gmailPass) throw error;
        console.warn("EmailGini delivery failed, falling back to Gmail SMTP");
      }
    }

    if (!gmailUser || !gmailPass) {
      throw new DeliveryError("Email sender setup required");
    }
    await deliverViaGmailSmtp(row, gmailUser, gmailPass);
    return;
  }
  const status = await getWhatsAppStatus();
  if (!status.enabled) {
    throw new DeliveryError("WhatsApp notifications are paused by Admin");
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = status.phoneNumberId;
  if (!token || !phoneNumberId) {
    throw new DeliveryError("WhatsApp Cloud token or Phone Number ID setup required");
  }

  // Only deliver automated student alerts to active students
  const isAdminAlert = row.recipient === ADMIN_ALERT_WHATSAPP;
  if (!isAdminAlert) {
    const recipientDigits = row.recipient.slice(-10);
    const activeStudent = await prisma.student
      .findFirst({
        where: { status: StudentStatus.ACTIVE, phone: { endsWith: recipientDigits } },
        select: { id: true },
      })
      .catch(() => null);
    if (!activeStudent) {
      // Allow newly submitted applicant receipts if present; pause archived/inactive students
      const archivedStudent = await prisma.student
        .findFirst({
          where: { status: { not: StudentStatus.ACTIVE }, phone: { endsWith: recipientDigits } },
          select: { id: true },
        })
        .catch(() => null);
      if (archivedStudent) {
        throw new DeliveryError("Skipped: Student is not active");
      }
    }
  }

  const monthKey = status.monthKey;
  const usageRow = await prisma.systemSetting.findUnique({ where: { key: WHATSAPP_USAGE_KEY } }).catch(() => null);
  const prev = (usageRow?.value ?? {}) as Partial<MonthlyWhatsAppUsage>;
  const usage: MonthlyWhatsAppUsage =
    prev.monthKey === monthKey
      ? {
          monthKey,
          sentCount: Number(prev.sentCount || 0),
          warned850: Boolean(prev.warned850),
          warned950: Boolean(prev.warned950),
          warned1000: Boolean(prev.warned1000),
        }
      : { monthKey, sentCount: 0 };

  if (!isAdminAlert && usage.sentCount >= WHATSAPP_MONTHLY_LIMIT) {
    if (!usage.warned1000) {
      usage.warned1000 = true;
      await prisma.systemSetting.upsert({
        where: { key: WHATSAPP_USAGE_KEY },
        update: { value: usage as unknown as Prisma.InputJsonValue },
        create: { key: WHATSAPP_USAGE_KEY, value: usage as unknown as Prisma.InputJsonValue },
      });
      await sendMetaWhatsAppPayload({
        toE164: ADMIN_ALERT_WHATSAPP,
        subject: "WhatsApp Free Limit Reached (1000/1000)",
        message: `Mindora has reached ${usage.sentCount}/1000 monthly WhatsApp messages for ${monthKey}. Outbound student WhatsApp alerts are paused until next month unless paused in Admin.`,
        token,
        phoneNumberId,
        templateName: status.templateName,
      }).catch(() => {});
    }
    throw new DeliveryError(`Monthly WhatsApp free limit (${WHATSAPP_MONTHLY_LIMIT}) reached`);
  }

  let sendOutcome: { messageId: string; usedTemplate: string | null };
  try {
    sendOutcome = await sendMetaWhatsAppPayload({
      toE164: row.recipient,
      subject: row.subject,
      message: row.message,
      token,
      phoneNumberId,
      templateName: status.templateName,
    });
  } catch (err) {
    await recordWhatsAppDeliveryAudit({
      noticeId: row.id,
      eventKey: row.eventKey,
      recipient: row.recipient,
      subject: row.subject,
      status: "FAILED",
      metaMessageId: null,
      templateName: status.templateName,
      error: err instanceof Error ? err.message : "Delivery failed",
    });
    throw err;
  }

  await recordWhatsAppDeliveryAudit({
    noticeId: row.id,
    eventKey: row.eventKey,
    recipient: row.recipient,
    subject: row.subject,
    status: "SENT",
    metaMessageId: sendOutcome.messageId,
    templateName: sendOutcome.usedTemplate,
    error: null,
  });

  if (!isAdminAlert) {
    usage.sentCount += 1;
    let adminWarnMsg: string | null = null;
    if (usage.sentCount >= 950 && !usage.warned950) {
      usage.warned950 = true;
      adminWarnMsg = `URGENT: Mindora WhatsApp usage is at ${usage.sentCount}/1000 for ${monthKey}. Stop non-essential WhatsApp notifications in Admin if needed.`;
    } else if (usage.sentCount >= 850 && !usage.warned850) {
      usage.warned850 = true;
      adminWarnMsg = `Notice: Mindora WhatsApp usage reached ${usage.sentCount}/1000 free monthly messages (${monthKey}).`;
    }
    await prisma.systemSetting.upsert({
      where: { key: WHATSAPP_USAGE_KEY },
      update: { value: usage as unknown as Prisma.InputJsonValue },
      create: { key: WHATSAPP_USAGE_KEY, value: usage as unknown as Prisma.InputJsonValue },
    });
    if (adminWarnMsg) {
      await sendMetaWhatsAppPayload({
        toE164: ADMIN_ALERT_WHATSAPP,
        subject: "Mindora WhatsApp Quota Alert",
        message: adminWarnMsg,
        token,
        phoneNumberId,
        templateName: status.templateName,
      }).catch(() => {});
    }
  }
}

async function dispatchOne(id: string) {
  const now = new Date();
  const lease = new Date(now.getTime() + 120_000);
  const acquired = await prisma.outboundNotice.updateMany({
    where: { id, sentAt: null, nextAttemptAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextAttemptAt: lease },
  });
  if (!acquired.count) return;
  const row = await prisma.outboundNotice.findUniqueOrThrow({ where: { id } });
  const where = { id, sentAt: null, nextAttemptAt: lease };
  try {
    await deliver(row);
  } catch (error) {
    const delay = Math.min(360, 2 ** Math.min(row.attempts, 9)) * 60_000;
    await prisma.outboundNotice.updateMany({ where, data: {
      nextAttemptAt: new Date(Date.now() + delay),
      lastError: error instanceof DeliveryError ? error.message : "Provider connection or authentication failed",
    } });
    return;
  }
  await prisma.outboundNotice.updateMany({ where, data: { sentAt: new Date(), lastError: null } });
}

export async function dispatchNotifications(ids: string[]) {
  // Each delivery is independent. A committed fee or enrollment never fails because of a provider outage.
  for (let i = 0; i < ids.length; i += 4) {
    const outcomes = await Promise.allSettled(ids.slice(i, i + 4).map(dispatchOne));
    if (outcomes.some(outcome => outcome.status === "rejected")) console.error("Notification outbox dispatch deferred.");
  }
}

export async function retryPendingNotifications() {
  const due = await prisma.outboundNotice.findMany({
    where: { sentAt: null, nextAttemptAt: { lte: new Date() } },
    select: { id: true }, orderBy: { nextAttemptAt: "asc" }, take: 24,
  });
  await dispatchNotifications(due.map(row => row.id));
  return due.length;
}

/**
 * Interlinked active-student alert helper (Homework, Attendance, Tests, Fees & Monthly Reports).
 * Checks active status, respects admin WhatsApp toggle & 1,000/mo cap via deliver().
 */
export async function queueInterlinkedStudentAlert(input: {
  studentId: string;
  eventKey: string;
  subject: string;
  message: string;
}) {
  const student = await prisma.student.findUnique({
    where: { id: input.studentId },
    select: { id: true, status: true, email: true, phone: true, whatsappOptIn: true },
  });
  if (!student || student.status !== StudentStatus.ACTIVE) return [];

  const ids = await prisma.$transaction((tx) =>
    queueContactNotice(
      tx,
      input.eventKey,
      {
        email: student.email,
        phone: student.phone,
        whatsappOptIn: Boolean(student.phone),
      },
      { subject: input.subject, message: input.message }
    )
  );
  if (ids.length > 0) {
    await dispatchNotifications(ids).catch(() => {});
  }
  return ids;
}
