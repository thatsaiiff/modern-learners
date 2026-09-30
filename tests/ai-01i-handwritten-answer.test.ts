import { describe, it, expect, vi, beforeEach } from "vitest";
import { MappingStatus, SubmissionFormat, AttemptStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { aiGateway } from "@/lib/ai";
import {
  resolveHandwrittenAnswer,
  resolveHandwrittenAnswerForEvaluation,
  HandwrittenAnswerError,
} from "@/lib/services/handwritten-answer.service";
import { buildMatchedBlocksEnvelope } from "@/lib/ai/evaluation/matching-types";
import { CLEAR_CONFIDENCE_THRESHOLD, ILLEGIBLE_CONFIDENCE_THRESHOLD } from "@/lib/ai/evaluation/handwritten-types";

vi.mock("@/lib/prisma", () => ({
  default: {
    subjectiveSubmission: { findUnique: vi.fn(), update: vi.fn() },
    submissionMapping: { findUnique: vi.fn(), upsert: vi.fn() },
    submissionDocument: { update: vi.fn() },
  },
}));

vi.mock("@/lib/ai", () => ({
  aiGateway: { generateStructured: vi.fn(), generateText: vi.fn() },
}));

const OWNER_EQ = "eq-own";
const OTHER_EQ = "eq-other";
const THIRD_EQ = "eq-third";

function block(confidence: number, text = "answer text") {
  return { type: "paragraph", text, bbox: { x: 1, y: 2, width: 3, height: 4 }, confidence };
}

/** SER with the given pages. documentId defaults to the current document. */
function ser(pages: Array<{ pageNumber: number; blocks: ReturnType<typeof block>[] }>, documentId = "doc-new") {
  return {
    schemaVersion: "handwriting-ser-v1",
    documentId,
    pages: pages.map((p) => ({ pageNumber: p.pageNumber, width: 612, height: 792, blocks: p.blocks })),
    plainText: "joined",
    markdown: "",
    overallConfidence: 0.9,
  };
}

function rec(
  pageNumber: number,
  blockIndex: number,
  examQuestionId: string,
  confidence = 0.9,
  source: "DETERMINISTIC" | "AI" = "DETERMINISTIC"
) {
  return { pageNumber, blockIndex, examQuestionId, confidence, source };
}

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub-1",
    examQuestionId: OWNER_EQ,
    submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
    typedContent: "TYPED_ANSWER_THAT_MUST_BE_IGNORED",
    documents: [{ id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9)] }]) }],
    attempt: {
      id: "att-1",
      status: AttemptStatus.SUBMITTED,
      exam: { examQuestions: [{ id: OWNER_EQ }, { id: OTHER_EQ }, { id: THIRD_EQ }] },
    },
    ...overrides,
  };
}

function mapping(
  blocks: ReturnType<typeof rec>[],
  status: MappingStatus = MappingStatus.MATCHED,
  overrides: Record<string, unknown> = {}
) {
  return {
    id: "map-1",
    submissionId: "sub-1",
    extractionId: "doc-new",
    mappingStatus: status,
    mappingReason: "reason",
    matchedBlocks: buildMatchedBlocksEnvelope(blocks),
    ...overrides,
  };
}

function setSubmission(value: unknown) {
  vi.mocked(prisma.subjectiveSubmission.findUnique).mockResolvedValue(value as never);
}
function setMapping(value: unknown) {
  vi.mocked(prisma.submissionMapping.findUnique).mockResolvedValue(value as never);
}

/** Current document carrying two blocks, for multi-block confidence scenarios. */
function setTwoBlockSer() {
  setSubmission(
    submission({
      documents: [
        { id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9, "A"), block(0.9, "B")] }]) },
      ],
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setSubmission(submission());
  setMapping(mapping([rec(1, 0, OWNER_EQ)]));
});

