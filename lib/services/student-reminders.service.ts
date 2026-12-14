import prisma from "@/lib/prisma";
import { StudentStatus } from "@prisma/client";
import { logAudit } from "./audit.service";
import {
  dispatchNotifications,
  getWhatsAppStatus,
  normalizePhone,
  queueContactNotice,
} from "./notification.service";
import { getStudentPinHint } from "./profile-request.service";

export type ReminderCategory =
  | "MISSING_PHOTO"
  | "MISSING_SYLLABUS"
  | "PENDING_HOMEWORK"
  | "MONTHLY_REPORT";

export const DEFAULT_REMINDER_TEMPLATES: Record<ReminderCategory, string> = {
  MISSING_PHOTO:
    "Hi {name}, your profile picture on Mindora is not uploaded yet. Sign in with Roll No {rollNumber} ({pinHint}) and upload your photo today: https://modernlearns.vercel.app",
  MISSING_SYLLABUS:
    "Hi {name}, please add your study syllabus on Mindora (Roll No {rollNumber} · {pinHint}) so your daily plan & homework adjust to your chapters: https://modernlearns.vercel.app/student/syllabus",
  PENDING_HOMEWORK:
    "Hi {name}, you have pending homework on Mindora waiting within the 48h window! Sign in using Roll No {rollNumber} · {pinHint} to complete & submit: https://modernlearns.vercel.app/student/homework",
  MONTHLY_REPORT:
    "Mindora Monthly Progress Report for {name} (Roll {rollNumber}): {summary}",
};

export interface ReminderTarget {
  studentId: string;
  studentCode: string;
  name: string;
  className: string;
  rollNumber: string;
  phone: string | null;
  email: string | null;
  whatsappOptIn: boolean;
  category: ReminderCategory;
  message: string;
  whatsappUrl: string | null;
}

export function renderReminderTemplate(
  template: string,
  name: string,
  extra?: { rollNumber?: string; pinHint?: string | null; summary?: string }
): string {
  return template
    .replace(/\{name\}/gi, name.split(" ")[0] || name)
    .replace(/\{rollNumber\}/gi, extra?.rollNumber || "your roll number")
    .replace(/\{pinHint\}/gi, extra?.pinHint ? `PIN ${extra.pinHint}` : "your 4-digit PIN")
    .replace(/\{summary\}/gi, extra?.summary || "");
}

