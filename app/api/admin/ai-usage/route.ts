import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  getAdminAiUsageAnalytics,
  updateAiQuotaConfig,
} from "@/lib/services/ai-quota.service";

export async function GET() {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const data = await getAdminAiUsageAnalytics();
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/admin/ai-usage error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load AI usage analytics" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const updated = await updateAiQuotaConfig(
      body,
      { userId: admin.userId, role: admin.role },
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({ success: true, config: updated });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PUT /api/admin/ai-usage error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save AI quota configuration" },
      { status: 400 }
    );
  }
}
