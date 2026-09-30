import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";

/**
 * Returns the AI-01G Structured Extracted Representation (SER) for a document.
 *
 * The SER is a verbatim transcription of a student's handwriting, so it is
 * protected exactly like the original file in `GET /api/documents/[id]`:
 *   - 401 when no valid admin/teacher or student session is present
 *   - 404 when the document does not exist
 *   - 403 when a student requests a document owned by another student
 *
 * Ownership is derived server-side from the persisted relationship
 * SubmissionDocument -> SubjectiveSubmission -> ExamAttempt -> studentId.
 * It is never taken from a client-supplied identifier.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    const student = await getStudentSession();

    if (!admin && !student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: docId } = await params;

    if (!docId || typeof docId !== "string" || docId.trim().length === 0) {
      return NextResponse.json({ success: false, error: "Document not found" }, { status: 404 });
    }

    // Select only what the response and the ownership check require. Loading the
    // full SubjectiveSubmission would pull unrelated student answer data into a
    // request that is authorized to see the extraction and nothing else.
    const doc = await prisma.submissionDocument.findUnique({
      where: { id: docId },
      select: {
        structuredExtraction: true,
        submission: {
          select: { attempt: { select: { studentId: true } } },
        },
      },
    });

    if (!doc) {
      return NextResponse.json({ success: false, error: "Document not found" }, { status: 404 });
    }

    if (!admin) {
      // An orphaned document with no owning submission cannot be attributed to
      // any student, so it is denied rather than served.
      const ownerStudentId = doc.submission?.attempt?.studentId;

      if (!ownerStudentId || ownerStudentId !== student?.studentId) {
        return NextResponse.json(
          { success: false, error: "Unauthorized access" },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({ success: true, extraction: doc.structuredExtraction });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: (error as Error).message || "Failed to load extraction" },
      { status: 500 }
    );
  }
}
