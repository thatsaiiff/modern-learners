import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";

export async function GET() {
  const user = await getAdminSession();
  if (user?.role !== "ADMIN") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const [count, cash, gatewayReviews] = await Promise.all([
    prisma.feePayment.count({ where: { status: "SUBMITTED" } }),
    prisma.feePayment.count({ where: { status: "SUBMITTED", paymentMethod: "Cash" } }),
    prisma.feeGatewayLink.findMany({
      where: { needsReview: true }, orderBy: { createdAt: "desc" }, take: 50,
      select: { reference: true, paymentId: true, billingMonth: true, student: { select: { name: true } } },
    }),
  ]);
  return NextResponse.json({ count, cash, gatewayReviews }, { headers: { "Cache-Control": "private, no-store" } });
}
