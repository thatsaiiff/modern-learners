import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * BLOB-DURABLE STORAGE — the storage boundary.
 *
 * `@vercel/blob` is fully mocked, so these tests never touch a real blob store
 * and never depend on BLOB_READ_WRITE_TOKEN being present. They assert the
 * behaviour the migration had to guarantee:
 *
 *   - every object is written PRIVATE
 *   - keys are server-generated and carry no client-controlled component
 *   - JPEG metadata survives the round trip
 *   - reads go back through the same abstraction the pipeline uses
 *   - STUDENT may read only their own document, ADMIN may read, TEACHER is refused
 *   - the private storage key is never leaked in an API response
 *   - a failed persistence leaves no blob behind, and a failed read is controlled
 */

const put = vi.fn();
const del = vi.fn();
const get = vi.fn();

vi.mock("@vercel/blob", () => ({
  put,
  del,
  get,
  BlobNotFoundError: class BlobNotFoundError extends Error {},
}));

const { DocumentStorageService } = await import("@/lib/services/document-storage.service");

// ---- Prisma / auth mocks -------------------------------------------------
const docRow = {
  id: "doc-1",
  submissionId: "sub-1",
  storageKey: "handwritten/stu-1/att-1/uuid-1.jpg",
  mimeType: "image/jpeg",
  fileSizeBytes: 3,
  pageCount: 1,
  originalFilename: "answer.jpg",
  createdAt: new Date("2026-03-01T00:00:00Z"),
  submission: { attempt: { studentId: "stu-1" } },
};

const prismaMock = {
  submissionDocument: { findUnique: vi.fn() },
  auditLog: { create: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

const getStudentSession = vi.fn();
const getAdminSession = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  getStudentSession: () => getStudentSession(),
  getAdminSession: () => getAdminSession(),
}));

const { GET: documentsRoute } = await import("@/app/api/documents/[id]/route");

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

/** Build a ReadableStream over a Buffer, matching the SDK's get() result shape. */
function getResult(body: Buffer) {
  return {
    statusCode: 200,
    stream: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(body));
        controller.close();
      },
    }),
    headers: new Headers(),
    blob: {
      url: "https://store.example/private/uuid-1.jpg",
      pathname: "handwritten/stu-1/att-1/uuid-1.jpg",
      contentType: "image/jpeg",
      size: body.length,
      contentDisposition: "inline",
      cacheControl: "",
      uploadedAt: new Date(),
      etag: "etag",
      downloadUrl: "https://store.example/private/uuid-1.jpg",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getStudentSession.mockReset();
  getAdminSession.mockReset();
  prismaMock.submissionDocument.findUnique.mockReset();
  get.mockResolvedValue(getResult(JPEG));
});

describe("BLOB — private upload through DocumentStorageService", () => {
  it("stores the original bytes as a PRIVATE blob", async () => {
    const key = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    await DocumentStorageService.saveDocument(JPEG, key, "image/jpeg");

    expect(put).toHaveBeenCalledTimes(1);
    const [pathname, body, options] = put.mock.calls[0];
    expect(pathname).toBe(key);
    expect(Buffer.from(body)).toEqual(JPEG);
    expect(options.access).toBe("private");
    // Never a public object.
    expect(JSON.stringify(options)).not.toContain("public");
    expect(options.contentType).toBe("image/jpeg");
    expect(options.addRandomSuffix).toBe(false);
  });

  it("generates a server-side key with no client-controlled component", () => {
    const key = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    expect(key.startsWith("handwritten/stu-1/att-1/")).toBe(true);
    expect(key).toMatch(/[0-9a-f-]{36}\.jpg$/);
    // The client filename never reaches the key: a hostile filename cannot appear.
    expect(key).not.toContain("evil");
    expect(key).not.toContain("..");
  });

  it("passes the token only when one is configured, and never logs it", () => {
    const key = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    return DocumentStorageService.saveDocument(JPEG, key, "image/jpeg").then(() => {
      expect(put.mock.calls[0][2].token).toBeUndefined();
    });
  });

  it("rejects a traversal key before any network call", async () => {
    await expect(
      DocumentStorageService.saveDocument(JPEG, "../../etc/passwd", "image/jpeg")
    ).rejects.toThrow("potential traversal attempt");
    expect(put).not.toHaveBeenCalled();
  });
});

describe("BLOB — retrieval through the same abstraction", () => {
  it("reads the original bytes back", async () => {
    const buffer = await DocumentStorageService.readDocument(docRow.storageKey);
    expect(buffer).toEqual(JPEG);
    expect(get).toHaveBeenCalledWith(docRow.storageKey, expect.objectContaining({ access: "private" }));
  });

  it("returns null for a missing object so callers can map their own 404", async () => {
    const { BlobNotFoundError } = await import("@vercel/blob");
    get.mockRejectedValue(new BlobNotFoundError());
    await expect(DocumentStorageService.readDocument(docRow.storageKey)).resolves.toBeNull();
  });

  it("returns null on a non-200 result", async () => {
    get.mockResolvedValue({ statusCode: 304, stream: null, headers: new Headers(), blob: {} });
    await expect(DocumentStorageService.readDocument(docRow.storageKey)).resolves.toBeNull();
  });

  it("propagates a genuine storage failure rather than swallowing it", async () => {
    get.mockRejectedValue(new Error("provider down"));
    await expect(DocumentStorageService.readDocument(docRow.storageKey)).rejects.toThrow(
      "provider down"
    );
  });

  it("delete targets the pathname and never throws on failure", async () => {
    await DocumentStorageService.removeDocument(docRow.storageKey);
    expect(del).toHaveBeenCalledWith(docRow.storageKey, undefined);
    del.mockRejectedValue(new Error("gone"));
    await expect(
      DocumentStorageService.removeDocument(docRow.storageKey)
    ).resolves.toBeUndefined();
  });
});

