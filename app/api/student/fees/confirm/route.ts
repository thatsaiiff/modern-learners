import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { confirmStudentFeePayment } from "@/lib/services/fee.service";

const confirmFeeSchema = z.object({
  billingMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "billingMonth must be in YYYY-MM format"),
  utrReference: z.string().max(100).optional().nullable(),
  paymentMethod: z.string().max(50).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = confirmFeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const receipt = await confirmStudentFeePayment(
      student.studentId,
      parsed.data,
      new Date(),
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      message: "Payment reported. Your receipt will be available after approval.",
      receipt,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/fees/confirm error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to confirm fee payment" },
      { status: 400 }
    );
  }
}
