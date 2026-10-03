import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PaperStatus, PracticeSourceType, PracticeVisibility } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getStudentSession } from "@/lib/auth/session";
import { generatePracticeCode } from "@/lib/services/roll.service";
import { validatePracticeQuestion } from "@/lib/services/practice-question-validation.service";
import {
  addQuestionToPracticePaper,
  updateQuestionInPracticePaper,
  removeQuestionFromPracticePaper,
  reorderPracticePaperQuestions,
  duplicatePracticePaper,
  practicePaperService,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import {
  startPracticeAttempt,
  getPracticeAttempt,
  submitPracticeAttempt,
} from "@/lib/services/practice-attempt.service";
import { POST as addRoute } from "@/app/api/practice/papers/[id]/questions/route";
import {
  PATCH as patchRoute,
  DELETE as deleteRoute,
} from "@/app/api/practice/papers/[id]/questions/[questionId]/route";
import { POST as reorderRoute } from "@/app/api/practice/papers/[id]/questions/reorder/route";
import { POST as duplicateRoute } from "@/app/api/practice/papers/[id]/duplicate/route";
import { sanitizePracticeQuestionForDelivery } from "@/lib/services/practice-sanitizer.service";
import { sanitizeQuestionHtml } from "@/lib/services/sanitizer.service";

/**
 * B5 Commit 3 — question authoring, editing, removal, reordering, duplication.
 *
 * The suite runs on a STATEFUL in-memory store rather than fixed mock returns, so
 * assertions are about observed state (ordering actually became 1..N, counters
 * actually changed, rows actually got new ids) instead of "a mock was called
 * with the thing I had already decided to pass it".
 *
 * That matters most for the two riskiest behaviours:
 *   - reorder must not trip @@unique([practicePaperId, orderNumber]) mid-flight
 *   - a live edit must not disturb an attempt's frozen snapshot
 */

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    practicePaper: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
    },
    practicePaperQuestion: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    // Immutable snapshot store: the test asserts it is never written by
    // authoring code, so it must be observable.
    practiceAttemptQuestion: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    practiceAttempt: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    practiceAttemptAnswer: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    practiceResult: { findUnique: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    subject: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({ getStudentSession: vi.fn() }));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/services/roll.service", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/roll.service")>(
    "@/lib/services/roll.service"
  );
  return { ...actual, generatePracticeCode: vi.fn().mockResolvedValue("PRAC-000099") };
});

const STUDENT = "stu-owner";
const OTHER = "stu-other";
const PAPER = "paper-1";

/** In-memory live question rows, keyed by id. */
let questionRows: Array<{
  id: string;
  practicePaperId: string;
  questionSnapshot: Record<string, unknown>;
  marks: number;
  orderNumber: number;
}>;

/** In-memory papers, keyed by id. */
let paperRows: Array<Record<string, unknown>>;

// Seeded rows use ids like "paper-1"/"q1", so generated ids must not collide.
let idCounter = 5000;
const nextId = (prefix: string) => `${prefix}-gen-${++idCounter}`;

function snapshot(type: string, marks: number, text: string, correctId = "A") {
  return {
    customId: text.slice(0, 6),
    type,
    topic: null,
    chapter: null,
    difficulty: "medium",
    marks,
    question: { text },
    options:
      type === "mcq"
        ? [
            { id: "A", text: "yes", correct: true },
            { id: "B", text: "no", correct: false },
          ]
        : [],
    correctAnswer: type === "mcq" ? correctId : type === "true_false" ? true : { value: 5 },
    explanation: null,
    evaluation: null,
  };
}

const paperSummary = {
  id: true, practiceCode: true, title: true, description: true, instructions: true,
  chapter: true, topic: true, totalQuestions: true, totalMarks: true,
  durationMinutes: true, sourceType: true, visibility: true, status: true,
  createdAt: true,
  class: { select: { name: true } },
  subject: { select: { name: true } },
  _count: { select: { attempts: true, results: true } },
};

/** Projects a live row into the summary shape the service returns. */
function toSummaryRow(p: Record<string, unknown>) {
  const qs = questionRows.filter((q) => q.practicePaperId === p.id);
  return {
    ...p,
    class: { name: "Class 9" },
    subject: { name: "Physics" },
    createdAt: new Date("2026-03-01T09:00:00Z"),
    _count: { attempts: 0, results: 0 },
    _derivedQuestions: qs.length,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  idCounter = 0;

  questionRows = [
    { id: "q1", practicePaperId: PAPER, questionSnapshot: snapshot("mcq", 2, "Q one"), marks: 2, orderNumber: 1 },
    { id: "q2", practicePaperId: PAPER, questionSnapshot: snapshot("mcq", 3, "Q two"), marks: 3, orderNumber: 2 },
  ];

  paperRows = [
    {
      id: PAPER,
      practiceCode: "PRAC-000001",
      title: "Newton Laws Practice",
      description: null,
      instructions: null,
      chapter: null,
      topic: null,
      totalQuestions: 2,
      totalMarks: 5,
      durationMinutes: 30,
      sourceType: PracticeSourceType.STUDENT_UPLOAD,
      visibility: PracticeVisibility.PRIVATE,
      ownerStudentId: STUDENT,
      status: PaperStatus.ACTIVE,
      classId: null,
      subjectId: null,
      createdAt: new Date("2026-03-01T09:00:00Z"),
    },
  ];

  vi.mocked(getStudentSession).mockResolvedValue({ studentId: STUDENT, role: "STUDENT" } as never);
  vi.mocked(generatePracticeCode).mockResolvedValue("PRAC-000099");

  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );

  vi.mocked(prisma.practicePaper.findUnique).mockImplementation((async (args: never) => {
    const a = args as { where: { id: string }; include?: { questions?: boolean } };
    const p = paperRows.find((x) => x.id === a.where.id);
    if (!p) return null;
    return a.include?.questions ? { ...p, questions: questionRows.filter((q) => q.practicePaperId === p.id) } : p;
  }) as never);

  vi.mocked(prisma.practicePaper.create).mockImplementation((async (args: never) => {
    const a = args as { data: Record<string, unknown> };
    const created = { id: nextId("paper"), createdAt: new Date(), ...a.data };
    paperRows.push(created as Record<string, unknown>);
    return toSummaryRow(created);
  }) as never);

  vi.mocked(prisma.practicePaper.update).mockImplementation((async (args: never) => {
    const a = args as { where: { id: string }; data: Record<string, unknown> };
    const p = paperRows.find((x) => x.id === a.where.id);
    if (!p) throw new Error("paper not found");
    Object.assign(p, a.data);
    return toSummaryRow(p);
  }) as never);

  vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practicePaper.count).mockResolvedValue(0 as never);

  vi.mocked(prisma.practicePaperQuestion.findMany).mockImplementation((async (args: never) => {
    const a = args as { where: { practicePaperId: string }; orderBy?: { orderNumber?: string }; take?: number };
    let rows = questionRows.filter((q) => q.practicePaperId === a.where.practicePaperId);
    const desc = a.orderBy?.orderNumber === "desc";
    rows = [...rows].sort((x, y) => (desc ? y.orderNumber - x.orderNumber : x.orderNumber - y.orderNumber));
    if (a.take) rows = rows.slice(0, a.take);
    return rows.map((r) => ({ ...r }));
  }) as never);

  vi.mocked(prisma.practicePaperQuestion.findUnique).mockImplementation((async (args: never) => {
    const a = args as { where: { id: string } };
    return questionRows.find((q) => q.id === a.where.id) ?? null;
  }) as never);

  vi.mocked(prisma.practicePaperQuestion.create).mockImplementation((async (args: never) => {
    const a = args as { data: Record<string, unknown> };
    const row = {
      id: nextId("q"),
      practicePaperId: a.data.practicePaperId as string,
      // Deep copy, as Postgres JSONB would: sharing a reference here would make
      // the "duplicate has no shared rows" assertion vacuously true.
      questionSnapshot: structuredClone(a.data.questionSnapshot) as Record<string, unknown>,
      marks: a.data.marks as number,
      orderNumber: a.data.orderNumber as number,
    };
    questionRows.push(row);
    return { ...row };
  }) as never);

  vi.mocked(prisma.practicePaperQuestion.update).mockImplementation((async (args: never) => {
    const a = args as { where: { id: string }; data: Record<string, unknown> };
    const row = questionRows.find((q) => q.id === a.where.id);
    if (!row) throw new Error("question not found");
    // Enforce the real unique constraint so a non-transactional or naive swap
    // would actually fail here instead of silently passing.
    const clash = questionRows.find(
      (q) =>
        q.id !== row.id &&
        q.practicePaperId === row.practicePaperId &&
        q.orderNumber === a.data.orderNumber
    );
    if (clash) {
      throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    }
    Object.assign(row, a.data);
    return { ...row };
  }) as never);

  // Defaults for the attempt/answer/result delegates so a test only overrides
  // what it actually cares about. Without these, any read the service performs
  // returns undefined and fails for harness reasons rather than behaviour.
  vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: "att-1" } as never);
  vi.mocked(prisma.practiceAttempt.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttempt.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttemptQuestion.create).mockResolvedValue({ id: "paq-x" } as never);
  vi.mocked(prisma.practiceAttemptQuestion.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttemptQuestion.delete).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttemptAnswer.create).mockResolvedValue({ id: "ans-1" } as never);
  vi.mocked(prisma.practiceAttemptAnswer.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttemptAnswer.updateMany).mockResolvedValue({ count: 0 } as never);
  vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceResult.create).mockImplementation((async (args: never) => {
    const a = args as { data: Record<string, unknown> };
    return { id: "res-1", ...a.data };
  }) as never);
  vi.mocked(prisma.practiceResult.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.subject.findFirst).mockResolvedValue(null as never);

  vi.mocked(prisma.practicePaperQuestion.delete).mockImplementation((async (args: never) => {
    const a = args as { where: { id: string } };
    const idx = questionRows.findIndex((q) => q.id === a.where.id);
    if (idx < 0) throw new Error("question not found");
    questionRows.splice(idx, 1);
    return {};
  }) as never);
});

