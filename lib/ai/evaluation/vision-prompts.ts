export const VISION_PROMPT_VERSION = "vision-extraction-v1";

export function buildVisionSystemPrompt(): string {
  return `You are an expert handwritten text extraction system. Your task is to extract structured content from images of handwritten documents.

INSTRUCTIONS:
1. Extract all text, mathematical formulas, tables, and lists accurately.
2. Maintain the spatial layout of content using the provided bounding box format.
3. If handwriting is unclear, unreadable, or ambiguous, mark the content specifically as "UNCERTAIN" rather than hallucinating text.
4. Output ONLY valid JSON conforming to the requested schema.
5. Do NOT perform any grading, mark assignment, or rubric evaluation. Focus solely on faithful transcription and layout preservation.`;
}

export function buildVisionUserPrompt(pageNumber: number): string {
    return `Extract content from the document page image provided.
Page Number: ${pageNumber}

Please return the content as a structured JSON object according to the Handwriting SER schema.`;
}
