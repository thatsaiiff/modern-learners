import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  importPracticePaperFromHtml,
  listPracticePapersForStudent,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";

/** Untrusted HTML is size-capped before parsing. */
const MAX_HTML_BYTES = 4 * 1024 * 1024;

const importSchema = z.object({
  htmlContent: z.string().min(1, "HTML content is required"),
});

function statusForImportError(error: PracticeImportError): number {
  switch (error.code) {
    case "FORBIDDEN":
      return 403;
    case "PAPER_NOT_FOUND":
      return 404;
    case "UNSUPPORTED":
      return 400;
    case "EMPTY_PAPER":
    case "INVALID_PAPER":
    default:
      return 400;
  }
}

/**
 * GET — the authenticated student's own practice papers.
 *
 * Scoped by ownerStudentId inside the service, so another student's PRIVATE paper
 * is never returned. Response contains safe metadata only: no questionSnapshot,
 * no answer keys, no rubrics.
 */
export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const papers = await listPracticePapersForStudent(student.studentId);

    return NextResponse.json({ success: true, papers });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/practice/papers error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch practice papers" },
      { status: 500 }
    );
  }
}

/**
 * POST — import a practice paper from uploaded HTML.
 *
 * Uses the repository's established import convention (JSON body carrying
 * `htmlContent`, produced by the client-side FileReader in
 * app/admin/exams/import/page.tsx). The owner is taken from the session, never
 * from the request body.
 */
export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = importSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    if (Buffer.byteLength(parsed.data.htmlContent, "utf8") > MAX_HTML_BYTES) {
      return NextResponse.json(
        { success: false, error: "Practice paper file is too large (max 4 MB)." },
        { status: 413 }
      );
    }

    const result = await importPracticePaperFromHtml({
      htmlContent: parsed.data.htmlContent,
      studentId: student.studentId,
      studentClassId: student.classId ?? null,
      ipAddress: req.headers.get("x-forwarded-for") || undefined,
    });

    return NextResponse.json(
      {
        success: true,
        paper: result.paper,
        questionsCount: result.questionsCount,
        warnings: result.warnings,
        // B6.3.1: the per-question exclusion report, so nothing is dropped silently.
        excluded: result.excluded,
        message:
          `Practice paper "${result.paper.title}" (${result.paper.practiceCode}) imported with ` +
          `${result.questionsCount} question(s)` +
          (result.excluded.length > 0
            ? `. ${result.excluded.length} question(s) were skipped — see the excluded report.`
            : "."),
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof PracticeImportError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: statusForImportError(error) }
      );
    }

    const err = error as Error;
    console.error("POST /api/practice/papers error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to import practice paper" },
      { status: 500 }
    );
  }
}
