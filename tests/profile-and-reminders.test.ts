import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const mockPrisma = vi.hoisted(() => ({
  systemSetting: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  student: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  auditLog: {
    findMany: vi.fn(),
  },
  outboundNotice: {
    upsert: vi.fn(),
  },
  $transaction: vi.fn(),
}));

const mockLogAudit = vi.hoisted(() => vi.fn());
const mockDispatch = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@/lib/prisma", () => ({ default: mockPrisma }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: mockLogAudit }));
vi.mock("@/lib/services/notification.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/notification.service")>();
  return {
    ...actual,
    dispatchNotifications: mockDispatch,
  };
});

import {
  submitStudentProfileUpdate,
  resolveProfileRequest,
} from "@/lib/services/profile-request.service";
import {
  getReminderTargets,
  buildWhatsappDirectUrl,
  DEFAULT_REMINDER_TEMPLATES,
} from "@/lib/services/student-reminders.service";

describe("Student Profile Update Requests & Multi-Category Reminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("queues profile update as PENDING when Auto-Approve is OFF", async () => {
    mockPrisma.student.findUnique.mockResolvedValue({
      id: "stu-1",
      name: "Awesh Ansari",
      phone: "+919876543210",
      email: "awesh@example.com",
      enrollments: [{ class: { name: "Class 7" }, rollNumber: "07-2627-002" }],
    });
    mockPrisma.systemSetting.findUnique.mockResolvedValue({ value: false });

    const res = await submitStudentProfileUpdate("stu-1", {
      name: "Awesh A. Ansari",
      phone: "9988776655",
    });

    expect(res.status).toBe("PENDING");
    expect(mockPrisma.student.update).not.toHaveBeenCalled();
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PROFILE_UPDATE_PENDING",
        entityType: "StudentProfileRequest",
        entityId: "stu-1",
      })
    );
  });

  it("applies profile update immediately when Auto-Approve is ON", async () => {
    mockPrisma.student.findUnique.mockResolvedValue({
      id: "stu-1",
      name: "Awesh Ansari",
      phone: null,
      email: null,
      enrollments: [{ class: { name: "Class 7" }, rollNumber: "07-2627-002" }],
    });
    mockPrisma.systemSetting.findUnique.mockResolvedValue({ value: true });
    mockPrisma.student.update.mockResolvedValue({
      id: "stu-1",
      name: "Awesh Ansari",
      phone: "+919988776655",
      email: "awesh.new@gmail.com",
    });

    const res = await submitStudentProfileUpdate("stu-1", {
      phone: "9988776655",
      email: "awesh.new@gmail.com",
    });

    expect(res.status).toBe("APPROVED");
    expect(mockPrisma.student.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "stu-1" },
        data: { phone: "+919988776655", email: "awesh.new@gmail.com" },
      })
    );
  });

  it("approves a pending request as Admin and applies requested changes", async () => {
    mockPrisma.auditLog.findMany.mockResolvedValue([
      {
        action: "PROFILE_UPDATE_PENDING",
        entityType: "StudentProfileRequest",
        entityId: "stu-1",
        createdAt: new Date("2026-12-10T00:00:00Z"),
        newValue: {
          requestId: "req-123",
          status: "PENDING",
          name: "Awesh Updated",
        },
      },
    ]);
    mockPrisma.student.findMany.mockResolvedValue([
      {
        id: "stu-1",
        studentCode: "STU-000011",
        name: "Awesh Ansari",
        phone: "+919876543210",
        email: null,
        enrollments: [{ class: { name: "Class 7" }, rollNumber: "07-2627-002" }],
      },
    ]);
    mockPrisma.student.update.mockResolvedValue({ id: "stu-1", name: "Awesh Updated" });

    const out = await resolveProfileRequest("req-123", "APPROVE", {
      userId: "admin-1",
      role: "ADMIN",
    });

    expect(out.status).toBe("APPROVED");
    expect(mockPrisma.student.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "stu-1" },
        data: { name: "Awesh Updated" },
      })
    );
  });

  it("targets students missing photos & builds wa.me direct URLs cleanly", async () => {
    mockPrisma.student.findMany.mockResolvedValue([
      {
        id: "stu-1",
        studentCode: "STU-1",
        name: "Awesh Ansari",
        phone: "9876543210",
        email: "a@b.com",
        whatsappOptIn: true,
        avatarUrl: null,
        enrollments: [{ class: { name: "Class 7" }, rollNumber: "07-2627-002" }],
      },
      {
        id: "stu-2",
        studentCode: "STU-2",
        name: "Saif Alam",
        phone: "9876543211",
        email: "s@b.com",
        whatsappOptIn: true,
        avatarUrl: "blob://avatar.webp",
        enrollments: [{ class: { name: "Class 10" }, rollNumber: "10-2627-002" }],
      },
    ]);

    const targets = await getReminderTargets("MISSING_PHOTO");
    expect(targets).toHaveLength(1);
    expect(targets[0].name).toBe("Awesh Ansari");
    expect(targets[0].whatsappUrl).toContain("https://wa.me/919876543210?text=");
    expect(buildWhatsappDirectUrl("+91 7686870870", DEFAULT_REMINDER_TEMPLATES.MISSING_SYLLABUS)).toContain(
      "https://wa.me/917686870870?text="
    );
  });

  it("protects student profile & admin reminder routes with session checks", () => {
    const stuProfile = readFileSync(join(process.cwd(), "app/api/student/profile/route.ts"), "utf8");
    const adminReq = readFileSync(join(process.cwd(), "app/api/admin/profile-requests/route.ts"), "utf8");
    const adminRem = readFileSync(join(process.cwd(), "app/api/admin/reminders/route.ts"), "utf8");
    expect(stuProfile).toContain("getStudentSession");
    expect(adminReq).toContain("getAdminSession");
    expect(adminRem).toContain("getAdminSession");
  });
});
