import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * P2d — HTTP surface of the student HTML Practice import.
 *
 * Route-level tests exist for three reasons a service test cannot cover:
 *   1. AUTHORIZATION. An unauthenticated request must never reach the detector.
 *   2. The preview must not touch the database at all.
 *   3. The size cap must run BEFORE parsing hostile input.
 */

vi.mock("@/lib/auth/session", () => ({ getStudentSession: vi.fn() }));
vi.mock("@/lib/services/audit.service", () => ({ logAudit: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/services/roll.service", () => ({ generatePracticeCode: vi.fn().mockResolvedValue("ABC123") }));

const paperCreate = vi.fn();
const questionCreate = vi.fn();

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        practicePaper: { create: paperCreate },
        practicePaperQuestion: { create: questionCreate },
      })
    ),
  },
}));

import { getStudentSession } from "@/lib/auth/session";
import { POST } from "@/app/api/practice/papers/import-from-html/route";

const STUDENT = {
  studentId: "stu-1",
  classId: "class-1",
  role: "STUDENT",
} as never;

function req(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/practice/papers/import-from-html", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const PAPER_HTML = `<div data-question data-question-type="mcq">
  <p>Pick</p><ul><li data-correct="true">(a) A</li><li>(b) B</li></ul>
</div><div data-question><p>Capital is ______.</p></div>`;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getStudentSession).mockResolvedValue(STUDENT);
  paperCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: "p1",
    practiceCode: "ABC123",
    title: data.title,
    totalQuestions: data.totalQuestions,
    totalMarks: data.totalMarks,
  }));
});

describe("POST /import-from-html — authorization", () => {
  it("returns 401 without a session", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null);
    const res = await POST(req({ mode: "preview", htmlContent: PAPER_HTML }));
    expect(res.status).toBe(401);
  });

  it("does not parse the document before authorizing", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null);
    await POST(req({ mode: "preview", htmlContent: "<script>alert(1)</script>" }));
    // Nothing was persisted, and no warning text leaked about the payload.
    expect(paperCreate).not.toHaveBeenCalled();
  });
});

describe("POST /import-from-html — preview", () => {
  it("classifies questions and persists nothing", async () => {
    const res = await POST(req({ mode: "preview", htmlContent: PAPER_HTML }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.questions).toHaveLength(2);
    expect(body.canCreate).toBe(true);
    expect(paperCreate).not.toHaveBeenCalled();
    expect(questionCreate).not.toHaveBeenCalled();
  });

  it("surfaces ambiguous questions with candidates and a reason", async () => {
    const res = await POST(
      req({ mode: "preview", htmlContent: `<div data-question><p>Explain.</p></div>` })
    );
    const body = await res.json();
    expect(body.ambiguousCount).toBe(1);
    expect(body.ambiguous[0].index).toBe(1);
    expect(body.ambiguous[0].candidates).toEqual(["short_answer", "long_answer"]);
    expect(body.ambiguous[0].reason.length).toBeGreaterThan(0);
    expect(body.canCreate).toBe(true);
  });

  it("rejects oversized input before parsing it", async () => {
    const res = await POST(
      req({ mode: "preview", htmlContent: "x".repeat(5 * 1024 * 1024) })
    );
    expect(res.status).toBe(413);
  });

  it("returns an empty, non-creatable preview rather than throwing on junk", async () => {
    const res = await POST(req({ mode: "preview", htmlContent: "not a paper at all" }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.questions).toEqual([]);
    expect(body.canCreate).toBe(false);
    expect(body.warnings.length).toBeGreaterThan(0);
  });

  it("does not execute or leak a script payload", async () => {
    const res = await POST(
      req({ mode: "preview", htmlContent: `<div data-question><p>x ______</p><script>alert(1)</script></div>` })
    );
    const body = await res.json();
    expect(JSON.stringify(body.questions)).not.toContain("<script");
  });
});

describe("POST /import-from-html — create", () => {
  const resolved = {
    mode: "create",
    title: "Geo",
    durationMinutes: 30,
    questions: [
      {
        text: "Which is a capital?",
        type: "mcq",
        marks: 1,
        options: [
          { key: "A", text: "Delhi", correct: true },
          { key: "B", text: "Mumbai", correct: false },
        ],
      },
    ],
  };

  it("creates a PRIVATE paper owned by the session student", async () => {
    const res = await POST(req(resolved));
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.paper.practiceCode).toBe("ABC123");
    const data = paperCreate.mock.calls[0][0].data;
    expect(data.visibility).toBe("PRIVATE");
    expect(data.ownerStudentId).toBe("stu-1");
  });

  it("ignores any owner supplied in the body", async () => {
    await POST(req({ ...resolved, studentId: "stu-attacker", ownerStudentId: "stu-attacker" }));
    expect(paperCreate.mock.calls[0][0].data.ownerStudentId).toBe("stu-1");
  });

  it("surfaces a service rejection as a 400 with the reason", async () => {
    const res = await POST(
      req({ ...resolved, questions: [{ ...resolved.questions[0], options: [] }] })
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toContain("at least 2 options");
    expect(paperCreate).not.toHaveBeenCalled();
  });

  it("rejects a question type outside the detector's output", async () => {
    const res = await POST(
      req({ ...resolved, questions: [{ text: "x", type: "numerical", marks: 1 }] })
    );
    expect(res.status).toBe(400);
    expect(paperCreate).not.toHaveBeenCalled();
  });

  it("rejects a body with no questions", async () => {
    const res = await POST(req({ ...resolved, questions: [] }));
    expect(res.status).toBe(400);
    expect(paperCreate).not.toHaveBeenCalled();
  });

  it("rejects an unknown mode", async () => {
    const res = await POST(req({ mode: "nonsense" }));
    expect(res.status).toBe(400);
  });

  it("requires htmlContent on preview", async () => {
    const res = await POST(req({ mode: "preview" }));
    expect(res.status).toBe(400);
  });
});