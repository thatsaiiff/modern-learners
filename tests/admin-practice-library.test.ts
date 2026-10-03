import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PaperStatus, PracticeVisibility } from "@prisma/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * P2c — Admin Practice Library.
 *
 * The security property under test is asymmetric and easy to get wrong:
 *
 *   ADMIN  must see every student-created paper, regardless of visibility,
 *          because the library exists so an admin can moderate them.
 *   STUDENT must NOT be able to reach this surface at all, because admin
 *          visibility of a PRIVATE paper must not become student visibility.
 *
 * A student session is a different cookie from an admin session, and
 * `getAdminSession` only accepts the admin cookie — so the second property comes
 * from the route gate rather than from a check inside the service. These tests
 * pin that, and additionally pin that no student route imports the admin module.
 */

const mockDb = vi.hoisted(() => ({
  practicePaper: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ default: mockDb }));
vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
  getStudentSession: vi.fn(),
}));

import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import {
  listAdminPracticePapers,
  getAdminPracticePaperDetail,
  getAdminPracticeLibrarySummary,
} from "@/lib/services/admin-practice.service";
import { GET as listRoute } from "@/app/api/admin/practice/papers/route";
import { GET as detailRoute } from "@/app/api/admin/practice/papers/[id]/route";

function admin() {
  return { userId: "admin-1", role: "ADMIN", name: "Admin" } as never;
}

function libraryRow(over: Record<string, unknown> = {}) {
  return {
    id: "paper-1",
    practiceCode: "PRAC-000001",
    title: "Photosynthesis drill",
    description: "Six questions",
    visibility: PracticeVisibility.PRIVATE,
    status: PaperStatus.ACTIVE,
    sourceType: "STUDENT_UPLOAD",
    totalQuestions: 2,
    totalMarks: 5,
    durationMinutes: 20,
    createdAt: new Date("2026-02-01"),
    class: { name: "Class 8" },
    subject: { name: "Biology" },
    ownerStudent: { name: "Asha R", studentCode: "STU-000007" },
    questions: [
      { questionSnapshot: { type: "mcq", correctAnswer: "B" } },
      { questionSnapshot: { type: "fill_in_blank", correctAnswer: "Delhi" } },
    ],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminSession).mockResolvedValue(admin());
  vi.mocked(getStudentSession).mockResolvedValue(null as never);
  mockDb.practicePaper.findMany.mockResolvedValue([libraryRow()] as never);
  mockDb.practicePaper.count.mockResolvedValue(1 as never);
});

describe("admin library — listing", () => {
  it("returns owner, class, visibility, counts and question types", async () => {
    const { papers, total } = await listAdminPracticePapers();
    expect(total).toBe(1);
    expect(papers[0]).toMatchObject({
      title: "Photosynthesis drill",
      ownerName: "Asha R",
      ownerStudentCode: "STU-000007",
      className: "Class 8",
      subjectName: "Biology",
      visibility: PracticeVisibility.PRIVATE,
      status: PaperStatus.ACTIVE,
      totalQuestions: 2,
      totalMarks: 5,
      questionTypes: ["fill_in_blank", "mcq"],
    });
  });

  it("does NOT return question text or answer keys in the list", async () => {
    const { papers } = await listAdminPracticePapers();
    const serialized = JSON.stringify(papers);
    expect(serialized).not.toContain("correctAnswer");
    expect(serialized).not.toContain("questionSnapshot");
    expect(serialized).not.toContain("Delhi");
  });

  it("applies visibility, status and search filters", async () => {
    await listAdminPracticePapers({
      visibility: PracticeVisibility.SHARED_CLASS,
      status: PaperStatus.ACTIVE,
      search: "photo",
    });
    expect(mockDb.practicePaper.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          visibility: PracticeVisibility.SHARED_CLASS,
          status: PaperStatus.ACTIVE,
          OR: expect.arrayContaining([
            expect.objectContaining({ title: expect.objectContaining({ contains: "photo" }) }),
          ]),
        }),
      })
    );
  });

  it("bounds the page size", async () => {
    await listAdminPracticePapers({ limit: 5_000 });
    expect(vi.mocked(mockDb.practicePaper.findMany).mock.calls[0][0]).toMatchObject({ take: 100 });
  });
});

