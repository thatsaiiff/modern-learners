import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { AiGatewayError } from "@/lib/ai/errors";
import { generateExamPaperFromTopicsAndText } from "@/lib/services/exam-ai-generator.service";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const result = await generateExamPaperFromTopicsAndText(body);

    return NextResponse.json({
      success: true,
      htmlContent: result.htmlContent,
      preview: result.preview,
      generatedByModel: result.generatedByModel,
      provider: result.provider,
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message || "Invalid generation parameters." },
        { status: 400 }
      );
    }

    if (error instanceof AiGatewayError) {
      const status = error.code === "RATE_LIMIT_ERROR" ? 429 : 503;
      return NextResponse.json(
        {
          success: false,
          error:
            error.code === "RATE_LIMIT_ERROR"
              ? "AI generation rate limit reached. Wait a moment and try again, or import an HTML file."
              : error.message || "AI generation service temporarily unavailable.",
        },
        { status }
      );
    }

    const err = error as Error;
    console.error("POST /api/exams/generate error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to generate exam paper." },
      { status: 400 }
    );
  }
}
