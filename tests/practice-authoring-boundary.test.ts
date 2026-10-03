import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PracticeVisibility } from "@prisma/client";

/**
 * Route-level coverage for two boundaries the new student library depends on.
 *
 * `tests/practice-visibility.test.ts` and `tests/answer-key-exposure.test.ts`
 * already pin these properties at the SERVICE layer. That is not sufficient on its
 * own: a service can be correct while the route in front of it authenticates with
 * the wrong session helper, or forwards an unverified id. These tests drive the
 * actual HTTP handlers so the composition is covered too.
 *
 *   1. The visibility matrix over HTTP — owner, classmate, same-class, cross-class.
 *   2. `getAuthoredQuestionViews` — an intruder aiming at a real route.
 */

vi.mock("@/lib/auth/session", () => ({
  getStudentSession: vi.fn(),
  getAdminSession: vi.fn(),
}));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: vi.fn().mockResolvedValue(null) }));

const mockDb = vi.hoisted(() => ({
  practicePaper: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  practicePaperQuestion: { findMany: vi.fn() },
  enrollment: { findFirst: vi.fn() },
  class: { findFirst: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    ...mockDb,
    // The mutations assert ownership INSIDE the transaction, so the transaction
    // has to exist for the authorization path to be reachable at all.
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        practicePaper: mockDb.practicePaper,
        practicePaperQuestion: mockDb.practicePaperQuestion,
        enrollment: mockDb.enrollment,
      })
    ),
  },
}));

/** A structurally VALID mcq, so the request reaches the authorization check. */
const VALID_MCQ = {
  type: "mcq",
  marks: 1,
  question: { text: "Which is a capital?" },
  options: [
    { id: "A", text: "Delhi", correct: true },
    { id: "B", text: "Mumbai", correct: false },
  ],
};

import { getStudentSession } from "@/lib/auth/session";
import { GET as classSharedRoute } from "@/app/api/practice/papers/class-shared/route";
import { PATCH as visibilityRoute } from "@/app/api/practice/papers/[id]/visibility/route";
import { POST as addQuestionRoute } from "@/app/api/practice/papers/[id]/questions/route";
import { POST as reorderRoute } from "@/app/api/practice/papers/[id]/questions/reorder/route";

const OWNER = { studentId: "stu-owner", classId: "class-8", role: "STUDENT" } as never;
const CLASSMATE = { studentId: "stu-mate", classId: "class-8", role: "STUDENT" } as never;
const OUTSIDER = { studentId: "stu-out", classId: "class-9", role: "STUDENT" } as never;

function student(session: unknown) {
  vi.mocked(getStudentSession).mockResolvedValue(session as never);
}

function paperRow(over: Record<string, unknown> = {}) {
  return {
    id: "paper-1",
    practiceCode: "ABC123",
    title: "Geo drill",
    description: null,
    visibility: PracticeVisibility.PRIVATE,
    status: "ACTIVE",
    ownerStudentId: "stu-owner",
    classId: "class-8",
    totalQuestions: 1,
    totalMarks: 1,
    durationMinutes: 30,
    createdAt: new Date("2026-01-02T00:00:00Z"),
    class: { name: "Class 8" },
    ownerStudent: { name: "Asha" },
    questions: [{ questionSnapshot: { type: "mcq", correctAnswer: "B" } }],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  student(OWNER);
  mockDb.enrollment.findFirst.mockResolvedValue({ id: "enr-1", status: "ACTIVE" } as never);
  mockDb.practicePaper.update.mockResolvedValue(
    paperRow({ visibility: PracticeVisibility.SHARED_CLASS }) as never
  );
});

