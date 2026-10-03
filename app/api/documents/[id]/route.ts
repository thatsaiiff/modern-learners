import { NextRequest, NextResponse } from "next/server";
import { getStudentSession, getAdminSession } from "@/lib/auth/session";
import { DocumentStorageService } from "@/lib/services/document-storage.service";
import prisma from "@/lib/prisma";

/**
 * Controlled, authenticated retrieval of a handwritten submission document.
 *
 * ACCESS POLICY (current release)
 *   STUDENT — may read only a document belonging to their own attempt.
 *   ADMIN   — may read student documents.
 *   TEACHER — REJECTED. Handwritten student documents are not exposed to the
 *             teacher role in this release. Subject/class teacher
 *             authorization is not implemented yet and is deliberately not
 *             approximated here.
 *
 * The role gate is applied HERE, in the application, on top of the object being
 * stored privately. Private storage is a second line of defence, never the
 * authorization decision.
 *
 * BLOB-DURABLE STORAGE
 * The bytes are read through `DocumentStorageService.readDocument`, so the
 * route never touches storage internals: no filesystem path is built, and the
 * private storage key is never returned to the caller.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    const student = await getStudentSession();

    if (!session && !student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    // TEACHER sessions are authenticated but not authorized for handwritten
    // student documents. `getAdminSession` admits ADMIN | TEACHER, so the role
    // must be checked explicitly rather than treating any admin session as
    // sufficient.
    const isAdmin = session?.role === "ADMIN";

    const { id: docId } = await params;
    const doc = await prisma.submissionDocument.findUnique({
      where: { id: docId },
      include: { submission: { include: { attempt: true } } },
    });

    if (!doc) {
      return NextResponse.json({ success: false, error: "Document not found" }, { status: 404 });
    }

    // A TEACHER is refused before any ownership comparison, so this role cannot
    // be distinguished from a non-owner by the response.
    if (!isAdmin && doc.submission.attempt.studentId !== student?.studentId) {
      return NextResponse.json({ success: false, error: "Unauthorized access" }, { status: 403 });
    }

    let fileBuffer: Buffer | null;
    try {
      fileBuffer = await DocumentStorageService.readDocument(doc.storageKey);
    } catch {
      // Never surface storage internals, object keys, or provider errors.
      return NextResponse.json(
        { success: false, error: "Document could not be retrieved" },
        { status: 502 }
      );
    }

    if (!fileBuffer) {
      return NextResponse.json({ success: false, error: "Document not found" }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${doc.originalFilename}"`,
        // Student documents must not be cached by shared proxies/devices.
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to stream document" },
      { status: 500 }
    );
  }
}
