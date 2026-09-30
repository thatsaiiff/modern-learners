import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PaperStatus, PracticeSourceType, PracticeVisibility } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getStudentSession } from "@/lib/auth/session";
import {
  updatePracticePaperMetadata,
  archivePracticePaper,
  listPracticePapersForStudent,
  getOwnedPracticePaper,
  practicePaperService,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import { PATCH, DELETE } from "@/app/api/practice/papers/[id]/route";
import {
  startPracticeAttempt,
  getPracticeAttempt,
  getPracticeResult,
} from "@/lib/services/practice-attempt.service";

/**
 * B5 Commit 2 — Practice paper metadata editing.
 *
 * The central invariant under test: editing a paper changes ONLY PracticePaper
 * presentation/timing columns. It must never touch PracticePaperQuestion rows,
 * PracticeAttempt.serverDeadline, or any PracticeAttemptQuestion snapshot, so
 * historical attempts and results stay exactly as the student experienced them.
 */

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    practicePaper: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    practicePaperQuestion: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    practiceAttempt: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    practiceAttemptQuestion: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    practiceAttemptAnswer: { findMany: vi.fn() },
    practiceResult: { findUnique: vi.fn(), findMany: vi.fn() },
    subject: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
    // Official delegates, asserted untouched.
    result: { create: vi.fn(), findMany: vi.fn() },
    examAttempt: { create: vi.fn(), update: vi.fn() },
    examAssignment: { create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getStudentSession: vi.fn(),
}));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn().mockResolvedValue(null),
}));

const STUDENT = "stu-owner";
const OTHER = "stu-other";
const PAPER = "paper-1";

function paperRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PAPER,
    practiceCode: "PRAC-000001",
    title: "Newton Laws Practice",
    description: "Original description",
    instructions: "Answer all questions.",
    chapter: "Forces",
    topic: "Newton",
    totalQuestions: 2,
    totalMarks: 5,
    durationMinutes: 30,
    sourceType: PracticeSourceType.STUDENT_UPLOAD,
    visibility: PracticeVisibility.PRIVATE,
    ownerStudentId: STUDENT,
    status: PaperStatus.ACTIVE,
    createdAt: new Date("2026-03-01T09:00:00Z"),
    class: { name: "Class 9" },
    subject: { name: "Physics" },
    _count: { attempts: 1, results: 1 },
    ...overrides,
  };
}

function params(id = PAPER) {
  return { params: Promise.resolve({ id }) };
}

function request(body: unknown, method = "PATCH") {
  return new NextRequest(`http://localhost/api/practice/papers/${PAPER}`, {
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

let currentPaperRow: ReturnType<typeof paperRow>;

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(getStudentSession).mockResolvedValue({
    studentId: STUDENT,
    role: "STUDENT",
  } as never);

  // A single in-memory row that archive()/update() actually mutate, so a test can
  // archive and then observe the resulting state through other services.
  currentPaperRow = paperRow();
  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );
  vi.mocked(prisma.practicePaper.findUnique).mockImplementation(
    (async () => currentPaperRow) as never
  );
  vi.mocked(prisma.practicePaper.update).mockImplementation(
    ((args: { data: Record<string, unknown> }) => {
      currentPaperRow = { ...currentPaperRow, ...args.data } as typeof currentPaperRow;
      return Promise.resolve(currentPaperRow);
    }) as never
  );
  vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([paperRow()] as never);
  vi.mocked(prisma.practiceAttempt.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceResult.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);
});

// ---------------------------------------------------------------------------
// Ownership
// ---------------------------------------------------------------------------

