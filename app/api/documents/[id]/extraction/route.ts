import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";

/**
 * Returns the AI-01G Structured Extracted Representation (SER) for a document.
 *
 * The SER is a verbatim transcription of a student's handwriting, so it is
 * protected EXACTLY like the original file in `GET /api/documents/[id]`:
 *   - 401 when no valid admin or student session is present
 *   - 404 when the document does not exist
 *   - 403 for a TEACHER, and for a student who does not own the document
 *
 * AUTHORIZATION PARITY (the SER is not a lesser artifact than the original):
 * `getAdminSession()` admits ADMIN *and* TEACHER, so admission alone is not
 * authorization. TEACHER is demoted to non-authorized exactly as the sibling
 * route does, because the standing rule is that a teacher must not be able to
 * reach a student's handwritten submission merely by being able to read other
 * academic records. Subject-teacher authorization is a separate, future feature.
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
    const adminSession = await getAdminSession();
    const student = await getStudentSession();

    if (!adminSession && !student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    // Same demotion the sibling document route performs. A teacher session must
    // not read the transcription of a student's handwriting.
    const isAdmin = adminSession?.role === "ADMIN";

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

    if (!isAdmin) {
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

    return NextResponse.json(
      { success: true, extraction: doc.structuredExtraction },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error: unknown) {
    // Never surface a raw error message: it can carry a DSN, hostname, or other
    // infrastructure detail. Matches the sibling document route's handling.
    console.error("Extraction read failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load extraction" },
      { status: 500 }
    );
  }
}
