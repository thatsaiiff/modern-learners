import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addStudyVideos,
  topicKey,
  type FeedTopic,
} from "@/lib/services/feed-curation";

const db = vi.hoisted(() => ({
  student: { findUnique: vi.fn() },
  learnContentItem: { findMany: vi.fn() },
  studentLearnInteraction: { findMany: vi.fn() },
  studentLearnSession: { upsert: vi.fn() },
  studentLearnBadge: { findMany: vi.fn() },
  systemSetting: { findUnique: vi.fn(), upsert: vi.fn() },
  chapter: { findMany: vi.fn() },
}));
const syllabus = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ default: db }));
vi.mock("@/lib/services/syllabus.service", () => ({
  getStudentSyllabusOverview: syllabus,
}));
vi.mock("@/lib/services/analytics.service", () => ({
  getStudentDashboardAnalytics: async () => ({ subjectMastery: [] }),
}));
vi.mock("@/lib/services/learn-content.service", () => ({
  ensureInitialCurriculumFeedSeed: async () => {},
  ensureTopicVideosAvailable: async () => {},
}));
vi.mock("@/lib/auth/session", () => ({
  getStudentSession: async () => ({
    studentId: "test-student",
    classNumber: 8,
  }),
}));

import { getStudentLearnFeed } from "@/lib/services/learn-feed.service";
import { PUT } from "@/app/api/student/learn/feed/route";
import { NextRequest } from "next/server";

const input = { studentId: "test-student", classNumber: 8 };
const lesson = (
  id: string,
  subjectName: string,
  chapterName: string,
  totalScore: number,
  sourceType = "YOUTUBE_SHORT",
) => ({
  id,
  subjectName,
  chapterName,
  totalScore,
  title: chapterName,
  language: "EN",
  sourceType,
  embedUrl: "/embed/" + id,
});
const topics = [
  { subject: "Physics", title: "Optics" },
  { subject: "Maths", title: "Algebra" },
  { subject: "Biology", title: "Photosynthesis" },
];
function setSyllabus(topics: FeedTopic[]) {
  syllabus.mockResolvedValue({
    plans: topics.map((topic, id) => ({
      subjectName: topic.subject,
      topics: [{ id: String(id), title: topic.title, status: "UNDERSTAND" }],
    })),
  });
}
function save(keys: string[]) {
  return PUT(
    new NextRequest("http://localhost/api/student/learn/feed", {
      method: "PUT",
      body: JSON.stringify({ topics: keys }),
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  setSyllabus([]);
  db.student.findUnique.mockResolvedValue({ learnFeedEnabled: true });
  db.studentLearnSession.upsert.mockResolvedValue({ cardsViewed: 0 });
  db.studentLearnInteraction.findMany.mockResolvedValue([]);
  db.studentLearnBadge.findMany.mockResolvedValue([]);
  db.systemSetting.findUnique.mockResolvedValue(null);
  db.chapter.findMany.mockResolvedValue(
    topics.map((t) => ({ name: t.title, subject: { name: t.subject } })),
  );
  db.learnContentItem.findMany.mockResolvedValue([
    lesson("water", "Physics", "Heat", 100),
    lesson("optics", "Physics", "Optics", 90),
    lesson("optics2", "Physics", "Optics", 89),
    lesson("algebra", "Mathematics", "Algebra", 70),
  ]);
});

describe("personalized learning feed", () => {
  it("waits for three choices, persists valid class topics, and excludes unrelated videos on return", async () => {
    const initial = await getStudentLearnFeed(input);
    expect(initial.setup?.needsTopics).toBe(true);
    expect(initial.feed).toEqual([]);
    expect(initial.studyPosts).toEqual([]);
    const keys = topics.map(topicKey);
    expect((await save([keys[0], keys[0], keys[2]])).status).toBe(400);
    expect((await save([keys[0], keys[1], "other/unknown"])).status).toBe(400);
    expect(db.systemSetting.upsert).not.toHaveBeenCalled();
    expect((await save(keys)).status).toBe(200);
    expect(db.systemSetting.upsert.mock.calls[0][0].create).toEqual({
      key: "learn:topics:8:test-student",
      value: keys,
    });
    db.systemSetting.findUnique.mockResolvedValue({ value: keys });
    const result = await getStudentLearnFeed(input);
    expect(result.setup?.needsTopics).toBe(false);
    expect(result.feed.map((card) => card.id)).toEqual([
      "optics",
      "algebra",
      "optics2",
    ]);
    expect(result.studyPosts[0].title).toBe("Photosynthesis");
  });

  it("uses the syllabus immediately, rotates subjects and excludes static poster cards in favor of video lessons", async () => {
    setSyllabus(topics);
    const items = await db.learnContentItem.findMany();
    db.learnContentItem.findMany.mockResolvedValue([
      ...items,
      lesson("leaf", "Biology", "Photosynthesis", 40, "CONCEPT_IMAGE"),
    ]);
    const result = await getStudentLearnFeed(input);
    expect(result.setup?.hasSyllabus).toBe(true);
    expect(result.feed.map((card) => card.id)).toEqual([
      "optics",
      "algebra",
      "optics2",
    ]);
    expect(result.studyPosts.map((post) => post.title)).toEqual([
      "Photosynthesis",
    ]);
    expect(result.studyPosts[0].video?.title.toLowerCase()).toContain("photosynthesis");
    expect(
      (await getStudentLearnFeed({ ...input, tab: "revision" })).studyPosts,
    ).toEqual([]);
  });

  it("keeps recommendations behind the teacher's pause control", async () => {
    db.student.findUnique.mockResolvedValue({ learnFeedEnabled: false });
    setSyllabus(topics);
    expect(await getStudentLearnFeed(input)).toMatchObject({
      enabled: false,
      feed: [],
      studyPosts: [],
    });
  });

  it("reserves close topic matches first and never repeats a reserve video or crosses subjects", () => {
    const posts = ["Sound", "Optics", "Motion"].map((title) => ({
      title,
      id: title,
      subject: "Physics",
      prompt: null,
    }));
    const result = addStudyVideos(
      [...posts, { ...posts[0], id: "hist", subject: "History" }],
      () => 0,
    );
    expect(result[1].video?.title).toContain("How light bends");
    expect(result[0].video?.title).toContain("Heat Transfer");
    expect(result.slice(2).every((post) => !post.video)).toBe(true);
  });
});