describe("B5 C2 — ownership", () => {
  it("rejects a metadata update from a non-owner", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ ownerStudentId: OTHER }) as never
    );

    await expect(
      updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, title: "Hijacked" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("rejects an archive from a non-owner", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ ownerStudentId: OTHER }) as never
    );

    await expect(archivePracticePaper(PAPER, STUDENT)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("reports a missing paper as not found", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(null as never);

    await expect(
      updatePracticePaperMetadata({ paperId: "nope", studentId: STUDENT, title: "x" })
    ).rejects.toMatchObject({ code: "PAPER_NOT_FOUND" });
  });

  it("never reads ownership from the request body", async () => {
    // The service signature takes studentId positionally; there is no code path
    // that could take it from input data.
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ ownerStudentId: OTHER }) as never
    );

    await expect(
      updatePracticePaperMetadata({
        paperId: PAPER,
        studentId: STUDENT,
        title: "x",
        ownerStudentId: OTHER,
      } as never)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

// ---------------------------------------------------------------------------
// Valid updates
// ---------------------------------------------------------------------------

describe("B5 C2 — valid metadata update", () => {
  it("updates only the supplied fields", async () => {
    await updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, title: "New Title" });

    const data = (vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data).toEqual({ title: "New Title" });
  });

  it("trims text and converts blank optional fields to null", async () => {
    await updatePracticePaperMetadata({
      paperId: PAPER,
      studentId: STUDENT,
      title: "  Trimmed  ",
      description: "   ",
      chapter: "",
      topic: "  Optics  ",
    });

    const data = (vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.title).toBe("Trimmed");
    expect(data.description).toBeNull();
    expect(data.chapter).toBeNull();
    expect(data.topic).toBe("Optics");
  });

  it("clears a field when null is sent explicitly", async () => {
    await updatePracticePaperMetadata({
      paperId: PAPER,
      studentId: STUDENT,
      instructions: null,
    });

    const data = (vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.instructions).toBeNull();
  });

  it("accepts a valid duration change", async () => {
    await updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, durationMinutes: 45 });

    const data = (vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(data.durationMinutes).toBe(45);
  });

  it("performs no write when nothing is supplied", async () => {
    const result = await updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT });

    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
    expect(result.title).toBe("Newton Laws Practice");
  });

  it("does not attempt to write non-editable fields", async () => {
    await updatePracticePaperMetadata({
      paperId: PAPER,
      studentId: STUDENT,
      title: "x",
      // All of these must be ignored / unreachable via the typed input.
      totalMarks: 999,
      totalQuestions: 42,
      visibility: "PUBLIC_ACADEMY",
      ownerStudentId: OTHER,
    } as never);

    const data = (vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data).toEqual({ title: "x" });
    expect(data).not.toHaveProperty("totalMarks");
    expect(data).not.toHaveProperty("totalQuestions");
    expect(data).not.toHaveProperty("visibility");
    expect(data).not.toHaveProperty("ownerStudentId");
  });
});

// ---------------------------------------------------------------------------
// Invalid metadata
// ---------------------------------------------------------------------------

describe("B5 C2 — invalid metadata rejected", () => {
  it("rejects an empty or whitespace-only title", async () => {
    for (const title of ["", "   "]) {
      await expect(
        updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, title })
      ).rejects.toMatchObject({ code: "INVALID_METADATA" });
    }
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("rejects an over-long title", async () => {
    await expect(
      updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, title: "x".repeat(201) })
    ).rejects.toMatchObject({ code: "INVALID_METADATA" });
  });

  it("rejects an over-long description or instructions", async () => {
    await expect(
      updatePracticePaperMetadata({
        paperId: PAPER,
        studentId: STUDENT,
        description: "x".repeat(2001),
      })
    ).rejects.toMatchObject({ code: "INVALID_METADATA" });

    await expect(
      updatePracticePaperMetadata({
        paperId: PAPER,
        studentId: STUDENT,
        instructions: "x".repeat(4001),
      })
    ).rejects.toMatchObject({ code: "INVALID_METADATA" });
  });

  it("rejects a non-positive or non-integer duration", async () => {
    for (const durationMinutes of [0, -5, 1.5, NaN, Infinity]) {
      await expect(
        updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, durationMinutes })
      ).rejects.toMatchObject({ code: "INVALID_METADATA" });
    }
  });

  it("rejects an excessive duration", async () => {
    await expect(
      updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, durationMinutes: 601 })
    ).rejects.toMatchObject({ code: "INVALID_METADATA" });
  });

  it("rejects an over-long chapter or topic", async () => {
    await expect(
      updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, chapter: "x".repeat(201) })
    ).rejects.toMatchObject({ code: "INVALID_METADATA" });

    await expect(
      updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, topic: "x".repeat(201) })
    ).rejects.toMatchObject({ code: "INVALID_METADATA" });
  });

  it("rejects editing an archived paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ status: PaperStatus.ARCHIVED }) as never
    );

    await expect(
      updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, title: "x" })
    ).rejects.toMatchObject({ code: "PAPER_ARCHIVED" });

    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Historical integrity
// ---------------------------------------------------------------------------