describe("AI-01I Step D — resolver happy paths", () => {
  it("D1: resolves a valid single-page answer", async () => {
    const r = await resolveHandwrittenAnswer("sub-1");

    expect(r).toMatchObject({
      submissionId: "sub-1",
      examQuestionId: OWNER_EQ,
      extractionId: "doc-new",
      mappingId: "map-1",
      blockCount: 1,
      legibility: "CLEAR",
    });
    expect(r.text).toBe("answer text");
    expect(r.blocks[0]).toMatchObject({ pageNumber: 1, blockIndex: 0, confidence: 0.9, source: "DETERMINISTIC" });
    expect(r.blocks[0].bbox).toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });

  it("D2/D7: resolves a multi-page answer across pages", async () => {
    setSubmission(
      submission({
        documents: [
          {
            id: "doc-new",
            structuredExtraction: ser([
              { pageNumber: 1, blocks: [block(0.9, "page one")] },
              { pageNumber: 2, blocks: [block(0.9, "page two")] },
            ]),
          },
        ],
      })
    );
    setMapping(mapping([rec(2, 0, OWNER_EQ), rec(1, 0, OWNER_EQ)]));

    const r = await resolveHandwrittenAnswer("sub-1");

    expect(r.blockCount).toBe(2);
    expect(r.text).toBe("page one\npage two");
    expect(r.blocks.map((b) => b.pageNumber)).toEqual([1, 2]);
  });

  it("D3/D20: orders blocks by pageNumber then blockIndex regardless of input order", async () => {
    setSubmission(
      submission({
        documents: [
          {
            id: "doc-new",
            structuredExtraction: ser([
              {
                pageNumber: 1,
                blocks: [block(0.9, "p1b0"), block(0.9, "p1b1"), block(0.9, "p1b2")],
              },
              { pageNumber: 2, blocks: [block(0.9, "p2b0")] },
            ]),
          },
        ],
      })
    );
    // Deliberately reversed and interleaved.
    setMapping(mapping([rec(2, 0, OWNER_EQ), rec(1, 2, OWNER_EQ), rec(1, 0, OWNER_EQ), rec(1, 1, OWNER_EQ)]));

    const r = await resolveHandwrittenAnswer("sub-1");

    expect(r.text).toBe("p1b0\np1b1\np1b2\np2b0");
    expect(r.blocks.map((b) => [b.pageNumber, b.blockIndex])).toEqual([
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 0],
    ]);
  });

  it("D4/D5: filters to this question when the document maps several questions", async () => {
    setSubmission(
      submission({
        documents: [
          {
            id: "doc-new",
            structuredExtraction: ser([
              {
                pageNumber: 1,
                blocks: [block(0.9, "MINE"), block(0.9, "THEIRS"), block(0.9, "ALSO-MINE")],
              },
            ]),
          },
        ],
      })
    );
    setMapping(mapping([rec(1, 0, OWNER_EQ), rec(1, 1, OTHER_EQ), rec(1, 2, OWNER_EQ)]));

    const r = await resolveHandwrittenAnswer("sub-1");

    expect(r.text).toBe("MINE\nALSO-MINE");
    expect(r.blocks).toHaveLength(2);
    expect(r.blocks.every((b) => b.bbox !== undefined)).toBe(true);
  });

  it("preserves verbatim block text without trimming or rewording", async () => {
    const raw = "  W = F \\cdot s  ";
    setSubmission(
      submission({
        documents: [{ id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9, raw)] }]) }],
      })
    );
    setMapping(mapping([rec(1, 0, OWNER_EQ)]));

    const r = await resolveHandwrittenAnswer("sub-1");
    expect(r.text).toBe(raw);
  });

  it("D15: CLEAR when every block is at or above 0.70", async () => {
    setTwoBlockSer();
    setMapping(mapping([rec(1, 0, OWNER_EQ, CLEAR_CONFIDENCE_THRESHOLD), rec(1, 1, OWNER_EQ, 0.99)]));
    const r = await resolveHandwrittenAnswer("sub-1");
    expect(r.legibility).toBe("CLEAR");
    expect(r.legibilityReason).toContain(String(CLEAR_CONFIDENCE_THRESHOLD));
  });

  it("D16: DEGRADED when the minimum is 0.40-<0.70", async () => {
    setTwoBlockSer();
    setMapping(mapping([rec(1, 0, OWNER_EQ, 0.95), rec(1, 1, OWNER_EQ, 0.5)]));
    const r = await resolveHandwrittenAnswer("sub-1");
    expect(r.legibility).toBe("DEGRADED");
    expect(r.legibilityReason).toContain("0.5");
  });

  it("D17: ILLEGIBLE when a block falls below 0.40", async () => {
    setTwoBlockSer();
    setMapping(mapping([rec(1, 0, OWNER_EQ, 0.9), rec(1, 1, OWNER_EQ, ILLEGIBLE_CONFIDENCE_THRESHOLD - 0.01)]));
    const r = await resolveHandwrittenAnswer("sub-1");
    expect(r.legibility).toBe("ILLEGIBLE");
  });

  it("D18: ILLEGIBLE when the assembled text is blank", async () => {
    setSubmission(
      submission({
        documents: [{ id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.99, "   ")] }]) }],
      })
    );
    const r = await resolveHandwrittenAnswer("sub-1");
    expect(r.legibility).toBe("ILLEGIBLE");
    expect(r.legibilityReason).toMatch(/no readable text/i);
  });

  it("D26: resolves a SUBMITTED attempt (evaluation legitimately happens post-submit)", async () => {
    setSubmission(submission({ attempt: { ...(submission().attempt as object), status: AttemptStatus.SUBMITTED } }));
    await expect(resolveHandwrittenAnswer("sub-1")).resolves.toBeDefined();
  });

  it("D26: resolves an AUTO_SUBMITTED attempt for the same reason", async () => {
    setSubmission(submission({ attempt: { ...(submission().attempt as object), status: AttemptStatus.AUTO_SUBMITTED } }));
    await expect(resolveHandwrittenAnswer("sub-1")).resolves.toBeDefined();
  });
});

