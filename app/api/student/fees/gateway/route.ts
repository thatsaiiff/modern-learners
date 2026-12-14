import { NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { createFeeCheckout } from "@/lib/services/fee-gateway.service";

export async function POST(req: Request) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const body = z.object({ billingMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ success: false, error: "Invalid billing month." }, { status: 400 });
  try {
    const checkoutUrl = await createFeeCheckout(student.studentId, body.data.billingMonth);
    return NextResponse.json({ success: true, checkoutUrl });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Checkout unavailable." }, { status: 409 });
  }
}
