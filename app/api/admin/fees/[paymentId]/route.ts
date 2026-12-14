import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { deleteRejectedFeePayment } from "@/lib/services/fee.service";

export async function DELETE(_: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  const admin = await getAdminSession();
  if (admin?.role !== "ADMIN") return NextResponse.json({ success: false, error: "Admin access required." }, { status: 403 });
  const { paymentId } = await params;
  try {
    await deleteRejectedFeePayment(paymentId, admin.userId);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: "This rejected report could not be deleted. Refresh the ledger." }, { status: 409 });
  }
}
