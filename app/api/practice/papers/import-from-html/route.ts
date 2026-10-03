import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import {
  detectPracticeQuestionsFromHtml,
  DETECTABLE_PRACTICE_TYPES,
} from "@/lib/services/practice-import-detection.service";
import {
  createPracticePaperFromResolved,
  type ResolvedImportQuestion,
} from "@/lib/services/practice-import.service";
import { PracticeImportError } from "@/lib/services/practice-paper.service";

/**
 * P2d — student HTML Practice import.
 *
 * POST — the two-step flow in one endpoint, discriminated by `mode`:
 *
 *   preview  parse + classify, persist nothing. Returns every question with its
 *            detected type, or an explicit AMBIGUOUS verdict with candidates and a
 *            reason the UI can show.
 *   create   persist the student's RESOLVED questions.
 *
 * The split matters because detection must never guess. The preview tells the
 * student exactly which questions are undetermined; the create step refuses to run
 * until they have chosen, so an unresolvable question cannot reach storage.
 *
 * The owner is taken from the session, never from the request body.
 */

/** Untrusted HTML is size-capped before it is ever parsed. */
const MAX_HTML_BYTES = 4 * 1024 * 1024;

const previewSchema = z.object({
  mode: z.literal("preview"),
  htmlContent: z.string().min(1, "HTML content is required"),
});

const createSchema = z.object({
  mode: z.literal("create"),
  title: z.string().min(1, "Title is required").max(200),
  durationMinutes: z.number().int().min(1).max(300),
  questions: z
    .array(
      z.object({
        text: z.string().min(1, "Question text is required"),
        // Resolved by the student; must be one the detector can emit.
        type: z.enum(DETECTABLE_PRACTICE_TYPES),
        marks: z.number().int().positive().max(100),
        options: z
          .array(
            z.object({
              key: z.string().min(1),
              text: z.string().min(1),
              correct: z.boolean(),
            })
          )
          .max(26)
          .optional(),
        acceptedAnswers: z.array(z.string().min(1)).max(20).optional(),
      })
    )
    .min(1, "A paper needs at least one question")
    .max(200),
});

const bodySchema = z.discriminatedUnion("mode", [previewSchema, createSchema]);

function statusForImportError(error: PracticeImportError): number {
  switch (error.code) {
    case "FORBIDDEN":
      return 403;
    case "PAPER_NOT_FOUND":
      return 404;
    default:
      return 400;
  }
}

export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const raw = await req.json();
    const parsed = bodySchema.safeParse(raw);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    // ── preview ───────────────────────────────────────────────────────────────
    if (parsed.data.mode === "preview") {
      const { htmlContent } = parsed.data;

      if (Buffer.byteLength(htmlContent, "utf8") > MAX_HTML_BYTES) {
        return NextResponse.json(
          { success: false, error: "Practice paper file is too large (max 4 MB)." },
          { status: 413 }
        );
      }

      // Pure, synchronous, no persistence. Hostile input cannot reach the database
      // from here at all.
      const result = detectPracticeQuestionsFromHtml(htmlContent);

      const ambiguous = result.questions
        .filter((q) => q.detected.kind === "ambiguous")
        .map((q) => ({
          index: q.index,
          candidates:
            q.detected.kind === "ambiguous" ? q.detected.candidates : [],
          reason: q.detected.kind === "ambiguous" ? q.detected.reason : "",
        }));

      return NextResponse.json({
        success: true,
        title: result.title,
        questions: result.questions,
        warnings: result.warnings,
        // Surfaced separately so the UI can block the create button and point at
        // the exact questions needing a decision, rather than showing a wall of
        // warnings the student has to triage themselves.
        ambiguousCount: ambiguous.length,
        ambiguous,
        canCreate: result.questions.length > 0,
        message:
          ambiguous.length === 0
            ? `Detected ${result.questions.length} question(s).`
            : `${ambiguous.length} question(s) need your decision before this paper can be saved.`,
      });
    }

    // ── create ────────────────────────────────────────────────────────────────
    const { title, durationMinutes, questions } = parsed.data;

    const result = await createPracticePaperFromResolved({
      title,
      durationMinutes,
      questions: questions as ResolvedImportQuestion[],
      studentId: student.studentId,
      studentClassId: student.classId ?? null,
      ipAddress: req.headers.get("x-forwarded-for") || undefined,
    });

    return NextResponse.json(
      {
        success: true,
        paper: result.paper,
        questionsCount: result.questionsCount,
        message:
          `Practice paper "${result.paper.title}" (${result.paper.practiceCode}) created with ` +
          `${result.questionsCount} question(s).`,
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
    console.error("POST /api/practice/papers/import-from-html error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to import practice paper" },
      { status: 500 }
    );
  }
}