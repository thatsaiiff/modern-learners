import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { hashPin, comparePin } from "@/lib/auth/hash";
import { createEnrolledStudent } from "./student.service";
import { dispatchNotifications, normalizePhone, queueAdminNotice, queueContactNotice } from "./notification.service";

const pin = z.string().regex(/^\d{4}$/, "Choose a four-digit PIN.");
export const enrollmentInput = z.object({
  name: z.string().trim().min(2, "Enter the student's full name.").max(100),
  email: z.string().trim().email("Enter a valid email address.").max(254).toLowerCase(),
  phone: z.string().max(35).transform(value => normalizePhone(value)).pipe(z.string({ invalid_type_error: "Enter a valid mobile number, including the country code for international numbers." })),
  classNumber: z.number().int().min(1).max(12), pin, whatsappOptIn: z.boolean().default(false),
});
export const statusInput = z.object({ id: z.string().uuid(), pin });
export type EnrollmentDecision = "APPROVED" | "REJECTED";

export class ApplicationError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function submitEnrollment(input: z.output<typeof enrollmentInput>) {
  const classRow = await prisma.class.findFirst({ where: { classNumber: input.classNumber, isActive: true }, select: { id: true } });
  if (!classRow) throw new ApplicationError("This class is unavailable. Choose another class.", 400);
  const { pin, ...contact } = input;
  // Include the student's name so siblings can share their guardian's contact details.
  const dedupKey = createHash("sha256").update(JSON.stringify([input.email, input.name.toLowerCase().replace(/\s+/g, " "), input.classNumber])).digest("hex");
  const pinHash = await hashPin(pin);
  try {
    const result = await prisma.$transaction(async tx => {
      const row = await tx.enrollmentRequest.create({ data: { ...contact, pinHash, dedupKey }, select: { id: true } });
      const ids = await queueContactNotice(tx, "enroll:" + row.id, contact, {
        subject: "Enrollment request received",
        message: `We received your application for Class ${input.classNumber} at Mindora. Your reference is ${row.id}. Your administrator will review it before you can sign in.`,
      });
      ids.push(...await queueAdminNotice(tx, "enroll:" + row.id, {
        subject: "New enrollment request", message: `${input.name} applied for Class ${input.classNumber}. Review their request in Students → Enrollment requests.`,
      }));
      return { id: row.id, ids };
    });
    await dispatchNotifications(result.ids);
    return result.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // A lost response can be retried without sending duplicate notices or replacing the original PIN.
      const existing = await prisma.enrollmentRequest.findUnique({ where: { dedupKey }, select: { id: true, pinHash: true } });
      if (existing && await comparePin(pin, existing.pinHash)) return existing.id;
      throw new ApplicationError("An application already exists. Use your original reference and PIN or contact Mindora support.", 409);
    }
    throw error;
  }
}

export async function reviewEnrollment(id: string, decision: EnrollmentDecision, admin: { userId: string; role: string }) {
  if (admin.role !== "ADMIN") throw new ApplicationError("Administrator access required.", 403);
  const ids = await prisma.$transaction(async tx => {
    // Only the first reviewer changes the row. Any later failure rolls back the decision and account together.
    const changed = await tx.enrollmentRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: decision, reviewedAt: new Date(), reviewedBy: admin.userId, ...(decision === "REJECTED" ? { dedupKey: null } : {}) },
    });
    if (!changed.count) throw new ApplicationError("This request has already been reviewed or is unavailable.", 409);
    const request = await tx.enrollmentRequest.findUniqueOrThrow({ where: { id } });
    let message = `Your Class ${request.classNumber} application was declined. Please contact Mindora support if your details need correcting.`;
    if (decision === "APPROVED") {
      const { student, enrollment } = await createEnrolledStudent(tx, request, request.pinHash, admin);
      await tx.enrollmentRequest.update({ where: { id }, data: { studentId: student.id } });
      message = `Welcome to Class ${request.classNumber}! Sign in to Mindora with roll number ${enrollment.rollNumber} and the four-digit PIN you chose.`;
    }
    return queueContactNotice(tx, `enroll:${id}:${decision}`, request, {
      subject: decision === "APPROVED" ? "Enrollment approved" : "Enrollment decision", message,
    });
  });
  await dispatchNotifications(ids);
}

export async function enrollmentStatus(id: string, pin: string) {
  const row = await prisma.enrollmentRequest.findUnique({ where: { id }, select: {
    status: true, pinHash: true, student: { select: {
      enrollments: { where: { status: "ACTIVE", academicSession: { isActive: true } }, orderBy: { createdAt: "desc" }, take: 1, select: { rollNumber: true } },
    } },
  } });
  if (!row || !(await comparePin(pin, row.pinHash))) throw new ApplicationError("Check your reference and PIN.", 404);
  return { status: row.status, rollNumber: row.status === "APPROVED" ? row.student?.enrollments[0]?.rollNumber ?? null : null };
}
