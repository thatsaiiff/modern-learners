import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getApprovedStudentReceipt } from "@/lib/services/fee.service";
import { renderFeeReceipt } from "@/lib/services/fee-receipt-pdf";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  const student = await getStudentSession();
  if (!student) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const receipt = await getApprovedStudentReceipt(student.studentId, (await params).paymentId);
  if (!receipt) return NextResponse.json({ error: "Approved receipt not found." }, { status: 404 });
  const pdf = await renderFeeReceipt(receipt);
  const filename = receipt.receiptNumber.replace(/[^A-Za-z0-9-]/g, "");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
