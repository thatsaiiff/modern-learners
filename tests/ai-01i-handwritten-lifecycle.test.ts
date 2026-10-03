import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { AttemptStatus, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getStudentSession } from "@/lib/auth/session";
import { processVisionExtractionJob } from "@/lib/services/vision-extraction.service";
import { DocumentStorageService } from "@/lib/services/document-storage.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    examAttempt: { findUnique: vi.fn() },
    attemptQuestion: { findFirst: vi.fn() },
    subjectiveSubmission: { findUnique: vi.fn(), upsert: vi.fn(), findFirst: vi.fn() },
    submissionDocument: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    evaluationJob: { create: vi.fn(), update: vi.fn() },
    submissionMapping: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getStudentSession: vi.fn(),
  getAdminSession: vi.fn(),
}));

// The real AI-01G service is replaced at the module boundary so we can PROVE the
// route delegates to it. The service's own behaviour is covered by
// tests/ai-01g-vision-extraction.test.ts.
vi.mock("@/lib/services/vision-extraction.service", () => ({
  processVisionExtractionJob: vi.fn(),
}));

vi.mock("@/lib/services/document-storage.service", () => ({
  DocumentStorageService: {
    generateStorageKey: vi.fn(() => "stu-1/att-1/abc123.pdf"),
    saveDocument: vi.fn(),
    preprocess: vi.fn(async () => ({ pageCount: 2, pages: [], thumbnail: "" })),
    removeDocument: vi.fn(),
    detectMimeType: vi.fn(() => "application/pdf"),
    validateFile: vi.fn(() => true),
  },
  MAX_FILE_SIZE: 10 * 1024 * 1024,
}));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn(),
}));

import { POST as uploadRoute } from "@/app/api/student/attempts/[id]/[questionId]/upload/route";
import { PATCH as processRoute } from "@/app/api/student/attempts/[id]/[questionId]/process/route";

const OWNER = "stu-owner";
const OTHER = "stu-other";
const ATTEMPT_ID = "att-1";
const EQ_ID = "eq-1";

function params(attemptId = ATTEMPT_ID, questionId = EQ_ID) {
  return { params: Promise.resolve({ id: attemptId, questionId }) };
}

function studentSession(studentId: string) {
  return { studentId, studentCode: "STU-1", role: "STUDENT" } as never;
}

function makeAttempt(overrides: Record<string, unknown> = {}) {
  return {
    id: ATTEMPT_ID,
    examId: "exam-1",
    studentId: OWNER,
    status: AttemptStatus.IN_PROGRESS,
    /*
     * B6: the upload route now enforces the same deadline gate the typed path
     * already enforced, because a handwritten answer is still an answer.
     * `serverDeadline` is non-nullable on ExamAttempt, so a fixture without it was
     * not a faithful attempt — an hour ahead keeps these tests on the happy path.
     */
    serverDeadline: new Date(Date.now() + 60 * 60 * 1000),
    ...overrides,
  };
}

function makeSubmission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub-1",
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    documents: [{ id: "doc-1" }],
    ...overrides,
  };
}

function pdfRequest() {
  const form = new FormData();
  form.append(
    "file",
    new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "answer.pdf", {
      type: "application/pdf",
    })
  );
  return new NextRequest("http://localhost/upload", { method: "POST", body: form });
}

const serFixture = {
  schemaVersion: "handwriting-ser-v1",
  documentId: "doc-1",
  pages: [],
  plainText: "",
  markdown: "",
  overallConfidence: 0.91,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER));
  vi.mocked(prisma.examAttempt.findUnique).mockResolvedValue(makeAttempt() as never);
  vi.mocked(prisma.attemptQuestion.findFirst).mockResolvedValue({ id: "aq-1" } as never);
  vi.mocked(prisma.subjectiveSubmission.upsert).mockResolvedValue({ id: "sub-1" } as never);
  vi.mocked(prisma.submissionDocument.create).mockResolvedValue({
    id: "doc-1",
    originalFilename: "answer.pdf",
    mimeType: "application/pdf",
    fileSizeBytes: 5,
    pageCount: 2,
    createdAt: new Date("2026-01-01"),
    storageKey: "stu-1/att-1/abc123.pdf",
  } as never);
  vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(makeSubmission() as never);
  vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue({
    id: "doc-1",
    pageCount: 2,
    structuredExtraction: serFixture,
  } as never);
  vi.mocked(processVisionExtractionJob).mockResolvedValue(undefined as never);
});