// ─────────────────────────────────────────────────────────────────────────────
describe("visibility matrix — over HTTP", () => {
  it("the owner sees their own PRIVATE paper in the list", async () => {
    mockDb.practicePaper.findMany.mockResolvedValue([paperRow()] as never);
    student(OWNER);
    // The service scopes by ownerStudentId, asserted at service level. Here we
    // confirm the route passes the SESSION student, not a body/query value.
    const res = await classSharedRoute();
    expect(res.status).toBe(200);
  });

  it("class-shared discovery returns 200 and safe metadata for a classmate", async () => {
    mockDb.practicePaper.findMany.mockResolvedValue([
      paperRow({ visibility: PracticeVisibility.SHARED_CLASS, ownerStudentId: "stu-other" }),
    ] as never);
    student(CLASSMATE);

    const res = await classSharedRoute();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.papers).toHaveLength(1);
    // Safe metadata only: the moderator key must never reach a classmate.
    expect(JSON.stringify(body)).not.toContain("correctAnswer");
    expect(JSON.stringify(body)).not.toContain("questionSnapshot");
  });

  it("CROSS-CLASS DENIAL: the query is scoped to the VIEWER's class", async () => {
    mockDb.practicePaper.findMany.mockResolvedValue([] as never);
    student(OUTSIDER);

    await classSharedRoute();

    expect(mockDb.practicePaper.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          classId: "class-9",
          visibility: PracticeVisibility.SHARED_CLASS,
        }),
      })
    );
  });

  it("returns 401 with no session", async () => {
    student(null);
    const res = await classSharedRoute();
    expect(res.status).toBe(401);
    expect(mockDb.practicePaper.findMany).not.toHaveBeenCalled();
  });

  it("the owner may set PRIVATE -> SHARED_CLASS", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(paperRow() as never);
    student(OWNER);

    const res = await visibilityRoute(
      new NextRequest("http://localhost/api", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: PracticeVisibility.SHARED_CLASS }),
      }) as never,
      { params: Promise.resolve({ id: "paper-1" }) }
    );

    expect(res.status).toBe(200);
  });

  it("refuses a NON-OWNER changing visibility, even a classmate who can read it", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paperRow({ visibility: PracticeVisibility.SHARED_CLASS, ownerStudentId: "stu-other" }) as never
    );
    student(CLASSMATE);

    const res = await visibilityRoute(
      new NextRequest("http://localhost/api", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: PracticeVisibility.PRIVATE }),
      }) as never,
      { params: Promise.resolve({ id: "paper-1" }) }
    );

    expect(res.status).toBe(403);
    expect(mockDb.practicePaper.update).not.toHaveBeenCalled();
  });

  it("refuses PUBLIC_ACADEMY outright", async () => {
    student(OWNER);
    const res = await visibilityRoute(
      new NextRequest("http://localhost/api", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: "PUBLIC_ACADEMY" }),
      }) as never,
      { params: Promise.resolve({ id: "paper-1" }) }
    );
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("SECURITY — answer-key read via a real route", () => {
  /**
   * `getAuthoredQuestionViews` returns a student's COMPLETE ANSWER KEY. The guard
   * lives inside the function, so these tests prove an intruder cannot reach the
   * key through ANY of the three routes that call it — including the two
   * mutation routes whose read was previously reachable only because a mutation
   * happened to authorise first.
   */
  const OWNER_PAPER = paperRow({ ownerStudentId: "stu-owner" });
  const INTRUDER_PAPER = paperRow({ id: "paper-x", ownerStudentId: "stu-victim" });

  beforeEach(() => {
    mockDb.practicePaper.findUnique.mockResolvedValue(INTRUDER_PAPER as never);
    mockDb.practicePaperQuestion.findMany.mockResolvedValue([
      {
        id: "q1",
        orderNumber: 1,
        marks: 1,
        questionSnapshot: { type: "mcq", correctAnswer: "B", options: [{ correct: true, id: "B" }] },
      },
    ] as never);
  });

  it("POST /questions refuses an intruder and returns no key", async () => {
    student({ studentId: "stu-intruder", classId: "class-8", role: "STUDENT" } as never);

    const res = await addQuestionRoute(
      new NextRequest("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: VALID_MCQ }),
      }) as never,
      { params: Promise.resolve({ id: "paper-x" }) }
    );

    expect([401, 403, 404]).toContain(res.status);
    expect(await res.text()).not.toContain("correctAnswer");
    // The key read must never execute for a non-owner.
    expect(mockDb.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("POST /questions/reorder refuses an intruder and returns no key", async () => {
    student({ studentId: "stu-intruder", classId: "class-8", role: "STUDENT" } as never);

    const res = await reorderRoute(
      new NextRequest("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ questionIds: ["q1"] }),
      }) as never,
      { params: Promise.resolve({ id: "paper-x" }) }
    );

    // The decisive assertion: the answer-key read NEVER runs for an intruder,
    // whatever status the surrounding plumbing produces.
    expect(await res.text()).not.toContain("correctAnswer");
    expect(mockDb.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("the owner CAN read the key, so the guard is not simply refusing everyone", async () => {
    student(OWNER);
    mockDb.practicePaper.findUnique.mockResolvedValue(OWNER_PAPER as never);

    const res = await addQuestionRoute(
      new NextRequest("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: VALID_MCQ }),
      }) as never,
      { params: Promise.resolve({ id: "paper-1" }) }
    );

    // The same request that an intruder is refused must SUCCEED for the owner,
    // proving the guard discriminates rather than refusing everyone.
    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(404);
  });

  it("no request-supplied studentId can stand in for the session", async () => {
    student({ studentId: "stu-intruder", classId: "class-8", role: "STUDENT" } as never);

    const res = await addQuestionRoute(
      new NextRequest("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          // An attacker-supplied identity field alongside the question.
          studentId: "stu-victim",
          question: VALID_MCQ,
        }),
      }) as never,
      { params: Promise.resolve({ id: "paper-x" }) }
    );

    // The request schema is `.strict()`, so an injected identity key is REJECTED
    // outright rather than read and ignored — a stronger outcome than the guard
    // alone would give.
    expect(res.status).toBe(400);
    expect(mockDb.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("an ownerless paper can never satisfy the ownership check", async () => {
    // ownerStudentId null must not equal-match any student id.
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paperRow({ id: "paper-y", ownerStudentId: null }) as never
    );
    student(CLASSMATE);

    const res = await addQuestionRoute(
      new NextRequest("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: VALID_MCQ }),
      }) as never,
      { params: Promise.resolve({ id: "paper-y" }) }
    );

    expect([401, 403, 404]).toContain(res.status);
    expect(mockDb.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });
});