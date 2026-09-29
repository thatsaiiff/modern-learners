import { z } from "zod";

export const bboxSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

export const extractedBlockSchema = z.object({
  type: z.enum(["heading", "paragraph", "math", "table", "list", "unknown"]),
  text: z.string(),
  bbox: bboxSchema,
  confidence: z.number().min(0).max(1),
});

export const pageExtractionSchema = z.object({
  pageNumber: z.number(),
  width: z.number(),
  height: z.number(),
  blocks: z.array(extractedBlockSchema),
});

export const structuredExtractionSchema = z.object({
  schemaVersion: z.literal("handwriting-ser-v1"),
  documentId: z.string(),
  pages: z.array(pageExtractionSchema),
  plainText: z.string(),
  markdown: z.string(),
  overallConfidence: z.number().min(0).max(1),
});

export type StructuredExtraction = z.infer<typeof structuredExtractionSchema>;
