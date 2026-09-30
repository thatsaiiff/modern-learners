import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  getSubjectiveReviewBundle,
  ReviewBundleError,
} from "@/lib/services/subjective-review-bundle.service";

/**
 * AI-01I B2 — read-only admin review bundle.
 *
 * ADMIN/TEACHER only. The only input is the submissionId from the URL; no
 * client value participates in resolution, and no evaluationId is accepted, so a
 * client can never use this endpoint to select a superseded evaluation.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ submissionId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { submissionId } = await params;

    if (!submissionId || typeof submissionId !== "string" || submissionId.trim().length === 0) {
      return NextResponse.json({ success: false, error: "Submission not found" }, { status: 404 });
    }

    const bundle = await getSubjectiveReviewBundle(submissionId);

    return NextResponse.json({ success: true, bundle });
  } catch (err) {
    if (err instanceof ReviewBundleError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: 404 }
      );
    }

    console.error("GET /api/admin/submissions/:submissionId/review-bundle error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load subjective review bundle" },
      { status: 500 }
    );
  }
}