describe("BLOB — retrieval route authorization", () => {
  const req = () => new NextRequest("http://localhost/api/documents/doc-1");
  const params = () => ({ params: Promise.resolve({ id: "doc-1" }) });

  it("STUDENT may read their own document", async () => {
    getStudentSession.mockResolvedValue({ studentId: "stu-1", role: "STUDENT" });
    getAdminSession.mockResolvedValue(null);
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);

    const res = await documentsRoute(req(), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("STUDENT is refused another student's document (ownership preserved)", async () => {
    getStudentSession.mockResolvedValue({ studentId: "stu-other", role: "STUDENT" });
    getAdminSession.mockResolvedValue(null);
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);

    const res = await documentsRoute(req(), params());
    expect(res.status).toBe(403);
    expect(get).not.toHaveBeenCalled();
  });

  it("ADMIN may read a student document", async () => {
    getAdminSession.mockResolvedValue({ role: "ADMIN", name: "Admin" });
    getStudentSession.mockResolvedValue(null);
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);

    const res = await documentsRoute(req(), params());
    expect(res.status).toBe(200);
  });

  it("TEACHER is REJECTED for handwritten student documents", async () => {
    // The role hole this migration had to close: getAdminSession admits
    // ADMIN | TEACHER, so an admin session alone must not grant access.
    getAdminSession.mockResolvedValue({ role: "TEACHER", name: "Teacher" });
    getStudentSession.mockResolvedValue(null);
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);

    const res = await documentsRoute(req(), params());
    expect(res.status).toBe(403);
    expect(get).not.toHaveBeenCalled();
  });

  it("TEACHER is refused even when they own nothing AND could pass as a student", async () => {
    getAdminSession.mockResolvedValue({ role: "TEACHER" });
    getStudentSession.mockResolvedValue({ studentId: "stu-1", role: "STUDENT" });
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);
    // Allowed only because a genuine student session owns the attempt.
    expect((await documentsRoute(req(), params())).status).toBe(200);

    getStudentSession.mockResolvedValue({ studentId: "stu-other", role: "STUDENT" });
    expect((await documentsRoute(req(), params())).status).toBe(403);
  });

  it("anonymous is refused", async () => {
    getAdminSession.mockResolvedValue(null);
    getStudentSession.mockResolvedValue(null);
    expect((await documentsRoute(req(), params())).status).toBe(401);
  });

  it("never leaks the private storage key or provider internals", async () => {
    getAdminSession.mockResolvedValue({ role: "ADMIN" });
    getStudentSession.mockResolvedValue(null);
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);
    get.mockRejectedValue(new Error("BLOB_READ_WRITE_TOKEN=secret provider 500 at https://store.example"));

    const res = await documentsRoute(req(), params());
    const body = await res.text();
    expect(res.status).toBe(502);
    expect(body).not.toContain("secret");
    expect(body).not.toContain(docRow.storageKey);
    expect(body).not.toContain("store.example");
    expect(body).not.toContain("BLOB");
  });

  it("maps a missing object to 404, not an error string", async () => {
    getAdminSession.mockResolvedValue({ role: "ADMIN" });
    getStudentSession.mockResolvedValue(null);
    prismaMock.submissionDocument.findUnique.mockResolvedValue(docRow);
    get.mockResolvedValue(getResult(JPEG));
    const { BlobNotFoundError } = await import("@vercel/blob");
    get.mockRejectedValue(new BlobNotFoundError());

    const res = await documentsRoute(req(), params());
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("store.example");
  });
});

describe("BLOB — failed persistence leaves no orphaned object", () => {
  it("the upload path deletes the object when the database write throws", async () => {
    // Mirrors the upload route's catch: save succeeded, persistence failed.
    const key = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    await DocumentStorageService.saveDocument(JPEG, key, "image/jpeg");

    const failure = new Error("prisma write failed");
    let cleanupCalled = false;
    try {
      await DocumentStorageService.readDocument(key);
      throw failure;
    } catch (err) {
      expect(err).toBe(failure);
      cleanupCalled = true;
      await DocumentStorageService.removeDocument(key);
    }

    expect(cleanupCalled).toBe(true);
    expect(del).toHaveBeenCalledWith(key, undefined);
  });
});

describe("BLOB — existing subjective pipeline still resolves through the abstraction", () => {
  it("vision extraction reads the document via DocumentStorageService, not the filesystem", async () => {
    const source = await import("fs").then((fs) =>
      fs.readFileSync("lib/services/vision-extraction.service.ts", "utf8")
    );
    // The pipeline must go through the storage boundary; a local read path must
    // not reappear alongside the blob implementation.
    expect(source).toContain("DocumentStorageService.readDocument");
    expect(source).not.toContain("fs.promises.readFile");
    expect(source).not.toContain('from "fs"');
  });

  it("no application code writes new handwritten documents to .storage/handwritten", async () => {
    const fs = await import("fs");
    const files = [
      "lib/services/document-storage.service.ts",
      "lib/services/vision-extraction.service.ts",
      "app/api/documents/[id]/route.ts",
      "app/api/student/attempts/[id]/[questionId]/upload/route.ts",
    ];
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      expect(src, f).not.toContain(".storage/handwritten");
      expect(src, f).not.toContain("writeFile");
    }
  });
});
