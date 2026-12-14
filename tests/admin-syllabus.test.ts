import { describe, it, expect, vi, beforeEach } from "vitest";
import { SyllabusTopicStatus } from "@prisma/client";

const mockFindManyStudents = vi.fn();
const mockFindUniqueStudent = vi.fn();
const mockFindManyPlans = vi.fn();
const mockFindUniquePlan = vi.fn();
const mockCreateTopic = vi.fn();
const mockDeletePlan = vi.fn();

vi.mock("@/lib/prisma", () => ({
  default: {
    student: {
      findMany: (...args: unknown[]) => mockFindManyStudents(...args),
      findUnique: (...args: unknown[]) => mockFindUniqueStudent(...args),
    },
    syllabusPlan: {
      findMany: (...args: unknown[]) => mockFindManyPlans(...args),
      findUnique: (...args: unknown[]) => mockFindUniquePlan(...args),
      delete: (...args: unknown[]) => mockDeletePlan(...args),
    },
    syllabusTopic: {
      create: (...args: unknown[]) => mockCreateTopic(...args),
    },
  },
}));

import {
  getAdminSyllabusRoster,
  getAdminStudentSyllabusDetail,
  addTopicToSyllabusPlan,
  deleteSyllabusPlan,
} from "@/lib/services/syllabus.service";

describe("admin syllabus tracking service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("aggregates enrolled student syllabus completion and supports class/search/attention filters", async () => {
    const now = new Date("2026-12-09T10:00:00Z");
    mockFindManyStudents.mockResolvedValue([
      {
        id: "stu-1",
        studentCode: "STU-000011",
        name: "Awesh Ansari",
        status: "ACTIVE",
        enrollments: [
          { rollNumber: "07-2627-002", class: { classNumber: 7, name: "Class 7" } },
        ],
        syllabusPlans: [{ id: "p1", subjectName: "Physics", updatedAt: now }],
        syllabusTopics: [
          { status: SyllabusTopicStatus.COMPLETED, updatedAt: now },
          { status: SyllabusTopicStatus.HIGHLY_DOUBTFUL, updatedAt: now },
        ],
      },
      {
        id: "stu-2",
        studentCode: "STU-000002",
        name: "Md Faizan Ali",
        status: "ACTIVE",
        enrollments: [
          { rollNumber: "08-2627-001", class: { classNumber: 8, name: "Class 8" } },
        ],
        syllabusPlans: [{ id: "p2", subjectName: "Mathematics", updatedAt: now }],
        syllabusTopics: [
          { status: SyllabusTopicStatus.COMPLETED, updatedAt: now },
          { status: SyllabusTopicStatus.COMPLETED, updatedAt: now },
        ],
      },
    ]);

    const all = await getAdminSyllabusRoster();
    expect(all.summary.totalStudents).toBe(2);
    expect(all.summary.studentsWithPlans).toBe(2);
    expect(all.summary.totalTopics).toBe(4);
    expect(all.summary.completedTopics).toBe(3);
    expect(all.summary.flaggedTopics).toBe(1);
    expect(all.summary.averageCompletionRate).toBe(75);
    expect(all.students).toHaveLength(2);

    const onlyClass7 = await getAdminSyllabusRoster({ classNumber: 7 });
    expect(onlyClass7.students.map((s) => s.studentCode)).toEqual(["STU-000011"]);

    const searchRes = await getAdminSyllabusRoster({ search: "faizan" });
    expect(searchRes.students.map((s) => s.studentCode)).toEqual(["STU-000002"]);

    const attentionRes = await getAdminSyllabusRoster({ attentionOnly: true });
    expect(attentionRes.students.map((s) => s.studentCode)).toEqual(["STU-000011"]);
  });

  it("loads an individual student's syllabus detail or throws when missing", async () => {
    mockFindUniqueStudent.mockResolvedValueOnce(null);
    await expect(getAdminStudentSyllabusDetail("missing")).rejects.toThrow("Student not found.");

    mockFindUniqueStudent.mockResolvedValueOnce({
      id: "stu-1",
      studentCode: "STU-000011",
      name: "Awesh Ansari",
      status: "ACTIVE",
      enrollments: [
        { rollNumber: "07-2627-002", class: { classNumber: 7, name: "Class 7" } },
      ],
    });
    mockFindManyPlans.mockResolvedValueOnce([
      {
        id: "plan-1",
        title: "Class 7 Heat",
        subjectName: "Physics",
        examTargetDate: null,
        dailyMinutes: 60,
        topics: [
          {
            id: "t-1",
            status: SyllabusTopicStatus.COMPLETED,
            currentStage: "REPEAT",
            assignedDate: null,
            assignedTimeSlot: "Completed",
          },
        ],
      },
    ]);

    const detail = await getAdminStudentSyllabusDetail("stu-1");
    expect(detail.student.classNumber).toBe(7);
    expect(detail.stats.completionRate).toBe(100);
    expect(detail.plans).toHaveLength(1);
  });

  it("appends a topic with incremented orderIndex and deletes a plan safely", async () => {
    mockFindUniquePlan.mockResolvedValueOnce({
      id: "plan-1",
      studentId: "stu-1",
      subjectName: "Physics",
      topics: [{ orderIndex: 4 }],
    });
    mockCreateTopic.mockResolvedValueOnce({ id: "t-new", orderIndex: 5 });

    const created = await addTopicToSyllabusPlan("plan-1", {
      title: "Thermos Flask",
      unitName: "Radiation",
      estimatedMinutes: 40,
    });
    expect(created.orderIndex).toBe(5);
    expect(mockCreateTopic).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          planId: "plan-1",
          studentId: "stu-1",
          orderIndex: 5,
          title: "Thermos Flask",
        }),
      })
    );

    mockFindUniquePlan.mockResolvedValueOnce({ id: "plan-1" });
    mockDeletePlan.mockResolvedValueOnce({ id: "plan-1" });
    await expect(deleteSyllabusPlan("plan-1")).resolves.toEqual({ deletedId: "plan-1" });
  });
});
