import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MappingStatus, SubmissionFormat } from "@prisma/client";
import {
  matchSubjectiveAnswer,
  assertEligibleForEvaluation,
  getCurrentExtractionMapping,
  getExtractionReview,
  QuestionMatchingError,
  DEFAULT_AI_01H_MATCHING_THRESHOLD,
  AI_01H_MATCHING_THRESHOLD_KEY,
} from "@/lib/services/question-matching.service";
import { SubjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import prisma from "@/lib/prisma";
import { aiGateway } from "@/lib/ai";
import {
  buildMatchingUserPrompt,
} from "@/lib/ai/evaluation/matching-prompts";
import {
  MATCHED_BLOCKS_VERSION,
  questionMatchingResponseSchema,
} from "@/lib/ai/evaluation/matching-types";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
    submissionMapping: { findUnique: vi.fn(), upsert: vi.fn(), findMany: vi.fn() },
    submissionDocument: { update: vi.fn() },
    systemSetting: { findUnique: vi.fn() },
    evaluationJob: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
    aIEvaluation: { create: vi.fn() },
    auditLog: { create: vi.fn() },
    result: { update: vi.fn(), findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/ai", () => ({
  aiGateway: { generateStructured: vi.fn() },
}));

const ADMIN = { userId: "admin-1", role: "ADMIN" };

function envelope(blocks: Array<Record<string, unknown>>) {
  return { version: MATCHED_BLOCKS_VERSION, blocks };
}

function snapshot(text: string, type = "long_answer") {
  return { question: { text, type } };
}

function ser(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  };
}

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub-1",
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    examQuestionId: "eq-1",
    typedContent: "ORIGINAL_TYPED_CONTENT",
    documents: [{ id: "doc-1", structuredExtraction: ser() }],
    attempt: {
      examId: "exam-1",
      exam: {
        examQuestions: [
          { id: "eq-1", orderNumber: 1, marks: 5, questionSnapshot: snapshot("Explain photosynthesis.") },
          { id: "eq-2", orderNumber: 2, marks: 5, questionSnapshot: snapshot("Explain respiration.") },
        ],
      },
    },
    ...overrides,
  };
}

function setSubmission(value: unknown) {
  vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(value as never);
}

function capturedUpsert() {
  const call = vi.mocked(prisma.submissionMapping.upsert).mock.calls[0];
  return {
    where: call?.[0]?.where,
    create: call?.[0]?.create,
    update: call?.[0]?.update,
  };
}

function capturedEnvelope() {
  const call = vi.mocked(prisma.submissionMapping.upsert).mock.calls[0];
  return (call?.[0]?.create?.matchedBlocks ?? null) as
    | { version: string; blocks: Array<Record<string, unknown>> }
    | null;
}

function capturedBlocks() {
  return capturedEnvelope()?.blocks ?? [];
}

