import { z } from "zod";

const BLOCK_TYPE_ALIASES: Record<
  string,
  "heading" | "paragraph" | "math" | "table" | "list" | "unknown"
> = {
  heading: "heading",
  title: "heading",
  header: "heading",
  subtitle: "heading",
  paragraph: "paragraph",
  text: "paragraph",
  body: "paragraph",
  answer: "paragraph",
  line: "paragraph",
  prose: "paragraph",
  math: "math",
  equation: "math",
  formula: "math",
  latex: "math",
  table: "table",
  grid: "table",
  list: "list",
  bullet: "list",
  bullets: "list",
  numbered: "list",
  unknown: "unknown",
};

function clampConfidence(value: unknown, fallback = 0.85): unknown {
  if (value === undefined || value === null || value === "") return fallback;
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(num)) return value;
  return Math.min(1, Math.max(0, num));
}

function normalizeBbox(value: unknown): unknown {
  if (value === undefined || value === null) {
    return { x: 0, y: 0, width: 100, height: 40 };
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const obj = value as Record<string, unknown>;
  return {
    x: typeof obj.x === "number" && Number.isFinite(obj.x) ? obj.x : 0,
    y: typeof obj.y === "number" && Number.isFinite(obj.y) ? obj.y : 0,
    width: typeof obj.width === "number" && Number.isFinite(obj.width) ? obj.width : 100,
    height: typeof obj.height === "number" && Number.isFinite(obj.height) ? obj.height : 40,
  };
}

function normalizeBlockType(value: unknown): unknown {
  if (value === undefined || value === null) return "paragraph";
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase();
  return BLOCK_TYPE_ALIASES[key] ?? "unknown";
}

export type BoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type BlockType = "heading" | "paragraph" | "math" | "table" | "list" | "unknown";

export type ExtractedBlock = {
  type: BlockType;
  text: string;
  bbox: BoundingBox;
  confidence: number;
};

export type PageExtraction = {
  pageNumber: number;
  width: number;
  height: number;
  blocks: ExtractedBlock[];
};

export type StructuredExtraction = {
  schemaVersion: "handwriting-ser-v1";
  documentId: string;
  pages: PageExtraction[];
  plainText: string;
  markdown: string;
  overallConfidence: number;
};

export const bboxSchema = z.preprocess(
  normalizeBbox,
  z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  })
) as unknown as z.ZodType<BoundingBox>;

export const extractedBlockSchema = z.object({
  type: z.preprocess(
    normalizeBlockType,
    z.enum(["heading", "paragraph", "math", "table", "list", "unknown"])
  ) as unknown as z.ZodType<BlockType>,
  text: z.string(),
  bbox: bboxSchema,
  confidence: z.preprocess(
    (v) => clampConfidence(v, 0.85),
    z.number().min(0).max(1)
  ) as unknown as z.ZodType<number>,
}) as unknown as z.ZodType<ExtractedBlock>;

export const pageExtractionSchema = z.object({
  pageNumber: z.preprocess(
    (v) => (v == null ? 1 : v),
    z.number()
  ) as unknown as z.ZodType<number>,
  width: z.preprocess(
    (v) => (v == null ? 1000 : v),
    z.number()
  ) as unknown as z.ZodType<number>,
  height: z.preprocess(
    (v) => (v == null ? 1400 : v),
    z.number()
  ) as unknown as z.ZodType<number>,
  blocks: z.array(extractedBlockSchema),
}) as unknown as z.ZodType<PageExtraction>;

export const structuredExtractionSchema = z.object({
  schemaVersion: z.preprocess(
    (v) => (v == null || typeof v === "string" ? "handwriting-ser-v1" : v),
    z.literal("handwriting-ser-v1")
  ) as unknown as z.ZodType<"handwriting-ser-v1">,
  documentId: z.preprocess(
    (v) => (v == null ? "" : v),
    z.string()
  ) as unknown as z.ZodType<string>,
  pages: z.array(pageExtractionSchema),
  plainText: z.preprocess(
    (v) => (v == null ? "" : v),
    z.string()
  ) as unknown as z.ZodType<string>,
  markdown: z.preprocess(
    (v) => (v == null ? "" : v),
    z.string()
  ) as unknown as z.ZodType<string>,
  overallConfidence: z.preprocess(
    (v) => clampConfidence(v, 0.85),
    z.number().min(0).max(1)
  ) as unknown as z.ZodType<number>,
}) as unknown as z.ZodType<StructuredExtraction>;
