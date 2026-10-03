import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Answer-key exposure — structural guards.
 *
 * `getAuthoredQuestionViews` returns a student's COMPLETE ANSWER KEY (correct
 * answers, rubrics, explanations). It used to be exported with NO ownership check,
 * safe only because every route happened to call an authorising mutation first.
 * Call ordering is not a security control, so the check moved inside the function.
 *
 * These tests assert the property structurally, so a future route cannot
 * reintroduce the exposure by calling it in a different order — or at all.
 */

const mockTx = vi.hoisted(() => ({
  practicePaper: { findUnique: vi.fn(), update: vi.fn() },
  practicePaperQuestion: { findMany: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockTx)),
}));

vi.mock("@/lib/prisma", () => ({ default: mockTx }));

import { getAuthoredQuestionViews, listPracticeQuestionsForAuthoring } from "@/lib/services/practice-paper.service";

const OWNER = "stu-owner";
const INTRUDER = "stu-other";

const SNAPSHOT_WITH_KEY = {
  type: "mcq",
  marks: 2,
  question: { text: "<p>Which law?</p>" },
  options: [
    { id: "A", text: "First", correct: false },
    { id: "B", text: "Second", correct: true },
  ],
  explanation: "Forces are equal and opposite.",
};

function ownedPaper() {
  return {
    id: "paper-1",
    practiceCode: "PRAC-000001",
    title: "Newton Laws",
    status: "ACTIVE",
    visibility: "PRIVATE",
    ownerStudentId: OWNER,
    durationMinutes: 20,
    totalQuestions: 1,
    totalMarks: 2,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTx.practicePaper.findUnique.mockResolvedValue(ownedPaper());
  mockTx.practicePaperQuestion.findMany.mockResolvedValue([
    { id: "pq-1", orderNumber: 1, marks: 2, questionSnapshot: SNAPSHOT_WITH_KEY },
  ]);
});

describe("getAuthoredQuestionViews — refuses a non-owner", () => {
  it("rejects when the caller does not own the paper", async () => {
    mockTx.practicePaper.findUnique.mockResolvedValue({ ...ownedPaper(), ownerStudentId: OWNER });

    await expect(getAuthoredQuestionViews("paper-1", INTRUDER)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("NEVER reads the question rows for a non-owner", async () => {
    // This is the assertion that matters: the answer key is not merely filtered
    // out of the response, it is never SELECTED.
    mockTx.practicePaper.findUnique.mockResolvedValue({ ...ownedPaper(), ownerStudentId: OWNER });

    await getAuthoredQuestionViews("paper-1", INTRUDER).catch(() => {});

    expect(mockTx.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("reports a missing paper as NOT FOUND", async () => {
    mockTx.practicePaper.findUnique.mockResolvedValue(null);
    await expect(getAuthoredQuestionViews("nope", OWNER)).rejects.toMatchObject({
      code: "PAPER_NOT_FOUND",
    });
  });

  it("returns the authored view for the owner", async () => {
    const views = await getAuthoredQuestionViews("paper-1", OWNER);
    expect(views).toHaveLength(1);
    // The owner legitimately sees the key — that is the editor.
    expect(JSON.stringify(views)).toContain("Second");
  });
});

describe("getAuthoredQuestionViews — structural properties", () => {
  const REPO = process.cwd();

  it("is NOT reachable without a studentId — the parameter is required", () => {
    // Compile-time enforcement is the strongest guard available. The signature
    // makes an unauthenticated call a type error, not a runtime mistake.
    const src = readFileSync(
      join(REPO, "lib/services/practice-paper.service.ts"),
      "utf8"
    );
    const signature = src.match(
      /export async function getAuthoredQuestionViews\(\s*paperId:\s*string,\s*studentId:\s*string\s*\)/
    );
    expect(signature, "getAuthoredQuestionViews must require (paperId, studentId)").toBeTruthy();
  });

  it("the unchecked variant is module-private, not exported", () => {
    const src = readFileSync(
      join(REPO, "lib/services/practice-paper.service.ts"),
      "utf8"
    );
    // The unguarded read exists, but only as a module-private function. There is
    // no `export` on it, so no other module can import it.
    expect(src).toContain("async function getAuthoredQuestionViewsUnchecked(");
    expect(src).not.toContain("export async function getAuthoredQuestionViewsUnchecked");
    expect(src).not.toMatch(/export\s*\{[^}]*getAuthoredQuestionViewsUnchecked/);
  });

  it("every call site passes a session-derived studentId", () => {
    const routes = [
      "app/api/practice/papers/[id]/questions/route.ts",
      "app/api/practice/papers/[id]/questions/[questionId]/route.ts",
      "app/api/practice/papers/[id]/questions/reorder/route.ts",
    ];
    for (const route of routes) {
      const src = readFileSync(join(REPO, route), "utf8");
      const calls = src.match(/getAuthoredQuestionViews\([^)]*\)/g) ?? [];
      expect(calls.length, `${route} should call it`).toBeGreaterThan(0);
      for (const call of calls) {
        // Must be (id, student.studentId) — never a body field or a bare id.
        expect(call, `${route}: ${call}`).toMatch(/,\s*student\.studentId\s*\)/);
      }
      // And it must not be reading an id out of the request body.
      expect(src, `${route} must not pass a body-derived id`).not.toMatch(
        /getAuthoredQuestionViews\([^)]*(body|parsed\.data|req\.)/
      );
    }
  });

  it("the service object still exposes no unguarded authoring surface", () => {
    const src = readFileSync(
      join(REPO, "lib/services/practice-paper.service.ts"),
      "utf8"
    );
    const obj = src.match(/practicePaperService = \{([\s\S]*?)\n\};/)?.[1] ?? "";
    // Belt and braces: neither variant may be re-exposed on the shared object.
    expect(obj).not.toContain("getAuthoredQuestionViews");
  });
});

describe("listPracticeQuestionsForAuthoring — same guarantee", () => {
  it("rejects a non-owner and does not read the rows", async () => {
    mockTx.practicePaper.findUnique.mockResolvedValue({ ...ownedPaper(), ownerStudentId: OWNER });

    await expect(listPracticeQuestionsForAuthoring("paper-1", INTRUDER)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mockTx.practicePaperQuestion.findMany).not.toHaveBeenCalled();
  });

  it("returns paper metadata plus questions for the owner", async () => {
    const result = await listPracticeQuestionsForAuthoring("paper-1", OWNER);
    expect(result.paper.practiceCode).toBe("PRAC-000001");
    expect(result.questions).toHaveLength(1);
  });
});
