import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { verifyFeePayment } from "@/lib/services/fee.service";

const verifyFeeSchema = z.object({
  status: z.enum(["VERIFIED", "REJECTED"]),
  notes: z.string().max(1000).optional().nullable(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ paymentId: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { paymentId } = await params;
    const body = await req.json();
    const parsed = verifyFeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const payment = await verifyFeePayment(
      paymentId,
      parsed.data,
      admin.userId,
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      message:
        parsed.data.status === "VERIFIED"
          ? "Fee payment verified."
          : "Fee payment marked as rejected.",
      payment,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/fees/:paymentId/verify error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to verify fee payment" },
      { status: err.message === "Fee payment record not found." ? 404 : 400 }
    );
  }
}