describe("B5 C2 — historical integrity", () => {
  it("a duration change writes no attempt column and touches no attempt row", async () => {
    await updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, durationMinutes: 90 });

    // The only write is the single PracticePaper update.
    expect(prisma.practicePaper.update).toHaveBeenCalledTimes(1);
    const target = vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };

    expect(target.where).toEqual({ id: PAPER });
    expect(Object.keys(target.data)).toEqual(["durationMinutes"]);
    // serverDeadline lives on PracticeAttempt; it must not appear in any write.
    expect(target.data).not.toHaveProperty("serverDeadline");
    expect(prisma.practiceAttempt.update).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptQuestion.create).not.toHaveBeenCalled();
  });

  it("a metadata change leaves question rows completely untouched", async () => {
    await updatePracticePaperMetadata({
      paperId: PAPER,
      studentId: STUDENT,
      title: "New",
      durationMinutes: 60,
    });

    expect(prisma.practicePaperQuestion.update).not.toHaveBeenCalled();
    expect(prisma.practicePaperQuestion.create).not.toHaveBeenCalled();
    // Only the paper row is written; no question delete/rename is attempted.
    expect(vi.mocked(prisma.practicePaper.update).mock.calls[0][0]).toMatchObject({
      where: { id: PAPER },
    });
  });

  it("does not cascade-delete questions on archive", async () => {
    await archivePracticePaper(PAPER, STUDENT);

    const target = vi.mocked(prisma.practicePaper.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    };

    // Archive is a status flip, not a delete. Prisma's update cannot cascade.
    expect(target.data).toEqual({ status: PaperStatus.ARCHIVED });
    expect(prisma.practicePaperQuestion.update).not.toHaveBeenCalled();
  });

  it("an archived paper's attempts and results remain readable", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ status: PaperStatus.ARCHIVED }) as never
    );

    // Ownership resolution still succeeds for an archived paper, so historical
    // reads remain possible.
    const paper = await getOwnedPracticePaper(PAPER, STUDENT);
    expect(paper.status).toBe(PaperStatus.ARCHIVED);
    expect(paper.id).toBe(PAPER);

    // And it still appears in the student's own listing.
    vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([
      paperRow({ status: PaperStatus.ARCHIVED }),
    ] as never);
    const listed = await listPracticePapersForStudent(STUDENT);
    expect(listed).toHaveLength(1);
    expect(listed[0].status).toBe(PaperStatus.ARCHIVED);
  });
});

// ---------------------------------------------------------------------------
// Archive
// ---------------------------------------------------------------------------

