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
    submissionDocument: { update: vi.fn() }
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
  beforeEach(() => { vi.clearAllMocks(); });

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
});
