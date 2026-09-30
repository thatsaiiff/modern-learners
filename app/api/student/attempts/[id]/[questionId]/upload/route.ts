import { NextRequest, NextResponse } from "next/server";
import { SubmissionFormat } from "@prisma/client";
import { getStudentSession } from "@/lib/auth/session";
import { DocumentStorageService, MAX_FILE_SIZE } from "@/lib/services/document-storage.service";
import prisma from "@/lib/prisma";
import { logAudit } from "@/lib/services/audit.service";

/**
 * AI-01I Step C — handwritten submission lifecycle, upload leg.
 *
 * Establishes the root record the whole handwritten pipeline was missing: the
 * SubjectiveSubmission for this attempt/question is created (or reused) and
 * marked HANDWRITTEN_DOCUMENT, then the private original is stored as a
 * SubmissionDocument.
 *
 * Ownership is derived from the verified student session and the persisted
 * ExamAttempt, never from the request. typedContent is deliberately left unset:
 * a handwritten answer's text is produced by AI-01G extraction plus AI-01H
 * mapping, never by a client. No marks, Result or evaluation are touched here.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> }
) {
  try {
    const student = await getStudentSession();
    if (!student) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const { id: attemptId, questionId: examQuestionId } = await params;

    const attempt = await prisma.examAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt) return NextResponse.json({ success: false, error: "Attempt not found" }, { status: 404 });
    if (attempt.studentId !== student.studentId) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });

    // The examQuestionId must actually belong to THIS attempt. Without this check
    // a student could attach a document to any question on any exam.
    const attemptQuestion = await prisma.attemptQuestion.findFirst({
      where: { attemptId, examQuestionId },
      select: { id: true },
    });
    if (!attemptQuestion) {
      return NextResponse.json(
        { success: false, error: "Question does not belong to this attempt" },
        { status: 404 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file || file.size === 0) return NextResponse.json({ success: false, error: "Missing or empty file" }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) return NextResponse.json({ success: false, error: "File too large" }, { status: 413 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = DocumentStorageService.detectMimeType(buffer);
    if (!detectedMime) return NextResponse.json({ success: false, error: "Unsupported document format" }, { status: 415 });
    if (!DocumentStorageService.validateFile(buffer, detectedMime)) return NextResponse.json({ success: false, error: "Invalid file content" }, { status: 415 });

    const storageKey = DocumentStorageService.generateStorageKey(student.studentId, attemptId, file.name);
    let doc;
    try {
      await DocumentStorageService.saveDocument(buffer, storageKey);
      const preprocessed = await DocumentStorageService.preprocess(buffer, detectedMime, storageKey);

      // Create or reuse the SubjectiveSubmission for this attempt/question. The
      // compound unique added in AI-01I Step B makes this idempotent and
      // prevents duplicate submissions for the same question.
      const submission = await prisma.subjectiveSubmission.upsert({
        where: { attemptId_examQuestionId: { attemptId, examQuestionId } },
        create: {
          attemptId,
          examQuestionId,
          submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
          // typedContent intentionally omitted: it stays NULL for handwritten.
        },
        update: {
          // A later upload re-asserts the handwritten format. Any pre-existing
          // typedContent is left untouched so the original record stays auditable.
          submissionFormat: SubmissionFormat.HANDWRITTEN_DOCUMENT,
        },
        select: { id: true },
      });

      doc = await prisma.submissionDocument.create({
        data: {
          submissionId: submission.id,
          originalFilename: file.name,
          storageKey,
          mimeType: detectedMime,
          fileSizeBytes: buffer.length,
          pageCount: preprocessed.pageCount,
        }
      });

      await logAudit({
        actorId: student.studentId,
        actorRole: "STUDENT",
        action: "DOCUMENT_UPLOADED",
        entityType: "SubmissionDocument",
        entityId: doc.id,
      });
    } catch (err) {
      await DocumentStorageService.removeDocument(storageKey);
      throw err;
    }

    return NextResponse.json({
      success: true,
      document: {
        id: doc.id,
        filename: doc.originalFilename,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        pageCount: doc.pageCount,
        createdAt: doc.createdAt,
        // The private storageKey is never exposed in the response.
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}
