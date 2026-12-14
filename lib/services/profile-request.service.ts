import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import prisma from "@/lib/prisma";
import { comparePin, hashPin } from "@/lib/auth/hash";
import { logAudit } from "./audit.service";
import { normalizePhone } from "./notification.service";

const AUTO_APPROVE_KEY = "STUDENT_PROFILE_AUTO_APPROVE";
const PIN_HINT_PREFIX = "STUDENT_PIN_RECOVERY_";
const ENTITY_TYPE = "StudentProfileRequest";

function getPinCipherKey(): Buffer {
  const secret = process.env.AUTH_SECRET || process.env.DATABASE_URL || "modern-learners-local-pin-secret";
  return createHash("sha256").update(secret).digest();
}

export async function storeStudentPinHint(studentId: string, plainPin: string) {
  if (!/^\d{4}$/.test(plainPin.trim())) return;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getPinCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainPin.trim(), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  await prisma.systemSetting.upsert({
    where: { key: `${PIN_HINT_PREFIX}${studentId}` },
    update: {
      value: {
        iv: iv.toString("base64"),
        tag: tag.toString("base64"),
        data: encrypted.toString("base64"),
      },
    },
    create: {
      key: `${PIN_HINT_PREFIX}${studentId}`,
      value: {
        iv: iv.toString("base64"),
        tag: tag.toString("base64"),
        data: encrypted.toString("base64"),
      },
      description: "Encrypted 4-digit PIN recovery token for WhatsApp student login reminders",
    },
  });
}

export async function getStudentPinHint(studentId: string): Promise<string | null> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: `${PIN_HINT_PREFIX}${studentId}` } });
    const val = (row?.value ?? {}) as { iv?: string; tag?: string; data?: string };
    if (!val.iv || !val.tag || !val.data) return null;
    const decipher = createDecipheriv("aes-256-gcm", getPinCipherKey(), Buffer.from(val.iv, "base64"));
    decipher.setAuthTag(Buffer.from(val.tag, "base64"));
    const dec = Buffer.concat([decipher.update(Buffer.from(val.data, "base64")), decipher.final()]);
    const pin = dec.toString("utf8");
    return /^\d{4}$/.test(pin) ? pin : null;
  } catch {
    return null;
  }
}

export interface ProfileUpdatePayload {
  name?: string;
  phone?: string;
  email?: string;
}

export interface PendingProfileRequestItem {
  requestId: string;
  studentId: string;
  studentCode: string;
  className: string;
  rollNumber: string;
  current: { name: string; phone: string | null; email: string | null };
  requested: { name?: string; phone?: string | null; email?: string | null };
  requestedAt: string;
}

export async function getProfileAutoApproveSetting(): Promise<boolean> {
  const row = await prisma.systemSetting.findUnique({ where: { key: AUTO_APPROVE_KEY } });
  return row ? row.value === true : true;
}

export async function changeStudentPin(
  studentId: string,
  oldPin: string,
  newPin: string,
  ipAddress?: string | null
) {
  const trimmedOld = oldPin.trim();
  const trimmedNew = newPin.trim();
  if (!/^\d{4}$/.test(trimmedOld)) {
    throw new Error("Please enter your current 4-digit PIN.");
  }
  if (!/^\d{4}$/.test(trimmedNew)) {
    throw new Error("New PIN must be exactly 4 digits.");
  }
  if (trimmedOld === trimmedNew) {
    throw new Error("New PIN must be different from your current PIN.");
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, name: true, pinHash: true },
  });
  if (!student) {
    throw new Error("Student record not found.");
  }

  const validOld = await comparePin(trimmedOld, student.pinHash);
  if (!validOld) {
    throw new Error("Current PIN is incorrect.");
  }

  const nextHash = await hashPin(trimmedNew);
  await prisma.student.update({
    where: { id: studentId },
    data: { pinHash: nextHash },
  });
  await storeStudentPinHint(studentId, trimmedNew).catch(() => {});

  await logAudit({
    actorId: studentId,
    actorRole: "STUDENT",
    action: "STUDENT_PIN_CHANGED",
    entityType: "Student",
    entityId: studentId,
    newValue: { changedAt: new Date().toISOString() },
    ipAddress,
  });

  return { success: true, message: "Your 4-digit login PIN has been updated." };
}

