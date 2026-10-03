import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import { DocumentStorageService } from "@/lib/services/document-storage.service";

vi.mock("@/lib/prisma", () => ({
  default: {
    submissionDocument: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
  getStudentSession: vi.fn(),
}));

vi.mock("@/lib/services/document-storage.service", () => ({
  DocumentStorageService: { readDocument: vi.fn() },
}));

import { GET as documentRoute } from "@/app/api/documents/[id]/route";
import { GET as extractionRoute } from "@/app/api/documents/[id]/extraction/route";

/**
 * Cross-route authorization parity for handwritten submission documents.
 *
 * WHY THIS FILE EXISTS
 *
 * Two endpoints serve the same subject — a student's handwritten submission —
 * under the same `/api/documents/[id]/` prefix:
 *
 *   GET /api/documents/[id]             the original uploaded file
 *   GET /api/documents/[id]/extraction  the AI's verbatim transcription (SER)
 *
 * The transcription is the MORE sensitive artifact: it contains every word the
 * student wrote. These routes previously disagreed — the original correctly
 * demoted a TEACHER (`admin?.role === "ADMIN"`), while the extraction admitted
 * any session returned by `getAdminSession()`, which is ADMIN *or* TEACHER. A
 * teacher blocked from the file could simply request the transcription instead.
 *
 * This test asserts the full role x ownership matrix for BOTH routes and
 * therefore fails the moment either one drifts away from the other. It is the
 * regression guard for that defect; per-route tests cannot catch divergence
 * because each only knows its own expectation.
 */

const OWNER_STUDENT_ID = "stu-owner";
const OTHER_STUDENT_ID = "stu-other";
const STORAGE_KEY = "handwritten/secret-path-file-key";

const SER_FIXTURE = {
  schemaVersion: "handwriting-ser-v1",
  documentId: "doc-1",
  pages: [],
  plainText: "the student's own handwriting",
  markdown: "",
  overallConfidence: 0.9,
};

function params(docId: string) {
  return { params: Promise.resolve({ id: docId }) };
}

function request(path = "/api/documents/doc-1") {
  return new NextRequest(`http://localhost${path}`);
}

function adminSession() {
  return { userId: "admin-1", role: "ADMIN", name: "Admin" } as never;
}

function teacherSession() {
  return { userId: "teacher-1", role: "TEACHER", name: "Teacher" } as never;
}

function studentSession(studentId: string) {
  return { studentId, studentCode: "STU-1", role: "STUDENT" } as never;
}

/** A document row owned by `studentId`, carrying both routes' required fields. */
function documentOwnedBy(studentId: string | null) {
  return {
    id: "doc-1",
    originalFilename: "answer.jpg",
    storageKey: STORAGE_KEY,
    mimeType: "image/jpeg",
    fileSizeBytes: 1024,
    pageCount: 1,
    structuredExtraction: SER_FIXTURE,
    ocrConfidence: 0.9,
    createdAt: new Date(),
    submission: studentId ? { attempt: { studentId } } : null,
  };
}

function mockDocument(studentId: string | null) {
  vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(
    documentOwnedBy(studentId) as never
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminSession).mockResolvedValue(null as never);
  vi.mocked(getStudentSession).mockResolvedValue(null as never);
  vi.mocked(prisma.submissionDocument.findUnique).mockResolvedValue(null as never);
  vi.mocked(DocumentStorageService.readDocument).mockResolvedValue(
    Buffer.from([0xff, 0xd8, 0xff, 0x00]) as never
  );
});

type Role = "anonymous" | "admin" | "teacher" | "owner" | "other";

function establishSession(role: Role) {
  switch (role) {
    case "anonymous":
      vi.mocked(getAdminSession).mockResolvedValue(null as never);
      vi.mocked(getStudentSession).mockResolvedValue(null as never);
      return;
    case "admin":
      vi.mocked(getAdminSession).mockResolvedValue(adminSession());
      return;
    case "teacher":
      vi.mocked(getAdminSession).mockResolvedValue(teacherSession());
      return;
    case "owner":
      vi.mocked(getStudentSession).mockResolvedValue(studentSession(OWNER_STUDENT_ID));
      return;
    case "other":
      vi.mocked(getStudentSession).mockResolvedValue(studentSession(OTHER_STUDENT_ID));
      return;
  }
}