describe("AI-01I Step D — hard-fail cases", () => {
  it("missing submission", async () => {
    setSubmission(null);
    await expect(resolveHandwrittenAnswer("nope")).rejects.toThrow(HandwrittenAnswerError);
  });

  it("submission with no examQuestion binding", async () => {
    setSubmission(submission({ examQuestionId: null }));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/not bound to an exam question/);
  });

  it("submission that is not a handwritten document", async () => {
    setSubmission(submission({ submissionFormat: SubmissionFormat.TYPED_TEXT }));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/not a handwritten/);
  });

  it("D14 / no document at all", async () => {
    setSubmission(submission({ documents: [] }));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/no uploaded document/);
  });

  it("no SER on the current document", async () => {
    setSubmission(submission({ documents: [{ id: "doc-new", structuredExtraction: null }] }));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/no structured extraction/);
  });

  it("malformed SER", async () => {
    setSubmission(submission({ documents: [{ id: "doc-new", structuredExtraction: { pages: "nope" } }] }));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/handwriting-ser-v1/);
  });

  it("D13: SER documentId mismatch hard-fails", async () => {
    setSubmission(
      submission({
        documents: [
          { id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9)] }], "doc-somewhere-else") },
        ],
      })
    );
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/does not match/);
  });

  it("D6: missing mapping hard-fails", async () => {
    setMapping(null);
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/no mapping for its current extraction/);
  });

  it("D7: AMBIGUOUS mapping hard-fails and never falls back", async () => {
    setMapping(mapping([], MappingStatus.AMBIGUOUS));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/AMBIGUOUS, not MATCHED/);
  });

  it("D8: UNMATCHED mapping hard-fails and never falls back", async () => {
    setMapping(mapping([], MappingStatus.UNMATCHED));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/UNMATCHED, not MATCHED/);
  });

  it("D24: a mapping bound to an older extraction is refused", async () => {
    setMapping(mapping([rec(1, 0, OWNER_EQ)], MappingStatus.MATCHED, { extractionId: "doc-old" }));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/not the current extraction/);
  });

  it("D9: malformed matchedBlocks envelope hard-fails", async () => {
    setMapping({ ...mapping([rec(1, 0, OWNER_EQ)]), matchedBlocks: [{ pageNumber: 1, blockIndex: 0 }] });
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/matched-blocks-v1/);
  });

  it("D9b: wrong envelope version hard-fails", async () => {
    setMapping({
      ...mapping([rec(1, 0, OWNER_EQ)]),
      matchedBlocks: { version: "matched-blocks-v0", blocks: [rec(1, 0, OWNER_EQ)] },
    });
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/matched-blocks-v1/);
  });

  it("D9c: invalid block record (missing source) hard-fails", async () => {
    setMapping({
      ...mapping([rec(1, 0, OWNER_EQ)]),
      matchedBlocks: { version: "matched-blocks-v1", blocks: [{ pageNumber: 1, blockIndex: 0, examQuestionId: OWNER_EQ, confidence: 0.9 }] },
    });
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/matched-blocks-v1/);
  });

  it("D10: block referencing a page absent from the SER hard-fails", async () => {
    setMapping(mapping([rec(9, 0, OWNER_EQ)]));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/absent from the current extraction/);
  });

  it("D11: block referencing a missing blockIndex hard-fails", async () => {
    setMapping(mapping([rec(1, 7, OWNER_EQ)]));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/absent from the current extraction/);
  });

  it("D12: a forged examQuestionId not on this exam hard-fails", async () => {
    setMapping(mapping([rec(1, 0, "eq-does-not-exist")]));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/does not belong to this exam/);
  });

  it("D14: no blocks for this question hard-fails instead of returning empty text", async () => {
    setMapping(mapping([rec(1, 0, OTHER_EQ)]));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/contains no blocks for examQuestionId/);
  });

  it("rejects duplicate block references rather than duplicating answer text", async () => {
    setMapping(mapping([rec(1, 0, OWNER_EQ), rec(1, 0, OWNER_EQ)]));
    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/more than once/);
  });

  it("D17/18: evaluation entry point refuses an ILLEGIBLE answer", async () => {
    setMapping(mapping([rec(1, 0, OWNER_EQ, 0.1)]));
    await expect(resolveHandwrittenAnswerForEvaluation("sub-1")).rejects.toThrow(/ILLEGIBLE/);
  });
});

