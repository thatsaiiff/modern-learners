import { describe, it, expect } from "vitest";
import { DocumentStorageService, MAX_FILE_SIZE } from "@/lib/services/document-storage.service";

/**
 * AI-01F — Document Storage Foundation.
 *
 * BLOB-DURABLE STORAGE MIGRATION: storage is now a PRIVATE Vercel Blob store
 * instead of local disk. These tests cover the parts of the boundary that are
 * pure and therefore need no Blob mock: magic-byte validation, key generation,
 * and the path-traversal guard. Upload/read/delete against a real store are
 * covered in `tests/document-storage-blob.test.ts` with a mocked SDK.
 */

describe("AI-01F — Document Storage Foundation", () => {
  it("should validate magic bytes for supported types", async () => {
    const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const res = await DocumentStorageService.validateFile(pdfBuffer, "application/pdf");
    expect(res).toBe(true);
  });

  it("should reject content whose magic bytes do not match the claimed type", () => {
    // A JPEG signature presented as a PDF must fail: sniffing is the authority,
    // not the client's declared type.
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    expect(DocumentStorageService.validateFile(jpegBytes, "application/pdf")).toBe(false);
  });

  it("should still enforce the size ceiling", () => {
    const oversized = Buffer.alloc(MAX_FILE_SIZE + 1);
    oversized.set([0xff, 0xd8, 0xff]);
    expect(DocumentStorageService.validateFile(oversized, "image/jpeg")).toBe(false);
  });

  it("should prevent path traversal attacks", () => {
    const maliciousKey = "../../../etc/passwd";
    expect(() => DocumentStorageService.getDocumentPath(maliciousKey)).toThrow(
      "potential traversal attempt"
    );
  });

  it("should prevent traversal disguised inside a valid-looking prefix", () => {
    for (const key of [
      "handwritten/../../etc/passwd",
      "handwritten/stu-1/../../secrets",
      "handwritten\\stu-1\\att-1\\file.jpg",
      "/handwritten/stu-1/file.jpg",
      "handwritten//stu-1/file.jpg",
    ]) {
      expect(() => DocumentStorageService.getDocumentPath(key), key).toThrow(
        "potential traversal attempt"
      );
    }
  });

  it("should refuse a key that does not sit in the handwritten prefix", () => {
    // A submission must never be able to address another store's object.
    expect(() => DocumentStorageService.getDocumentPath("question-banks/exam-1/a.jpg")).toThrow(
      "potential traversal attempt"
    );
  });

  it("should accept a well-formed key unchanged", () => {
    const key = "handwritten/stu-1/att-1/8f14e45f-ea9c-4b1a-9c2e-1f2a3b4c5d6e.jpg";
    expect(DocumentStorageService.getDocumentPath(key)).toBe(key);
  });

  it("should generate opaque storage keys", () => {
    // The third argument is now the server-sniffed MIME type, NOT the client
    // filename: no part of the key may be client-controlled.
    const key = DocumentStorageService.generateStorageKey("stu-1", "att-1", "application/pdf");
    expect(key).toContain("stu-1/att-1/");
    expect(key).toMatch(/\.pdf$/);
    expect(key.startsWith("handwritten/")).toBe(true);
  });

  it("should derive the extension from the MIME type, not the uploaded filename", () => {
    const key = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    expect(key).toMatch(/\.jpg$/);
  });

  it("should generate a distinct UUID per document", () => {
    const a = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    const b = DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/jpeg");
    expect(a).not.toBe(b);
  });

  it("should refuse to derive a key for an unsupported type", () => {
    expect(() =>
      // A type outside the sniffed allowlist must never become a storage key.
      DocumentStorageService.generateStorageKey("stu-1", "att-1", "application/x-msdownload")
    ).toThrow("Unsupported document type");
  });

  it("should detect and validate WebP and AVIF magic bytes and derive .webp / .avif keys", () => {
    const webpBuffer = Buffer.from([
      0x52, 0x49, 0x46, 0x46, // RIFF
      0x24, 0x00, 0x00, 0x00,
      0x57, 0x45, 0x42, 0x50, // WEBP
      0x56, 0x50, 0x38, 0x20,
    ]);
    expect(DocumentStorageService.detectMimeType(webpBuffer)).toBe("image/webp");
    expect(DocumentStorageService.validateFile(webpBuffer, "image/webp")).toBe(true);
    expect(DocumentStorageService.validateFile(webpBuffer, "image/jpeg")).toBe(false);
    expect(DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/webp")).toMatch(/\.webp$/);

    const avifBuffer = Buffer.from([
      0x00, 0x00, 0x00, 0x1c,
      0x66, 0x74, 0x79, 0x70, // ftyp
      0x61, 0x76, 0x69, 0x66, // avif
      0x00, 0x00, 0x00, 0x00,
    ]);
    expect(DocumentStorageService.detectMimeType(avifBuffer)).toBe("image/avif");
    expect(DocumentStorageService.validateFile(avifBuffer, "image/avif")).toBe(true);
    expect(DocumentStorageService.generateStorageKey("stu-1", "att-1", "image/avif")).toMatch(/\.avif$/);
  });
});