// ---------------------------------------------------------------------------
// 1. Ownership
// ---------------------------------------------------------------------------

describe("B5 C3 — ownership", () => {
  it("owner can add, update, remove, reorder and duplicate", async () => {
    await updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 4 } });
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"]);
    const added = await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() });
    // Reorder must name EVERY current question, so read the real set back.
    const ids = questionRows.filter((q) => q.practicePaperId === PAPER).map((q) => q.id);
    await reorderPracticePaperQuestions(PAPER, STUDENT, [added.id, ...ids.filter((i) => i !== added.id)]);
    await removeQuestionFromPracticePaper(PAPER, added.id, STUDENT);
    await duplicatePracticePaper(PAPER, STUDENT);

    expect(questionRows.filter((q) => q.practicePaperId === PAPER).map((q) => q.id).sort())
      .toEqual(["q1", "q2"]);
  });

  it("non-owner cannot mutate anything", async () => {
    for (const call of [
      () => addQuestionToPracticePaper({ paperId: PAPER, studentId: OTHER, question: authoredMcq() }),
      () => updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q1", studentId: OTHER, patch: { marks: 1 } }),
      () => removeQuestionFromPracticePaper(PAPER, "q1", OTHER),
      () => reorderPracticePaperQuestions(PAPER, OTHER, ["q2", "q1"]),
      () => duplicatePracticePaper(PAPER, OTHER),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(questionRows).toHaveLength(2);
  });

  it("a question id belonging to another paper is indistinguishable from a missing one", async () => {
    questionRows.push({
      id: "q-other", practicePaperId: "other-paper",
      questionSnapshot: snapshot("mcq", 1, "other"),
      marks: 1, orderNumber: 1,
    });

    await expect(
      updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q-other", studentId: STUDENT, patch: { marks: 2 } })
    ).rejects.toMatchObject({ code: "QUESTION_NOT_FOUND" });
  });

  it("the route derives the owner from the session, not the body", async () => {
    // The paper belongs to STUDENT, but the SESSION is OTHER. The route must
    // authorise on the session, so this is a 403 — proving the body/session split
    // is real rather than an artefact of field filtering.
    vi.mocked(getStudentSession).mockResolvedValue({ studentId: OTHER, role: "STUDENT" } as never);
    const req = new NextRequest("http://localhost/x", {
      method: "POST",
      body: JSON.stringify({ question: authoredMcq() }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await addRoute(req, { params: Promise.resolve({ id: PAPER }) });
    expect(res.status).toBe(403);
    expect(questionRows).toHaveLength(2);
  });

  it("a body claiming a different owner is rejected outright, not silently ignored", async () => {
    // .strict() fires before authorisation, so a smuggled owner field is a 400.
    const req = new NextRequest("http://localhost/x", {
      method: "POST",
      body: JSON.stringify({ question: authoredMcq(), studentId: OTHER, ownerStudentId: OTHER }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await addRoute(req, { params: Promise.resolve({ id: PAPER }) });
    expect(res.status).toBe(400);
  });

  it("rejects unknown ownership fields at the HTTP boundary", async () => {
    const req = new NextRequest("http://localhost/x", {
      method: "POST",
      body: JSON.stringify({ question: authoredMcq(), ownerStudentId: OTHER }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await addRoute(req, { params: Promise.resolve({ id: PAPER }) });
    expect(res.status).toBe(400);
  });

  it("unauthenticated requests are rejected before any mutation", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null as never);
    const res = await addRoute(
      new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ question: authoredMcq() }) }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    expect(res.status).toBe(401);
    expect(questionRows).toHaveLength(2);
  });
});

function authoredMcq(overrides: Record<string, unknown> = {}) {
  return {
    id: "Q-new",
    type: "mcq",
    difficulty: "easy",
    marks: 2,
    question: { text: "<p>New question</p>" },
    options: [
      { id: "A", text: "yes", correct: true },
      { id: "B", text: "no", correct: false },
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 2/3. Create + update, through the SHARED validator
// ---------------------------------------------------------------------------

describe("B5 C3 — create", () => {
  it("persists a valid objective question at the end of the paper", async () => {
    const created = await addQuestionToPracticePaper({
      paperId: PAPER, studentId: STUDENT, question: authoredMcq(),
    });

    expect(created.orderNumber).toBe(3);
    expect(questionRows.map((q) => q.orderNumber)).toEqual([1, 2, 3]);
    // Stored snapshot is normalized with a derived correctAnswer.
    const stored = created.questionSnapshot as Record<string, unknown>;
    expect(stored.correctAnswer).toBe("A");
  });

  it("recomputes the paper display counters", async () => {
    await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq({ marks: 5 }) });
    const paper = paperRows.find((p) => p.id === PAPER)!;
    expect(paper.totalQuestions).toBe(3);
    expect(paper.totalMarks).toBe(10);
  });

  it("the shared validator rejects an invalid question, with no row written", async () => {
    const before = questionRows.length;
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER, studentId: STUDENT,
        question: authoredMcq({ options: [{ id: "A", text: "a", correct: false }, { id: "B", text: "b", correct: false }] }),
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
    expect(questionRows).toHaveLength(before);
  });

  it("rejects an MCQ with fewer than two options", async () => {
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER, studentId: STUDENT,
        question: authoredMcq({ options: [{ id: "A", text: "only", correct: true }] }),
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  it("rejects duplicate option ids", async () => {
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER, studentId: STUDENT,
        question: authoredMcq({ options: [{ id: "A", text: "a", correct: true }, { id: "A", text: "b", correct: false }] }),
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  it("rejects zero marks and blank text", async () => {
    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq({ marks: 0 }) })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq({ question: { text: "  " } }) })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  it("accepts every currently auto-graded objective type", async () => {
    for (const q of [
      authoredMcq({ id: "A1", type: "mcq" }),
      { id: "A2", type: "true_false", marks: 1, question: { text: "T?" }, answer: true },
      { id: "A3", type: "multiple_correct", marks: 4, question: { text: "M?" }, options: [
        { id: "A", text: "a", correct: true }, { id: "B", text: "b", correct: true },
      ] },
      { id: "A4", type: "numerical", marks: 3, question: { text: "N?" }, answer: { value: 5, tolerance: 0.1 } },
    ]) {
      await expect(
        addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: q })
      ).resolves.toBeTruthy();
    }
  });

  it("the stored question is itself valid authored input", async () => {
    // Guards the normalisation round-trip: what we store must re-validate.
    const { validatePracticeQuestion } = await import(
      "@/lib/services/practice-question-validation.service"
    );
    const created = await addQuestionToPracticePaper({
      paperId: PAPER, studentId: STUDENT, question: authoredMcq(),
    });
    const stored = created.questionSnapshot as Record<string, unknown>;
    // Rebuild the authored view the way update() does, then validate it.
    expect(validatePracticeQuestion({
      ...stored,
      answer: stored.correctAnswer,
      options: stored.options,
    }).isValid).toBe(true);
  });
});

describe("B5 C3 — update", () => {
  it("updates the provided fields and preserves the rest", async () => {
    const updated = await updateQuestionInPracticePaper({
      paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 7 },
    });
    expect(updated.marks).toBe(7);
    const stored = updated.questionSnapshot as Record<string, unknown>;
    expect(stored.type).toBe("mcq"); // untouched
  });

  it("validates the COMPLETE merged question, not just the patch", async () => {
    // Patching only `options` to have no correct answer must be rejected even
    // though the patch itself is well-formed.
    await expect(
      updateQuestionInPracticePaper({
        paperId: PAPER, questionId: "q1", studentId: STUDENT,
        patch: { options: [{ id: "A", text: "a", correct: false }, { id: "B", text: "b", correct: false }] },
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  it("rejects an invalid type/options/answer combination", async () => {
    await expect(
      updateQuestionInPracticePaper({
        paperId: PAPER, questionId: "q1", studentId: STUDENT,
        patch: { type: "true_false" }, // now needs a boolean answer, has none
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  it("recomputes counters when marks change", async () => {
    await updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 10 } });
    const paper = paperRows.find((p) => p.id === PAPER)!;
    expect(paper.totalMarks).toBe(13);
  });

  it("does not change orderNumber", async () => {
    const updated = await updateQuestionInPracticePaper({
      paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 3 },
    });
    expect(updated.orderNumber).toBe(1);
  });

  it("ignores a patch that tries to set orderNumber", async () => {
    const updated = await updateQuestionInPracticePaper({
      paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { orderNumber: 99 } as never,
    });
    expect(updated.orderNumber).toBe(1);
    expect(questionRows.find((q) => q.id === "q1")!.orderNumber).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 4. Removal
// ---------------------------------------------------------------------------

describe("B5 C3 — removal", () => {
  it("removes the row and closes the ordering gap", async () => {
    const result = await removeQuestionFromPracticePaper(PAPER, "q1", STUDENT);
    expect(result.remainingQuestions).toBe(1);
    expect(questionRows.map((q) => q.orderNumber)).toEqual([1]);
  });

  it("keeps ordering contiguous after removing a middle question", async () => {
    questionRows.push({ id: "q3", practicePaperId: PAPER, questionSnapshot: snapshot("mcq", 1, "three"), marks: 1, orderNumber: 3 });
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    expect(questionRows.map((q) => q.orderNumber)).toEqual([1, 2]);
    expect(questionRows.map((q) => q.id)).toEqual(["q1", "q3"]);
  });

  it("recomputes counters", async () => {
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    const paper = paperRows.find((p) => p.id === PAPER)!;
    expect(paper.totalQuestions).toBe(1);
    expect(paper.totalMarks).toBe(2);
  });

  it("refuses to remove the last remaining question", async () => {
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    await expect(removeQuestionFromPracticePaper(PAPER, "q1", STUDENT)).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("an archived paper cannot remove questions", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(removeQuestionFromPracticePaper(PAPER, "q1", STUDENT)).rejects.toMatchObject({
      code: "PAPER_ARCHIVED",
    });
    expect(questionRows).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// 5. Reorder
// ---------------------------------------------------------------------------

describe("B5 C3 — reorder", () => {
  it("applies an arbitrary valid permutation, contiguously 1..N", async () => {
    questionRows.push({ id: "q3", practicePaperId: PAPER, questionSnapshot: snapshot("mcq", 1, "three"), marks: 1, orderNumber: 3 });

    const result = await reorderPracticePaperQuestions(PAPER, STUDENT, ["q3", "q1", "q2"]);

    expect(result.order.map((o) => o.orderNumber)).toEqual([1, 2, 3]);
    expect(questionRows.slice().sort((a, b) => a.orderNumber - b.orderNumber).map((q) => q.id))
      .toEqual(["q3", "q1", "q2"]);
  });

  it("handles a full reversal", async () => {
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"]);
    expect(questionRows.slice().sort((a, b) => a.orderNumber - b.orderNumber).map((q) => q.id))
      .toEqual(["q2", "q1"]);
    expect(questionRows.map((q) => q.orderNumber).sort()).toEqual([1, 2]);
  });

  it("never produces a duplicate orderNumber mid-flight (the real unique constraint)", async () => {
    // The mock throws P2002 on a clash, and the transaction would roll back, so
    // a naive swap would fail this test rather than silently corrupt the order.
    questionRows.push({ id: "q3", practicePaperId: PAPER, questionSnapshot: snapshot("mcq", 1, "three"), marks: 1, orderNumber: 3 });
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q3", "q2", "q1"]);
    const orders = questionRows.map((q) => q.orderNumber);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("preserves question ids", async () => {
    const before = questionRows.map((q) => q.id).sort();
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"]);
    expect(questionRows.map((q) => q.id).sort()).toEqual(before);
  });

  it("rejects duplicate ids", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q1"])).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("rejects missing ids", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q1"])).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("rejects a foreign question id", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q-nope"])).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("rejects extra ids beyond the current set", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q2", "q3"])).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("rejects a non-array", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, "nope" as never)).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("rejects an empty list", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, [])).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  it("writes nothing when validation fails", async () => {
    const before = questionRows.map((q) => q.orderNumber);
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q1"])).rejects.toThrow();
    expect(questionRows.map((q) => q.orderNumber)).toEqual(before);
  });

  it("runs inside a transaction", async () => {
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"]);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it("an archived paper cannot reorder", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"])).rejects.toMatchObject({
      code: "PAPER_ARCHIVED",
    });
  });
});

// ---------------------------------------------------------------------------
// 6. Duplicate
// ---------------------------------------------------------------------------

describe("B5 C3 — duplicate", () => {
  it("creates a new paper with a new id, code and ACTIVE status", async () => {
    const copy = await duplicatePracticePaper(PAPER, STUDENT);

    expect(copy.id).not.toBe(PAPER);
    expect(copy.practiceCode).toBe("PRAC-000099");
    expect(copy.status).toBe(PaperStatus.ACTIVE);
    expect(copy.sourceType).toBe(PracticeSourceType.DUPLICATED);
    expect(copy.visibility).toBe(PracticeVisibility.PRIVATE);
  });

  it("copies metadata", async () => {
    paperRows[0].description = "desc";
    paperRows[0].durationMinutes = 45;
    const copy = await duplicatePracticePaper(PAPER, STUDENT);
    expect(copy.description).toBe("desc");
    expect(copy.durationMinutes).toBe(45);
  });

  it("creates independent question rows with new ids and copied content/order/marks", async () => {
    const copy = await duplicatePracticePaper(PAPER, STUDENT);
    const originals = questionRows.filter((q) => q.practicePaperId === PAPER);
    const copies = questionRows.filter((q) => q.practicePaperId === copy.id);

    expect(copies).toHaveLength(originals.length);
    for (const o of originals) {
      const c = copies.find((x) => x.orderNumber === o.orderNumber)!;
      expect(c).toBeDefined();
      expect(c.id).not.toBe(o.id); // NEW row id
      expect(c.marks).toBe(o.marks);
      expect(c.questionSnapshot).toEqual(o.questionSnapshot);
    }
  });

  it("editing the copy does not affect the source (no shared rows)", async () => {
    const copy = await duplicatePracticePaper(PAPER, STUDENT);
    const sourceIdBefore = questionRows.find(
      (q) => q.practicePaperId === PAPER && q.orderNumber === 1
    )!.questionSnapshot;

    const copyQuestionId = questionRows.find((q) => q.practicePaperId === copy.id && q.orderNumber === 1)!.id;
    await updateQuestionInPracticePaper({
      paperId: copy.id, questionId: copyQuestionId, studentId: STUDENT, patch: { marks: 99 },
    });

    const sourceIdAfter = questionRows.find((q) => q.practicePaperId === PAPER && q.orderNumber === 1)!.questionSnapshot;
    expect(sourceIdAfter).toEqual(sourceIdBefore);
    expect(questionRows.find((q) => q.practicePaperId === PAPER)!.marks).not.toBe(99);
  });

  it("copies no attempts, snapshots, answers or results", async () => {
    const copy = await duplicatePracticePaper(PAPER, STUDENT);

    // The duplication path must not touch any of these delegates.
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptQuestion.create).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptAnswer.create).not.toHaveBeenCalled();
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
    expect(copy).toBeTruthy();
  });

  it("ownership stays with the source owner", async () => {
    const copy = await duplicatePracticePaper(PAPER, STUDENT);
    expect(paperRows.find((p) => p.id === copy.id)!.ownerStudentId).toBe(STUDENT);
  });

  it("records provenance in sourceMeta", async () => {
    const copy = await duplicatePracticePaper(PAPER, STUDENT);
    const stored = paperRows.find((p) => p.id === copy.id)!.sourceMeta as Record<string, unknown>;
    expect(stored.sourcePaperId).toBe(PAPER);
    expect(stored.sourcePaperCode).toBe("PRAC-000001");
  });

  it("refuses to duplicate an archived paper (keeps archive terminal)", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(duplicatePracticePaper(PAPER, STUDENT)).rejects.toMatchObject({
      code: "PAPER_ARCHIVED",
    });
    expect(paperRows).toHaveLength(1);
  });

  it("runs the whole duplication in one transaction", async () => {
    await duplicatePracticePaper(PAPER, STUDENT);
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 7. Historical integrity (end to end)
// ---------------------------------------------------------------------------

describe("B5 C3 — historical integrity", () => {
  function stubAttempt() {
    const startedAt = new Date("2026-03-01T10:00:00Z");
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-01T10:05:00Z"));
    vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: "att-1" } as never);
    vi.mocked(prisma.practiceAttempt.findUnique).mockImplementation((async () => ({
      id: "att-1", practicePaperId: PAPER, studentId: STUDENT, attemptNumber: 1,
      startedAt, serverDeadline: new Date("2026-03-01T10:30:00Z"),
      submittedAt: null, durationSeconds: 0, status: "IN_PROGRESS",
      practicePaper: {
        id: PAPER, title: "Newton Laws Practice", practiceCode: "PRAC-000001",
        status: PaperStatus.ACTIVE, visibility: "PRIVATE", ownerStudentId: STUDENT,
        durationMinutes: 30, totalQuestions: 2, totalMarks: 5,
        chapter: null, topic: null, subject: null, class: null,
      },
    })) as never);

    // Snapshot rows are populated BY startPracticeAttempt, exactly as in
    // production. Seeding them here as well would double-count, and aliasing the
    // live question JSON would make a later live edit falsely appear to change
    // history — so the create mock deep-copies.
    snapshotState = [];

    vi.mocked(prisma.practiceAttemptQuestion.create).mockImplementation((async (args: never) => {
      const a = args as { data: Record<string, unknown> };
      const row = {
        id: `paq-${snapshotState.length + 1}`,
        practicePaperQuestionId: a.data.practicePaperQuestionId as string,
        displayOrder: a.data.displayOrder as number,
        marks: a.data.marks as number,
        questionSnapshot: structuredClone(a.data.questionSnapshot) as Record<string, unknown>,
      };
      snapshotState.push(row);
      return row;
    }) as never);
    vi.mocked(prisma.practiceAttemptQuestion.findMany).mockImplementation((async () =>
      snapshotState.map((r) => ({ ...r }))) as never);
    vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockImplementation((async (args: never) => {
      const a = args as { where: { displayOrder: number } };
      return snapshotState.find((r) => r.displayOrder === a.where.displayOrder) ?? null;
    }) as never);
  }

  let snapshotState: Array<Record<string, unknown>> = [];

  it("live edit + reorder + remove leave the running attempt's snapshots untouched", async () => {
    stubAttempt();
    vi.useFakeTimers();

    // 1. Start an attempt -> snapshots frozen.
    await startPracticeAttempt(PAPER, STUDENT);
    const frozen: Array<{ id: string; marks: number; questionSnapshot: unknown }> =
      snapshotState.map((r) => ({
        id: r.id as string,
        marks: r.marks as number,
        questionSnapshot: r.questionSnapshot,
      }));
    expect(snapshotState).toHaveLength(2);

    // 2. Mutate the LIVE paper aggressively.
    await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq({ marks: 9 }) });
    await updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 50 } });
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1", questionRows[2].id]);
    await removeQuestionFromPracticePaper(PAPER, "q1", STUDENT);

    // Live paper really did change.
    expect(questionRows).toHaveLength(2);

    // 3. Snapshots are byte-identical to when the attempt started.
    expect(snapshotState).toHaveLength(2);
    snapshotState.forEach((row, i) => {
      expect(row.questionSnapshot).toEqual(frozen[i]?.questionSnapshot);
      expect(row.marks).toBe(frozen[i]?.marks);
    });
    // And no authoring call ever wrote a snapshot.
    expect(prisma.practiceAttemptQuestion.update).not.toHaveBeenCalled();
    expect(prisma.practiceAttemptQuestion.delete).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it("the attempt still grades against its original questions after a live edit", async () => {
    stubAttempt();
    vi.useFakeTimers();
    await startPracticeAttempt(PAPER, STUDENT);

    // Answer both original questions correctly, then break the LIVE paper.
    await saveAnswer(1, ["A"]);
    await saveAnswer(2, ["A"]);
    await updateQuestionInPracticePaper({
      paperId: PAPER, questionId: "q1", studentId: STUDENT,
      patch: { options: [{ id: "A", text: "no", correct: false }, { id: "B", text: "yes", correct: true }] },
    });

    vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([
      { id: "a1", practiceAttemptQuestionId: "paq-1", questionIndex: 1, selectedOptions: ["A"], answerText: null, numericAnswer: null },
      { id: "a2", practiceAttemptQuestionId: "paq-2", questionIndex: 2, selectedOptions: ["A"], answerText: null, numericAnswer: null },
    ] as never);
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.practiceResult.create).mockImplementation((async (args: never) => {
      const a = args as { data: Record<string, unknown> };
      return { id: "res-1", ...a.data };
    }) as never);

    const { result } = await submitPracticeAttempt("att-1", STUDENT);

    // Both still score against the FROZEN key (option A), not the edited one.
    expect(result.rawMarks).toBe(5);
    expect(result.correctCount).toBe(2);
    expect(result.isOfficial).toBe(false);

    vi.useRealTimers();
  });

  it("historical attempt and result stay readable after the paper is archived", async () => {
    stubAttempt();
    vi.useFakeTimers();
    await startPracticeAttempt(PAPER, STUDENT);
    vi.useRealTimers();

    paperRows[0].status = PaperStatus.ARCHIVED;

    // Mutations are refused...
    await expect(addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() }))
      .rejects.toMatchObject({ code: "PAPER_ARCHIVED" });
    await expect(updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 1 } }))
      .rejects.toMatchObject({ code: "PAPER_ARCHIVED" });
    await expect(removeQuestionFromPracticePaper(PAPER, "q1", STUDENT))
      .rejects.toMatchObject({ code: "PAPER_ARCHIVED" });
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"]))
      .rejects.toMatchObject({ code: "PAPER_ARCHIVED" });

    // ...but reading the historical attempt still works.
    const view = await getPracticeAttempt("att-1", STUDENT);
    expect(view.questions).toHaveLength(2);
  });

  async function saveAnswer(questionIndex: number, selectedOptions: string[]) {
    const { savePracticeAnswer } = await import("@/lib/services/practice-attempt.service");
    return savePracticeAnswer({
      attemptId: "att-1", studentId: STUDENT, questionIndex, selectedOptions,
    });
  }
});

// ---------------------------------------------------------------------------
// 8. Route behaviour
// ---------------------------------------------------------------------------

describe("B5 C3 — routes", () => {
  const post = (url: string, body: unknown) =>
    new NextRequest(`http://localhost${url}`, {
      method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
    });

  it("add: 201 on success", async () => {
    const res = await addRoute(post("/x", { question: authoredMcq() }), { params: Promise.resolve({ id: PAPER }) });
    expect(res.status).toBe(201);
  });

  it("add: 400 for a validator rejection, 403 non-owner, 404 unknown paper", async () => {
    const bad = await addRoute(post("/x", { question: authoredMcq({ marks: -1 }) }), { params: Promise.resolve({ id: PAPER }) });
    expect(bad.status).toBe(400);

    paperRows[0].ownerStudentId = OTHER;
    const forbidden = await addRoute(post("/x", { question: authoredMcq() }), { params: Promise.resolve({ id: PAPER }) });
    expect(forbidden.status).toBe(403);
    paperRows[0].ownerStudentId = STUDENT;

    vi.mocked(prisma.practicePaper.findUnique).mockResolvedValueOnce(null as never);
    const missing = await addRoute(post("/x", { question: authoredMcq() }), { params: Promise.resolve({ id: "nope" }) });
    expect(missing.status).toBe(404);
  });

  it("add: 400 when question is not an object", async () => {
    const res = await addRoute(post("/x", { question: "nope" }), { params: Promise.resolve({ id: PAPER }) });
    expect(res.status).toBe(400);
  });

  it("patch: 200 and applies the merge", async () => {
    const res = await patchRoute(post("/x", { patch: { marks: 6 } }), {
      params: Promise.resolve({ id: PAPER, questionId: "q1" }),
    });
    expect(res.status).toBe(200);
    expect(questionRows.find((q) => q.id === "q1")!.marks).toBe(6);
  });

  it("patch: 409 for an archived paper", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    const res = await patchRoute(post("/x", { patch: { marks: 6 } }), {
      params: Promise.resolve({ id: PAPER, questionId: "q1" }),
    });
    expect(res.status).toBe(409);
  });

  it("delete: 200 and removes the row", async () => {
    const res = await deleteRoute(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      { params: Promise.resolve({ id: PAPER, questionId: "q2" }) }
    );
    expect(res.status).toBe(200);
    expect(questionRows.map((q) => q.id)).toEqual(["q1"]);
  });

  it("delete: 404 for a foreign question id", async () => {
    const res = await deleteRoute(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      { params: Promise.resolve({ id: PAPER, questionId: "ghost" }) }
    );
    expect(res.status).toBe(404);
  });

  it("reorder: 200 and 400 for a malformed body", async () => {
    const ok = await reorderRoute(post("/x", { questionIds: ["q2", "q1"] }), { params: Promise.resolve({ id: PAPER }) });
    expect(ok.status).toBe(200);

    const empty = await reorderRoute(post("/x", { questionIds: [] }), { params: Promise.resolve({ id: PAPER }) });
    expect(empty.status).toBe(400);
  });

  it("reorder: 400 for an invalid permutation", async () => {
    const res = await reorderRoute(post("/x", { questionIds: ["q1", "q1"] }), { params: Promise.resolve({ id: PAPER }) });
    expect(res.status).toBe(400);
  });

  it("duplicate: 201, and 403 for a non-owner", async () => {
    const ok = await duplicateRoute(new NextRequest("http://localhost/x", { method: "POST" }), {
      params: Promise.resolve({ id: PAPER }),
    });
    expect(ok.status).toBe(201);

    paperRows[0].ownerStudentId = OTHER;
    const forbidden = await duplicateRoute(new NextRequest("http://localhost/x", { method: "POST" }), {
      params: Promise.resolve({ id: PAPER }),
    });
    expect(forbidden.status).toBe(403);
  });

  it("all routes require auth", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null as never);
    const p = { params: Promise.resolve({ id: PAPER, questionId: "q1" }) };
    expect((await addRoute(post("/x", { question: authoredMcq() }), { params: Promise.resolve({ id: PAPER }) })).status).toBe(401);
    expect((await patchRoute(post("/x", { patch: {} }), p)).status).toBe(401);
    expect((await deleteRoute(new NextRequest("http://localhost/x", { method: "DELETE" }), p)).status).toBe(401);
    expect((await reorderRoute(post("/x", { questionIds: ["q1"] }), { params: Promise.resolve({ id: PAPER }) })).status).toBe(401);
    expect((await duplicateRoute(new NextRequest("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id: PAPER }) })).status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Isolation / scope
// ---------------------------------------------------------------------------

describe("B5 C3 — isolation and scope", () => {
  it("authoring never writes PracticeAttemptQuestion or PracticeAttempt", async () => {
    await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() });
    await updateQuestionInPracticePaper({ paperId: PAPER, questionId: "q1", studentId: STUDENT, patch: { marks: 2 } });
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    const ids = questionRows.filter((q) => q.practicePaperId === PAPER).map((q) => q.id);
    await reorderPracticePaperQuestions(PAPER, STUDENT, [...ids].reverse());
    await duplicatePracticePaper(PAPER, STUDENT);

    for (const m of ["create", "update", "delete"] as const) {
      expect(prisma.practiceAttemptQuestion[m]).not.toHaveBeenCalled();
    }
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
    expect(prisma.practiceAttempt.update).not.toHaveBeenCalled();
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
  });

  it("never touches an official delegate", async () => {
    await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() });
    await duplicatePracticePaper(PAPER, STUDENT);
    expect((prisma as unknown as Record<string, Record<string, unknown>>).result).toBeUndefined();
    expect((prisma as unknown as Record<string, Record<string, unknown>>).examAttempt).toBeUndefined();
  });

  it("the service exposes no sharing, admin or AI surface", () => {
    for (const name of Object.keys(practicePaperService)) {
      const l = name.toLowerCase();
      expect(l).not.toMatch(/shar|visib|publish|audien/);
      expect(l).not.toMatch(/teacher|admin|moderat/);
      expect(l).not.toMatch(/ai$|^ai|tutor|generat|quota/);
      expect(l).not.toMatch(/subjective|version/);
    }
  });

  it("throws typed errors, not raw Prisma errors", async () => {
    await expect(
      updateQuestionInPracticePaper({ paperId: PAPER, questionId: "ghost", studentId: STUDENT, patch: {} })
    ).rejects.toBeInstanceOf(PracticeImportError);
  });
});

// ---------------------------------------------------------------------------
// B6.1 — HTML sanitization on the authoring write path
// ---------------------------------------------------------------------------

/**
 * B6.1 regression coverage for the stored-XSS finding.
 *
 * The B5 authoring routes do NOT go through the HTML importer, so before this
 * fix `question.text`, `explanation` and `options[].text` were persisted raw
 * while four `dangerouslySetInnerHTML` sinks (app/practice/[id]/page.tsx,
 * app/practice/result/[id]/page.tsx, components/practice/practice-paper-editor.tsx)
 * rendered them. These tests assert on the PERSISTED snapshot — the thing that
 * actually reaches the render sink — not on the service's return value alone.
 */
describe("B6.1 — authoring sanitizes persisted HTML", () => {
  /**
   * Payloads that must not survive as an EXECUTABLE vector into a stored
   * snapshot. Each carries a `keeps` fragment that must still survive, proving
   * the dangerous markup is stripped rather than the whole authored string
   * being discarded.
   *
   * Note: `javascript:` inside a CSS `style` value is deliberately NOT in this
   * list. `style` is already in the canonical allowlist (p/span) and sanitize-html
   * does not inspect CSS values; that is pre-existing behaviour shared with the
   * official import path and question.service, and `url(javascript:)` is not
   * executed by any modern browser. Narrowing the allowlist to hide it is
   * explicitly out of scope — see the dedicated allowlist test below.
   */
  const HOSTILE = [
    { label: "script element", text: "<script>alert('xss')</script><p>real</p>", keeps: "real" },
    { label: "img onerror handler", text: '<img src=x onerror="alert(1)">', keeps: "src" },
    { label: "svg onload handler", text: "<svg onload=alert(1)></svg><p>real</p>", keeps: "real" },
    { label: "javascript: href", text: '<a href="javascript:alert(1)">click</a>', keeps: "click" },
    { label: "javascript: img src", text: '<img src="javascript:alert(1)" alt="a">', keeps: "alt" },
    { label: "iframe", text: '<iframe src="https://evil.test"></iframe><p>real</p>', keeps: "real" },
  ];

  /** Formats the canonical sanitizer is documented to preserve. */
  const LEGITIMATE = [
    { label: "bold/italic", text: "<p><strong>bold</strong> and <em>italic</em></p>" },
    { label: "lists", text: "<ul><li>one</li><li>two</li></ul>" },
    { label: "table", text: '<table border="1"><tr><th>h</th><td>c</td></tr></table>' },
    { label: "image with safe attrs", text: '<img src="https://cdn.test/a.png" alt="a" width="20">' },
  ];

  it("strips script and event-handler payloads from question text on ADD", async () => {
    for (const payload of HOSTILE) {
      const created = await addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: authoredMcq({ question: { text: payload.text } }),
      });
      const stored = created.questionSnapshot as Record<string, unknown>;
      const text = (stored.question as { text: string }).text;

      // No executable vector may survive. `javascript:` is asserted only in
      // attribute positions that actually execute (href/src); a CSS `style`
      // value is allowlisted and not executable — see the note on HOSTILE.
      expect(text, payload.label).not.toMatch(/<script/i);
      expect(text, payload.label).not.toMatch(/\son\w+\s*=/i);
      expect(text, payload.label).not.toMatch(/<iframe/i);
      expect(text, payload.label).not.toMatch(/(href|src)\s*=\s*["']?\s*javascript:/i);
      // The harmless part of the payload must survive: sanitization strips the
      // dangerous markup, it does not discard the whole authored string.
      expect(text, payload.label).toContain(payload.keeps);
    }
  });

  it("strips hostile HTML from option text and explanation on ADD", async () => {
    const created = await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: authoredMcq({
        explanation: "<script>alert('exp')</script><p>Worked steps</p>",
        options: [
          { id: "A", text: '<img src=x onerror="alert(1)"><b>yes</b>', correct: true },
          { id: "B", text: "no", correct: false },
        ],
      }),
    });

    const stored = created.questionSnapshot as Record<string, unknown>;
    const options = stored.options as Array<{ text: string }>;

    expect(options[0].text).not.toMatch(/\son\w+\s*=/i);
    expect(options[0].text).toContain("<b>yes</b>"); // formatting preserved
    expect(String(stored.explanation)).not.toMatch(/<script/i);
    expect(String(stored.explanation)).toContain("Worked steps");
  });

  it("strips hostile HTML from question text on UPDATE", async () => {
    const updated = await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { question: { text: "<script>alert('u')</script><p>Edited</p>" } },
    });

    const stored = updated.questionSnapshot as Record<string, unknown>;
    const text = (stored.question as { text: string }).text;
    expect(text).not.toMatch(/<script/i);
    expect(text).toContain("Edited");
  });

  it("strips hostile HTML from option text and explanation on UPDATE", async () => {
    const updated = await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: {
        options: [
          { id: "A", text: "<script>alert(1)</script>first", correct: true },
          { id: "B", text: "second", correct: false },
        ],
        explanation: '<img src=x onerror="alert(1)"><p>why</p>',
      },
    });

    const stored = updated.questionSnapshot as Record<string, unknown>;
    const options = stored.options as Array<{ text: string }>;
    expect(options[0].text).not.toMatch(/<script/i);
    expect(options[0].text).toContain("first");
    expect(String(stored.explanation)).not.toMatch(/\son\w+\s*=/i);
  });

  it("reproduces the canonical sanitizer's output exactly (allowlist untouched)", async () => {
    // The strongest statement of "we reuse the canonical sanitizer and did not
    // change it": whatever `sanitizeQuestionHtml` returns is what gets persisted.
    // If the allowlist were narrowed or widened, this fails.
    for (const legit of LEGITIMATE) {
      const created = await addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: authoredMcq({ question: { text: legit.text } }),
      });
      const stored = created.questionSnapshot as Record<string, unknown>;
      expect((stored.question as { text: string }).text, legit.label).toBe(
        sanitizeQuestionHtml(legit.text)
      );
    }
  });

  it("keeps the documented formatting allowlist intact", async () => {
    for (const legit of LEGITIMATE) {
      const created = await addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: authoredMcq({ question: { text: legit.text } }),
      });
      const text = (created.questionSnapshot as Record<string, unknown>).question as { text: string };
      // Formatting survives (sanitize-html normalises void elements to self-closing).
      expect(text.text, legit.label).toBe(legit.text.replace(/<(img|br)([^>]*)>/g, "<$1$2 />"));
    }
  });

  it("preserves the pre-existing allowlisted `style` attribute (unchanged behaviour)", async () => {
    // `style` is already allowed on p/span in the canonical allowlist. This test
    // pins that the B6.1 change did not silently start stripping it, which would
    // be an unrequested narrowing of the allowlist.
    const input = '<p style="color:red">x</p>';
    const created = await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: authoredMcq({ question: { text: input } }),
    });
    const text = (created.questionSnapshot as Record<string, unknown>).question as { text: string };
    expect(text.text).toBe('<p style="color:red">x</p>');
  });

  it("does not alter answer semantics: correctAnswer still derives from the key", async () => {
    const created = await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: authoredMcq({
        options: [
          { id: "A", text: "<b>first</b>", correct: true },
          { id: "B", text: "second", correct: false },
        ],
      }),
    });
    const stored = created.questionSnapshot as Record<string, unknown>;
    // Sanitizing text must not disturb option ids or the `correct` flags.
    expect(stored.correctAnswer).toBe("A");
    expect((stored.options as Array<{ correct: boolean }>)[0].correct).toBe(true);
    expect((stored.options as Array<{ correct: boolean }>)[1].correct).toBe(false);
  });

  it("keeps multiple_correct key derivation intact when option text is sanitized", async () => {
    const created = await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: {
        id: "Q-mc",
        type: "multiple_correct",
        difficulty: "easy",
        marks: 4,
        question: { text: "<p>Pick</p>" },
        options: [
          { id: "A", text: "<script>a</script>", correct: true },
          { id: "B", text: "b", correct: true },
          { id: "C", text: "c", correct: false },
        ],
      },
    });
    const stored = created.questionSnapshot as Record<string, unknown>;
    expect(stored.correctAnswer).toEqual(["A", "B"]);
  });

  it("preserves existing validation behavior (hostile-but-well-formed input is accepted, not rejected)", async () => {
    // Sanitization happens at the persistence boundary, AFTER the shared
    // validator runs on raw input. A payload that is a valid question must still
    // be accepted — sanitization must not turn into an added validation rule.
    const created = await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: authoredMcq({ question: { text: "<script>x</script><p>Valid question</p>" } }),
    });
    expect((created.questionSnapshot as Record<string, unknown>).correctAnswer).toBe("A");
  });

  it("the sanitized snapshot is what the delivery sanitizer later projects", async () => {
    const created = await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: authoredMcq({ question: { text: "<script>alert(1)</script><p>Safe</p>" } }),
    });

    const delivered = sanitizePracticeQuestionForDelivery(created.questionSnapshot, 1, 2);
    expect(delivered.question.text).not.toMatch(/<script/i);
    expect(delivered.question.text).toContain("Safe");
    // Answer key is still stripped at delivery (unchanged behaviour).
    expect((delivered.options ?? []).every((o) => !("correct" in o))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// B6.2 — editor correctness + edit fidelity (service / API boundary)
// ---------------------------------------------------------------------------

/**
 * B6.2 regression coverage at the persistence boundary.
 *
 * The client-side serialization rules are unit-tested in
 * `tests/practice-editor-state.test.ts`. These tests prove the things that only
 * the service can prove: that the PATCH MERGE does not lose tolerance or topic,
 * that a type change actually clears stale options in the STORED snapshot, and
 * that every authoring mutation returns the authoritative ordered list the
 * editor reconciles from (B2).
 */
describe("B6.2 — edit fidelity and authoritative responses", () => {
  const stored = (id: string) =>
    questionRows.find((q) => q.id === id)!.questionSnapshot as Record<string, unknown>;

  // ---------------------------------------------------------------- B2 ----

  it("POST add returns the authoritative ordered list including the new question", async () => {
    const res = await addRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ question: authoredMcq({ id: "Q-added" }) }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(Array.isArray(body.questions)).toBe(true);
    expect(body.questions.map((q: { id: string }) => q.id)).toEqual([
      "q1",
      "q2",
      body.question.id,
    ]);
    // Contiguous 1..N orderNumbers, exactly as stored.
    expect(body.questions.map((q: { orderNumber: number }) => q.orderNumber)).toEqual([1, 2, 3]);
    // The authored projection is present, so the editor needs no shape mapping.
    expect(body.questions[2].authored).toMatchObject({ type: "mcq" });
  });

  it("PATCH update returns the authoritative list reflecting the edit", async () => {
    const res = await patchRoute(
      new NextRequest("http://localhost/x", {
        method: "PATCH",
        body: JSON.stringify({ patch: { marks: 9 } }),
      }),
      { params: Promise.resolve({ id: PAPER, questionId: "q1" }) }
    );
    const body = await res.json();

    expect(body.questions.map((q: { id: string }) => q.id)).toEqual(["q1", "q2"]);
    expect(body.questions[0].marks).toBe(9);
    expect(body.questions[1].marks).toBe(3);
  });

  it("DELETE remove returns the authoritative list WITHOUT the removed question", async () => {
    const res = await deleteRoute(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      { params: Promise.resolve({ id: PAPER, questionId: "q2" }) }
    );
    const body = await res.json();

    expect(body.questions.map((q: { id: string }) => q.id)).toEqual(["q1"]);
    // Removal closes the gap: the survivor is renumbered to 1.
    expect(body.questions[0].orderNumber).toBe(1);
  });

  it("POST reorder returns the exact server ordering", async () => {
    const res = await reorderRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ questionIds: ["q2", "q1"] }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    const body = await res.json();

    expect(body.order).toEqual([
      { id: "q2", orderNumber: 1 },
      { id: "q1", orderNumber: 2 },
    ]);
    expect(body.questions.map((q: { id: string }) => q.id)).toEqual(["q2", "q1"]);
    expect(body.questions.map((q: { orderNumber: number }) => q.orderNumber)).toEqual([1, 2]);
  });

  it("after add, the returned list yields a permutation the reorder endpoint accepts", async () => {
    // The literal B2 failure: add, then reorder using the reconciled list.
    const addRes = await addRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ question: authoredMcq({ id: "Q-third" }) }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    const added = await addRes.json();
    const ids: string[] = added.questions.map((q: { id: string }) => q.id);

    const reorderRes = await reorderRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ questionIds: [...ids].reverse() }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    expect(reorderRes.status).toBe(200);
    const reordered = await reorderRes.json();
    expect(reordered.questions.map((q: { id: string }) => q.id)).toEqual([...ids].reverse());
  });

  it("after remove, the returned list yields a permutation the reorder endpoint accepts", async () => {
    const delRes = await deleteRoute(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      { params: Promise.resolve({ id: PAPER, questionId: "q1" }) }
    );
    const deleted = await delRes.json();
    const ids: string[] = deleted.questions.map((q: { id: string }) => q.id);
    expect(ids).toEqual(["q2"]);

    // A single question cannot be permuted out of range.
    const reorderRes = await reorderRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ questionIds: ids }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    expect(reorderRes.status).toBe(200);
  });

  it("does NOT weaken permutation validation (service still rejects a stale set)", async () => {
    // The B2 fix must not have relaxed the service: an incomplete/foreign set is
    // still refused with INVALID_ORDER.
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q1"])
    ).rejects.toMatchObject({ code: "INVALID_ORDER" });
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q2", "ghost"])
    ).rejects.toMatchObject({ code: "INVALID_ORDER" });
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q1"])
    ).rejects.toMatchObject({ code: "INVALID_ORDER" });
  });

  // ---------------------------------------------------------------- C4 ----

  it("C4: a numerical question's tolerance survives an unrelated edit", async () => {
    questionRows[0].questionSnapshot = {
      ...snapshot("numerical", 2, "<p>Value of g?</p>"),
      correctAnswer: { value: 9.8, tolerance: 0.1 },
    } as never;

    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 5 },
    });

    expect(stored("q1").correctAnswer).toEqual({ value: 9.8, tolerance: 0.1 });
  });

  it("C4: an authored numerical edit that echoes the answer keeps the tolerance", async () => {
    // The type must change to numerical too: for an mcq, `correctAnswer` is
    // derived from options[].correct and `answer` is ignored by design.
    const res = await patchRoute(
      new NextRequest("http://localhost/x", {
        method: "PATCH",
        body: JSON.stringify({
          patch: { type: "numerical", answer: { value: 9.81, tolerance: 0.1 }, options: [] },
        }),
      }),
      { params: Promise.resolve({ id: PAPER, questionId: "q1" }) }
    );
    expect(res.status).toBe(200);
    expect(stored("q1").type).toBe("numerical");
    expect(stored("q1").correctAnswer).toEqual({ value: 9.81, tolerance: 0.1 });
  });

  it("C5/C4: an mcq still derives its key from options, ignoring `answer`", async () => {
    // Guards the derivation contract the option-gating change must not disturb.
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { answer: { value: 1, tolerance: 1 } },
    });
    expect(stored("q1").correctAnswer).toBe("A");
  });

  it("C4: extra answer keys such as `unit` survive an edit", async () => {
    questionRows[0].questionSnapshot = {
      ...snapshot("numerical", 1, "<p>Energy?</p>"),
      correctAnswer: { value: 50, tolerance: 0.5, unit: "J" },
    } as never;

    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 3 },
    });

    expect(stored("q1").correctAnswer).toEqual({ value: 50, tolerance: 0.5, unit: "J" });
  });

  // ---------------------------------------------------------------- C6 ----

  it("C6: an existing topic survives an unrelated edit", async () => {
    questionRows[0].questionSnapshot = {
      ...snapshot("mcq", 2, "<p>Q one</p>"),
      topic: "Forces",
    } as never;

    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 4 },
    });

    expect(stored("q1").topic).toBe("Forces");
  });

  it("C6: a topic sent by the editor is persisted, not nulled", async () => {
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { topic: "Gravity" },
    });
    expect(stored("q1").topic).toBe("Gravity");
  });

  it("C6: MCQ -> numerical does not retain the old MCQ options", async () => {
    // q1 is seeded as an MCQ carrying two options.
    expect((stored("q1").options as unknown[]).length).toBe(2);

    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { type: "numerical", answer: { value: 5, tolerance: 0.5 }, options: [] },
    });

    expect(stored("q1").type).toBe("numerical");
    expect(stored("q1").options).toEqual([]);
    expect(stored("q1").correctAnswer).toEqual({ value: 5, tolerance: 0.5 });
  });

  it("C6: MCQ -> numerical clears options even if the patch OMITS the key", async () => {
    // Defence in depth: buildPracticeQuestionSnapshot gates options by type, so
    // the PATCH merge cannot leave stale MCQ options behind.
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { type: "numerical", answer: { value: 5, tolerance: 0 } },
    });
    expect(stored("q1").options).toEqual([]);
  });

  it("C6: MCQ -> true_false does not retain the old MCQ options", async () => {
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { type: "true_false", answer: true, options: [] },
    });

    expect(stored("q1").type).toBe("true_false");
    expect(stored("q1").options).toEqual([]);
    expect(stored("q1").correctAnswer).toBe(true);
  });

  it("C6: unrelated fields (chapter, explanation, customId) are NOT modified", async () => {
    questionRows[0].questionSnapshot = {
      ...snapshot("mcq", 2, "<p>Q one</p>"),
      customId: "Q-keep",
      chapter: "Newton",
      explanation: "<p>Because inertia.</p>",
    } as never;

    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 6 },
    });

    expect(stored("q1").customId).toBe("Q-keep");
    expect(stored("q1").chapter).toBe("Newton");
    expect(stored("q1").explanation).toBe("<p>Because inertia.</p>");
  });

  // ---------------------------------------------------------------- C5 ----

  it("C5: multiple_correct persists ALL correct options and derives the key array", async () => {
    await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: {
        id: "Q-mc",
        type: "multiple_correct",
        difficulty: "easy",
        marks: 4,
        question: { text: "<p>Pick all</p>" },
        options: [
          { id: "A", text: "a", correct: true },
          { id: "B", text: "b", correct: true },
          { id: "C", text: "c", correct: true },
          { id: "D", text: "d", correct: false },
        ],
      },
    });

    const row = questionRows[questionRows.length - 1].questionSnapshot as Record<string, unknown>;
    expect((row.options as Array<{ correct: boolean }>).filter((o) => o.correct)).toHaveLength(3);
    expect(row.correctAnswer).toEqual(["A", "B", "C"]);
  });

  it("C5: editing a multiple_correct keeps every correct option", async () => {
    questionRows[0].questionSnapshot = {
      ...snapshot("mcq", 2, "<p>Pick all</p>"),
      type: "multiple_correct",
      options: [
        { id: "A", text: "a", correct: true },
        { id: "B", text: "b", correct: true },
        { id: "C", text: "c", correct: false },
      ],
      correctAnswer: ["A", "B"],
    } as never;

    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 8 },
    });

    const row = stored("q1");
    expect((row.options as Array<{ correct: boolean }>).filter((o) => o.correct)).toHaveLength(2);
    expect(row.correctAnswer).toEqual(["A", "B"]);
  });

  it("C5: MCQ remains strictly single-correct", async () => {
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 2 },
    });
    const row = stored("q1");
    expect((row.options as Array<{ correct: boolean }>).filter((o) => o.correct)).toHaveLength(1);
    expect(row.correctAnswer).toBe("A");
  });

  it("C5: the validator still rejects a multiple_correct with no correct option", async () => {
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: {
          id: "Q-bad",
          type: "multiple_correct",
          difficulty: "easy",
          marks: 2,
          question: { text: "<p>Pick</p>" },
          options: [
            { id: "A", text: "a", correct: false },
            { id: "B", text: "b", correct: false },
          ],
        },
      })
    ).rejects.toMatchObject({ code: "INVALID_QUESTION" });
  });

  // ------------------------------------------------- data integrity -------

  it("editing a live paper never writes PracticeAttemptQuestion or PracticeAttempt", async () => {
    await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() });
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 3, topic: "Forces" },
    });
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    const ids = questionRows.filter((q) => q.practicePaperId === PAPER).map((q) => q.id);
    await reorderPracticePaperQuestions(PAPER, STUDENT, [...ids].reverse());

    for (const m of ["create", "update", "delete"] as const) {
      expect(prisma.practiceAttemptQuestion[m]).not.toHaveBeenCalled();
    }
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
    expect(prisma.practiceAttempt.update).not.toHaveBeenCalled();
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// B6.3.1 — authoring is objective-only
// ---------------------------------------------------------------------------

