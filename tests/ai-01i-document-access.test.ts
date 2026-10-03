import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";

vi.mock("@/lib/prisma", () => ({
  default: {
    submissionDocument: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
  getStudentSession: vi.fn(),
}));

import { GET as extractionRoute } from "@/app/api/documents/[id]/extraction/route";

const OWNER_STUDENT_ID = "stu-owner";
const OTHER_STUDENT_ID = "stu-other";

function params(docId: string) {
  return { params: Promise.resolve({ id: docId }) };
}

function request() {
  return new NextRequest("http://localhost/api/documents/doc-1/extraction");
}

const SER_FIXTURE = {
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
          text: "Photosynthesis converts light energy into chemical energy.",
          bbox: { x: 10, y: 10, width: 100, height: 20 },
          confidence: 0.95,
        },
      ],
    },
  ],
  plainText: "Photosynthesis converts light energy into chemical energy.",
  markdown: "",
  overallConfidence: 0.95,
};

/** A document row whose ownership chain resolves to `studentId`. */
function ownedDocument(studentId: string | null, extraction: unknown = SER_FIXTURE) {
  return {
    structuredExtraction: extraction,
    submission: studentId ? { attempt: { studentId } } : null,
  };
}

function adminSession() {
  return { userId: "admin-1", role: "ADMIN", name: "Admin" } as never;
}

function studentSession(studentId: string) {
  return { studentId, studentCode: "STU-1", role: "STUDENT" } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminSession).mockResolvedValue(null as never);
  vi.mocked(getStudentSession).mockResolvedValue(null as never);
  vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(null as never);
});

describe("AI-01I Step A — GET /api/documents/[id]/extraction authorization", () => {
  it("denies an unauthenticated request with 401 and never queries the database", async () => {
    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(prisma.submissionDocument.findUnique).not.toHaveBeenCalled();
  });

  it("denies an unauthenticated request before revealing whether the document exists", async () => {
    // Even a document that genuinely exists must not be distinguishable.
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).not.toHaveProperty("extraction");
  });

  it("allows an admin to read any document", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(adminSession());
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.extraction).toEqual(SER_FIXTURE);
  });

  it("DENIES a teacher session: the SER is not a lesser artifact than the original file", async () => {
    // getAdminSession() admits TEACHER as well as ADMIN, so admission alone is not
    // authorization. The standing rule is TEACHER: DENIED for handwritten
    // documents, and this route must not be a way around it — a teacher's
    // inability to fetch the original must not be defeated by fetching its
    // verbatim transcription. Subject-teacher authorization is a future feature.
    // Cross-route parity is asserted in ai-01i-document-authz-parity.test.ts.
    vi.mocked(getAdminSession).mockResolvedValue({
      userId: "teacher-1",
      role: "TEACHER",
      name: "Teacher",
    } as never);
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).not.toHaveProperty("extraction");
  });

  it("does not leak an internal error message on a failed lookup", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(adminSession());
    vi.mocked(prisma.submissionDocument.findUnique).mockRejectedValue(
      new Error("db connection lost to neon.tech:5432 as user=neondb_owner") as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body).not.toHaveProperty("extraction");
    expect(body.error).toBe("Failed to load extraction");
    expect(JSON.stringify(body)).not.toContain("neon.tech");
    expect(JSON.stringify(body)).not.toContain("neondb_owner");
  });

  it("allows the owning student to read their own document", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.extraction).toEqual(SER_FIXTURE);
  });

  it("denies a different student with 403 and never returns the extraction", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OTHER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body).not.toHaveProperty("extraction");
  });

  it("denies a student whose session id does not match the attempt's studentId", async () => {
    // Guards against a caller passing a client-supplied student id: ownership is
    // read from the attempt row, not from anything the request carried.
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OTHER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(403);
  });

  it("derives ownership from the document -> submission -> attempt -> student chain", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    await extractionRoute(request(), params("doc-1"));

    // The lookup must traverse submission.attempt rather than trusting an id.
    expect(prisma.submissionDocument.findUnique).toHaveBeenCalledWith({
      where: { id: "doc-1" },
      select: {
        structuredExtraction: true,
        submission: { select: { attempt: { select: { studentId: true } } } },
      },
    });
  });

  it("returns 404 for a document that does not exist", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(adminSession());
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(null as never);

    const res = await extractionRoute(request(), params("missing-doc"));

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body).not.toHaveProperty("extraction");
  });

  it("returns 404 for a malformed or empty document id without throwing", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(adminSession());

    const res = await extractionRoute(request(), params("   "));

    expect(res.status).toBe(404);
    expect(prisma.submissionDocument.findUnique).not.toHaveBeenCalled();
  });

  it("denies a student when the document has no owning submission", async () => {
    // Orphaned document: ownership cannot be attributed to anyone.
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(null) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(403);
  });

  it("denies a student when the owning attempt is missing from the chain", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue({
      structuredExtraction: SER_FIXTURE,
      submission: { attempt: null },
    } as never);

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(403);
  });

  it("serves a document with a null extraction to an authorized caller without error", async () => {
    // Extraction may legitimately not have run yet; the response contract is
    // unchanged for authorized callers.
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID, null) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.extraction).toBeNull();
  });

  it("preserves the existing success response shape exactly", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(adminSession());
    vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
      ownedDocument(OWNER_STUDENT_ID) as never
    );

    const res = await extractionRoute(request(), params("doc-1"));
    const body = await res.json();

    // The authorized payload is unchanged from the pre-fix route.
    expect(Object.keys(body).sort()).toEqual(["extraction", "success"]);
    expect(body).toEqual({ success: true, extraction: SER_FIXTURE });
  });

  it("resists cross-student enumeration across many document ids", async () => {
    vi.mocked(getStudentSession).mockResolvedValue(studentSession(OTHER_STUDENT_ID));
    vi.mocked(prisma.submissionDocument.findUnique).mockImplementation(
      (async (args: any) => ownedDocument(OWNER_STUDENT_ID)) as never
    );

    const ids = ["doc-1", "doc-2", "doc-3", "doc-4", "doc-5"];
    const statuses: number[] = [];
    for (const id of ids) {
      const res = await extractionRoute(request(), params(id));
      statuses.push(res.status);
      expect(await res.json()).not.toHaveProperty("extraction");
    }

    expect(statuses).toEqual([403, 403, 403, 403, 403]);
  });

  it("returns 500 without leaking internals when the lookup throws", async () => {
    vi.mocked(getAdminSession).mockResolvedValue(adminSession());
    vi.mocked(prisma.submissionDocument.findUnique).mockRejectedValue(
      new Error("db connection lost") as never
    );

    const res = await extractionRoute(request(), params("doc-1"));

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body).not.toHaveProperty("extraction");
  });
});