export function buildWhatsappDirectUrl(phone: string | null, message: string): string | null {
  if (!phone) return null;
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized.slice(1)}?text=${encodeURIComponent(message)}`;
}

export async function getReminderTargets(
  category: ReminderCategory,
  customTemplate?: string
): Promise<ReminderTarget[]> {
  const template = (customTemplate || "").trim() || DEFAULT_REMINDER_TEMPLATES[category];

  const students = await prisma.student.findMany({
    where: {
      status: StudentStatus.ACTIVE,
      enrollments: { some: { status: "ACTIVE" } },
    },
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        include: { class: true },
        take: 1,
      },
      ...(category === "MISSING_SYLLABUS"
        ? { syllabusPlans: { select: { id: true }, take: 1 } }
        : {}),
      ...(category === "PENDING_HOMEWORK"
        ? {
            homeworkAssignments: {
              where: { status: "PENDING" },
              select: { id: true },
              take: 1,
            },
          }
        : {}),
      ...(category === "MONTHLY_REPORT"
        ? {
            homeworkAssignments: {
              select: { status: true },
            },
            results: {
              where: { isOfficial: true },
              select: { percentage: true, passed: true },
            },
            attendanceRecords: {
              select: { status: true },
            },
          }
        : {}),
    },
    orderBy: { name: "asc" },
  });

  const filtered = students.filter((s) => {
    if (category === "MISSING_PHOTO") return !s.avatarUrl;
    if (category === "MISSING_SYLLABUS") {
      return ((s as { syllabusPlans?: unknown[] }).syllabusPlans?.length ?? 0) === 0;
    }
    if (category === "MONTHLY_REPORT") return true;
    return ((s as { homeworkAssignments?: unknown[] }).homeworkAssignments?.length ?? 0) > 0;
  });

  return Promise.all(
    filtered.map(async (s) => {
      const enr = s.enrollments[0];
      const roll = enr?.rollNumber ?? "N/A";
      const pinHint = await getStudentPinHint(s.id);

      let summary = "";
      if (category === "MONTHLY_REPORT") {
        const hwList = ((s as { homeworkAssignments?: Array<{ status: string }> }).homeworkAssignments) ?? [];
        const resList = ((s as { results?: Array<{ percentage: number; passed: boolean }> }).results) ?? [];
        const attList = ((s as { attendanceRecords?: Array<{ status: string }> }).attendanceRecords) ?? [];
        const hwDone = hwList.filter((h) => h.status === "COMPLETED").length;
        const hwPct = hwList.length > 0 ? Math.round((hwDone / hwList.length) * 100) : 0;
        const testsCount = resList.length;
        const passRate = testsCount > 0 ? Math.round((resList.filter((r) => r.passed).length / testsCount) * 100) : 0;
        const avgPct = testsCount > 0 ? Math.round(resList.reduce((acc, r) => acc + r.percentage, 0) / testsCount) : 0;
        const present = attList.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
        const attPct = attList.length > 0 ? Math.round((present / attList.length) * 100) : 100;
        const strengthNote = avgPct >= 80 ? "Strong test consistency" : "Building momentum";
        const focusNote = hwPct < 80 ? "Complete 48h homework on time" : avgPct < 80 ? "Practice subjective accuracy" : "Keep challenging tougher MCQs";
        summary = `Tests: ${testsCount} (Avg ${avgPct}%, Pass ${passRate}%), HW Done: ${hwDone}/${hwList.length} (${hwPct}%), Attendance: ${attPct}%. Achieved: ${strengthNote}. Focus: ${focusNote}.`;
      }

      const message = renderReminderTemplate(template, s.name, {
        rollNumber: roll,
        pinHint,
        summary,
      });
      return {
        studentId: s.id,
        studentCode: s.studentCode,
        name: s.name,
        className: enr?.class?.name ?? "N/A",
        rollNumber: roll,
        phone: s.phone,
        email: s.email,
        whatsappOptIn: s.whatsappOptIn,
        category,
        message,
        whatsappUrl: buildWhatsappDirectUrl(s.phone, message),
      };
    })
  );
}

export async function sendStudentReminders(input: {
  category: ReminderCategory;
  customTemplate?: string;
  studentIds?: string[];
  onlyOncePerDay?: boolean;
  actor?: { userId: string; role: string } | null;
}) {
  const targets = await getReminderTargets(input.category, input.customTemplate);
  const selected = input.studentIds?.length
    ? targets.filter((t) => input.studentIds!.includes(t.studentId))
    : targets;

  if (selected.length === 0) {
    return { targeted: 0, queued: 0, skippedRecentlySent: 0, directLinks: [] as ReminderTarget[] };
  }

  const dayKey = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
  const recentStudentIds = new Set<string>();

  if (input.onlyOncePerDay !== false) {
    const windowHours = input.category === "MONTHLY_REPORT" ? 25 * 24 : 22;
    const since = new Date(Date.now() - windowHours * 60 * 60 * 1000);
    const logs = await prisma.auditLog.findMany({
      where: {
        action: "STUDENT_REMINDER_SENT",
        createdAt: { gte: since },
        entityId: { in: selected.map((s) => s.studentId) },
      },
      select: { entityId: true, newValue: true },
    });
    for (const l of logs) {
      const nv = (l.newValue ?? {}) as Record<string, unknown>;
      if (nv.category === input.category && l.entityId) {
        recentStudentIds.add(l.entityId);
      }
    }
  }

  const subjectMap: Record<ReminderCategory, string> = {
    MISSING_PHOTO: "Action needed: Upload your Mindora profile photo",
    MISSING_SYLLABUS: "Reminder: Add your study syllabus on Mindora",
    PENDING_HOMEWORK: "Reminder: Complete your pending homework on Mindora",
    MONTHLY_REPORT: "Mindora: Student Monthly Progress Report",
  };

  const toSend = selected.filter((t) => !recentStudentIds.has(t.studentId));
  const noticeIds: string[] = [];

  for (const target of toSend) {
    const eventKey = `reminder:${input.category}:${target.studentId}:${dayKey}`;
    const ids = await prisma.$transaction(async (tx) => {
      // Respect student phone directly when queueing reminders so Admin-configured WhatsApp gateway can deliver
      return queueContactNotice(
        tx,
        eventKey,
        {
          email: target.email,
          phone: target.phone,
          whatsappOptIn: Boolean(target.phone),
        },
        { subject: subjectMap[input.category], message: target.message }
      );
    });
    noticeIds.push(...ids);

    await logAudit({
      actorId: input.actor?.userId ?? null,
      actorRole: input.actor?.role ?? "SYSTEM",
      action: "STUDENT_REMINDER_SENT",
      entityType: "Student",
      entityId: target.studentId,
      newValue: {
        category: input.category,
        dayKey,
        queuedCount: ids.length,
        message: target.message,
      },
    });
  }

  if (noticeIds.length > 0) {
    await dispatchNotifications(noticeIds).catch(() => {});
  }

  const waStatus = await getWhatsAppStatus().catch(() => null);
  return {
    targeted: selected.length,
    queued: toSend.length,
    skippedRecentlySent: selected.length - toSend.length,
    directLinks: selected,
    whatsappGatewayConfigured: Boolean(waStatus?.tokenConfigured && waStatus?.phoneNumberIdConfigured),
  };
}

export async function runAutomatedStudentReminders() {
  const istDay = new Date(Date.now() + 330 * 60 * 1000).getUTCDate();
  const [syllabus, homework, photo, monthly] = await Promise.all([
    sendStudentReminders({ category: "MISSING_SYLLABUS", onlyOncePerDay: true }),
    sendStudentReminders({ category: "PENDING_HOMEWORK", onlyOncePerDay: true }),
    sendStudentReminders({ category: "MISSING_PHOTO", onlyOncePerDay: true }),
    istDay >= 28
      ? sendStudentReminders({ category: "MONTHLY_REPORT", onlyOncePerDay: true })
      : Promise.resolve({ targeted: 0, queued: 0 }),
  ]);

  return {
    syllabus: { targeted: syllabus.targeted, queued: syllabus.queued },
    homework: { targeted: homework.targeted, queued: homework.queued },
    photo: { targeted: photo.targeted, queued: photo.queued },
    monthly: { targeted: monthly.targeted, queued: monthly.queued },
  };
}