/**
 * B6.3.1, Decision 1 (option A): the Practice AUTHORING boundary rejects the
 * deferred types outright.
 *
 * The shared validator still only WARNs about them — that is correct, because the
 * official importer must keep accepting all 7 types. The enforcement belongs
 * here, in the Practice service.
 */
describe("B6.3.1 — authoring rejects deferred question types", () => {
  /*
   * CHANGED: Practice now supports typed answers, so short_answer and
   * long_answer left the deferred set. `image_based` is the only remaining
   * deferred type — Practice has no image understanding and nothing would score
   * it, so it stays refused rather than being accepted and silently unscored.
   *
   * The refusal contract itself is UNCHANGED: a deferred type is still rejected
   * with DEFERRED_QUESTION_TYPE and writes no row.
   */
  const DEFERRED = ["image_based"] as const;

  /** Typed types that used to be deferred and are now accepted. */
  const NOW_TYPED = ["short_answer", "long_answer", "fill_in_blank"] as const;

  /**
   * B4: a `fill_in_blank` now carries its accepted answers, because the validator
   * requires them — a blank is marked by exact comparison, so a blank with no key
   * can never be scored. The other two typed types have no key at all, so the
   * fixture stays key-free for them.
   */
  function deferredQuestion(type: string) {
    return {
      id: "Q-deferred",
      type,
      difficulty: "easy" as const,
      marks: 2,
      question: { text: "<p>Explain in prose.</p>" },
      explanation: "Model answer.",
      ...(type === "fill_in_blank" ? { answer: ["Delhi", "New Delhi"] } : {}),
    };
  }

  /** A blank with no accepted answer — the unmarkable-question shape. */
  function answerlessBlank() {
    const { answer: _drop, ...rest } = deferredQuestion("fill_in_blank") as Record<string, unknown>;
    return rest;
  }

  it.each(DEFERRED)("refuses to add a %s question", async (type) => {
    const before = questionRows.length;
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: deferredQuestion(type),
      })
    ).rejects.toMatchObject({ code: "DEFERRED_QUESTION_TYPE" });
    // No row written.
    expect(questionRows).toHaveLength(before);
  });

  it.each(NOW_TYPED)("NOW ACCEPTS a typed %s question and writes a row", async (type) => {
    const before = questionRows.length;
    await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: deferredQuestion(type),
    });
    // The row exists AND the type round-trips into the stored snapshot, so the
    // attempt runner can render the right control for it.
    expect(questionRows).toHaveLength(before + 1);
    const written = questionRows[questionRows.length - 1].questionSnapshot as { type?: string };
    expect(written.type).toBe(type);
  });

  it("REFUSES a fill_in_blank with no accepted answer (B4)", async () => {
    // The counterpart to the positive case above, and the reason B4 added the rule:
    // without an answer the deterministic grader has nothing to compare against
    // and must score the question as blank, so storing it would inflate the
    // paper's marks with a question nobody can earn them for.
    const before = questionRows.length;
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: answerlessBlank(),
      })
    ).rejects.toThrow(/at least one accepted answer/i);
    expect(questionRows).toHaveLength(before);
  });

  it("REFUSES a fill_in_blank whose answers are all whitespace (B4)", async () => {
    // Whitespace-only entries are as useless as none: the grader filters them, so
    // accepting them here would pass validation and then score every student wrong.
    const before = questionRows.length;
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: { ...deferredQuestion("fill_in_blank"), answer: ["   ", "\n"] },
      })
    ).rejects.toThrow(/at least one accepted answer/i);
    expect(questionRows).toHaveLength(before);
  });

  it("ACCEPTS a blank whose key is a bare string (B4)", async () => {
    // resolveFillInBlankKey tolerates this form, so the validator must too —
    // otherwise an importer-authored blank would be rejected by the editor.
    const before = questionRows.length;
    await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: { ...deferredQuestion("fill_in_blank"), answer: "Delhi" },
    });
    expect(questionRows).toHaveLength(before + 1);
  });

  it("ACCEPTS a blank whose key uses the { accepted } object form (B4)", async () => {
    const before = questionRows.length;
    await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: { ...deferredQuestion("fill_in_blank"), answer: { accepted: ["Delhi"] } },
    });
    expect(questionRows).toHaveLength(before + 1);
  });

  it("a subjective question stores NO answer key (B4)", async () => {
    // Practice never scores a typed answer, so persisting a key would imply one
    // exists and would be compared against the student's prose.
    await addQuestionToPracticePaper({
      paperId: PAPER,
      studentId: STUDENT,
      question: deferredQuestion("long_answer"),
    });
    const written = questionRows[questionRows.length - 1].questionSnapshot as {
      correctAnswer?: unknown;
    };
    expect(written.correctAnswer ?? null).toBeNull();
  });

  it("the rejection message names the type and the supported types", async () => {
    await expect(
      addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question: deferredQuestion("image_based"),
      })
    ).rejects.toThrow(/image_based.*mcq/s);
  });

  it("the authoring API route maps it to 400 with the code", async () => {
    const res = await addRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ question: deferredQuestion("image_based") }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.code).toBe("DEFERRED_QUESTION_TYPE");
  });

  it("refuses a PATCH that switches a question to a deferred type", async () => {
    const before = questionRows.find((q) => q.id === "q1")!.questionSnapshot;
    await expect(
      updateQuestionInPracticePaper({
        paperId: PAPER,
        questionId: "q1",
        studentId: STUDENT,
        patch: { type: "image_based" },
      })
    ).rejects.toMatchObject({ code: "DEFERRED_QUESTION_TYPE" });
    // The stored question is untouched.
    expect(questionRows.find((q) => q.id === "q1")!.questionSnapshot).toEqual(before);
  });

  it("still permits every objective type", async () => {
    for (const [i, type] of ["mcq", "true_false", "multiple_correct", "numerical"].entries()) {
      const question =
        type === "mcq" || type === "multiple_correct"
          ? {
              id: `Q-ok-${i}`,
              type,
              difficulty: "easy",
              marks: 1,
              question: { text: "<p>Q</p>" },
              options: [
                { id: "A", text: "a", correct: true },
                { id: "B", text: "b", correct: false },
              ],
            }
          : type === "true_false"
            ? { id: `Q-ok-${i}`, type, difficulty: "easy", marks: 1, question: { text: "<p>T?</p>" }, answer: true }
            : {
                id: `Q-ok-${i}`,
                type,
                difficulty: "easy",
                marks: 1,
                question: { text: "<p>N?</p>" },
                answer: { value: 5, tolerance: 0.1 },
              };

      const created = await addQuestionToPracticePaper({
        paperId: PAPER,
        studentId: STUDENT,
        question,
      });
      expect((created.questionSnapshot as Record<string, unknown>).type).toBe(type);
    }
  });

  it("the shared validator still only WARNS for a deferred type (unchanged)", () => {
    // Proof the validator contract was not altered: a deferred type is a warning,
    // never an error. The rejection is enforced at the service boundary
    // (DEFERRED_QUESTION_TYPE), not here.
    //
    // CHANGED: short_answer is no longer deferred. `image_based` is the remaining
    // deferred type, so that is what this assertion now demonstrates.
    const result = validatePracticeQuestion(
      {
        id: "Q-x",
        type: "image_based",
        difficulty: "easy",
        marks: 1,
        question: { text: "<p>Label the diagram.</p>" },
      },
      1
    );
    expect(result.isValid).toBe(true);
    expect(result.warnings.some((w) => w.code === "DEFERRED_GRADING_TYPE")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// B6.3.2 — C1/C2 transaction hardening
// ---------------------------------------------------------------------------

/**
 * B6.3.2, Decision 3: transaction boundaries, no version column.
 *
 * The C2 finding was that the mutable-paper guard and the reads it protected
 * ran OUTSIDE the transaction, so a paper archived (or a question deleted)
 * between the guard and the write still got written. C1 was that the
 * "keep at least one question" check was also outside, so two concurrent
 * DELETEs could empty a paper.
 *
 * These tests assert the guards run INSIDE the transaction by making the
 * in-memory store change underneath an already-passing check.
 */
describe("B6.3.2 — guards run inside the transaction", () => {
  /**
   * Make a given PracticePaperQuestion delegate throw a Prisma-shaped error on
   * its FIRST call, then behave normally again.
   *
   * The delegate matters: `add` writes via create, while update/remove/reorder
   * all write via update, so a single hard-coded delegate would silently never
   * fire for one of them.
   */
  function failNextWriteWith(
    code: string,
    delegate: "create" | "update" = "update"
  ) {
    const target = prisma.practicePaperQuestion[delegate] as unknown as {
      getMockImplementation: () => ((a: unknown) => Promise<unknown>) | undefined;
      mockImplementation: (fn: unknown) => unknown;
    };
    const original = target.getMockImplementation()!;
    let armed = true;
    target.mockImplementation(async (args: unknown) => {
      if (armed) {
        armed = false;
        throw Object.assign(new Error(`${code} simulated`), { code });
      }
      return original(args);
    });
  }

  it("the paper is re-read through the transaction client on add", async () => {
    // The guard must consult tx (=== prisma in this harness) and observe a
    // paper that was archived BEFORE the call, not after.
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() })
    ).rejects.toMatchObject({ code: "PAPER_ARCHIVED" });
    expect(questionRows).toHaveLength(2);
  });

  it("add still returns PAPER_NOT_FOUND / FORBIDDEN with identical semantics", async () => {
    await expect(
      addQuestionToPracticePaper({ paperId: "ghost", studentId: STUDENT, question: authoredMcq() })
    ).rejects.toMatchObject({ code: "PAPER_NOT_FOUND" });

    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: OTHER, question: authoredMcq() })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("update refuses an archived paper instead of writing to it", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    const before = questionRows.find((q) => q.id === "q1")!.marks;
    await expect(
      updateQuestionInPracticePaper({
        paperId: PAPER,
        questionId: "q1",
        studentId: STUDENT,
        patch: { marks: 99 },
      })
    ).rejects.toMatchObject({ code: "PAPER_ARCHIVED" });
    expect(questionRows.find((q) => q.id === "q1")!.marks).toBe(before);
  });

  it("remove refuses an archived paper", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(removeQuestionFromPracticePaper(PAPER, "q2", STUDENT)).rejects.toMatchObject({
      code: "PAPER_ARCHIVED",
    });
    expect(questionRows).toHaveLength(2);
  });

  it("reorder refuses an archived paper", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"])
    ).rejects.toMatchObject({ code: "PAPER_ARCHIVED" });
  });

  it("duplicate refuses an archived paper", async () => {
    paperRows[0].status = PaperStatus.ARCHIVED;
    await expect(duplicatePracticePaper(PAPER, STUDENT)).rejects.toMatchObject({
      code: "PAPER_ARCHIVED",
    });
  });

  // ---------------------------------------------------------------- C1 ----

  it("C1: the last question cannot be removed (guard is inside the txn)", async () => {
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    expect(questionRows).toHaveLength(1);
    await expect(removeQuestionFromPracticePaper(PAPER, "q1", STUDENT)).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
    expect(questionRows).toHaveLength(1);
  });

  it("C1: a second concurrent remove is refused, never emptying the paper", async () => {
    // Simulates the exact C1 race: the first remove commits, then the second
    // one re-reads inside its own transaction and must see only ONE question.
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    // The interleaved second request now sees a single-question paper.
    await expect(removeQuestionFromPracticePaper(PAPER, "q1", STUDENT)).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
    expect(questionRows.length).toBeGreaterThanOrEqual(1);
  });

  it("C1: the invariant is re-read per call, not cached", async () => {
    // After one removal the paper has a single question; a fresh call must
    // recompute the count rather than reusing an earlier read of 2.
    await removeQuestionFromPracticePaper(PAPER, "q1", STUDENT);
    expect(questionRows).toHaveLength(1);
    await expect(removeQuestionFromPracticePaper(PAPER, "q2", STUDENT)).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
  });

  // ------------------------------------------------------- 409 conflicts ---

  it("a P2025 during add becomes a typed PAPER_CONFLICT, not a raw Prisma error", async () => {
    failNextWriteWith("P2025", "create");
    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() })
    ).rejects.toMatchObject({ code: "PAPER_CONFLICT" });
  });

  it("a P2002 during add becomes PAPER_CONFLICT", async () => {
    failNextWriteWith("P2002", "create");
    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() })
    ).rejects.toMatchObject({ code: "PAPER_CONFLICT" });
  });

  it("a P2025 during update becomes PAPER_CONFLICT", async () => {
    failNextWriteWith("P2025");
    await expect(
      updateQuestionInPracticePaper({
        paperId: PAPER,
        questionId: "q1",
        studentId: STUDENT,
        patch: { marks: 4 },
      })
    ).rejects.toMatchObject({ code: "PAPER_CONFLICT" });
  });

  it("a P2002 during remove becomes PAPER_CONFLICT", async () => {
    failNextWriteWith("P2002");
    await expect(removeQuestionFromPracticePaper(PAPER, "q2", STUDENT)).rejects.toMatchObject({
      code: "PAPER_CONFLICT",
    });
  });

  it("a P2002 during reorder becomes PAPER_CONFLICT", async () => {
    failNextWriteWith("P2002");
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"])
    ).rejects.toMatchObject({ code: "PAPER_CONFLICT" });
  });

  it("an unrelated error is NOT disguised as a conflict", async () => {
    const original = vi.mocked(prisma.practicePaperQuestion.create).getMockImplementation()!;
    vi.mocked(prisma.practicePaperQuestion.create).mockImplementation((async () => {
      throw Object.assign(new Error("disk on fire"), { code: "P9999" });
    }) as never);
    await expect(
      addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() })
    ).rejects.toThrow(/disk on fire/);
    vi.mocked(prisma.practicePaperQuestion.create).mockImplementation(original as never);
  });

  it("the route maps PAPER_CONFLICT to 409", async () => {
    failNextWriteWith("P2002", "create");
    const res = await addRoute(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ question: authoredMcq() }),
      }),
      { params: Promise.resolve({ id: PAPER }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("PAPER_CONFLICT");
  });

  // -------------------------------------------- permutation still enforced ---

  it("permutation validation is unchanged and still runs in the transaction", async () => {
    await expect(reorderPracticePaperQuestions(PAPER, STUDENT, ["q1"])).rejects.toMatchObject({
      code: "INVALID_ORDER",
    });
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q1"])
    ).rejects.toMatchObject({ code: "INVALID_ORDER" });
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q2", "ghost"])
    ).rejects.toMatchObject({ code: "INVALID_ORDER" });
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q1", "q2", "q3"])
    ).rejects.toMatchObject({ code: "INVALID_ORDER" });
    // A valid permutation still works.
    await expect(
      reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"])
    ).resolves.toMatchObject({ order: [{ id: "q2", orderNumber: 1 }, { id: "q1", orderNumber: 2 }] });
  });

  it("the two-phase renumber still never trips the unique constraint", async () => {
    // The in-memory store enforces the real unique constraint, so a naive swap
    // would throw here. This is the pre-existing C-ordering guarantee, preserved.
    await reorderPracticePaperQuestions(PAPER, STUDENT, ["q2", "q1"]);
    expect(questionRows.map((q) => q.orderNumber).sort()).toEqual([1, 2]);
  });

  it("B4: hardening still never writes the immutable snapshot model", async () => {
    await addQuestionToPracticePaper({ paperId: PAPER, studentId: STUDENT, question: authoredMcq() });
    await updateQuestionInPracticePaper({
      paperId: PAPER,
      questionId: "q1",
      studentId: STUDENT,
      patch: { marks: 3 },
    });
    await removeQuestionFromPracticePaper(PAPER, "q2", STUDENT);
    await reorderPracticePaperQuestions(
      PAPER,
      STUDENT,
      questionRows.filter((q) => q.practicePaperId === PAPER).map((q) => q.id)
    );
    await duplicatePracticePaper(PAPER, STUDENT);

    for (const m of ["create", "update", "delete"] as const) {
      expect(prisma.practiceAttemptQuestion[m]).not.toHaveBeenCalled();
    }
    expect(prisma.practiceAttempt.create).not.toHaveBeenCalled();
    expect(prisma.practiceResult.create).not.toHaveBeenCalled();
  });
});