const ALL_ROLES: Role[] = ["anonymous", "admin", "teacher", "owner", "other"];

/** Expected outcome for BOTH routes, per role. Any drift fails the matrix. */
const EXPECTED: Record<Role, number> = {
  anonymous: 401,
  admin: 200,
  teacher: 403,
  owner: 200,
  other: 403,
};

describe("handwritten document authorization — parity across both routes", () => {
  it("produces an identical status for every role on both routes", async () => {
    for (const role of ALL_ROLES) {
      establishSession(role);
      mockDocument(OWNER_STUDENT_ID);

      const original = await documentRoute(request(), params("doc-1"));
      const extraction = await extractionRoute(
        request("/api/documents/doc-1/extraction"),
        params("doc-1")
      );

      expect(
        { role, original: original.status, extraction: extraction.status },
        `role "${role}" diverged between the original file and its transcription`
      ).toEqual({ role, original: EXPECTED[role], extraction: EXPECTED[role] });
    }
  });

  it("denies a TEACHER on both routes before any ownership comparison", async () => {
    // A teacher must be indistinguishable from a non-owner, so a teacher cannot
    // probe for whether a given document exists.
    establishSession("teacher");
    mockDocument(OWNER_STUDENT_ID);

    const original = await documentRoute(request(), params("doc-1"));
    const extraction = await extractionRoute(
      request("/api/documents/doc-1/extraction"),
      params("doc-1")
    );

    expect(original.status).toBe(403);
    expect(extraction.status).toBe(403);

    // The storage layer is never reached for an unauthorized caller.
    expect(DocumentStorageService.readDocument).not.toHaveBeenCalled();
  });

  it("never returns the transcription to a non-admin, non-owner", async () => {
    for (const role of ["anonymous", "teacher", "other"] as Role[]) {
      establishSession(role);
      mockDocument(OWNER_STUDENT_ID);

      const res = await extractionRoute(
        request("/api/documents/doc-1/extraction"),
        params("doc-1")
      );

      expect(res.status).toBe(EXPECTED[role]);
      const text = JSON.stringify(await res.json());
      expect(text).not.toContain("the student's own handwriting");
    }
  });

  it("never returns the private storage key in any response", async () => {
    for (const role of ["admin", "owner"] as Role[]) {
      establishSession(role);
      mockDocument(OWNER_STUDENT_ID);

      const extraction = await extractionRoute(
        request("/api/documents/doc-1/extraction"),
        params("doc-1")
      );
      expect(JSON.stringify(await extraction.json())).not.toContain(STORAGE_KEY);

      const original = await documentRoute(request(), params("doc-1"));
      const body = await original.text();
      expect(body).not.toContain(STORAGE_KEY);
      // The original IS returned to an authorized caller; only the key is hidden.
      expect(original.headers.get("Content-Type")).toBe("image/jpeg");
    }
  });

  it("marks authorized document responses private and non-cacheable", async () => {
    // Shared family devices: a cached handwriting scan must never be replayed to
    // the next user of the same phone or browser.
    establishSession("admin");
    mockDocument(OWNER_STUDENT_ID);

    const original = await documentRoute(request(), params("doc-1"));
    expect(original.headers.get("Cache-Control")).toBe("private, no-store");

    const extraction = await extractionRoute(
      request("/api/documents/doc-1/extraction"),
      params("doc-1")
    );
    expect(extraction.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("does not reveal whether an orphaned document exists to a non-admin", async () => {
    establishSession("owner");
    mockDocument(null); // submission/attempt chain does not resolve to a student

    const extraction = await extractionRoute(
      request("/api/documents/doc-1/extraction"),
      params("doc-1")
    );
    expect(extraction.status).toBe(403);
  });
});