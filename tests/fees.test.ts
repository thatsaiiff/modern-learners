import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FeePaymentStatus } from "@prisma/client";

const mockState = vi.hoisted(() => ({
  studentSession: null as { studentId: string; studentCode: string; role: "STUDENT" } | null,
  adminSession: null as { userId: string; role: "ADMIN" | "TEACHER" } | null,
  students: new Map<string, any>(),
  payments: new Map<string, any>(), // key: `${studentId}:${billingMonth}`
  outboundNotices: [] as any[],
  auditLogs: [] as any[],
}));

vi.mock("nodemailer", () => ({
  createTransport: vi.fn(() => ({
    sendMail: vi.fn(async () => ({ messageId: "mock-smtp-id" })),
    close: vi.fn(),
  })),
}));

vi.mock("@/lib/auth/session", () => ({
  getStudentSession: vi.fn(async () => mockState.studentSession),
  getAdminSession: vi.fn(async () => mockState.adminSession),
  getAnySession: vi.fn(async () => mockState.adminSession ?? mockState.studentSession),
}));

vi.mock("@/lib/prisma", () => {
  const findPaymentById = (id: string) => {
    for (const p of mockState.payments.values()) {
      if (p.id === id) return p;
    }
    return null;
  };

  const prismaMock: any = {
    $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    student: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const stu = mockState.students.get(where?.id);
        if (!stu) return null;
        const result: any = { ...stu };
        if (include?.enrollments) {
          result.enrollments = stu.enrollments ?? [];
        }
        if (include?.feePayments) {
          const allForStudent = Array.from(mockState.payments.values()).filter(
            (p) => p.studentId === stu.id
          );
          const monthFilter = include.feePayments?.where?.billingMonth;
          result.feePayments = monthFilter
            ? allForStudent.filter((p) => p.billingMonth === monthFilter)
            : allForStudent;
        }
        return result;
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => {
        const stu = mockState.students.get(where?.id);
        if (!stu) throw new Error("Student not found");
        return stu;
      }),
      findMany: vi.fn(async () => {
        return Array.from(mockState.students.values()).map((stu) => ({
          ...stu,
          enrollments: stu.enrollments ?? [],
          feePayments: Array.from(mockState.payments.values()).filter(
            (p) => p.studentId === stu.id
          ),
        }));
      }),
      count: vi.fn(async () => mockState.students.size),
      update: vi.fn(async ({ where, data }: any) => {
        const stu = mockState.students.get(where.id);
        if (!stu) throw new Error("Not found");
        const updated = { ...stu, ...data, updatedAt: new Date() };
        mockState.students.set(where.id, updated);
        return updated;
      }),
    },
    user: {
      findMany: vi.fn(async () => []),
    },
    outboundNotice: {
      upsert: vi.fn(async ({ create }: any) => {
        const row = {
          id: `notice-${mockState.outboundNotices.length + 1}`,
          attempts: 0,
          sentAt: null,
          nextAttemptAt: new Date(),
          lastError: null,
          ...create,
        };
        mockState.outboundNotices.push(row);
        return row;
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => {
        const found = mockState.outboundNotices.find((n) => n.id === where.id);
        if (!found) throw new Error("Notice not found");
        return found;
      }),
      findMany: vi.fn(async () => []),
    },
    academicSession: {
      findFirst: vi.fn(async () => ({ id: "sess-1", name: "2026-27", isActive: true })),
    },
    feePayment: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const payment = findPaymentById(where?.id);
        if (!payment) return null;
        if (include?.student) {
          const stu = mockState.students.get(payment.studentId);
          return {
            ...payment,
            student: {
              ...stu,
              enrollments: stu?.enrollments ?? [],
            },
          };
        }
        return payment;
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => {
        const payment = findPaymentById(where?.id);
        if (!payment) throw new Error("Payment not found");
        return payment;
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const key = `${where.studentId_billingMonth.studentId}:${where.studentId_billingMonth.billingMonth}`;
        const existing = mockState.payments.get(key);
        const now = new Date();
        const saved = existing
          ? { ...existing, ...update, updatedAt: now }
          : {
              id: `pay-${mockState.payments.size + 1}`,
              status: FeePaymentStatus.PENDING,
              upiId: "ohola@axisb",
              paymentMethod: null,
              utrReference: null,
              receiptNumber: null,
              paidAt: null,
              createdAt: now,
              updatedAt: now,
              verifiedAt: null,
              verifiedBy: null,
              notes: null,
              ...create,
            };
        mockState.payments.set(key, saved);
        return saved;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const existing = findPaymentById(where.id);
        if (!existing) return { count: 0 };
        if (where.status?.in && !where.status.in.includes(existing.status)) {
          return { count: 0 };
        }
        if (typeof where.status === "string" && existing.status !== where.status) {
          return { count: 0 };
        }
        const key = `${existing.studentId}:${existing.billingMonth}`;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mockState.payments.set(key, updated);
        return { count: 1 };
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const existing = findPaymentById(where.id);
        if (!existing) return { count: 0 };
        if (where.status && existing.status !== where.status) return { count: 0 };
        mockState.payments.delete(`${existing.studentId}:${existing.billingMonth}`);
        return { count: 1 };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = findPaymentById(where.id);
        if (!existing) throw new Error("Not found");
        const key = `${existing.studentId}:${existing.billingMonth}`;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mockState.payments.set(key, updated);
        return updated;
      }),
    },
    auditLog: {
      create: vi.fn(async ({ data }: any) => {
        mockState.auditLogs.push(data);
        return { id: `audit-${mockState.auditLogs.length}`, ...data };
      }),
    },
  };

  return { default: prismaMock, prisma: prismaMock };
});

