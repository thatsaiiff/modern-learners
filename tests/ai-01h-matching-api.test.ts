import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { MappingStatus, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn() },
    submissionMapping: { findUnique: vi.fn(), upsert: vi.fn() },
    systemSetting: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
  getStudentSession: vi.fn(),
}));

import { POST as matchRoute } from "@/app/api/admin/submissions/[submissionId]/match/route";
import { GET as reviewRoute } from "@/app/api/admin/submissions/[submissionId]/extraction-review/route";

const PARAMS = { params: Promise.resolve({ submissionId: "sub-1" }) };

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub-1",
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    examQuestionId: "eq-1",
    typedContent: "ORIGINAL",
    documents: [
      {
        id: "doc-1",
        structuredExtraction: {
          schemaVersion: "handwriting-ser-v1",
          documentId: "doc-1",
          pages: [
            {
              pageNumber: 1,
              width: 612,
              height: 792,
              blocks: [
                {
                  type: "paragraph",
                  text: "answer",
                  bbox: { x: 0, y: 0, width: 10, height: 10 },
                  confidence: 0.95,
                },
              ],
            },
          ],
          plainText: "answer",
          markdown: "",
          overallConfidence: 0.95,
        },
      },
    ],
    attempt: {
      examId: "exam-1",
      exam: {
        examQuestions: [
          {
            id: "eq-1",
            orderNumber: 1,
            marks: 5,
            questionSnapshot: { question: { text: "Explain.", type: "long_answer" } },
          },
        ],
      },
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.systemSetting.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.submissionMapping.upsert).mockImplementation(
    (async (args: { create: Record<string, unknown> }) => ({ id: "map-1", ...args.create })) as never
  );
  vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.auditLog.create).mockResolvedValue({ id: "a1" } as never);
});

describe("AI-01H — admin API authorization", () => {
  it("rejects an unauthenticated POST /match with 401", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);
    vi.mocked(getStudentSession).mockResolvedValue(null as never);

    const res = await matchRoute(new NextRequest("http://x/match", { method: "POST" }), PARAMS);
    expect(res.status).toBe(401);
    expect(prisma.submissionMapping.upsert).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated GET /extraction-review with 401", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);
    vi.mocked(getStudentSession).mockResolvedValue(null as never);

    const res = await reviewRoute(new NextRequest("http://x/review"), PARAMS);
    expect(res.status).toBe(401);
  });

  it("rejects a student session on the admin match route", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null as never);
    vi.mocked(getStudentSession).mockResolvedValue({
      userId: "stu-1",
      role: "STUDENT",
    } as never);

    const res = await matchRoute(new NextRequest("http://x/match", { method: "POST" }), PARAMS);
    expect(res.status).toBe(401);
    expect(prisma.submissionMapping.upsert).not.toHaveBeenCalled();
  });

  it("does not trust a client-provided actor identity", async () => {
    vi.mocked(getAdminSession).mockResolvedValue({ userId: "admin-real", role: "ADMIN" } as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(submission() as never);

    const req = new NextRequest("http://x/match", {
      method: "POST",
      body: JSON.stringify({ userId: "attacker", role: "SUPERADMIN" }),
    });

    const res = await matchRoute(req, PARAMS);
    expect(res.status).toBe(200);

    const auditArg = vi.mocked(prisma.auditLog.create).mock.calls[0][0] as {
      data: { actorId: string; actorRole: string };
    };
    expect(auditArg.data.actorId).toBe("admin-real");
    expect(auditArg.data.actorRole).toBe("ADMIN");
  });

  it("uses the verified session actor for the mapping decision", async () => {
    vi.mocked(getAdminSession).mockResolvedValue({ userId: "admin-7", role: "ADMIN" } as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(submission() as never);

    const res = await matchRoute(new NextRequest("http://x/match", { method: "POST" }), PARAMS);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.mapping.mappingStatus).toBe(MappingStatus.MATCHED);
  });

  it("returns 404 for a submission belonging to no attempt", async () => {
    vi.mocked(getAdminSession).mockResolvedValue({ userId: "admin-1", role: "ADMIN" } as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(null as never);

    const res = await matchRoute(new NextRequest("http://x/match", { method: "POST" }), PARAMS);
    expect(res.status).toBe(404);
  });

  it("returns 400 when the submission is not a handwritten document", async () => {
    vi.mocked(getAdminSession).mockResolvedValue({ userId: "admin-1", role: "ADMIN" } as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      submission({ submissionFormat: SubmissionFormat.TYPED_TEXT }) as never
    );

    const res = await matchRoute(new NextRequest("http://x/match", { method: "POST" }), PARAMS);
    expect(res.status).toBe(400);
  });

  it("returns the review payload for an authorised admin", async () => {
    vi.mocked(getAdminSession).mockResolvedValue({ userId: "admin-1", role: "ADMIN" } as never);
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(submission() as never);
    vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
      id: "map-1",
      mappingStatus: MappingStatus.AMBIGUOUS,
      mappingReason: "ambiguous",
      matchedBlocks: [],
    } as never);

    const res = await reviewRoute(new NextRequest("http://x/review"), PARAMS);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.review.eligibleForEvaluation).toBe(false);
  });
});