export async function setProfileAutoApproveSetting(
  enabled: boolean,
  actor: { userId: string; role: string },
  ipAddress?: string | null
) {
  await prisma.systemSetting.upsert({
    where: { key: AUTO_APPROVE_KEY },
    update: { value: enabled },
    create: {
      key: AUTO_APPROVE_KEY,
      value: enabled,
      description: "Automatically approve student name, phone, and email updates",
    },
  });

  await logAudit({
    actorId: actor.userId,
    actorRole: actor.role,
    action: "PROFILE_AUTO_APPROVE_UPDATED",
    entityType: "SystemSetting",
    entityId: AUTO_APPROVE_KEY,
    newValue: { enabled },
    ipAddress,
  });

  return enabled;
}

function sanitizeRequestedChanges(input: ProfileUpdatePayload): {
  name?: string;
  phone?: string | null;
  email?: string | null;
} {
  const out: { name?: string; phone?: string | null; email?: string | null } = {};
  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      throw new Error("Name must be between 2 and 80 characters.");
    }
    out.name = trimmed;
  }
  if (input.phone !== undefined) {
    const trimmed = input.phone.trim();
    if (!trimmed) {
      out.phone = null;
    } else {
      const normalized = normalizePhone(trimmed);
      if (!normalized) {
        throw new Error("Please enter a valid mobile number (e.g. +91 9876543210).");
      }
      out.phone = normalized;
    }
  }
  if (input.email !== undefined) {
    const trimmed = input.email.trim().toLowerCase();
    if (!trimmed) {
      out.email = null;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      throw new Error("Please enter a valid email address.");
    } else {
      out.email = trimmed;
    }
  }
  return out;
}

export async function listPendingProfileRequests(): Promise<PendingProfileRequestItem[]> {
  const logs = await prisma.auditLog.findMany({
    where: {
      entityType: ENTITY_TYPE,
      action: { in: ["PROFILE_UPDATE_PENDING", "PROFILE_UPDATE_APPROVED", "PROFILE_UPDATE_REJECTED"] },
    },
    orderBy: { createdAt: "desc" },
    take: 250,
  });

  const resolvedIds = new Set<string>();
  const latestPendingByStudent = new Map<string, (typeof logs)[number]>();

  for (const log of logs) {
    const val = (log.newValue ?? {}) as Record<string, unknown>;
    const reqId = typeof val.requestId === "string" ? val.requestId : null;
    if (log.action === "PROFILE_UPDATE_APPROVED" || log.action === "PROFILE_UPDATE_REJECTED") {
      if (reqId) resolvedIds.add(reqId);
      continue;
    }
    if (log.action === "PROFILE_UPDATE_PENDING" && log.entityId && reqId) {
      if (!resolvedIds.has(reqId) && !latestPendingByStudent.has(log.entityId)) {
        latestPendingByStudent.set(log.entityId, log);
      }
    }
  }

  const studentIds = [...latestPendingByStudent.keys()];
  if (studentIds.length === 0) return [];

  const students = await prisma.student.findMany({
    where: { id: { in: studentIds } },
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        include: { class: true },
        take: 1,
      },
    },
  });
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const items: PendingProfileRequestItem[] = [];
  for (const [stuId, log] of latestPendingByStudent.entries()) {
    const stu = studentMap.get(stuId);
    if (!stu) continue;
    const val = (log.newValue ?? {}) as Record<string, unknown>;
    const requestId = String(val.requestId);
    const enr = stu.enrollments[0];
    items.push({
      requestId,
      studentId: stu.id,
      studentCode: stu.studentCode,
      className: enr?.class?.name ?? "N/A",
      rollNumber: enr?.rollNumber ?? "N/A",
      current: {
        name: stu.name,
        phone: stu.phone,
        email: stu.email,
      },
      requested: {
        name: typeof val.name === "string" ? val.name : undefined,
        phone: val.phone !== undefined ? (val.phone as string | null) : undefined,
        email: val.email !== undefined ? (val.email as string | null) : undefined,
      },
      requestedAt:
        typeof val.requestedAt === "string" ? val.requestedAt : log.createdAt.toISOString(),
    });
  }

  return items;
}

