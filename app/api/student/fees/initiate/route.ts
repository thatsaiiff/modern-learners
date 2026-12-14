import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { initiateStudentFeePayment } from "@/lib/services/fee.service";

const initiateFeeSchema = z.object({
  billingMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "billingMonth must be in YYYY-MM format"),
});

export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = initiateFeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const payment = await initiateStudentFeePayment(
      student.studentId,
      parsed.data.billingMonth
    );

    return NextResponse.json({ success: true, payment });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/fees/initiate error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to initiate fee payment" },
      { status: 400 }
    );
  }
}