function aiResponse(data: Record<string, unknown>) {
  return {
    data: {
      status: "MATCHED",
      confidence: 0.92,
      reason: "matched",
      assignments: [],
      uncertainties: [],
      ...data,
    },
    rawText: "{}",
    metadata: {
      provider: "omniroute",
      model: "auto/reasoning",
      durationMs: 10,
      timestamp: new Date(),
      promptVersion: "matching-v1",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.systemSetting.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.submissionMapping.upsert).mockImplementation(
    (async (args: { create: Record<string, unknown> }) => ({ id: "map-1", ...args.create })) as never
  );
  vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.auditLog.create).mockResolvedValue({ id: "audit-1" } as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AI-01H — Question Matching Service", () => {
  describe("deterministic matching", () => {
    it("persists a MATCHED mapping without calling the AI when all blocks clear the threshold", async () => {
      setSubmission(submission());
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(aiResponse({}) as never);

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);

      expect(result.mappingStatus).toBe(MappingStatus.MATCHED);
      expect(aiGateway.generateStructured).not.toHaveBeenCalled();

      const blocks = capturedBlocks();
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toMatchObject({
        pageNumber: 1,
        blockIndex: 0,
        examQuestionId: "eq-1",
        source: "DETERMINISTIC",
      });
    });

    it("keeps block references bound to extractionId + pageNumber + blockIndex", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);

      const upsert = capturedUpsert();
      expect(upsert.create).toMatchObject({ submissionId: "sub-1", extractionId: "doc-1" });
      expect(upsert.where).toEqual({
        submissionId_extractionId: { submissionId: "sub-1", extractionId: "doc-1" },
      });
    });
  });

  describe("AI fallback", () => {
    it("falls back to the AI when a block is below the confidence threshold", async () => {
      const lowConfidence = ser({
        pages: [
          {
            pageNumber: 1,
            width: 612,
            height: 792,
            blocks: [
              {
                type: "paragraph",
                text: "faint answer",
                bbox: { x: 0, y: 0, width: 10, height: 10 },
                confidence: 0.4,
              },
            ],
          },
        ],
      });
      setSubmission(submission({ documents: [{ id: "doc-1", structuredExtraction: lowConfidence }] }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({
          assignments: [{ pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.93 }],
        }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);

      expect(aiGateway.generateStructured).toHaveBeenCalledTimes(1);
      expect(result.mappingStatus).toBe(MappingStatus.MATCHED);
      expect(capturedBlocks()[0]).toMatchObject({ source: "AI", examQuestionId: "eq-1" });
    });

    it("uses the versioned matching-v1 prompt version", async () => {
      const lowConfidence = ser({
        pages: [
          {
            pageNumber: 1,
            width: 612,
            height: 792,
            blocks: [
              { type: "paragraph", text: "x", bbox: { x: 0, y: 0, width: 1, height: 1 }, confidence: 0.2 },
            ],
          },
        ],
      });
      setSubmission(submission({ documents: [{ id: "doc-1", structuredExtraction: lowConfidence }] }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({ status: "UNMATCHED", reason: "nothing" }) as never
      );

      await matchSubjectiveAnswer("sub-1", ADMIN);

      const call = vi.mocked(aiGateway.generateStructured).mock.calls[0][0];
      expect(call.promptVersion).toBe("matching-v1");
    });

    it("downgrades to AMBIGUOUS when the AI returns an invalid pageNumber", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({
          assignments: [{ pageNumber: 99, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.99 }],
        }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
    });

    it("downgrades to AMBIGUOUS when the AI returns an invalid blockIndex", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({
          assignments: [{ pageNumber: 1, blockIndex: 42, examQuestionId: "eq-1", confidence: 0.99 }],
        }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
    });

    it("rejects an examQuestionId that does not belong to the current exam", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({
          assignments: [{ pageNumber: 1, blockIndex: 0, examQuestionId: "eq-FOREIGN", confidence: 0.99 }],
        }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
      expect(capturedBlocks()).toHaveLength(0);
    });

    it("downgrades to AMBIGUOUS when the AI reports a confidence below the threshold", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({
          assignments: [{ pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.5 }],
        }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
    });

    it("persists AMBIGUOUS when the AI itself reports ambiguity", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({ status: "AMBIGUOUS", reason: "two candidates plausible" }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
      expect(result.mappingReason).toBe("two candidates plausible");
    });

    it("persists UNMATCHED when the AI reports no attribution", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({ status: "UNMATCHED", reason: "illegible" }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.UNMATCHED);
      expect(result.mappingReason).toBe("illegible");
    });

    it("rejects a malformed AI response and persists AMBIGUOUS", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockResolvedValue({
        data: { status: "TOTALLY_INVALID", confidence: 5 },
        rawText: "{}",
        metadata: { provider: "omniroute", model: "auto/reasoning", durationMs: 1, timestamp: new Date() },
      } as never);

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
      expect(result.mappingReason).toContain("AI fallback unavailable");
    });

    it("persists AMBIGUOUS when the AI gateway throws", async () => {
      setSubmission(submission({ examQuestionId: null }));
      vi.mocked(aiGateway.generateStructured).mockRejectedValue(new Error("gateway offline") as never);

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.AMBIGUOUS);
      expect(result.mappingReason).toContain("gateway offline");
    });
  });

  describe("guards", () => {
    it("rejects a non-handwritten submission", async () => {
      setSubmission(submission({ submissionFormat: SubmissionFormat.TYPED_TEXT }));

      await expect(matchSubjectiveAnswer("sub-1", ADMIN)).rejects.toThrow(QuestionMatchingError);
      expect(prisma.submissionMapping.upsert).not.toHaveBeenCalled();
    });

    it("rejects a submission with no document at all", async () => {
      setSubmission(submission({ documents: [] }));

      await expect(matchSubjectiveAnswer("sub-1", ADMIN)).rejects.toThrow(/no uploaded document/i);
    });

    it("rejects a missing structured extraction", async () => {
      setSubmission(submission({ documents: [{ id: "doc-1", structuredExtraction: null }] }));

      await expect(matchSubjectiveAnswer("sub-1", ADMIN)).rejects.toThrow(/no structured extraction/i);
    });

    it("rejects a malformed persisted SER", async () => {
      setSubmission(submission({ documents: [{ id: "doc-1", structuredExtraction: { pages: "nope" } }] }));

      await expect(matchSubjectiveAnswer("sub-1", ADMIN)).rejects.toThrow(/handwriting-ser-v1/);
    });

    it("rejects a missing submission", async () => {
      setSubmission(null);
      await expect(matchSubjectiveAnswer("nope", ADMIN)).rejects.toThrow(/not found/i);
    });

    it("persists UNMATCHED when the extraction has zero blocks", async () => {
      setSubmission(
        submission({
          documents: [{ id: "doc-1", structuredExtraction: ser({ pages: [] }) }],
        })
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.UNMATCHED);
    });

    it("persists UNMATCHED when the exam has no subjective questions", async () => {
      setSubmission(
        submission({
          attempt: {
            examId: "exam-1",
            exam: {
              examQuestions: [
                { id: "eq-1", orderNumber: 1, marks: 1, questionSnapshot: snapshot("Pick one", "mcq") },
              ],
            },
          },
        })
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.UNMATCHED);
      expect(aiGateway.generateStructured).not.toHaveBeenCalled();
    });
  });

  describe("idempotency and history", () => {
    it("is idempotent for the same submissionId + extractionId", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);
      await matchSubjectiveAnswer("sub-1", ADMIN);

      const calls = vi.mocked(prisma.submissionMapping.upsert).mock.calls;
      expect(calls).toHaveLength(2);
      for (const call of calls) {
        expect(call[0].where).toEqual({
          submissionId_extractionId: { submissionId: "sub-1", extractionId: "doc-1" },
        });
      }
    });

    it("creates a separate historical mapping for a different extractionId", async () => {
      setSubmission(
        submission({
          documents: [
            { id: "doc-2", structuredExtraction: ser({ documentId: "doc-2" }) },
            { id: "doc-1", structuredExtraction: ser({ documentId: "doc-1" }) },
          ],
        })
      );

      await matchSubjectiveAnswer("sub-1", ADMIN);

      const upsert = capturedUpsert();
      expect(upsert.create).toMatchObject({ extractionId: "doc-2" });
      expect(upsert.where).toEqual({
        submissionId_extractionId: { submissionId: "sub-1", extractionId: "doc-2" },
      });
    });

    it("uses the latest document as the authoritative current extraction", async () => {
      // Prisma returns documents ordered by createdAt DESC; doc-NEW is newest.
      setSubmission(
        submission({
          documents: [
            { id: "doc-NEW", structuredExtraction: ser({ documentId: "doc-NEW" }) },
            { id: "doc-OLD", structuredExtraction: ser({ documentId: "doc-OLD" }) },
          ],
        })
      );

      await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(capturedUpsert().create).toMatchObject({ extractionId: "doc-NEW" });
    });
  });

  describe("confidence threshold configuration", () => {
    it("uses the approved default of 0.85 when nothing is configured", async () => {
      vi.mocked(prisma.systemSetting.findUnique).mockResolvedValue(null as never);
      setSubmission(submission());

      const { getMatchingThreshold } = await import("@/lib/services/question-matching.service");
      await expect(getMatchingThreshold()).resolves.toBe(DEFAULT_AI_01H_MATCHING_THRESHOLD);
      expect(DEFAULT_AI_01H_MATCHING_THRESHOLD).toBe(0.85);
    });

    it("prefers the SystemSetting over the environment variable", async () => {
      vi.stubEnv("AI_01H_MATCHING_THRESHOLD", "0.5");
      vi.mocked(prisma.systemSetting.findUnique).mockResolvedValue({
        key: AI_01H_MATCHING_THRESHOLD_KEY,
        value: 0.7,
      } as never);

      const { getMatchingThreshold } = await import("@/lib/services/question-matching.service");
      await expect(getMatchingThreshold()).resolves.toBe(0.7);
    });

    it("falls back to the environment variable when no SystemSetting exists", async () => {
      vi.stubEnv("AI_01H_MATCHING_THRESHOLD", "0.6");
      const { getMatchingThreshold } = await import("@/lib/services/question-matching.service");
      await expect(getMatchingThreshold()).resolves.toBe(0.6);
    });

    it("changes deterministic behaviour when the threshold is raised", async () => {
      vi.mocked(prisma.systemSetting.findUnique).mockResolvedValue({
        key: AI_01H_MATCHING_THRESHOLD_KEY,
        value: 0.99,
      } as never);
      setSubmission(submission());
      vi.mocked(aiGateway.generateStructured).mockResolvedValue(
        aiResponse({ status: "UNMATCHED", reason: "below threshold" }) as never
      );

      const result = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(result.mappingStatus).toBe(MappingStatus.UNMATCHED);
      expect(aiGateway.generateStructured).toHaveBeenCalled();
    });
  });

  describe("immutability of AI-01G output and student data", () => {
    it("never mutates the persisted structuredExtraction", async () => {
      const original = ser();
      const snapshotOfOriginal = JSON.parse(JSON.stringify(original));
      setSubmission(submission({ documents: [{ id: "doc-1", structuredExtraction: original }] }));

      await matchSubjectiveAnswer("sub-1", ADMIN);

      expect(prisma.submissionDocument.update).not.toHaveBeenCalled();
      expect(original).toEqual(snapshotOfOriginal);
    });

    it("never overwrites SubjectiveSubmission.typedContent", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);

      expect(prisma.subjectiveSubmission.update).not.toHaveBeenCalled();
      const upsert = capturedUpsert();
      expect(upsert.create).not.toHaveProperty("typedContent");
      expect(upsert.update).not.toHaveProperty("typedContent");
    });

    it("never writes marks, Result or leaderboard data", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);

      expect(prisma.result.update).not.toHaveBeenCalled();
      expect(prisma.aIEvaluation.create).not.toHaveBeenCalled();
    });
  });

  describe("audit", () => {
    it("writes an audit record for a mapping decision", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);

      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: "admin-1",
            actorRole: "ADMIN",
            action: "SUBMISSION_MAPPING_SET",
            entityType: "SubmissionMapping",
          }),
        })
      );
    });
  });

  describe("AI-01C boundary", () => {
    const matchedBlocks = envelope([
      { pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.95, source: "DETERMINISTIC" },
    ]);

    it("returns the current mapping for the latest extraction", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        matchedBlocks,
      } as never);

      const mapping = await getCurrentExtractionMapping("sub-1");
      expect(mapping?.mappingStatus).toBe(MappingStatus.MATCHED);
    });

    it("allows evaluation when the latest extraction is MATCHED and references verify", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        matchedBlocks,
      } as never);

      const result = await assertEligibleForEvaluation("sub-1");
      expect(result.extractionId).toBe("doc-1");
      expect(result.blocks).toHaveLength(1);
    });

    it("blocks evaluation when the latest extraction mapping is AMBIGUOUS", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.AMBIGUOUS,
        matchedBlocks: envelope([]),
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(/AMBIGUOUS/);
    });

    it("blocks evaluation when the latest extraction mapping is UNMATCHED", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.UNMATCHED,
        matchedBlocks: envelope([]),
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(/UNMATCHED/);
    });

    it("does NOT honour an older MATCHED mapping when the newest extraction is AMBIGUOUS", async () => {
      // Newest document is doc-NEW with an AMBIGUOUS mapping; the older
      // doc-OLD row is MATCHED but must not authorise evaluation.
      setSubmission(
        submission({
          documents: [
            { id: "doc-NEW", structuredExtraction: ser({ documentId: "doc-NEW" }) },
            { id: "doc-OLD", structuredExtraction: ser({ documentId: "doc-OLD" }) },
          ],
        })
      );
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-NEW",
        submissionId: "sub-1",
        extractionId: "doc-NEW",
        mappingStatus: MappingStatus.AMBIGUOUS,
        matchedBlocks: envelope([]),
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(/AMBIGUOUS/);
    });

    it("blocks evaluation when no mapping exists for the current extraction", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(/no mapping/i);
    });

    it("blocks evaluation when the stored mapping references an unknown block", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        matchedBlocks: envelope([{ pageNumber: 9, blockIndex: 9, examQuestionId: "eq-1", confidence: 0.9, source: "AI" }]),
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(/verifiable block/i);
    });

    it("halts the AI-01C evaluation job for an AMBIGUOUS handwritten submission", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.AMBIGUOUS,
        matchedBlocks: envelope([]),
      } as never);

      vi.mocked(prisma.evaluationJob.findUnique).mockResolvedValue({
        id: "job-1",
        status: "QUEUED",
        promptVersion: "subjective-v1",
        targetModel: "auto/reasoning",
        submission: {
          id: "sub-1",
          submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
          typedContent: "typed",
          question: null,
          examQuestion: null,
          attempt: { exam: { subject: null, class: null, chapter: null } },
          aiEvaluations: [],
        },
      } as never);
      vi.mocked(prisma.evaluationJob.update).mockResolvedValue({} as never);

      const service = new SubjectiveEvaluationService();
      await expect(service.processEvaluationJob("job-1")).rejects.toThrow(/AMBIGUOUS/);
      expect(prisma.aIEvaluation.create).not.toHaveBeenCalled();
    });

    it("does not block typed submissions that have no mapping", async () => {
      setSubmission(submission({ submissionFormat: SubmissionFormat.TYPED_TEXT }));
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(null as never);

      vi.mocked(prisma.evaluationJob.findUnique).mockResolvedValue({
        id: "job-1",
        status: "QUEUED",
        promptVersion: "subjective-v1",
        targetModel: "auto/reasoning",
        submission: {
          id: "sub-1",
          submissionFormat: SubmissionFormat.TYPED_TEXT,
          typedContent: "typed answer",
          question: null,
          examQuestion: null,
          attempt: { exam: { subject: null, class: null, chapter: null } },
          aiEvaluations: [],
        },
      } as never);
      vi.mocked(prisma.evaluationJob.update).mockResolvedValue({} as never);
      vi.mocked(aiGateway.generateStructured).mockResolvedValue({
        data: {
          proposedMarks: 3,
          maxMarks: 5,
          confidence: 0.9,
          criteriaEvaluations: [],
          deductions: [],
          positiveFeedback: "ok",
          improvementSuggestions: [],
          extractedAnswerSummary: null,
          uncertainties: [],
        },
        rawText: "{}",
        metadata: { provider: "omniroute", model: "auto/reasoning", durationMs: 1, timestamp: new Date() },
      } as never);
      vi.mocked(prisma.aIEvaluation.create).mockResolvedValue({ id: "eval-1" } as never);

      const service = new SubjectiveEvaluationService();
      await expect(service.processEvaluationJob("job-1")).resolves.toBeDefined();
      expect(prisma.aIEvaluation.create).toHaveBeenCalled();
    });
  });

  describe("extraction review", () => {
    it("reports the current extraction, status and eligibility", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        mappingReason: "deterministic",
        matchedBlocks: envelope([]),
      } as never);

      const review = await getExtractionReview("sub-1");
      expect(review).toMatchObject({
        submissionId: "sub-1",
        extractionId: "doc-1",
        extractionAvailable: true,
        mappingStatus: MappingStatus.MATCHED,
        eligibleForEvaluation: true,
        threshold: 0.85,
      });
    });

    it("is not eligible when the current mapping is AMBIGUOUS", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.AMBIGUOUS,
        mappingReason: "ambiguous",
        matchedBlocks: envelope([]),
      } as never);

      const review = await getExtractionReview("sub-1");
      expect(review.eligibleForEvaluation).toBe(false);
    });

    it("reports no extraction when the submission has no documents", async () => {
      setSubmission(submission({ documents: [] }));
      const review = await getExtractionReview("sub-1");
      expect(review.extractionAvailable).toBe(false);
      expect(review.eligibleForEvaluation).toBe(false);
    });
  });

  describe("matchedBlocks envelope contract", () => {
    it("persists the versioned envelope, not a bare array", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);

      const stored = capturedEnvelope();
      expect(stored).not.toBeNull();
      expect(stored).not.toBeInstanceOf(Array);
      expect(stored?.version).toBe(MATCHED_BLOCKS_VERSION);
      expect(Array.isArray(stored?.blocks)).toBe(true);
    });

    it("persists the same envelope on update as on create", async () => {
      setSubmission(submission());
      await matchSubjectiveAnswer("sub-1", ADMIN);

      const call = vi.mocked(prisma.submissionMapping.upsert).mock.calls[0];
      expect(call[0].update?.matchedBlocks).toEqual(call[0].create?.matchedBlocks);
    });

    it("rejects stored JSON that is not the expected envelope shape", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        // Legacy bare array: no version envelope.
        matchedBlocks: [
          { pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.9, source: "AI" },
        ],
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(
        /matched-blocks-v1/
      );
    });

    it("rejects an unknown envelope version", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        matchedBlocks: {
          version: "matched-blocks-v0",
          blocks: [
            { pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.9, source: "AI" },
          ],
        },
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(
        /matched-blocks-v1/
      );
    });

    it("rejects an invalid block record inside a valid envelope", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        // source is missing / invalid, and confidence is out of range.
        matchedBlocks: envelope([{ pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 9 }]),
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(
        /matched-blocks-v1/
      );
    });

    it("rejects corrupt stored JSON that is not an object at all", async () => {
      setSubmission(submission());
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        matchedBlocks: "totally-corrupt",
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(
        /matched-blocks-v1/
      );
    });
  });

  describe("SER documentId integrity", () => {
    it("accepts a SER whose documentId matches the document", async () => {
      setSubmission(submission());
      await expect(matchSubjectiveAnswer("sub-1", ADMIN)).resolves.toBeDefined();
    });

    it("rejects a SER whose documentId points at a different document", async () => {
      setSubmission(
        submission({
          documents: [{ id: "doc-1", structuredExtraction: ser({ documentId: "doc-OTHER" }) }],
        })
      );

      await expect(matchSubjectiveAnswer("sub-1", ADMIN)).rejects.toThrow(/does not match/);
      expect(prisma.submissionMapping.upsert).not.toHaveBeenCalled();
    });

    it("blocks AI-01C eligibility when the SER documentId does not match", async () => {
      setSubmission(
        submission({
          documents: [{ id: "doc-1", structuredExtraction: ser({ documentId: "doc-OTHER" }) }],
        })
      );
      vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue({
        id: "map-1",
        submissionId: "sub-1",
        extractionId: "doc-1",
        mappingStatus: MappingStatus.MATCHED,
        matchedBlocks: envelope([
          { pageNumber: 1, blockIndex: 0, examQuestionId: "eq-1", confidence: 0.9, source: "AI" },
        ]),
      } as never);

      await expect(assertEligibleForEvaluation("sub-1")).rejects.toThrow(/does not match/);
    });
  });

  describe("Matching prompt & response schema normalization", () => {
    it("includes explicit JSON schema keys in buildMatchingUserPrompt and normalizes null arrays", () => {
      const prompt = buildMatchingUserPrompt({
        submissionId: "sub-1",
        extractionId: "doc-1",
        blocks: [
          {
            pageNumber: 1,
            blockIndex: 0,
            text: "Work done is force times displacement",
            bbox: { x: 0, y: 0, width: 100, height: 40 },
            confidence: 0.9,
          },
        ],
        candidates: [
          { examQuestionId: "eq-1", orderNumber: 1, questionText: "Define work", maxMarks: 2 },
        ],
        threshold: 0.85,
      });

      expect(prompt).toContain('"status"');
      expect(prompt).toContain('"assignments"');
      expect(prompt).toContain('"uncertainties"');
      expect(prompt).toContain('"reason"');

      const parsed = questionMatchingResponseSchema.parse({
        status: "UNMATCHED",
        confidence: null,
        reason: null,
        assignments: null,
        uncertainties: null,
      });

      expect(parsed).toEqual({
        status: "UNMATCHED",
        confidence: 0.5,
        reason: "",
        assignments: [],
        uncertainties: [],
      });
    });

    it("includes short_answer ExamQuestions as valid matching candidates", async () => {
      setSubmission(
        submission({
          examQuestionId: "eq-short",
          attempt: {
            examId: "exam-1",
            exam: {
              examQuestions: [
                {
                  id: "eq-short",
                  orderNumber: 1,
                  marks: 3,
                  questionSnapshot: {
                    type: "short_answer",
                    question: { text: "State Ohm's law." },
                  },
                },
              ],
            },
          },
        })
      );

      const res = await matchSubjectiveAnswer("sub-1", ADMIN);
      expect(res.mappingStatus).toBe(MappingStatus.MATCHED);
    });
  });
});
