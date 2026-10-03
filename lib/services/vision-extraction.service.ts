import prisma from "@/lib/prisma";
import { EvaluationJobStatus, Prisma } from "@prisma/client";
import { aiGateway } from "@/lib/ai";
import { MODEL_ROUTES } from "@/lib/ai/config";
import { DocumentStorageService } from "@/lib/services/document-storage.service";
import { buildVisionSystemPrompt, buildVisionUserPrompt, VISION_PROMPT_VERSION } from "@/lib/ai/evaluation/vision-prompts";
import { structuredExtractionSchema } from "@/lib/ai/evaluation/ser-schema";

export async function processVisionExtractionJob(submissionId: string) {
    const submission = await prisma.subjectiveSubmission.findUnique({
        where: { id: submissionId },
        include: { documents: { orderBy: { createdAt: "desc" } } }
    });
    
    if (!submission || submission.documents.length === 0) throw new Error("Submission document not found");
    const doc = submission.documents[0]; // Process latest upload
    
    const job = await prisma.evaluationJob.create({
        data: {
            submissionId,
            status: EvaluationJobStatus.PROCESSING,
            targetModel: MODEL_ROUTES.VISION,
            promptVersion: VISION_PROMPT_VERSION
        }
    });

    try {
        // BLOB-DURABLE STORAGE: read the original through the storage boundary.
        // Never build a filesystem path here — the object may live on another
        // instance entirely.
        const fileBuffer = await DocumentStorageService.readDocument(doc.storageKey);
        if (!fileBuffer) {
            throw new Error("Stored document could not be retrieved for extraction.");
        }
        
        // Prepare pages (Sequential processing as defined)
        const pages = [];
        for (let i = 0; i < doc.pageCount; i++) {
             // In a real implementation we would split pages here. 
             // Currently using entire document for simplicity.
             const response = await aiGateway.generateStructured({
                 messages: [{ role: "user", content: [{ type: "image_url", imageUrl: { url: `data:${doc.mimeType};base64,${fileBuffer.toString('base64')}` } }] }],
                 systemPrompt: buildVisionSystemPrompt(),
                 schema: structuredExtractionSchema,
                 model: MODEL_ROUTES.VISION,
                 promptVersion: VISION_PROMPT_VERSION
             });
             pages.push(response.data.pages[0]);
        }

         // AI-01H immutability invariant: a persisted SER that already has a
         // SubmissionMapping bound to it must never be silently rewritten. The
         // mapping's blockIndex values are positional within the exact SER, so
         // overwriting it would re-point every historical mapping at new content
         // under the same extractionId. Fail closed instead. A re-extraction must
         // create a new SubmissionDocument row explicitly.
         const existingMapping = await prisma.submissionMapping.findFirst({
             where: { extractionId: doc.id },
             select: { id: true }
         });

         if (existingMapping) {
             throw new Error(
                 `Extraction for document "${doc.id}" is immutable: it already has SubmissionMapping "${existingMapping.id}". ` +
                 `Create a new SubmissionDocument to re-extract.`
             );
         }

         await prisma.submissionDocument.update({
            where: { id: doc.id },
            data: {
                structuredExtraction: {
                    schemaVersion: "handwriting-ser-v1",
                    documentId: doc.id,
                    pages,
                    plainText: pages.map(p => p.blocks.map(b => b.text).join(" ")).join("\n"),
                    markdown: "", // AI-01G: No MD yet
                    overallConfidence: pages.reduce((a, b) => a + (b.blocks.reduce((acc, blk) => acc + blk.confidence, 0) / Math.max(1, b.blocks.length)), 0) / Math.max(1, pages.length)
                }
            }
        });

        await prisma.evaluationJob.update({ where: { id: job.id }, data: { status: EvaluationJobStatus.COMPLETED, completedAt: new Date() } });
    } catch (err) {
        await prisma.evaluationJob.update({ where: { id: job.id }, data: { status: EvaluationJobStatus.FAILED, errorMessage: (err as Error).message } });
        throw err;
    }
}
