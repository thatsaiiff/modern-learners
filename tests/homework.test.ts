import { describe, it, expect, vi, beforeEach } from "vitest";
import { HomeworkStatus, HomeworkTriggerType } from "@prisma/client";

const mockFindFirstHw = vi.fn();
const mockFindManyHw = vi.fn();
const mockFindUniqueHw = vi.fn();
const mockCreateHw = vi.fn();
const mockUpdateHw = vi.fn();
const mockUpdateManyHw = vi.fn();
const mockFindManyStudents = vi.fn();
const mockFindUniqueStudent = vi.fn();

vi.mock("@/lib/prisma", () => ({
  default: {
    homeworkAssignment: {
      findFirst: (...args: unknown[]) => mockFindFirstHw(...args),
      findMany: (...args: unknown[]) => mockFindManyHw(...args),
      findUnique: (...args: unknown[]) => mockFindUniqueHw(...args),
      create: (...args: unknown[]) => mockCreateHw(...args),
      update: (...args: unknown[]) => mockUpdateHw(...args),
      updateMany: (...args: unknown[]) => mockUpdateManyHw(...args),
    },
    student: {
      findMany: (...args: unknown[]) => mockFindManyStudents(...args),
      findUnique: (...args: unknown[]) => mockFindUniqueStudent(...args),
    },
  },
}));

import {
  HOMEWORK_DUE_HOURS,
  computeDueAt48Hours,
  isMathsOnlyFeeStudent,
  runAfter9PmAutoAssign,
  submitStudentHomework,
} from "@/lib/services/homework.service";

describe("homework service — 48h deadline, ₹1,000 Maths-only routing & 9 PM auto-assign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.OMNIROUTE_API_KEY;
  });

  it("computes exact 48-hour completion window", () => {
    const start = new Date("2026-12-09T10:00:00.000Z");
    const due = computeDueAt48Hours(start);
    expect(HOMEWORK_DUE_HOURS).toBe(48);
    expect(due.getTime() - start.getTime()).toBe(48 * 60 * 60 * 1000);
  });

  it("identifies students with ₹1,000 fee as Maths-only", () => {
    expect(isMathsOnlyFeeStudent(1000)).toBe(true);
    expect(isMathsOnlyFeeStudent(800)).toBe(true);
    expect(isMathsOnlyFeeStudent(2000)).toBe(false);
    expect(isMathsOnlyFeeStudent(2500)).toBe(false);
    expect(isMathsOnlyFeeStudent(null)).toBe(false);
  });

  it("skips 9 PM auto-assign before 21:00 IST and when admin already assigned today", async () => {
    // 19:30 IST = 14:00 UTC
    const before9Pm = new Date("2026-12-09T14:00:00.000Z");
    const earlyRes = await runAfter9PmAutoAssign({ now: before9Pm });
    expect(earlyRes.executed).toBe(false);

    // 21:15 IST = 15:45 UTC, admin already assigned manual HW today
    const after9Pm = new Date("2026-12-09T15:45:00.000Z");
    mockFindFirstHw.mockResolvedValueOnce({ id: "admin-hw-1" });
    const adminDoneRes = await runAfter9PmAutoAssign({ now: after9Pm });
    expect(adminDoneRes.executed).toBe(false);
    expect(adminDoneRes.reason).toContain("Admin already assigned");
  });

  it("auto-assigns Maths-only syllabus HW after 9 PM IST for ₹1,000 fee students", async () => {
    const after9Pm = new Date("2026-12-09T15:45:00.000Z");
    mockFindFirstHw
      .mockResolvedValueOnce(null) // no ADMIN_MANUAL today
      .mockResolvedValueOnce({ id: "daily-already-exists" }); // ensureDailyMathsMcq check

    mockFindManyStudents.mockResolvedValueOnce([
      {
        id: "stu-ibrahim",
        name: "Md Ibrahim",
        monthlyFeeAmount: 1000,
        enrollments: [{ class: { classNumber: 8 } }],
        syllabusPlans: [
          {
            subjectName: "Physics",
            topics: [{ title: "Heat Transfer", status: "NOT_STARTED" }],
          },
          {
            subjectName: "Mathematics",
            topics: [{ title: "Linear Equations", status: "NOT_STARTED" }],
          },
        ],
      },
    ]);
    mockFindManyHw.mockResolvedValueOnce([]); // no AUTO_9PM today
    mockCreateHw.mockResolvedValue({ id: "hw-auto-1" });

    const res = await runAfter9PmAutoAssign({ now: after9Pm });
    expect(res.executed).toBe(true);
    expect(res.assignedCount).toBe(1);
    expect(mockCreateHw).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          studentId: "stu-ibrahim",
          subjectName: "Mathematics",
          topicTitle: "Linear Equations",
          triggerType: HomeworkTriggerType.AUTO_9PM_SYLLABUS,
        }),
      })
    );
  });

  it("grades MCQ submissions accurately and rejects expired past 48h", async () => {
    const expiredDate = new Date(Date.now() - 60_000);
    mockFindUniqueHw.mockResolvedValueOnce({
      id: "hw-exp",
      studentId: "stu-1",
      status: HomeworkStatus.PENDING,
      dueAt: expiredDate,
    });
    mockUpdateHw.mockResolvedValueOnce({ id: "hw-exp", status: HomeworkStatus.EXPIRED });

    await expect(submitStudentHomework("hw-exp", "stu-1", { "HW-Q1": "A" })).rejects.toThrow(
      "expired"
    );

    const futureDate = new Date(Date.now() + 3600_000);
    mockFindUniqueHw.mockResolvedValueOnce({
      id: "hw-ok",
      studentId: "stu-1",
      status: HomeworkStatus.PENDING,
      dueAt: futureDate,
      questionsJson: [
        {
          id: "HW-Q1",
          text: "Q1",
          marks: 1,
          explanation: "exp",
          options: [
            { id: "A", text: "1", correct: false },
            { id: "B", text: "2", correct: true },
            { id: "C", text: "3", correct: false },
            { id: "D", text: "4", correct: false },
          ],
        },
      ],
    });
    mockUpdateHw.mockResolvedValueOnce({
      id: "hw-ok",
      status: HomeworkStatus.COMPLETED,
      score: 1,
      maxMarks: 1,
      percentage: 100,
      completedAt: new Date(),
    });

    const graded = await submitStudentHomework("hw-ok", "stu-1", { "HW-Q1": "B" });
    expect(graded.score).toBe(1);
    expect(graded.percentage).toBe(100);
  });
});
