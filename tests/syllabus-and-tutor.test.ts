import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockPrisma = vi.hoisted(() => ({
  syllabusPlan: {
    findMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  syllabusTopic: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  studentTutorMessage: {
    findMany: vi.fn(),
    create: vi.fn(),
    count: vi.fn(),
    aggregate: vi.fn(),
  },
  systemSetting: { findUnique: vi.fn(), upsert: vi.fn() },
  aIEvaluation: { aggregate: vi.fn() },
  $transaction: vi.fn(),
}));

const mockGetStudentSession = vi.hoisted(() => vi.fn());
const mockAiGateway = vi.hoisted(() => ({
  generateText: vi.fn(),
  generateStructured: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/lib/auth/session", () => ({ getStudentSession: mockGetStudentSession }));
vi.mock("@/lib/ai", () => ({ aiGateway: mockAiGateway }));

import { buildSocraticSchedule, createSyllabusPlan, getStudentSyllabusOverview } from "@/lib/services/syllabus.service";
import { searchStudyVideos } from "@/lib/services/youtube-study.service";
import { GET as getTutorHandler, POST as postTutorHandler } from "@/app/api/student/ai-tutor/route";

describe("Syllabus Mastery Tracker & Socratic ULTR Scheduler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("prioritizes NOT_UNDERSTOOD and HIGHLY_DOUBTFUL topics ahead of NOT_STARTED and leaves COMPLETED unscheduled", () => {
    const topics = [
      { orderIndex: 0, status: "COMPLETED" as const, estimatedMinutes: 45 },
      { orderIndex: 1, status: "NOT_STARTED" as const, estimatedMinutes: 45 },
      { orderIndex: 2, status: "NOT_UNDERSTOOD" as const, estimatedMinutes: 45 },
      { orderIndex: 3, status: "HIGHLY_DOUBTFUL" as const, estimatedMinutes: 45 },
    ];

    const slots = buildSocraticSchedule(topics, {
      examTargetDate: new Date(Date.now() + 7 * 86400_000),
      dailyMinutes: 60,
    });

    expect(slots[0].assignedDate).toBeNull();
    expect(slots[0].assignedTimeSlot).toBe("Completed");
    // NOT_UNDERSTOOD (idx 2) must be scheduled on day +1 (earliest)
    expect(slots[2].assignedDate).not.toBeNull();
    expect(slots[3].assignedDate!.getTime()).toBeGreaterThanOrEqual(slots[2].assignedDate!.getTime());
    expect(slots[1].assignedDate!.getTime()).toBeGreaterThanOrEqual(slots[3].assignedDate!.getTime());
  });

  it("creates a structured syllabus plan from pasted syllabus lines when image is omitted", async () => {
    delete process.env.OMNIROUTE_API_KEY;
    mockPrisma.syllabusPlan.create.mockImplementation(async ({ data }) => ({
      id: "plan-1",
      ...data,
      topics: data.topics.create,
    }));

    const plan = await createSyllabusPlan({
      studentId: "stu-1",
      subjectName: "Physics",
      dailyMinutes: 60,
      syllabusText: "Unit 1: Motion\nNewton's Laws\nFriction",
    });

    expect(plan.subjectName).toBe("Physics");
    expect(plan.topics).toHaveLength(2);
    expect(plan.topics[0].unitName).toBe("Unit 1: Motion");
    expect(plan.topics[0].assignedTimeSlot).toContain("PM");
  });

  it("aggregates completion rate and doubt counts in overview stats", async () => {
    mockPrisma.syllabusPlan.findMany.mockResolvedValueOnce([
      {
        id: "plan-1",
        title: "Science",
        subjectName: "Physics",
        topics: [
          { id: "t1", title: "Kinematics", status: "COMPLETED", currentStage: "REPEAT", assignedDate: null, assignedTimeSlot: null },
          { id: "t2", title: "Optics", status: "HIGHLY_DOUBTFUL", currentStage: "INQUIRE", assignedDate: new Date("2026-12-01"), assignedTimeSlot: "5:00 PM - 5:45 PM" },
          { id: "t3", title: "Acoustics", status: "NOT_UNDERSTOOD", currentStage: "INQUIRE", assignedDate: new Date("2026-12-02"), assignedTimeSlot: "5:00 PM - 5:45 PM" },
          { id: "t4", title: "Magnetism", status: "NEEDS_IMPROVEMENT", currentStage: "LEARN", assignedDate: new Date("2026-12-03"), assignedTimeSlot: "5:00 PM - 5:45 PM" },
        ],
      },
    ]);

    const overview = await getStudentSyllabusOverview("stu-1");
    expect(overview.stats.totalTopics).toBe(4);
    expect(overview.stats.completedCount).toBe(1);
    expect(overview.stats.leftCount).toBe(3);
    expect(overview.stats.completionRate).toBe(25);
    expect(overview.stats.highlyDoubtfulCount).toBe(1);
    expect(overview.stats.notUnderstoodCount).toBe(1);
    expect(overview.stats.needsImprovementCount).toBe(1);
  });
});

describe("YouTube Study Videos & AI Tutor Authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns curated Class 6-10 YouTube revision links matching subject and topic", async () => {
    const videos = await searchStudyVideos({
      query: "Quadratic Equations",
      subject: "Mathematics",
      classNumber: 10,
    });
    expect(videos.length).toBeGreaterThan(0);
    expect(videos[0].watchUrl).toContain("youtube.com");
    expect(videos[0].revisionChecklist.length).toBeGreaterThan(0);
  });

  it("rejects unauthenticated GET and POST calls on /api/student/ai-tutor", async () => {
    mockGetStudentSession.mockResolvedValueOnce(null);
    const getRes = await getTutorHandler();
    expect(getRes.status).toBe(401);

    mockGetStudentSession.mockResolvedValueOnce(null);
    const postRes = await postTutorHandler(
      new NextRequest("http://localhost/api/student/ai-tutor", {
        method: "POST",
        body: JSON.stringify({ question: "Why is sky blue?" }),
      })
    );
    expect(postRes.status).toBe(401);
  });
});
