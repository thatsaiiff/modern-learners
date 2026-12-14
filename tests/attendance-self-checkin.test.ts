import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AttendanceMethod, AttendanceStatus, StudentStatus } from "@prisma/client";

const mockPrisma = vi.hoisted(() => ({
  student: {
    findUnique: vi.fn(),
  },
  attendanceSession: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  attendanceRecord: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
}));

const mockLogAudit = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ default: mockPrisma }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: mockLogAudit }));

import {
  studentSelfCheckIn,
  correctAttendanceRecord,
  getDateWiseAttendanceLogs,
} from "@/lib/services/attendance.service";

describe("Student Self-Attendance & Date-Wise Admin Log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("auto-creates today's IST Daily Self Check-In session when no timed window is active", async () => {
    mockPrisma.student.findUnique.mockResolvedValue({
      id: "stu-1",
      name: "Saif Alam",
      studentCode: "STU-000001",
      status: StudentStatus.ACTIVE,
      enrollments: [{ classId: "cls-10", academicSessionId: "acad-1", class: { id: "cls-10", name: "Class 10", classNumber: 10 } }],
    });

    mockPrisma.attendanceSession.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    mockPrisma.attendanceSession.create.mockResolvedValue({
      id: "sess-today",
      title: "Daily Self Check-In (2026-12-10)",
      classId: "cls-10",
      academicSessionId: "acad-1",
      class: { id: "cls-10", name: "Class 10", classNumber: 10 },
    });

    mockPrisma.attendanceRecord.findUnique.mockResolvedValue(null);
    mockPrisma.attendanceRecord.upsert.mockResolvedValue({
      id: "rec-1",
      sessionId: "sess-today",
      studentId: "stu-1",
      status: AttendanceStatus.PRESENT,
      method: AttendanceMethod.STUDENT_CHECKIN,
      markedAt: new Date(),
      markedBy: "stu-1",
    });

    const result = await studentSelfCheckIn("stu-1", "127.0.0.1");
    expect(result.success).toBe(true);
    expect(result.alreadyMarked).toBe(false);
    expect(mockPrisma.attendanceSession.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.attendanceSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          createdBy: null,
          studentCheckInEnabled: true,
        }),
      })
    );
    expect(mockPrisma.attendanceRecord.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: AttendanceStatus.PRESENT,
          method: AttendanceMethod.STUDENT_CHECKIN,
          markedBy: "stu-1",
        }),
      })
    );
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ATTENDANCE_STUDENT_CHECKIN",
        entityId: "rec-1",
      })
    );
  });

  it("does not overwrite a TEACHER/admin record when student calls self check-in", async () => {
    mockPrisma.student.findUnique.mockResolvedValue({
      id: "stu-2",
      name: "Awesh Ansari",
      studentCode: "STU-000011",
      status: StudentStatus.ACTIVE,
      enrollments: [{ classId: "cls-7", academicSessionId: "acad-1", class: { id: "cls-7", name: "Class 7", classNumber: 7 } }],
    });

    mockPrisma.attendanceSession.findFirst.mockResolvedValueOnce({
      id: "sess-open",
      title: "Evening Physics",
      class: { id: "cls-7", name: "Class 7", classNumber: 7 },
    });

    mockPrisma.attendanceRecord.findUnique.mockResolvedValue({
      id: "rec-locked",
      status: AttendanceStatus.ABSENT,
      method: AttendanceMethod.TEACHER,
    });

    const result = await studentSelfCheckIn("stu-2");
    expect(result.alreadyMarked).toBe(true);
    expect(result.lockedByAdmin).toBe(true);
    expect(mockPrisma.attendanceRecord.upsert).not.toHaveBeenCalled();
  });

  it("allows Admin to correct a record and records ATTENDANCE_ADMIN_CORRECTED audit log", async () => {
    mockPrisma.attendanceRecord.findUnique.mockResolvedValue({
      id: "rec-1",
      status: AttendanceStatus.PRESENT,
      method: AttendanceMethod.STUDENT_CHECKIN,
      remarks: null,
      student: { id: "stu-1", name: "Saif Alam" },
      session: { id: "sess-1", title: "Daily Self Check-In", date: new Date("2026-12-09T18:30:00Z"), class: { name: "Class 10" } },
    });

    mockPrisma.attendanceRecord.update.mockResolvedValue({
      id: "rec-1",
      status: AttendanceStatus.LATE,
      method: AttendanceMethod.TEACHER,
      remarks: "Arrived 15 mins after start",
    });

    const updated = await correctAttendanceRecord(
      "rec-1",
      { status: AttendanceStatus.LATE, remarks: "Arrived 15 mins after start" },
      { userId: "admin-1", role: "ADMIN" }
    );

    expect(updated.status).toBe(AttendanceStatus.LATE);
    expect(updated.method).toBe(AttendanceMethod.TEACHER);
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ATTENDANCE_ADMIN_CORRECTED",
        entityId: "rec-1",
      })
    );
  });

  it("formats date-wise logs cleanly and secures /api/attendance/logs behind getAdminSession", async () => {
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([
      {
        id: "rec-9",
        sessionId: "sess-9",
        studentId: "stu-1",
        status: AttendanceStatus.PRESENT,
        method: AttendanceMethod.STUDENT_CHECKIN,
        markedAt: new Date("2026-12-10T04:00:00Z"),
        markedBy: "stu-1",
        remarks: null,
        student: { name: "Saif Alam", studentCode: "STU-000001", enrollments: [{ rollNumber: "10-2627-002" }] },
        session: { title: "Daily Self Check-In", date: new Date("2026-12-09T18:30:00Z"), class: { name: "Class 10", classNumber: 10 } },
      },
    ]);

    const logs = await getDateWiseAttendanceLogs({ classNumber: 10 });
    expect(logs).toHaveLength(1);
    expect(logs[0].dateKey).toBe("2026-12-10");
    expect(logs[0].method).toBe(AttendanceMethod.STUDENT_CHECKIN);

    const routeSrc = readFileSync(join(process.cwd(), "app/api/attendance/logs/route.ts"), "utf8");
    expect(routeSrc).toContain("getAdminSession");
  });
});
