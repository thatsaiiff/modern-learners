import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { FeePaymentStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { queueFeeNotification, dispatchNotifications } from "./notification.service";
import { logAudit } from "./audit.service";

export const DEFAULT_UPI_ID = "ohola@axisb";
export const DEFAULT_PAYEE_NAME = "Mindora";
export const DEFAULT_FEE_START = "2026-12-30";
export const DEFAULT_FEE_CURRENCY = "INR";
export const MASKED_FEE_AMOUNT = "••••";

const BILLING_MONTH_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface StudentFeeCycleView {
  billingMonth: string;
  label: string;
  dueDate: string;
  status: FeePaymentStatus;
  isLate: boolean;
  canPay: boolean;
  hasConfiguredFee: boolean;
  maskedAmount: string;
  currency: string;
  upiId: string;
  payeeName: string;
  receiptNumber: string | null;
  paidAt: string | null;
  verifiedAt: string | null;
  utrReference: string | null;
  paymentMethod: string | null;
  notes: string | null;
}

export interface FeeReceiptView {
  id: string;
  receiptNumber: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  rollNumber: string;
  className: string;
  billingMonth: string;
  label: string;
  dueDate: string;
  amount: number;
  currency: string;
  upiId: string;
  paymentMethod: string | null;
  utrReference: string | null;
  paidAt: string;
  verifiedAt: string | null;
  status: FeePaymentStatus;
  notes: string | null;
}

export interface StudentFeeOverview {
  studentId: string;
  studentName: string;
  studentCode: string;
  rollNumber: string;
  className: string;
  feesActive: boolean;
  hasConfiguredFee: boolean;
  feeStartDate: string;
  feeCurrency: string;
  maskedAmount: string;
  upiId: string;
  payeeName: string;
  cycles: StudentFeeCycleView[];
  receipts: FeeReceiptView[];
}

export interface FeePaymentInitiation {
  billingMonth: string;
  label: string;
  dueDate: string;
  isLate: boolean;
  upiId: string;
  payeeName: string;
  currency: string;
  amount: number;
  gatewayEnabled: boolean;
  phonePeUrl: string;
  gpayUrl: string;
  upiUrl: string;
  qrCodeDataUrl: string;
}

export interface ConfirmStudentFeePaymentInput {
  billingMonth: string;
  utrReference?: string | null;
  paymentMethod?: string | null;
}

export interface UpdateStudentFeeConfigInput {
  monthlyFeeAmount?: number | null;
  feesActive?: boolean;
  feeNotes?: string | null;
  feeStartDate?: string | Date | null;
}

export interface AdminFeeCycleView extends StudentFeeCycleView {
  amount: number | null;
}

export interface AdminStudentFeeConfig {
  studentId: string;
  studentCode: string;
  name: string;
  rollNumber: string;
  className: string;
  classNumber: number | null;
  monthlyFeeAmount: number | null;
  feeCurrency: string;
  feesActive: boolean;
  feeNotes: string | null;
  feeStartDate: string;
}

export interface AdminStudentFeeRow extends AdminStudentFeeConfig {
  overdueCount: number;
  pendingCount: number;
  submittedCount: number;
  verifiedCount: number;
  totalPaidAmount: number;
  nextDueCycle: AdminFeeCycleView | null;
  cycles: AdminFeeCycleView[];
}

export interface AdminFeeListFilters {
  status?: FeePaymentStatus;
  billingMonth?: string;
  search?: string;
  classNumber?: number;
}

export interface AdminFeeRecordsResult {
  students: AdminStudentFeeRow[];
  payments: FeeReceiptView[];
  summary: {
    totalStudents: number;
    configuredStudents: number;
    totalCollectedAmount: number;
    pendingVerificationCount: number;
    overdueStudentCount: number;
  };
}

export interface VerifyFeePaymentInput {
  status: "VERIFIED" | "REJECTED";
  notes?: string | null;
}

export function parseBillingMonth(billingMonth: string): { year: number; monthIndex: number } {
  const match = BILLING_MONTH_REGEX.exec(billingMonth.trim());
  if (!match) {
    throw new Error(`Invalid billingMonth "${billingMonth}". Expected YYYY-MM.`);
  }
  const year = parseInt(match[1], 10);
  const monthIndex = parseInt(match[2], 10) - 1;
  return { year, monthIndex };
}

export function formatBillingMonth(year: number, monthIndex: number): string {
  const normalizedDate = new Date(Date.UTC(year, monthIndex, 1));
  const y = normalizedDate.getUTCFullYear();
  const m = String(normalizedDate.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function addMonthsToBillingMonth(billingMonth: string, delta: number): string {
  const { year, monthIndex } = parseBillingMonth(billingMonth);
  return formatBillingMonth(year, monthIndex + delta);
}

export function formatBillingMonthLabel(billingMonth: string): string {
  const { year, monthIndex } = parseBillingMonth(billingMonth);
  const dt = new Date(Date.UTC(year, monthIndex, 15, 12, 0, 0));
  return dt.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function getDueDateForBillingMonth(billingMonth: string): Date {
  const { year, monthIndex } = parseBillingMonth(billingMonth);
  const lastDayOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const dueDay = Math.min(30, lastDayOfMonth);
  // Noon UTC ensures identical calendar day across UTC-11 through UTC+11.
  return new Date(Date.UTC(year, monthIndex, dueDay, 12, 0, 0, 0));
}

function getEndOfDueDay(billingMonth: string): Date {
  const due = getDueDateForBillingMonth(billingMonth);
  return new Date(
    Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate(), 23, 59, 59, 999)
  );
}

export function isBillingCycleLate(billingMonth: string, referenceDate: Date = new Date()): boolean {
  const endOfDueDay = getEndOfDueDay(billingMonth);
  return referenceDate.getTime() > endOfDueDay.getTime();
}

export function resolveEffectiveFeeStartDate(feeStartDate?: Date | string | null): Date {
  if (!feeStartDate) {
    return parseCalendarDate(DEFAULT_FEE_START);
  }
  if (typeof feeStartDate === "string") {
    return parseCalendarDate(feeStartDate);
  }
  if (Number.isNaN(feeStartDate.getTime())) {
    return parseCalendarDate(DEFAULT_FEE_START);
  }
  return new Date(
    Date.UTC(
      feeStartDate.getUTCFullYear(),
      feeStartDate.getUTCMonth(),
      feeStartDate.getUTCDate(),
      12,
      0,
      0,
      0
    )
  );
}

function parseCalendarDate(value: string): Date {
  const trimmed = value.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = parseInt(dateOnly[1], 10);
    const month = parseInt(dateOnly[2], 10) - 1;
    const day = parseInt(dateOnly[3], 10);
    return new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid feeStartDate "${value}".`);
  }
  return new Date(
    Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate(),
      12,
      0,
      0,
      0
    )
  );
}

export interface GeneratedBillingCycle {
  billingMonth: string;
  label: string;
  dueDate: Date;
  isLate: boolean;
}

export function generateBillingCycles(options?: {
  feeStartDate?: Date | string | null;
  referenceDate?: Date;
  existingBillingMonths?: string[];
}): GeneratedBillingCycle[] {
  const referenceDate = options?.referenceDate ?? new Date();
  const effectiveStart = resolveEffectiveFeeStartDate(options?.feeStartDate);
  const startBillingMonth = formatBillingMonth(
    effectiveStart.getUTCFullYear(),
    effectiveStart.getUTCMonth()
  );

  const currentMonth = formatBillingMonth(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth()
  );
  const currentMonthDueEnd = getEndOfDueDay(currentMonth);
  const upcomingMonth =
    referenceDate.getTime() > currentMonthDueEnd.getTime()
      ? addMonthsToBillingMonth(currentMonth, 1)
      : currentMonth;

  const endBillingMonth =
    startBillingMonth > upcomingMonth ? startBillingMonth : upcomingMonth;

  const monthSet = new Set<string>();
  let cursor = startBillingMonth;
  let guard = 0;
  while (cursor <= endBillingMonth && guard < 240) {
    monthSet.add(cursor);
    cursor = addMonthsToBillingMonth(cursor, 1);
    guard += 1;
  }

  for (const existing of options?.existingBillingMonths ?? []) {
    if (BILLING_MONTH_REGEX.test(existing)) {
      monthSet.add(existing);
    }
  }

  return Array.from(monthSet)
    .sort()
    .map((billingMonth) => ({
      billingMonth,
      label: formatBillingMonthLabel(billingMonth),
      dueDate: getDueDateForBillingMonth(billingMonth),
      isLate: isBillingCycleLate(billingMonth, referenceDate),
    }));
}

function buildUpiQuery(params: {
  amount: number;
  currency: string;
  billingMonth: string;
  studentCode: string;
}): string {
  const formattedAmount = Number.isInteger(params.amount)
    ? String(params.amount)
    : params.amount.toFixed(2);
  const note = `Mindora Fee ${params.billingMonth} (${params.studentCode})`;
  return [
    `pa=${DEFAULT_UPI_ID}`,
    `pn=${encodeURIComponent(DEFAULT_PAYEE_NAME)}`,
    `am=${formattedAmount}`,
    `cu=${encodeURIComponent(params.currency)}`,
    `tn=${encodeURIComponent(note)}`,
  ].join("&");
}

export function generateReceiptNumber(billingMonth: string): string {
  const ym = billingMonth.replace("-", "");
  const suffix = randomBytes(6).toString("hex").toUpperCase();
  return `ML-FEE-${ym}-${suffix}`;
}

function extractEnrollmentMeta(
  enrollments: Array<{
    status: string;
    rollNumber: string;
    class: { name: string; classNumber: number } | null;
  }>
) {
  const active = enrollments.find((e) => e.status === "ACTIVE") || enrollments[0];
  return {
    rollNumber: active?.rollNumber || "N/A",
    className: active?.class?.name || "Unassigned",
    classNumber: active?.class?.classNumber ?? null,
  };
}

function toReceiptView(params: {
  payment: {
    id: string;
    studentId: string;
    billingMonth: string;
    dueDate: Date;
    amount: number;
    status: FeePaymentStatus;
    upiId: string;
    paymentMethod: string | null;
    utrReference: string | null;
    receiptNumber: string | null;
    paidAt: Date | null;
    verifiedAt: Date | null;
    notes: string | null;
    createdAt: Date;
  };
  studentName: string;
  studentCode: string;
  rollNumber: string;
  className: string;
  currency: string;
}): FeeReceiptView {
  const { payment } = params;
  return {
    id: payment.id,
    receiptNumber: payment.receiptNumber || `Claim ${payment.id.slice(-8).toUpperCase()}`,
    studentId: payment.studentId,
    studentName: params.studentName,
    studentCode: params.studentCode,
    rollNumber: params.rollNumber,
    className: params.className,
    billingMonth: payment.billingMonth,
    label: formatBillingMonthLabel(payment.billingMonth),
    dueDate: payment.dueDate.toISOString(),
    amount: payment.amount,
    currency: params.currency,
    upiId: payment.upiId || DEFAULT_UPI_ID,
    paymentMethod: payment.paymentMethod,
    utrReference: payment.utrReference,
    paidAt: (payment.paidAt ?? payment.createdAt).toISOString(),
    verifiedAt: payment.verifiedAt ? payment.verifiedAt.toISOString() : null,
    status: payment.status,
    notes: payment.notes,
  };
}

export async function getStudentFeeOverview(
  studentId: string,
  referenceDate: Date = new Date()
): Promise<StudentFeeOverview> {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrollments: {
        include: { class: true },
        orderBy: { createdAt: "desc" },
      },
      feePayments: {
        orderBy: { billingMonth: "asc" },
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  const { rollNumber, className } = extractEnrollmentMeta(student.enrollments);
  const currency = student.feeCurrency || DEFAULT_FEE_CURRENCY;
  const hasConfiguredFee =
    typeof student.monthlyFeeAmount === "number" && student.monthlyFeeAmount > 0;
  const effectiveStartDate = resolveEffectiveFeeStartDate(student.feeStartDate);

  const paymentByMonth = new Map(student.feePayments.map((p) => [p.billingMonth, p]));
  const generated = generateBillingCycles({
    feeStartDate: effectiveStartDate,
    referenceDate,
    existingBillingMonths: student.feePayments.map((p) => p.billingMonth),
  });

  const cycles: StudentFeeCycleView[] = generated.map((cycle) => {
    const existing = paymentByMonth.get(cycle.billingMonth);
    const status = existing?.status ?? FeePaymentStatus.PENDING;
    const isSettledOrPendingVerification =
      status === FeePaymentStatus.VERIFIED || status === FeePaymentStatus.SUBMITTED;
    const isLate = !isSettledOrPendingVerification && cycle.isLate;
    const canPay = student.feesActive && hasConfiguredFee && !isSettledOrPendingVerification;

    // PRIVACY CONTRACT: Never expose raw `amount` on overview cycle rows.
    return {
      billingMonth: cycle.billingMonth,
      label: cycle.label,
      dueDate: cycle.dueDate.toISOString(),
      status,
      isLate,
      canPay,
      hasConfiguredFee,
      maskedAmount: MASKED_FEE_AMOUNT,
      currency,
      upiId: existing?.upiId || DEFAULT_UPI_ID,
      payeeName: DEFAULT_PAYEE_NAME,
      receiptNumber: existing?.receiptNumber ?? null,
      paidAt: existing?.paidAt ? existing.paidAt.toISOString() : null,
      verifiedAt: existing?.verifiedAt ? existing.verifiedAt.toISOString() : null,
      utrReference: existing?.utrReference ?? null,
      paymentMethod: existing?.paymentMethod ?? null,
      notes: existing?.notes ?? null,
    };
  });

  const receipts = student.feePayments
    .filter(
      (p) =>
        p.status === FeePaymentStatus.VERIFIED
    )
    .sort((a, b) => {
      const aTime = (a.paidAt ?? a.createdAt).getTime();
      const bTime = (b.paidAt ?? b.createdAt).getTime();
      return bTime - aTime;
    })
    .map((payment) =>
      toReceiptView({
        payment,
        studentName: student.name,
        studentCode: student.studentCode,
        rollNumber,
        className,
        currency,
      })
    );

  return {
    studentId: student.id,
    studentName: student.name,
    studentCode: student.studentCode,
    rollNumber,
    className,
    feesActive: student.feesActive,
    hasConfiguredFee,
    feeStartDate: effectiveStartDate.toISOString(),
    feeCurrency: currency,
    maskedAmount: MASKED_FEE_AMOUNT,
    upiId: DEFAULT_UPI_ID,
    payeeName: DEFAULT_PAYEE_NAME,
    cycles,
    receipts,
  };
}

export async function initiateStudentFeePayment(
  studentId: string,
  billingMonth: string,
  referenceDate: Date = new Date()
): Promise<FeePaymentInitiation> {
  parseBillingMonth(billingMonth);

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      feePayments: {
        where: { billingMonth },
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  if (!student.feesActive) {
    throw new Error("Fee collection is currently paused for your account.");
  }

  if (typeof student.monthlyFeeAmount !== "number" || student.monthlyFeeAmount <= 0) {
    throw new Error("Monthly fee has not been configured for your account yet.");
  }

  const existing = student.feePayments[0];
  if (existing?.status === FeePaymentStatus.VERIFIED) {
    throw new Error("Fee for this billing month has already been verified.");
  }
  if (existing?.status === FeePaymentStatus.SUBMITTED) {
    throw new Error("Payment for this billing month is already submitted for verification.");
  }

  const allowedCycles = generateBillingCycles({
    feeStartDate: student.feeStartDate,
    referenceDate,
    existingBillingMonths: existing ? [existing.billingMonth] : [],
  });
  const matchingCycle = allowedCycles.find((c) => c.billingMonth === billingMonth);
  if (!matchingCycle) {
    throw new Error(`Billing cycle ${billingMonth} is not open for payment.`);
  }

  const currency = student.feeCurrency || DEFAULT_FEE_CURRENCY;
  const query = buildUpiQuery({
    amount: student.monthlyFeeAmount,
    currency,
    billingMonth,
    studentCode: student.studentCode,
  });

  const upiUrl = `upi://pay?${query}`;
  const gpayUrl = `tez://upi/pay?${query}`;
  const qrCodeDataUrl = await QRCode.toDataURL(upiUrl, {
    width: 280,
    margin: 2,
  });

  return {
    billingMonth,
    label: matchingCycle.label,
    dueDate: matchingCycle.dueDate.toISOString(),
    isLate: matchingCycle.isLate,
    upiId: DEFAULT_UPI_ID,
    payeeName: DEFAULT_PAYEE_NAME,
    currency,
    amount: student.monthlyFeeAmount,
    gatewayEnabled: Boolean(currency === "INR" && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET),
    phonePeUrl: `phonepe://pay?${query}`,
    gpayUrl,
    upiUrl,
    qrCodeDataUrl,
  };
}

export async function confirmStudentFeePayment(
  studentId: string,
  input: ConfirmStudentFeePaymentInput,
  referenceDate: Date = new Date(),
  ipAddress?: string | null
): Promise<FeeReceiptView> {
  parseBillingMonth(input.billingMonth);

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrollments: {
        include: { class: true },
        orderBy: { createdAt: "desc" },
      },
      feePayments: {
        where: { billingMonth: input.billingMonth },
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  if (!student.feesActive) {
    throw new Error("Fee collection is currently paused for your account.");
  }

  if (typeof student.monthlyFeeAmount !== "number" || student.monthlyFeeAmount <= 0) {
    throw new Error("Monthly fee has not been configured for your account yet.");
  }

  const { rollNumber, className } = extractEnrollmentMeta(student.enrollments);
  const currency = student.feeCurrency || DEFAULT_FEE_CURRENCY;
  const existing = student.feePayments[0];

  if (existing?.status === FeePaymentStatus.VERIFIED) {
    throw new Error("Fee for this billing month has already been verified.");
  }

  const allowedCycles = generateBillingCycles({
    feeStartDate: student.feeStartDate,
    referenceDate,
    existingBillingMonths: existing ? [existing.billingMonth] : [],
  });
  const matchingCycle = allowedCycles.find((c) => c.billingMonth === input.billingMonth);
  if (!matchingCycle) {
    throw new Error(`Billing cycle ${input.billingMonth} is not open for payment.`);
  }

  const cleanMethod = input.paymentMethod?.trim() || "Google Pay / UPI";
  const cleanUtr = cleanMethod.toLowerCase() === "cash" ? null : input.utrReference?.trim() || null;
  const amount = student.monthlyFeeAmount;
  const { payment: savedPayment, notificationIds } = await prisma.$transaction(async (tx) => {
    const key = { studentId: student.id, billingMonth: input.billingMonth };
    const current = await tx.feePayment.upsert({
      where: { studentId_billingMonth: key },
      create: { ...key, dueDate: matchingCycle.dueDate, amount },
      update: {},
    });
    const changed = await tx.feePayment.updateMany({
      where: { id: current.id, status: { in: ["PENDING", "REJECTED"] } },
      data: {
        amount, status: "SUBMITTED", paymentMethod: cleanMethod, utrReference: cleanUtr,
        paidAt: referenceDate, receiptNumber: null, verifiedAt: null, verifiedBy: null, notes: null,
      },
    });
    const payment = await tx.feePayment.findUniqueOrThrow({ where: { id: current.id } });
    if (payment.status === "VERIFIED") throw new Error("Fee for this billing month has already been verified.");
    if (!changed.count) return { payment, notificationIds: [] };
    await logAudit({
      actorId: student.id, actorRole: "STUDENT", action: "FEE_PAYMENT_SUBMITTED",
      entityType: "FeePayment", entityId: payment.id,
      newValue: { ...key, amount, paymentMethod: cleanMethod, utrReference: cleanUtr }, ipAddress,
    }, tx);
    const notificationIds = await queueFeeNotification(tx, {
      paymentId: payment.id, studentId, event: "SUBMITTED", eventKey: referenceDate.toISOString(),
      detail: `Your ${cleanMethod} payment report for ${matchingCycle.label} (${currency} ${amount}) is awaiting approval.`,
    });
    return { payment, notificationIds };
  });
  await dispatchNotifications(notificationIds);

  return toReceiptView({
    payment: savedPayment,
    studentName: student.name,
    studentCode: student.studentCode,
    rollNumber,
    className,
    currency,
  });
}

export async function updateStudentFeeConfig(
  studentId: string,
  input: UpdateStudentFeeConfigInput,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
): Promise<AdminStudentFeeConfig> {
  const existing = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrollments: {
        include: { class: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!existing) {
    throw new Error("Student not found.");
  }

  const data: Prisma.StudentUpdateInput = {};

  if (input.monthlyFeeAmount !== undefined) {
    if (input.monthlyFeeAmount !== null) {
      if (!Number.isFinite(input.monthlyFeeAmount) || input.monthlyFeeAmount < 0) {
        throw new Error("Monthly fee amount must be a valid non-negative number.");
      }
    }
    data.monthlyFeeAmount = input.monthlyFeeAmount;
  }

  if (input.feesActive !== undefined) {
    data.feesActive = input.feesActive;
  }

  if (input.feeNotes !== undefined) {
    data.feeNotes = input.feeNotes ? input.feeNotes.trim() : null;
  }

  if (input.feeStartDate !== undefined) {
    data.feeStartDate = input.feeStartDate
      ? resolveEffectiveFeeStartDate(input.feeStartDate)
      : null;
  }

  const updated = await prisma.student.update({
    where: { id: studentId },
    data,
  });

  await logAudit({
    actorId: actor?.userId,
    actorRole: actor?.role,
    action: "STUDENT_FEE_CONFIG_UPDATED",
    entityType: "Student",
    entityId: studentId,
    oldValue: {
      monthlyFeeAmount: existing.monthlyFeeAmount,
      feesActive: existing.feesActive,
      feeNotes: existing.feeNotes,
      feeStartDate: existing.feeStartDate?.toISOString() ?? null,
    },
    newValue: {
      monthlyFeeAmount: updated.monthlyFeeAmount,
      feesActive: updated.feesActive,
      feeNotes: updated.feeNotes,
      feeStartDate: updated.feeStartDate?.toISOString() ?? null,
    },
    ipAddress,
  });

  const { rollNumber, className, classNumber } = extractEnrollmentMeta(existing.enrollments);
  return {
    studentId: updated.id,
    studentCode: updated.studentCode,
    name: updated.name,
    rollNumber,
    className,
    classNumber,
    monthlyFeeAmount: updated.monthlyFeeAmount,
    feeCurrency: updated.feeCurrency || DEFAULT_FEE_CURRENCY,
    feesActive: updated.feesActive,
    feeNotes: updated.feeNotes,
    feeStartDate: resolveEffectiveFeeStartDate(updated.feeStartDate).toISOString(),
  };
}

export async function getAdminStudentFeeDetail(
  studentId: string,
  referenceDate: Date = new Date()
) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrollments: {
        include: { class: true },
        orderBy: { createdAt: "desc" },
      },
      feePayments: {
        orderBy: { billingMonth: "asc" },
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  const { rollNumber, className, classNumber } = extractEnrollmentMeta(student.enrollments);
  const currency = student.feeCurrency || DEFAULT_FEE_CURRENCY;
  const hasConfiguredFee =
    typeof student.monthlyFeeAmount === "number" && student.monthlyFeeAmount > 0;
  const effectiveStartDate = resolveEffectiveFeeStartDate(student.feeStartDate);
  const paymentByMonth = new Map(student.feePayments.map((p) => [p.billingMonth, p]));

  const cycles: AdminFeeCycleView[] = generateBillingCycles({
    feeStartDate: effectiveStartDate,
    referenceDate,
    existingBillingMonths: student.feePayments.map((p) => p.billingMonth),
  }).map((cycle) => {
    const existing = paymentByMonth.get(cycle.billingMonth);
    const status = existing?.status ?? FeePaymentStatus.PENDING;
    const settled =
      status === FeePaymentStatus.VERIFIED || status === FeePaymentStatus.SUBMITTED;
    return {
      billingMonth: cycle.billingMonth,
      label: cycle.label,
      dueDate: cycle.dueDate.toISOString(),
      status,
      isLate: !settled && cycle.isLate,
      canPay: student.feesActive && hasConfiguredFee && !settled,
      hasConfiguredFee,
      amount: existing?.amount ?? student.monthlyFeeAmount ?? null,
      maskedAmount: MASKED_FEE_AMOUNT,
      currency,
      upiId: existing?.upiId || DEFAULT_UPI_ID,
      payeeName: DEFAULT_PAYEE_NAME,
      receiptNumber: existing?.receiptNumber ?? null,
      paidAt: existing?.paidAt ? existing.paidAt.toISOString() : null,
      verifiedAt: existing?.verifiedAt ? existing.verifiedAt.toISOString() : null,
      utrReference: existing?.utrReference ?? null,
      paymentMethod: existing?.paymentMethod ?? null,
      notes: existing?.notes ?? null,
    };
  });

  const payments = student.feePayments
    .slice()
    .sort((a, b) => (b.paidAt ?? b.createdAt).getTime() - (a.paidAt ?? a.createdAt).getTime())
    .map((payment) =>
      toReceiptView({
        payment,
        studentName: student.name,
        studentCode: student.studentCode,
        rollNumber,
        className,
        currency,
      })
    );

  const feeConfig: AdminStudentFeeConfig = {
    studentId: student.id,
    studentCode: student.studentCode,
    name: student.name,
    rollNumber,
    className,
    classNumber,
    monthlyFeeAmount: student.monthlyFeeAmount,
    feeCurrency: currency,
    feesActive: student.feesActive,
    feeNotes: student.feeNotes,
    feeStartDate: effectiveStartDate.toISOString(),
  };

  return {
    feeConfig,
    cycles,
    payments,
  };
}

export async function listAdminFeeRecords(
  filters?: AdminFeeListFilters,
  referenceDate: Date = new Date()
): Promise<AdminFeeRecordsResult> {
  const where: Prisma.StudentWhereInput = {};

  if (filters?.search && filters.search.trim().length > 0) {
    const s = filters.search.trim();
    where.OR = [
      { name: { contains: s, mode: "insensitive" } },
      { studentCode: { contains: s, mode: "insensitive" } },
      { feePayments: { some: { receiptNumber: { contains: s, mode: "insensitive" } } } },
      {
        enrollments: {
          some: {
            rollNumber: { contains: s, mode: "insensitive" },
          },
        },
      },
    ];
  }

  if (filters?.classNumber) {
    where.enrollments = {
      some: {
        class: { classNumber: filters.classNumber },
      },
    };
  }

  const students = await prisma.student.findMany({
    where,
    include: {
      enrollments: {
        include: { class: true },
        orderBy: { createdAt: "desc" },
      },
      feePayments: {
        orderBy: { billingMonth: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });

  const allPayments: FeeReceiptView[] = [];
  let totalCollectedAmount = 0;
  let pendingVerificationCount = 0;
  let overdueStudentCount = 0;
  let configuredStudents = 0;

  const studentRows: AdminStudentFeeRow[] = students.map((stu) => {
    const { rollNumber, className, classNumber } = extractEnrollmentMeta(stu.enrollments);
    const currency = stu.feeCurrency || DEFAULT_FEE_CURRENCY;
    const hasConfiguredFee =
      typeof stu.monthlyFeeAmount === "number" && stu.monthlyFeeAmount > 0;
    if (hasConfiguredFee) configuredStudents += 1;

    const effectiveStartDate = resolveEffectiveFeeStartDate(stu.feeStartDate);
    const paymentByMonth = new Map(stu.feePayments.map((p) => [p.billingMonth, p]));

    const cycles: AdminFeeCycleView[] = generateBillingCycles({
      feeStartDate: effectiveStartDate,
      referenceDate,
      existingBillingMonths: stu.feePayments.map((p) => p.billingMonth),
    }).map((cycle) => {
      const existing = paymentByMonth.get(cycle.billingMonth);
      const status = existing?.status ?? FeePaymentStatus.PENDING;
      const settled =
        status === FeePaymentStatus.VERIFIED || status === FeePaymentStatus.SUBMITTED;
      return {
        billingMonth: cycle.billingMonth,
        label: cycle.label,
        dueDate: cycle.dueDate.toISOString(),
        status,
        isLate: !settled && cycle.isLate,
        canPay: stu.feesActive && hasConfiguredFee && !settled,
        hasConfiguredFee,
        amount: existing?.amount ?? stu.monthlyFeeAmount ?? null,
        maskedAmount: MASKED_FEE_AMOUNT,
        currency,
        upiId: existing?.upiId || DEFAULT_UPI_ID,
        payeeName: DEFAULT_PAYEE_NAME,
        receiptNumber: existing?.receiptNumber ?? null,
        paidAt: existing?.paidAt ? existing.paidAt.toISOString() : null,
        verifiedAt: existing?.verifiedAt ? existing.verifiedAt.toISOString() : null,
        utrReference: existing?.utrReference ?? null,
        paymentMethod: existing?.paymentMethod ?? null,
        notes: existing?.notes ?? null,
      };
    });

    const filteredCycles = filters?.billingMonth
      ? cycles.filter((c) => c.billingMonth === filters.billingMonth)
      : cycles;

    const overdueCount = filteredCycles.filter((c) => c.isLate).length;
    const pendingCount = filteredCycles.filter(
      (c) => c.status === FeePaymentStatus.PENDING || c.status === FeePaymentStatus.REJECTED
    ).length;
    const submittedCount = filteredCycles.filter(
      (c) => c.status === FeePaymentStatus.SUBMITTED
    ).length;
    const verifiedCount = filteredCycles.filter(
      (c) => c.status === FeePaymentStatus.VERIFIED
    ).length;
    const totalPaidAmount = stu.feePayments
      .filter((p) => p.status === FeePaymentStatus.VERIFIED)
      .reduce((sum, p) => sum + p.amount, 0);

    if (overdueCount > 0 && stu.feesActive && hasConfiguredFee) {
      overdueStudentCount += 1;
    }

    const nextDueCycle =
      filteredCycles.find(
        (c) => c.status === FeePaymentStatus.PENDING || c.status === FeePaymentStatus.REJECTED
      ) ?? null;

    for (const payment of stu.feePayments) {
      if (payment.status === FeePaymentStatus.VERIFIED) {
        totalCollectedAmount += payment.amount;
      } else if (payment.status === FeePaymentStatus.SUBMITTED) {
        pendingVerificationCount += 1;
      }

      if (filters?.status && payment.status !== filters.status) continue;
      if (filters?.billingMonth && payment.billingMonth !== filters.billingMonth) continue;

      allPayments.push(
        toReceiptView({
          payment,
          studentName: stu.name,
          studentCode: stu.studentCode,
          rollNumber,
          className,
          currency,
        })
      );
    }

    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      name: stu.name,
      rollNumber,
      className,
      classNumber,
      monthlyFeeAmount: stu.monthlyFeeAmount,
      feeCurrency: currency,
      feesActive: stu.feesActive,
      feeNotes: stu.feeNotes,
      feeStartDate: effectiveStartDate.toISOString(),
      overdueCount,
      pendingCount,
      submittedCount,
      verifiedCount,
      totalPaidAmount,
      nextDueCycle,
      cycles: filteredCycles,
    };
  });

  allPayments.sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());

  const visibleStudents = filters?.status
    ? studentRows.filter((row) => row.cycles.some((c) => c.status === filters.status))
    : studentRows;

  return {
    students: visibleStudents,
    payments: allPayments,
    summary: {
      totalStudents: students.length,
      configuredStudents,
      totalCollectedAmount,
      pendingVerificationCount,
      overdueStudentCount,
    },
  };
}

export async function verifyFeePayment(
  paymentId: string,
  input: VerifyFeePaymentInput,
  adminUserId: string,
  ipAddress?: string | null
): Promise<FeeReceiptView> {
  if (input.status !== "VERIFIED" && input.status !== "REJECTED") {
    throw new Error('Status must be either "VERIFIED" or "REJECTED".');
  }

  const existing = await prisma.feePayment.findUnique({
    where: { id: paymentId },
    include: {
      student: {
        include: {
          enrollments: {
            include: { class: true },
            orderBy: { createdAt: "desc" },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new Error("Fee payment record not found.");
  }

  const targetStatus =
    input.status === "VERIFIED" ? FeePaymentStatus.VERIFIED : FeePaymentStatus.REJECTED;

  const { payment: updated, notificationIds } = await prisma.$transaction(async (tx) => {
    const changed = await tx.feePayment.updateMany({
      where: { id: paymentId, status: "SUBMITTED", paidAt: existing.paidAt },
      data: {
        status: targetStatus, verifiedAt: new Date(), verifiedBy: adminUserId,
        receiptNumber: targetStatus === "VERIFIED"
          ? existing.receiptNumber || generateReceiptNumber(existing.billingMonth)
          : null,
        notes: input.notes?.trim() || null,
      },
    });
    const payment = await tx.feePayment.findUniqueOrThrow({ where: { id: paymentId } });
    if (!changed.count) {
      if (payment.status !== targetStatus) throw new Error("This payment is no longer awaiting review.");
      return { payment, notificationIds: [] };
    }
    await logAudit({
      actorId: adminUserId, actorRole: "ADMIN",
      action: targetStatus === "VERIFIED" ? "FEE_PAYMENT_VERIFIED" : "FEE_PAYMENT_REJECTED",
      entityType: "FeePayment", entityId: paymentId, oldValue: { status: existing.status },
      newValue: { status: payment.status, notes: payment.notes, receiptNumber: payment.receiptNumber }, ipAddress,
    }, tx);
    const month = formatBillingMonthLabel(payment.billingMonth);
    const notificationIds = await queueFeeNotification(tx, {
      paymentId, studentId: payment.studentId, event: targetStatus === "VERIFIED" ? "APPROVED" : "REJECTED",
      eventKey: payment.paidAt?.toISOString(),
      detail: targetStatus === "VERIFIED"
        ? `Your fee for ${month} was approved. Download receipt ${payment.receiptNumber} from Fees in your student account.`
        : `Your payment report for ${month} was rejected.${payment.notes ? " " + payment.notes : ""} Check your Fees page for details.`,
    });
    return { payment, notificationIds };
  });
  await dispatchNotifications(notificationIds);

  const { rollNumber, className } = extractEnrollmentMeta(existing.student.enrollments);
  return toReceiptView({
    payment: updated,
    studentName: existing.student.name,
    studentCode: existing.student.studentCode,
    rollNumber,
    className,
    currency: existing.student.feeCurrency || DEFAULT_FEE_CURRENCY,
  });
}

export async function deleteRejectedFeePayment(paymentId: string, adminUserId: string, expectedUpdate?: Date) {
  return prisma.$transaction(async (tx) => {
    const removed = await tx.feePayment.deleteMany({ where: { id: paymentId, status: "REJECTED", updatedAt: expectedUpdate } });
    if (!removed.count) throw new Error("Only an existing rejected payment report can be deleted.");
    await logAudit({ actorId: adminUserId, actorRole: "ADMIN", action: "FEE_PAYMENT_DELETED", entityType: "FeePayment", entityId: paymentId }, tx);
  });
}

export async function getApprovedStudentReceipt(studentId: string, paymentId: string) {
  const payment = await prisma.feePayment.findFirst({
    where: { id: paymentId, studentId, status: "VERIFIED" },
    include: { student: { include: { enrollments: { include: { class: true }, orderBy: { createdAt: "desc" } } } } },
  });
  if (!payment?.receiptNumber) return null;
  return toReceiptView({
    payment, studentName: payment.student.name, studentCode: payment.student.studentCode,
    ...extractEnrollmentMeta(payment.student.enrollments), currency: payment.student.feeCurrency,
  });
}
