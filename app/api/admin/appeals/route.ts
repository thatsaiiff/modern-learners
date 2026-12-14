import { NextRequest, NextResponse } from "next/server";
import { AppealStatus } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import { listAdminAppeals } from "@/lib/services/appeal.service";

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const rawStatus = new URL(req.url).searchParams.get("status")?.toUpperCase();
    const status =
      rawStatus && rawStatus in AppealStatus
        ? (rawStatus as AppealStatus)
        : undefined;

    const appeals = await listAdminAppeals(status);
    return NextResponse.json({ success: true, appeals });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/admin/appeals error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load appeals" },
      { status: 500 }
    );
  }
}