describe("B5 C2 — archive", () => {
  it("archives an active paper", async () => {
    const result = await archivePracticePaper(PAPER, STUDENT);
    expect(result.status).toBe(PaperStatus.ARCHIVED);
  });

  it("is idempotent for an already-archived paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ status: PaperStatus.ARCHIVED }) as never
    );

    const result = await archivePracticePaper(PAPER, STUDENT);

    expect(result.status).toBe(PaperStatus.ARCHIVED);
    // No redundant second write.
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Archive semantics, proven end-to-end against archivePracticePaper
// ---------------------------------------------------------------------------

describe("B5 C2 — archive semantics", () => {
  /**
   * The two behaviours below are requirements of THIS commit, so they are proven
   * against the `archivePracticePaper` introduced here — not merely against a
   * hand-mocked ARCHIVED row. A prior suite covered "an ARCHIVED paper cannot be
   * started"; this proves that ARCHIVING it is what causes that, and that
   * archiving does not strand the student's history.
   */

  it("7. an archived paper can no longer start a new attempt", async () => {
    // Sanity: the paper starts ACTIVE and is startable.
    currentPaperRow = paperRow({ status: PaperStatus.ACTIVE });
    vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: "att-1" } as never);
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue({
      id: "att-1",
      practicePaperId: PAPER,
      studentId: STUDENT,
      attemptNumber: 1,
      startedAt: new Date(),
      serverDeadline: new Date(Date.now() + 30 * 60_000),
      submittedAt: null,
      durationSeconds: 0,
      status: "IN_PROGRESS",
      practicePaper: {
        id: PAPER,
        title: "Newton Laws Practice",
        practiceCode: "PRAC-000001",
        status: PaperStatus.ACTIVE,
        visibility: "PRIVATE",
        ownerStudentId: STUDENT,
        durationMinutes: 30,
        totalQuestions: 2,
        totalMarks: 5,
        chapter: null,
        topic: null,
        subject: null,
        class: null,
      },
    } as never);
    vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue([] as never);

    await expect(startPracticeAttempt(PAPER, STUDENT)).resolves.toBeTruthy();

    // Now archive it, and the very same call must be refused.
    await archivePracticePaper(PAPER, STUDENT);
    expect(currentPaperRow.status).toBe(PaperStatus.ARCHIVED);

    vi.mocked(prisma.practiceAttempt.findFirst).mockClear();
    await expect(startPracticeAttempt(PAPER, STUDENT)).rejects.toMatchObject({
      code: "PAPER_INACTIVE",
    });
    // Crucially, no new attempt row was created for the archived paper.
    expect(prisma.practiceAttempt.create).toHaveBeenCalledTimes(1); // only the pre-archive one
  });

  it("8. historical attempts and results remain readable after archive", async () => {
    // An attempt that already exists, on a paper that is about to be archived.
    vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue({
      id: "att-hist",
      practicePaperId: PAPER,
      studentId: STUDENT,
      attemptNumber: 1,
      startedAt: new Date("2026-03-01T10:00:00Z"),
      serverDeadline: new Date("2026-03-01T10:30:00Z"),
      submittedAt: new Date("2026-03-01T10:10:00Z"),
      durationSeconds: 600,
      status: "SUBMITTED",
      practicePaper: {
        id: PAPER,
        title: "Newton Laws Practice",
        practiceCode: "PRAC-000001",
        status: PaperStatus.ARCHIVED,
        visibility: "PRIVATE",
        ownerStudentId: STUDENT,
        durationMinutes: 30,
        totalQuestions: 2,
        totalMarks: 5,
        chapter: null,
        topic: null,
        subject: { name: "Physics" },
        class: { name: "Class 9" },
      },
    } as never);
    vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue([
      {
        id: "paq-1",
        displayOrder: 1,
        marks: 2,
        questionSnapshot: {
          customId: "Q-1",
          type: "mcq",
          marks: 2,
          question: { text: "<p>Archived question</p>" },
          options: [
            { id: "A", text: "yes", correct: true },
            { id: "B", text: "no", correct: false },
          ],
          correctAnswer: "A",
        },
      },
    ] as never);
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue({
      id: "res-hist",
      attemptId: "att-hist",
      practicePaperId: PAPER,
      studentId: STUDENT,
      rawMarks: 2,
      maximumMarks: 2,
      percentage: 100,
      grade: "OP",
      performanceLabel: "OP",
      passed: true,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 0,
      isOfficial: false,
      createdAt: new Date(),
      practicePaper: {
        id: PAPER,
        title: "Newton Laws Practice",
        practiceCode: "PRAC-000001",
        chapter: null,
        topic: null,
        totalQuestions: 1,
        totalMarks: 2,
        durationMinutes: 30,
        subject: { name: "Physics" },
        class: { name: "Class 9" },
      },
      attempt: {
        attemptNumber: 1,
        startedAt: new Date("2026-03-01T10:00:00Z"),
        submittedAt: new Date("2026-03-01T10:10:00Z"),
        durationSeconds: 600,
      },
    } as never);
    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      {
        id: "ans-1",
        practiceAttemptQuestionId: "paq-1",
        questionIndex: 1,
        selectedOptions: ["A"],
        answerText: null,
        numericAnswer: null,
        isCorrect: true,
        marksAwarded: 2,
      },
    ] as never);

    // Archive, then read.
    await archivePracticePaper(PAPER, STUDENT);
    expect(currentPaperRow.status).toBe(PaperStatus.ARCHIVED);

    const attempt = await getPracticeAttempt("att-hist", STUDENT);
    expect(attempt.attempt.id).toBe("att-hist");
    expect(attempt.questions).toHaveLength(1);
    // The archived attempt's frozen question is still intact and still sanitized.
    expect(attempt.questions[0].question.text).toBe("<p>Archived question</p>");
    expect(JSON.stringify(attempt)).not.toContain("correctAnswer");

    const result = await getPracticeResult("res-hist", STUDENT);
    expect(result.result.rawMarks).toBe(2);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].marksAwarded).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Route layer
// ---------------------------------------------------------------------------