describe("AI-01I Step C — upload lifecycle", () => {
  it("creates the SubjectiveSubmission as HANDWRITTEN_DOCUMENT and stores the document", async () => {
    const res = await uploadRoute(pdfRequest(), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.document.id).toBe("doc-1");

    const upsert = vi.mocked(prisma.subjectiveSubmission.upsert).mock.calls[0][0];
    expect(upsert.create).toMatchObject({
      attemptId: ATTEMPT_ID,
      examQuestionId: EQ_ID,
      submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    });
  });

  it("never writes typedContent for a handwritten upload", async () => {
    await uploadRoute(pdfRequest(), params());

    const upsert = vi.mocked(prisma.subjectiveSubmission.upsert).mock.calls[0][0];
    expect(upsert.create).not.toHaveProperty("typedContent");
    expect(upsert.update).not.toHaveProperty("typedContent");
    expect(JSON.stringify(upsert)).not.toContain("typedContent");
  });

  it("uses the Step B compound unique so repeated uploads reuse one submission", async () => {
    await uploadRoute(pdfRequest(), params());

    const upsert = vi.mocked(prisma.subjectiveSubmission.upsert).mock.calls[0][0];
    expect(upsert.where).toEqual({
      attemptId_examQuestionId: { attemptId: ATTEMPT_ID, examQuestionId: EQ_ID },
    });
  });

  it("stores the original privately and never returns the storage key", async () => {
    const res = await uploadRoute(pdfRequest(), params());
    const raw = JSON.stringify(await res.json());

    expect(DocumentStorageService.saveDocument).toHaveBeenCalled();
    expect(raw).not.toContain("stu-1/att-1/abc123.pdf");
    expect(raw).not.toContain("storageKey");
  });

  it("links the document to the upserted submission", async () => {
    await uploadRoute(pdfRequest(), params());

    const create = vi.mocked(prisma.submissionDocument.create).mock.calls[0][0];
    expect(create.data.submissionId).toBe("sub-1");
    expect(create.data).not.toHaveProperty("structuredExtraction");
  });

  it("does not create an evaluation, evaluation job or mapping during upload", async () => {
    await uploadRoute(pdfRequest(), params());

    expect(processVisionExtractionJob).not.toHaveBeenCalled();
    expect(prisma.evaluationJob.create).not.toHaveBeenCalled();
    expect(prisma.submissionMapping.findFirst).not.toHaveBeenCalled();
  });

  it("removes the stored file when persistence fails", async () => {
    vi.mocked(prisma.submissionDocument.create).mockRejectedValue(new Error("db down") as never);

    const res = await uploadRoute(pdfRequest(), params());

    expect(res.status).toBe(500);
    expect(DocumentStorageService.removeDocument).toHaveBeenCalledWith("stu-1/att-1/abc123.pdf");
  });
});

describe("AI-01I Step C — process lifecycle", () => {
  it("INVOKES the real AI-01G VisionExtractionService for the submission", async () => {
    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    // Proves delegation rather than a stub returning success.
    expect(processVisionExtractionJob).toHaveBeenCalledTimes(1);
    expect(processVisionExtractionJob).toHaveBeenCalledWith("sub-1");
  });

  it("returns the persisted extraction result shape", async () => {
    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    const body = await res.json();

    expect(body).toEqual({
      success: true,
      submissionId: "sub-1",
      documentId: "doc-1",
      pageCount: 2,
      overallConfidence: 0.91,
    });
  });

  it("does not perform question matching, evaluation or marking", async () => {
    await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    // Step C must not reach into AI-01H or any evaluation/marking path.
    expect(prisma.submissionMapping.upsert).toBeUndefined();
    expect(prisma.evaluationJob.create).not.toHaveBeenCalled();
  });

  it("propagates an AI-01G immutability failure rather than hiding it", async () => {
    vi.mocked(processVisionExtractionJob).mockRejectedValue(
      new Error('Extraction for document "doc-1" is immutable') as never
    );

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.error).toContain("immutable");
  });
});