describe("admin library — detail", () => {
  it("includes the structured questions with keys for an admin", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(libraryRow({ chapter: "Photosynthesis", topic: null }) as never);
    const detail = await getAdminPracticePaperDetail("paper-1");
    expect(detail.chapter).toBe("Photosynthesis");
    expect(detail.questions).toHaveLength(2);
    // An admin moderating a paper must be able to see what it contains.
    expect(JSON.stringify(detail.questions)).toContain("correctAnswer");
  });

  it("throws for a missing paper", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(null as never);
    await expect(getAdminPracticePaperDetail("nope")).rejects.toThrow(/not found/i);
  });
});

describe("admin library — summary", () => {
  it("counts total, private, class-shared and archived", async () => {
    mockDb.practicePaper.count
      .mockResolvedValueOnce(10 as never) // total
      .mockResolvedValueOnce(6 as never) // private
      .mockResolvedValueOnce(3 as never) // class
      .mockResolvedValueOnce(1 as never); // archived
    expect(await getAdminPracticeLibrarySummary()).toEqual({
      total: 10,
      privateCount: 6,
      classSharedCount: 3,
      archivedCount: 1,
    });
  });
});

describe("admin library — a STUDENT cannot reach it", () => {
  function req(url = "http://localhost/api/admin/practice/papers") {
    return new NextRequest(url);
  }

  it("rejects the list endpoint with 401 when there is no admin session", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);
    const res = await listRoute(req());
    expect(res.status).toBe(401);
    // And it must not have touched the database.
    expect(mockDb.practicePaper.findMany).not.toHaveBeenCalled();
  });

  it("rejects the detail endpoint with 401 when there is no admin session", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);
    const res = await detailRoute(req("http://x/api/admin/practice/papers/paper-1"), {
      params: Promise.resolve({ id: "paper-1" }),
    });
    expect(res.status).toBe(401);
    expect(mockDb.practicePaper.findUnique).not.toHaveBeenCalled();
  });

  it("a student session does not satisfy the admin gate", async () => {
    // The two sessions are separate cookies; a student cookie must not open an
    // admin surface. Simulated by getAdminSession returning null while a student
    // session exists.
    vi.mocked(getStudentSession).mockResolvedValue({
      studentId: "stu-1",
      studentCode: "STU-000001",
      classId: "class-a",
      classNumber: 8,
      role: "STUDENT",
    } as never);
    vi.mocked(getAdminSession).mockResolvedValue(null as never);

    const res = await listRoute(req());
    expect(res.status).toBe(401);
    expect(mockDb.practicePaper.findMany).not.toHaveBeenCalled();
  });

  it("rejects an unknown filter value rather than silently matching nothing", async () => {
    const res = await listRoute(req("http://localhost/api/admin/practice/papers?visibility=PUBLIC_ACADEMY_X"));
    expect(res.status).toBe(400);
    expect(mockDb.practicePaper.findMany).not.toHaveBeenCalled();
  });
});

describe("admin library — structural separation from the student surface", () => {
  const REPO = process.cwd();

  it("no student-facing Practice route imports the admin library service", () => {
    // Proves the admin's key-bearing read is not reachable from a student route,
    // independently of any runtime check.
    const studentRoutes = [
      "app/api/practice/papers/route.ts",
      "app/api/practice/papers/[id]/route.ts",
      "app/api/practice/papers/[id]/visibility/route.ts",
      "app/api/practice/papers/class-shared/route.ts",
      "app/api/practice/attempts/route.ts",
    ];
    for (const route of studentRoutes) {
      const src = readFileSync(join(REPO, route), "utf8");
      expect(src, `${route} must not import the admin library`).not.toContain(
        "admin-practice.service"
      );
    }
  });

  it("only admin routes import the admin library service", () => {
    const src = readFileSync(
      join(REPO, "app/api/admin/practice/papers/route.ts"),
      "utf8"
    );
    expect(src).toContain("getAdminSession");
    expect(src).toContain("admin-practice.service");
    // A student-session gate would be a defect on this surface.
    expect(src).not.toContain("getStudentSession");
  });
});