describe("B5 C2 — API route", () => {
  it("401s an unauthenticated PATCH", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null as never);

    const res = await PATCH(request({ title: "x" }), params());

    expect(res.status).toBe(401);
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("401s an unauthenticated DELETE", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null as never);

    const res = await DELETE(request({}, "DELETE"), params());

    expect(res.status).toBe(401);
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("403s a non-owner PATCH through the route", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ ownerStudentId: OTHER }) as never
    );

    const res = await PATCH(request({ title: "x" }), params());

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FORBIDDEN");
  });

  it("400s an invalid body", async () => {
    const res = await PATCH(request({ durationMinutes: 0 }), params());
    expect(res.status).toBe(400);
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("400s an unknown field instead of silently ignoring it", async () => {
    // Otherwise a caller could believe they changed `visibility` when they did not.
    const res = await PATCH(request({ visibility: "PUBLIC_ACADEMY" }), params());
    expect(res.status).toBe(400);
    expect(prisma.practicePaper.update).not.toHaveBeenCalled();
  });

  it("409s an edit to an archived paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ status: PaperStatus.ARCHIVED }) as never
    );

    const res = await PATCH(request({ title: "x" }), params());

    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("PAPER_ARCHIVED");
  });

  it("404s an unknown paper", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(null as never);

    const res = await PATCH(request({ title: "x" }), params("nope"));

    expect(res.status).toBe(404);
  });

  it("200s a valid PATCH and returns safe metadata", async () => {
    const res = await PATCH(request({ title: "  Renamed  " }), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    // The returned payload is a summary; it must never carry question snapshots.
    expect(body.paper).not.toHaveProperty("questions");
    expect(body.paper).not.toHaveProperty("questionSnapshot");
  });

  it("200s a DELETE and archives", async () => {
    const res = await DELETE(request({}, "DELETE"), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
  });

  it("403s a non-owner DELETE through the route", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(
      paperRow({ ownerStudentId: OTHER }) as never
    );

    const res = await DELETE(request({}, "DELETE"), params());
    expect(res.status).toBe(403);
  });

  it("exposes exactly PATCH and DELETE, with no duplicate GET read path", async () => {
    // Inspected via Object.keys rather than property access: TypeScript already
    // knows GET is absent, and reading it would not compile.
    const mod = await import("@/app/api/practice/papers/[id]/route");
    const exported = Object.keys(mod).sort();

    expect(exported).toEqual(["DELETE", "PATCH"]);
    expect(exported).not.toContain("GET");
  });
});

// ---------------------------------------------------------------------------
// Official isolation
// ---------------------------------------------------------------------------

describe("B5 C2 — official isolation", () => {
  it("touches no official delegate while editing or archiving", async () => {
    await updatePracticePaperMetadata({
      paperId: PAPER,
      studentId: STUDENT,
      title: "New",
      durationMinutes: 45,
    });
    await archivePracticePaper(PAPER, STUDENT);

    expect(prisma.result.create).not.toHaveBeenCalled();
    expect(prisma.result.findMany).not.toHaveBeenCalled();
    expect(prisma.examAttempt.create).not.toHaveBeenCalled();
    expect(prisma.examAttempt.update).not.toHaveBeenCalled();
    expect(prisma.examAssignment.create).not.toHaveBeenCalled();
    expect(prisma.examAssignment.update).not.toHaveBeenCalled();
  });

  it("writes only to the PracticePaper table", async () => {
    await updatePracticePaperMetadata({ paperId: PAPER, studentId: STUDENT, title: "New" });

    // The only mutation is the paper update.
    expect(prisma.practicePaper.update).toHaveBeenCalledTimes(1);
    expect(prisma.practicePaperQuestion.update).not.toHaveBeenCalled();
    expect(prisma.practiceAttempt.update).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptAnswer.findMany).not.toHaveBeenCalled();
  });

  it("the service still exposes no question-CRUD, reorder or sharing entry point", () => {
    // Question CRUD, reorder, duplication and sharing are separate commits and
    // must not leak into this one.
    const names = Object.keys(practicePaperService);

    // No sharing / reorder / duplication / generation surface at all.
    for (const name of names) {
      expect(name.toLowerCase()).not.toMatch(/shar|reorder|duplicate|generat/);
    }

    // No question MUTATOR. `buildPracticeQuestionSnapshot` is pre-existing and
    // pure (used by the import path), so it is not a CRUD entry point.
    for (const forbidden of [
      "addQuestion",
      "updateQuestion",
      "removeQuestion",
      "deleteQuestion",
      "editQuestion",
    ]) {
      expect(names).not.toContain(forbidden);
    }

    // Exactly the two entry points this commit added.
    expect(names).toContain("updatePracticePaperMetadata");
    expect(names).toContain("archivePracticePaper");
  });

  it("throws typed errors, never raw Prisma errors, for the known failure modes", async () => {
    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue(null as never);
    await expect(
      updatePracticePaperMetadata({ paperId: "x", studentId: STUDENT, title: "t" })
    ).rejects.toBeInstanceOf(PracticeImportError);
  });
});
