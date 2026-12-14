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

export function buildVisionUserPrompt(pageNumber: number, documentId?: string): string {
  const resolvedDocId = documentId || "doc-1";
  return `Extract all handwritten content from the document page image provided.
Page Number: ${pageNumber}
Document ID: ${resolvedDocId}

Return strictly valid JSON with EXACTLY these keys:
{
  "schemaVersion": "handwriting-ser-v1",
  "documentId": "${resolvedDocId}",
  "pages": [
    {
      "pageNumber": ${pageNumber},
      "width": 1000,
      "height": 1400,
      "blocks": [
        {
          "type": "paragraph",
          "text": "<transcribed handwritten text or formula>",
          "bbox": { "x": 0, "y": 0, "width": 100, "height": 40 },
          "confidence": 0.95
        }
      ]
    }
  ],
  "plainText": "<all extracted block text joined with spaces>",
  "markdown": "<markdown transcription>",
  "overallConfidence": 0.95
}

Rules:
- Allowed block "type" values: "heading", "paragraph", "math", "table", "list", "unknown".
- Every "confidence" and "overallConfidence" must be a number between 0 and 1.
- Output ONLY valid JSON conforming to the schema above.`;
}