export async function getStudentProfileState(studentId: string) {
  const [student, pendingAll, autoApprove] = await Promise.all([
    prisma.student.findUnique({
      where: { id: studentId },
      include: {
        enrollments: {
          where: { status: "ACTIVE" },
          include: { class: true },
          take: 1,
        },
      },
    }),
    listPendingProfileRequests(),
    getProfileAutoApproveSetting(),
  ]);

  if (!student) {
    throw new Error("Student not found.");
  }

  const pendingRequest = pendingAll.find((p) => p.studentId === studentId) ?? null;
  const enr = student.enrollments[0];

  return {
    student: {
      id: student.id,
      studentCode: student.studentCode,
      name: student.name,
      email: student.email,
      phone: student.phone,
      hasAvatar: Boolean(student.avatarUrl),
      className: enr?.class?.name ?? "N/A",
      classNumber: enr?.class?.classNumber ?? null,
      rollNumber: enr?.rollNumber ?? "N/A",
    },
    pendingRequest,
    autoApprove,
  };
}

export async function submitStudentProfileUpdate(
  studentId: string,
  input: ProfileUpdatePayload,
  ipAddress?: string | null
) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        include: { class: true },
        take: 1,
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  const cleaned = sanitizeRequestedChanges(input);
  const changedFields: { name?: string; phone?: string | null; email?: string | null } = {};
  if (cleaned.name !== undefined && cleaned.name !== student.name) {
    changedFields.name = cleaned.name;
  }
  if (cleaned.phone !== undefined && cleaned.phone !== student.phone) {
    changedFields.phone = cleaned.phone;
  }
  if (cleaned.email !== undefined && cleaned.email !== (student.email?.toLowerCase() ?? null)) {
    changedFields.email = cleaned.email;
  }

  if (Object.keys(changedFields).length === 0) {
    throw new Error("No changes detected to save.");
  }

  const autoApprove = await getProfileAutoApproveSetting();
  const requestId = randomUUID();

  if (autoApprove) {
    const updated = await prisma.student.update({
      where: { id: student.id },
      data: changedFields,
    });

    await logAudit({
      actorId: student.id,
      actorRole: "STUDENT",
      action: "PROFILE_UPDATE_APPROVED",
      entityType: ENTITY_TYPE,
      entityId: student.id,
      oldValue: { name: student.name, phone: student.phone, email: student.email },
      newValue: { requestId, status: "APPROVED", autoApproved: true, ...changedFields },
      ipAddress,
    });

    return {
      status: "APPROVED" as const,
      message: "Your profile details have been updated!",
      student: updated,
      requestId,
    };
  }

  await logAudit({
    actorId: student.id,
    actorRole: "STUDENT",
    action: "PROFILE_UPDATE_PENDING",
    entityType: ENTITY_TYPE,
    entityId: student.id,
    oldValue: { name: student.name, phone: student.phone, email: student.email },
    newValue: {
      requestId,
      status: "PENDING",
      studentName: student.name,
      requestedAt: new Date().toISOString(),
      ...changedFields,
    },
    ipAddress,
  });

  return {
    status: "PENDING" as const,
    message: "Your profile change request has been sent to the administrator for approval.",
    student,
    requestId,
  };
}

export async function resolveProfileRequest(
  requestId: string,
  decision: "APPROVE" | "REJECT",
  actor: { userId: string; role: string },
  ipAddress?: string | null
) {
  const pending = (await listPendingProfileRequests()).find((p) => p.requestId === requestId);
  if (!pending) {
    throw new Error("Pending profile request not found or already processed.");
  }

  if (decision === "APPROVE") {
    const updateData: { name?: string; phone?: string | null; email?: string | null } = {};
    if (pending.requested.name !== undefined) updateData.name = pending.requested.name;
    if (pending.requested.phone !== undefined) updateData.phone = pending.requested.phone;
    if (pending.requested.email !== undefined) updateData.email = pending.requested.email;

    const updated = await prisma.student.update({
      where: { id: pending.studentId },
      data: updateData,
    });

    await logAudit({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "PROFILE_UPDATE_APPROVED",
      entityType: ENTITY_TYPE,
      entityId: pending.studentId,
      oldValue: pending.current,
      newValue: { requestId, status: "APPROVED", ...updateData },
      ipAddress,
    });

    return { status: "APPROVED" as const, student: updated };
  }

  await logAudit({
    actorId: actor.userId,
    actorRole: actor.role,
    action: "PROFILE_UPDATE_REJECTED",
    entityType: ENTITY_TYPE,
    entityId: pending.studentId,
    oldValue: pending.current,
    newValue: { requestId, status: "REJECTED", ...pending.requested },
    ipAddress,
  });

  return { status: "REJECTED" as const };
}