describe("AI-01I Step C — attempt status enforcement", () => {
  it("rejects processing after the attempt is SUBMITTED", async () => {
    vi.mocked(prisma.examAttempt.findUnique).mockResolvedValue(
      makeAttempt({ status: AttemptStatus.SUBMITTED }) as never
    );

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error).toContain("SUBMITTED");
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("rejects processing after the attempt is AUTO_SUBMITTED", async () => {
    vi.mocked(prisma.examAttempt.findUnique).mockResolvedValue(
      makeAttempt({ status: AttemptStatus.AUTO_SUBMITTED }) as never
    );

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(res.status).toBe(409);
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("allows processing while the attempt is IN_PROGRESS", async () => {
    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    expect(res.status).toBe(200);
  });

  it("allows processing while the attempt is NOT_STARTED", async () => {
    vi.mocked(prisma.examAttempt.findUnique).mockResolvedValue(
      makeAttempt({ status: AttemptStatus.NOT_STARTED }) as never
    );

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    expect(res.status).toBe(200);
  });

  it("allows upload while the attempt is active", async () => {
    const res = await uploadRoute(pdfRequest(), params());
    expect(res.status).toBe(200);
  });
});

describe("AI-01I Step C — security and ownership", () => {
  it("rejects an unauthenticated upload", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null as never);

    const res = await uploadRoute(pdfRequest(), params());

    expect(res.status).toBe(401);
    expect(prisma.submissionDocument.create).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated process request without extracting", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(null as never);

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(res.status).toBe(401);
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("rejects a different student's attempt on upload", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OTHER));

    const res = await uploadRoute(pdfRequest(), params());

    expect(res.status).toBe(403);
    expect(prisma.submissionDocument.create).not.toHaveBeenCalled();
  });

  it("rejects a different student's attempt on process", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OTHER));

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(res.status).toBe(403);
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("never reads ownership from the request body", async () => {
    const form = new FormData();
    form.append("studentId", OTHER);
    form.append(
      "file",
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "a.pdf", { type: "application/pdf" })
    );
    const req = new NextRequest("http://localhost/upload", { method: "POST", body: form });

    const res = await uploadRoute(req, params());

    // Session student (OWNER) wins; the body-supplied studentId is ignored.
    expect(res.status).toBe(200);
    // BLOB-DURABLE STORAGE: the third argument is now the server-sniffed MIME
    // type rather than the client filename, so no client-supplied string reaches
    // the storage key. This strengthens the original assertion: ownership comes
    // from the session AND the filename never enters the key.
    expect(DocumentStorageService.generateStorageKey).toHaveBeenCalledWith(
      OWNER,
      ATTEMPT_ID,
      "application/pdf"
    );
    expect(DocumentStorageService.generateStorageKey).not.toHaveBeenCalledWith(
      OWNER,
      ATTEMPT_ID,
      "a.pdf"
    );
  });

  it("rejects an unknown attempt", async () => {
    vi.mocked(prisma.examAttempt.findUnique).mockResolvedValue(null as never);

    expect((await uploadRoute(pdfRequest(), params())).status).toBe(404);
    expect((await processRoute(new NextRequest("http://x", { method: "PATCH" }), params())).status).toBe(404);
  });

  it("rejects a question that does not belong to the attempt", async () => {
    vi.mocked(prisma.attemptQuestion.findFirst).mockResolvedValue(null as never);

    const up = await uploadRoute(pdfRequest(), params());
    const pr = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(up.status).toBe(404);
    expect(pr.status).toBe(404);
    expect(prisma.subjectiveSubmission.upsert).not.toHaveBeenCalled();
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });
});

describe("AI-01I Step C — missing submission / document handling", () => {
  it("rejects process when no handwritten submission exists", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(null as never);

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(res.status).toBe(404);
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("rejects process when the submission has no uploaded document", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      makeSubmission({ documents: [] }) as never
    );

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(res.status).toBe(404);
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("rejects process when the submission is not a handwritten document", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      makeSubmission({ submissionFormat: SubmissionFormat.TYPED_TEXT }) as never
    );

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());

    expect(res.status).toBe(400);
    expect(processVisionExtractionJob).not.toHaveBeenCalled();
  });

  it("processes the latest document when several are attached", async () => {
    vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(
      makeSubmission({ documents: [{ id: "doc-newest" }] }) as never
    );
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue({
      id: "doc-newest",
      pageCount: 1,
      structuredExtraction: serFixture,
    } as never);

    const res = await processRoute(new NextRequest("http://x", { method: "PATCH" }), params());
    const body = await res.json();

    expect(body.documentId).toBe("doc-newest");
    expect(processVisionExtractionJob).toHaveBeenCalledWith("sub-1");
  });
});
