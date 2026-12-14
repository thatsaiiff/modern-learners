import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { reviewEvaluationAppeal } from "@/lib/services/appeal.service";

const reviewAppealSchema = z.object({
  approved: z.boolean(),
  adjustedMarks: z.number().min(0).optional().nullable(),
  reviewComment: z.string().min(3, "Review comment must be at least 3 characters").max(2000),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id: appealId } = await params;
    const body = await req.json();
    const parsed = reviewAppealSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const appeal = await reviewEvaluationAppeal(
      appealId,
      parsed.data,
      admin.userId,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      message: parsed.data.approved
        ? "Appeal approved and marks updated."
        : "Appeal reviewed and rejected.",
      appeal,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/appeals/:id/review error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to review appeal" },
      { status: 400 }
    );
  }
}
