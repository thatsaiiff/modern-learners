import { NextRequest, NextResponse } from "next/server";
import { FeePaymentStatus } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import { listAdminFeeRecords } from "@/lib/services/fee.service";

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const rawStatus = searchParams.get("status")?.toUpperCase();
    const status =
      rawStatus && rawStatus in FeePaymentStatus
        ? (rawStatus as FeePaymentStatus)
        : undefined;
    const billingMonth = searchParams.get("billingMonth") || undefined;
    const search = searchParams.get("search") || undefined;
    const rawClassNumber = searchParams.get("classNumber");
    const classNumber = rawClassNumber ? parseInt(rawClassNumber, 10) : undefined;

    const data = await listAdminFeeRecords({
      status,
      billingMonth,
      search,
      classNumber: classNumber && !Number.isNaN(classNumber) ? classNumber : undefined,
    });

    return NextResponse.json({ success: true, ...data });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/admin/fees error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load admin fee records" },
      { status: 500 }
    );
  }
}
