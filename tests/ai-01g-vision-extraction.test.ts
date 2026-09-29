import { describe, it, expect, vi, beforeEach } from "vitest";
import { processVisionExtractionJob } from "@/lib/services/vision-extraction.service";
import fs from "fs";
import { EvaluationJobStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DocumentStorageService } from "@/lib/services/document-storage.service";
import { aiGateway } from "@/lib/ai";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn() },
    evaluationJob: { create: vi.fn(), update: vi.fn() },
    submissionDocument: { update: vi.fn() },
    submissionMapping: { findFirst: vi.fn() }
  }
}));

vi.mock("fs", async () => ({
    ...await vi.importActual("fs"),
    promises: { readFile: vi.fn() }
}));

vi.mock("@/lib/ai", () => ({
    aiGateway: { generateStructured: vi.fn() }
}));

vi.mock("@/lib/services/document-storage.service", () => ({
  DocumentStorageService: { getDocumentPath: vi.fn(), removeDocument: vi.fn() }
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
    vi.spyOn(fs.promises, 'readFile').mockResolvedValue(Buffer.from("%PDF"));
    vi.spyOn(DocumentStorageService, 'getDocumentPath').mockReturnValue("test.pdf");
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
      vi.spyOn(fs.promises, 'readFile').mockResolvedValue(Buffer.from("%PDF"));
      vi.spyOn(DocumentStorageService, 'getDocumentPath').mockReturnValue("test.pdf");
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
});
