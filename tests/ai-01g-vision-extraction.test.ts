import { describe, it, expect, vi, beforeEach } from "vitest";
import { processVisionExtractionJob } from "@/lib/services/vision-extraction.service";
import { EvaluationJobStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DocumentStorageService } from "@/lib/services/document-storage.service";
import { aiGateway } from "@/lib/ai";
import { structuredExtractionSchema } from "@/lib/ai/evaluation/ser-schema";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn() },
    evaluationJob: { create: vi.fn(), update: vi.fn() },
    submissionDocument: { update: vi.fn() },
    submissionMapping: { findFirst: vi.fn() }
  }
}));



vi.mock("@/lib/ai", () => ({
    aiGateway: { generateStructured: vi.fn() }
}));

vi.mock("@/lib/services/document-storage.service", () => ({
  // BLOB-DURABLE STORAGE: the pipeline now reads through readDocument()
  // against a private blob, never through a filesystem path.
  DocumentStorageService: { readDocument: vi.fn(), getDocumentPath: vi.fn(), removeDocument: vi.fn() }
}));

describe("AI-01G — Vision Extraction Job", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: no SubmissionMapping bound to the document, so the pre-AI-01H
    // extraction behaviour is preserved.
    vi.spyOn(prisma.submissionMapping, 'findFirst').mockResolvedValue(null as any);
  });

  it("should process document and persist SER in SubmissionDocument", async () => {
    const mockSubmission = {
        id: "sub-1",
        documents: [{ id: "doc-1", storageKey: "test.pdf", pageCount: 1, mimeType: "application/pdf" }]
    };
    const mockJob = { id: "job-1" };

    vi.spyOn(prisma.subjectiveSubmission, 'findUnique').mockResolvedValue(mockSubmission as any);
    vi.spyOn(prisma.evaluationJob, 'create').mockResolvedValue(mockJob as any);
    vi.spyOn(prisma.evaluationJob, 'update').mockResolvedValue({} as any);
    vi.spyOn(prisma.submissionDocument, 'update').mockResolvedValue({} as any);
    vi.spyOn(DocumentStorageService, 'readDocument').mockResolvedValue(Buffer.from("%PDF"));

    vi.spyOn(aiGateway, 'generateStructured').mockResolvedValue({
        data: {
            schemaVersion: "handwriting-ser-v1",
            documentId: "doc-1",
            pages: [{ pageNumber: 1, width: 100, height: 100, blocks: [{ type: "paragraph", text: "Test", bbox: {x:0, y:0, width:10, height:10}, confidence: 0.9}] }],
            plainText: "Test",
            markdown: "Test",
            overallConfidence: 0.9
        },
        rawText: "{}",
        metadata: {
          provider: "omniroute",
          model: "auto/vision",
          durationMs: 1250,
          timestamp: new Date(),
        },
      });

    await processVisionExtractionJob("sub-1");

    expect(prisma.submissionDocument.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: "doc-1" },
        data: expect.objectContaining({
            structuredExtraction: expect.anything()
        })
    }));
    expect(prisma.evaluationJob.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: "job-1" },
        data: { status: EvaluationJobStatus.COMPLETED, completedAt: expect.any(Date) }
    }));
  });

  describe("AI-01H extraction immutability", () => {
    function prime() {
      const mockSubmission = {
        id: "sub-1",
        documents: [{ id: "doc-1", storageKey: "test.pdf", pageCount: 1, mimeType: "application/pdf" }]
      };

      vi.spyOn(prisma.subjectiveSubmission, 'findUnique').mockResolvedValue(mockSubmission as any);
      vi.spyOn(prisma.evaluationJob, 'create').mockResolvedValue({ id: "job-1" } as any);
      vi.spyOn(prisma.evaluationJob, 'update').mockResolvedValue({} as any);
      vi.spyOn(prisma.submissionDocument, 'update').mockResolvedValue({} as any);
      vi.spyOn(DocumentStorageService, 'readDocument').mockResolvedValue(Buffer.from("%PDF"));

      vi.spyOn(aiGateway, 'generateStructured').mockResolvedValue({
        data: {
          schemaVersion: "handwriting-ser-v1",
          documentId: "doc-1",
          pages: [{ pageNumber: 1, width: 100, height: 100, blocks: [{ type: "paragraph", text: "Test", bbox: { x: 0, y: 0, width: 10, height: 10 }, confidence: 0.9 }] }],
          plainText: "Test",
          markdown: "Test",
          overallConfidence: 0.9
        },
        rawText: "{}",
        metadata: { provider: "omniroute", model: "auto/vision", durationMs: 1250, timestamp: new Date() },
      });
    }

    it("refuses to overwrite an extraction that already has a SubmissionMapping", async () => {
      prime();
      vi.spyOn(prisma.submissionMapping, 'findFirst').mockResolvedValue({ id: "map-1" } as any);

      await expect(processVisionExtractionJob("sub-1")).rejects.toThrow(/immutable/);
      expect(prisma.submissionDocument.update).not.toHaveBeenCalled();
    });

    it("marks the job FAILED when the extraction is immutable", async () => {
      prime();
      vi.spyOn(prisma.submissionMapping, 'findFirst').mockResolvedValue({ id: "map-1" } as any);

      await expect(processVisionExtractionJob("sub-1")).rejects.toThrow();

      expect(prisma.evaluationJob.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: "job-1" },
        data: expect.objectContaining({
          status: EvaluationJobStatus.FAILED,
          errorMessage: expect.stringContaining("immutable")
        })
      }));
    });

    it("does not create a replacement SubmissionDocument when refusing to re-extract", async () => {
      prime();
      vi.spyOn(prisma.submissionMapping, 'findFirst').mockResolvedValue({ id: "map-1" } as any);

      await expect(processVisionExtractionJob("sub-1")).rejects.toThrow();
      // A new document row is AI-01I's responsibility, not AI-01G's.
      expect(prisma.submissionDocument.create).toBeUndefined();
    });

    it("checks for an existing mapping scoped to the current document", async () => {
      prime();

      await processVisionExtractionJob("sub-1");

      expect(prisma.submissionMapping.findFirst).toHaveBeenCalledWith({
        where: { extractionId: "doc-1" },
        select: { id: true }
      });
    });
  });

  describe("Vision prompt & SER schema normalization", () => {
    it("sends buildVisionUserPrompt text alongside image_url and rejects empty pages", async () => {
      const mockSubmission = {
        id: "sub-1",
        documents: [{ id: "doc-1", storageKey: "test.jpg", pageCount: 1, mimeType: "image/jpeg" }],
      };
      vi.spyOn(prisma.subjectiveSubmission, "findUnique").mockResolvedValue(mockSubmission as any);
      vi.spyOn(prisma.evaluationJob, "create").mockResolvedValue({ id: "job-1" } as any);
      vi.spyOn(prisma.evaluationJob, "update").mockResolvedValue({} as any);
      vi.spyOn(prisma.submissionDocument, "update").mockResolvedValue({} as any);
      vi.spyOn(DocumentStorageService, "readDocument").mockResolvedValue(Buffer.from([0xff, 0xd8, 0xff]));

      const generateSpy = vi.spyOn(aiGateway, "generateStructured").mockResolvedValueOnce({
        data: {
          schemaVersion: "handwriting-ser-v1",
          documentId: "doc-1",
          pages: [
            {
              pageNumber: 1,
              width: 1000,
              height: 1400,
              blocks: [{ type: "paragraph", text: "Answer", bbox: { x: 0, y: 0, width: 10, height: 10 }, confidence: 0.9 }],
            },
          ],
          plainText: "Answer",
          markdown: "",
          overallConfidence: 0.9,
        },
        rawText: "{}",
        metadata: { provider: "gemini", model: "gemini-3.5-flash-lite", durationMs: 100, timestamp: new Date() },
      });

      await processVisionExtractionJob("sub-1");
      const reqArg = generateSpy.mock.calls[0][0];
      const parts = reqArg.messages[0].content as Array<{ type: string; text?: string }>;
      expect(parts).toHaveLength(2);
      expect(parts[0].type).toBe("text");
      expect(parts[0].text).toContain("handwriting-ser-v1");
      expect(parts[0].text).toContain("doc-1");
      expect(parts[1].type).toBe("image_url");

      // Empty pages throws cleanly instead of persisting undefined
      generateSpy.mockResolvedValueOnce({
        data: {
          schemaVersion: "handwriting-ser-v1",
          documentId: "doc-1",
          pages: [],
          plainText: "",
          markdown: "",
          overallConfidence: 0.5,
        },
        rawText: "{}",
        metadata: { provider: "gemini", model: "gemini-3.5-flash-lite", durationMs: 100, timestamp: new Date() },
      });
      await expect(processVisionExtractionJob("sub-1")).rejects.toThrow(/no pages/i);
    });

    it("normalizes minimal Vision JSON while still rejecting malformed pages", () => {
      const parsed = structuredExtractionSchema.parse({
        pages: [
          {
            blocks: [
              { type: "equation", text: "F = ma", confidence: 1.4 },
              { type: "text", text: "Force equals mass times acceleration", bbox: null },
            ],
          },
        ],
      });

      expect(parsed.schemaVersion).toBe("handwriting-ser-v1");
      expect(parsed.pages[0].pageNumber).toBe(1);
      expect(parsed.pages[0].blocks[0].type).toBe("math");
      expect(parsed.pages[0].blocks[0].confidence).toBe(1);
      expect(parsed.pages[0].blocks[1].type).toBe("paragraph");
      expect(parsed.pages[0].blocks[1].bbox).toEqual({ x: 0, y: 0, width: 100, height: 40 });

      expect(() => structuredExtractionSchema.parse({ pages: "bad" })).toThrow();
      expect(() => structuredExtractionSchema.parse("not-an-object")).toThrow();
    });
  });
});