import {
  DEFAULT_UPI_ID,
  DEFAULT_PAYEE_NAME,
  DEFAULT_FEE_START,
  MASKED_FEE_AMOUNT,
  generateBillingCycles,
  getDueDateForBillingMonth,
  getStudentFeeOverview,
  initiateStudentFeePayment,
  confirmStudentFeePayment,
  updateStudentFeeConfig,
  listAdminFeeRecords,
  verifyFeePayment,
  deleteRejectedFeePayment,
} from "@/lib/services/fee.service";
import { deliver } from "@/lib/services/notification.service";
import { createTransport } from "nodemailer";
import { GET as getStudentFeesRoute } from "@/app/api/student/fees/route";
import { POST as initiateStudentFeeRoute } from "@/app/api/student/fees/initiate/route";
import { POST as confirmStudentFeeRoute } from "@/app/api/student/fees/confirm/route";
import { GET as getAdminFeesRoute } from "@/app/api/admin/fees/route";
import {
  GET as getAdminStudentFeesRoute,
  PATCH as patchAdminStudentFeesRoute,
} from "@/app/api/admin/students/[id]/fees/route";
import { POST as verifyAdminFeeRoute } from "@/app/api/admin/fees/[paymentId]/verify/route";
import { GET as getStudentsRoute } from "@/app/api/students/route";

function seedDefaultStudent(overrides: Partial<any> = {}) {
  const stu = {
    id: "stu-1",
    studentCode: "STU-000001",
    name: "Azlan Khan",
    status: "ACTIVE",
    phone: "9999999999",
    dateOfBirth: null,
    joinedAt: new Date("2026-10-01T00:00:00Z"),
    monthlyFeeAmount: 2750,
    feeCurrency: "INR",
    feeNotes: "Monthly Class 8 Tuition",
    feesActive: true,
    feeStartDate: null,
    enrollments: [
      {
        id: "enr-1",
        status: "ACTIVE",
        rollNumber: "08-2627-001",
        class: { id: "cls-8", classNumber: 8, name: "Class 8" },
        academicSession: { id: "sess-1", name: "2026-27" },
      },
    ],
    ...overrides,
  };
  mockState.students.set(stu.id, stu);
  return stu;
}