describe("AI-01I Step D — isolation guarantees", () => {
  it("D19: never uses typedContent", async () => {
    setSubmission(
      submission({
        typedContent: "SHOULD NEVER APPEAR",
        documents: [{ id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9, "FROM_SER")] }]) }],
      })
    );
    setMapping(mapping([rec(1, 0, OWNER_EQ)]));

    const r = await resolveHandwrittenAnswer("sub-1");

    expect(r.text).toBe("FROM_SER");
    expect(r.text).not.toContain("SHOULD NEVER APPEAR");
    expect(JSON.stringify(r)).not.toContain("TYPED_ANSWER_THAT_MUST_BE_IGNORED");
  });

  it("D21: performs no writes of any kind", async () => {
    await resolveHandwrittenAnswer("sub-1");

    expect(prisma.subjectiveSubmission.update).not.toHaveBeenCalled();
    expect(prisma.submissionMapping.upsert).not.toHaveBeenCalled();
    expect(prisma.submissionDocument.update).not.toHaveBeenCalled();
  });

  it("D22: never calls the AI gateway", async () => {
    await resolveHandwrittenAnswer("sub-1");

    expect(aiGateway.generateStructured).not.toHaveBeenCalled();
    expect(aiGateway.generateText).not.toHaveBeenCalled();
  });

  it("does not create evaluation jobs, evaluations or reviews", async () => {
    await resolveHandwrittenAnswer("sub-1");

    expect((prisma as any).evaluationJob).toBeUndefined();
    expect((prisma as any).aIEvaluation).toBeUndefined();
    expect((prisma as any).teacherEvaluationReview).toBeUndefined();
    expect((prisma as any).result).toBeUndefined();
  });

  it("D23: uses the newest document as the current extraction", async () => {
    // Prisma returns documents ordered createdAt DESC, so newest comes first.
    setSubmission(
      submission({
        documents: [
          { id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9, "CURRENT")] }], "doc-new") },
          { id: "doc-MIDDLE", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9)] }], "doc-MIDDLE") },
          { id: "doc-OLDEST", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9)] }], "doc-OLDEST") },
        ],
      })
    );
    setMapping(mapping([rec(1, 0, OWNER_EQ)]));

    const r = await resolveHandwrittenAnswer("sub-1");

    expect(r.extractionId).toBe("doc-new");
    expect(r.text).toBe("CURRENT");
  });

  it("D24b: an older MATCHED mapping cannot authorise the newer extraction", async () => {
    setSubmission(
      submission({
        documents: [
          { id: "doc-new", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9, "NEW")] }], "doc-new") },
          { id: "doc-old", structuredExtraction: ser([{ pageNumber: 1, blocks: [block(0.9, "OLD")] }], "doc-old") },
        ],
      })
    );
    // getCurrentExtractionMapping resolves against the newest document, so an
    // older MATCHED row simply is not found.
    setMapping(null);

    await expect(resolveHandwrittenAnswer("sub-1")).rejects.toThrow(/no mapping for its current extraction/);
  });
});