describe("Student Fees & UPI Payments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.studentSession = null;
    mockState.adminSession = null;
    mockState.students.clear();
    mockState.payments.clear();
    mockState.outboundNotices = [];
    mockState.auditLogs = [];
  });

  it("generates monthly cycles starting Dec 30, 2026 on the 30th (clamping Feb to 28/29)", () => {
    expect(DEFAULT_FEE_START).toBe("2026-12-30");
    expect(DEFAULT_UPI_ID).toBe("ohola@axisb");
    expect(DEFAULT_PAYEE_NAME).toBe("Mindora");

    // Non-leap Feb 2027 clamps to Feb 28; leap Feb 2028 clamps to Feb 29
    expect(getDueDateForBillingMonth("2026-12").toISOString().slice(0, 10)).toBe("2026-12-30");
    expect(getDueDateForBillingMonth("2027-02").toISOString().slice(0, 10)).toBe("2027-02-28");
    expect(getDueDateForBillingMonth("2028-02").toISOString().slice(0, 10)).toBe("2028-02-29");

    // Before Dec 30, 2026 -> only upcoming 2026-12 cycle, not late
    const earlyCycles = generateBillingCycles({
      feeStartDate: null,
      referenceDate: new Date("2026-12-08T12:00:00Z"),
    });
    expect(earlyCycles.map((c) => c.billingMonth)).toEqual(["2026-12"]);
    expect(earlyCycles[0].isLate).toBe(false);

    // On March 5, 2027 -> unpaid past cycles 2026-12, 2027-01, 2027-02 are late, 2027-03 is upcoming
    const laterCycles = generateBillingCycles({
      feeStartDate: null,
      referenceDate: new Date("2027-03-05T12:00:00Z"),
    });
    expect(laterCycles.map((c) => c.billingMonth)).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
    expect(laterCycles[0].isLate).toBe(true);
    expect(laterCycles[1].isLate).toBe(true);
    expect(laterCycles[2].isLate).toBe(true);
    expect(laterCycles[3].isLate).toBe(false);
  });

  it("enforces privacy contract: overview hides exact rupee amount on unpaid cycles", async () => {
    seedDefaultStudent({ monthlyFeeAmount: 2750 });

    const overview = await getStudentFeeOverview("stu-1", new Date("2027-02-10T10:00:00Z"));
    expect(overview.maskedAmount).toBe(MASKED_FEE_AMOUNT);
    expect(overview.upiId).toBe("ohola@axisb");
    expect(overview.hasConfiguredFee).toBe(true);
    expect(overview.cycles.length).toBeGreaterThanOrEqual(3);

    for (const cycle of overview.cycles) {
      expect(cycle.maskedAmount).toBe("••••");
      expect("amount" in cycle).toBe(false);
      // Late cycles remain payable
      expect(cycle.canPay).toBe(true);
    }

    // Raw rupee figure must never appear anywhere in the unpaid overview payload
    expect(JSON.stringify(overview)).not.toContain("2750");
  });

  it("initiates UPI / Google Pay checkout with exact amount and generates QR code, even when late", async () => {
    seedDefaultStudent({ monthlyFeeAmount: 2750 });

    // Late on 2027-01-15 for 2026-12 cycle — must STILL be payable
    const init = await initiateStudentFeePayment(
      "stu-1",
      "2026-12",
      new Date("2027-01-15T10:00:00Z")
    );

    expect(init.isLate).toBe(true);
    expect(init.upiId).toBe("ohola@axisb");
    expect(init.amount).toBe(2750);
    expect(init.gpayUrl).toContain("tez://upi/pay?");
    expect(init.gpayUrl).toContain("pa=ohola@axisb");
    expect(init.gpayUrl).toContain("am=2750");
    expect(init.upiUrl).toContain("upi://pay?");
    expect(init.upiUrl).toContain("pa=ohola@axisb");
    expect(init.upiUrl).toContain("am=2750");
    expect(init.qrCodeDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("confirms payment, generates unique receipt number, and verifies/rejects via admin", async () => {
    seedDefaultStudent({ monthlyFeeAmount: 3200 });

    const receipt = await confirmStudentFeePayment(
      "stu-1",
      {
        billingMonth: "2026-12",
        utrReference: "UTR412398765",
        paymentMethod: "Google Pay",
      },
      new Date("2026-12-31T10:00:00Z")
    );

    expect(receipt.studentName).toBe("Azlan Khan");
    expect(receipt.studentCode).toBe("STU-000001");
    expect(receipt.rollNumber).toBe("08-2627-001");
    expect(receipt.billingMonth).toBe("2026-12");
    expect(receipt.amount).toBe(3200);
    expect(receipt.upiId).toBe("ohola@axisb");
    expect(receipt.utrReference).toBe("UTR412398765");
    expect(receipt.status).toBe(FeePaymentStatus.SUBMITTED);

    // Overview lists upcoming unpaid cycles masked without leaking amount
    const overview = await getStudentFeeOverview("stu-1", new Date("2027-01-10T10:00:00Z"));
    const janCycle = overview.cycles.find((c) => c.billingMonth === "2027-01");
    expect(janCycle?.canPay).toBe(true);
    expect("amount" in janCycle!).toBe(false);

    // Admin lists & verifies -> generates official ML-FEE-YYYYMM-XXXX receipt
    const adminRecords = await listAdminFeeRecords({}, new Date("2027-01-10T10:00:00Z"));
    expect(adminRecords.summary.pendingVerificationCount).toBe(1);
    expect(adminRecords.payments).toHaveLength(1);

    const verified = await verifyFeePayment(
      receipt.id,
      { status: "VERIFIED", notes: "Confirmed in Axis Bank" },
      "admin-1"
    );
    expect(verified.status).toBe(FeePaymentStatus.VERIFIED);
    expect(verified.receiptNumber).toMatch(/^ML-FEE-202612-[A-Z0-9]{4,}$/);
    expect(verified.notes).toBe("Confirmed in Axis Bank");

    const overviewAfterVerify = await getStudentFeeOverview("stu-1", new Date("2027-01-10T10:00:00Z"));
    expect(overviewAfterVerify.receipts).toHaveLength(1);
    expect(overviewAfterVerify.receipts[0].receiptNumber).toBe(verified.receiptNumber);
  });

  it("updates student fee config via admin helper and allows re-payment if rejected", async () => {
    seedDefaultStudent({ monthlyFeeAmount: 1500 });

    const updatedConfig = await updateStudentFeeConfig(
      "stu-1",
      {
        monthlyFeeAmount: 1800,
        feesActive: true,
        feeNotes: "Updated for term",
        feeStartDate: "2026-12-30",
      },
      { userId: "admin-1", role: "ADMIN" }
    );
    expect(updatedConfig.monthlyFeeAmount).toBe(1800);

    const receipt = await confirmStudentFeePayment(
      "stu-1",
      { billingMonth: "2026-12", utrReference: "BAD-UTR" },
      new Date("2026-12-28T10:00:00Z")
    );
    await verifyFeePayment(receipt.id, { status: "REJECTED", notes: "UTR mismatch" }, "admin-1");

    const overviewAfterReject = await getStudentFeeOverview(
      "stu-1",
      new Date("2026-12-28T12:00:00Z")
    );
    expect(overviewAfterReject.cycles[0].status).toBe(FeePaymentStatus.REJECTED);
    expect(overviewAfterReject.cycles[0].canPay).toBe(true);
    expect(overviewAfterReject.receipts).toHaveLength(0);

    await deleteRejectedFeePayment(receipt.id, "admin-1");
    expect(mockState.payments.size).toBe(0);
  });

  it("gates all student and admin fee API routes and includes fee fields in GET /api/students", async () => {
    seedDefaultStudent({ monthlyFeeAmount: 2500 });

    // Unauthenticated requests return 401
    expect((await getStudentFeesRoute()).status).toBe(401);
    expect(
      (
        await initiateStudentFeeRoute(
          new NextRequest("http://localhost/api/student/fees/initiate", {
            method: "POST",
            body: JSON.stringify({ billingMonth: "2026-12" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await confirmStudentFeeRoute(
          new NextRequest("http://localhost/api/student/fees/confirm", {
            method: "POST",
            body: JSON.stringify({ billingMonth: "2026-12" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (await getAdminFeesRoute(new NextRequest("http://localhost/api/admin/fees"))).status
    ).toBe(401);
    expect(
      (
        await getAdminStudentFeesRoute(
          new NextRequest("http://localhost/api/admin/students/stu-1/fees"),
          { params: Promise.resolve({ id: "stu-1" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await verifyAdminFeeRoute(
          new NextRequest("http://localhost/api/admin/fees/pay-1/verify", {
            method: "POST",
            body: JSON.stringify({ status: "VERIFIED" }),
          }),
          { params: Promise.resolve({ paymentId: "pay-1" }) }
        )
      ).status
    ).toBe(401);

    // Student session works on student routes
    mockState.studentSession = { studentId: "stu-1", studentCode: "STU-000001", role: "STUDENT" };
    const stuFeesRes = await getStudentFeesRoute();
    expect(stuFeesRes.status).toBe(200);
    const stuFeesBody = await stuFeesRes.json();
    expect(stuFeesBody.success).toBe(true);
    expect(stuFeesBody.overview.maskedAmount).toBe("••••");
    expect(JSON.stringify(stuFeesBody)).not.toContain("2500");

    // Admin session works on GET /api/students and PATCH /api/admin/students/[id]/fees
    mockState.studentSession = null;
    mockState.adminSession = { userId: "admin-1", role: "ADMIN" };

    const studentsRes = await getStudentsRoute(new NextRequest("http://localhost/api/students"));
    expect(studentsRes.status).toBe(200);
    const studentsBody = await studentsRes.json();
    expect(studentsBody.students[0].monthlyFeeAmount).toBe(2500);
    expect(studentsBody.students[0].feesActive).toBe(true);

    const patchRes = await patchAdminStudentFeesRoute(
      new NextRequest("http://localhost/api/admin/students/stu-1/fees", {
        method: "PATCH",
        body: JSON.stringify({ monthlyFeeAmount: 3000, feeNotes: "Class 8 updated" }),
      }),
      { params: Promise.resolve({ id: "stu-1" }) }
    );
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.feeConfig.monthlyFeeAmount).toBe(3000);
  });

  it("wires admin fee ledger sorting, rejected delete, and student fee editing views", () => {
    const adminFeesUi = readFileSync(
      join(process.cwd(), "components/admin/admin-fees-view.tsx"),
      "utf8"
    );
    const editStudentModalUi = readFileSync(
      join(process.cwd(), "components/admin/edit-student-modal.tsx"),
      "utf8"
    );

    expect(adminFeesUi).toContain("/api/admin/fees");
    expect(adminFeesUi).toContain("/api/admin/fees/${paymentId}/verify");
    expect(adminFeesUi).toContain("/api/admin/fees/${deleteTarget.id}");
    expect(adminFeesUi).toContain("Delete Rejected Entry");
    expect(adminFeesUi).toContain("Sort: Student Name");
    expect(adminFeesUi).toContain("Sort: Date Paid");
    expect(adminFeesUi).toContain("ohola@axisb");

    expect(editStudentModalUi).toContain("monthlyFeeAmount");
    expect(editStudentModalUi).toContain("feesActive");
    expect(editStudentModalUi).toContain("feeStartDate");
    expect(editStudentModalUi).toContain("feeNotes");
  });

  it("supports EmailGini REST email delivery and falls back to Gmail SMTP when configured", async () => {
    const notice = {
      id: "notice-1",
      eventKey: "fee:pay-1:SUBMITTED",
      channel: "EMAIL" as const,
      recipient: "student@example.org",
      subject: "Fee payment submitted",
      message: "Your payment report is awaiting approval.",
      attempts: 1,
      nextAttemptAt: new Date(),
      sentAt: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const origEnv = { ...process.env };
    const origFetch = global.fetch;

    try {
      // 1) EmailGini primary transport succeeds
      process.env.EMAIL_GINI_API_KEY = "test-gini-key";
      process.env.EMAIL_GINI_API_URL = "https://emailgini.example/send";
      delete process.env.GMAIL_USER;
      delete process.env.GMAIL_APP_PASSWORD;

      const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
      global.fetch = fetchMock as any;

      await deliver(notice);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "https://emailgini.example/send",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer test-gini-key",
            "x-api-key": "test-gini-key",
          }),
        })
      );

      // 2) EmailGini failure falls back cleanly to Gmail SMTP when set
      global.fetch = vi.fn(async () => new Response("error", { status: 502 })) as any;
      process.env.GMAIL_USER = "sender@gmail.com";
      process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";

      await deliver(notice);
      expect(createTransport).toHaveBeenCalledTimes(1);

      // 3) Neither EmailGini nor Gmail configured fails closed with clear error
      delete process.env.EMAIL_GINI_API_KEY;
      delete process.env.GMAIL_USER;
      delete process.env.GMAIL_APP_PASSWORD;
      await expect(deliver(notice)).rejects.toThrow("Email sender setup required");
    } finally {
      process.env = origEnv;
      global.fetch = origFetch;
    }
  });
});
