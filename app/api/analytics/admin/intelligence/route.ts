import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  getInstitutionalIntelligence,
  updateInterventionCase,
  type IntelligenceRange,
  type InterventionStatus,
} from "@/lib/services/institutional-intelligence.service";

const VALID_RANGES: IntelligenceRange[] = ["7d", "30d", "90d", "month", "prev_month", "all"];
const VALID_STATUSES: InterventionStatus[] = [
  "NEW",
  "UNDER_REVIEW",
  "ACTION_PLANNED",
  "PARENT_CONTACTED",
  "MONITORING",
  "RESOLVED",
  "DISMISSED",
];

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const rawRange = sp.get("range") as IntelligenceRange | null;
    const range: IntelligenceRange = rawRange && VALID_RANGES.includes(rawRange) ? rawRange : "all";
    const rawClass = sp.get("classNumber");
    const classNumber = rawClass && /^\d+$/.test(rawClass) ? parseInt(rawClass, 10) : null;
    const rawSubject = sp.get("subjectCode")?.trim() || null;
    const rawPass = sp.get("passingThreshold");
    const passingThreshold =
      rawPass && /^\d+(\.\d+)?$/.test(rawPass) ? Math.min(100, Math.max(1, parseFloat(rawPass))) : 80;

    const data = await getInstitutionalIntelligence({
      range,
      classNumber,
      subjectCode: rawSubject && rawSubject !== "ALL" ? rawSubject : null,
      passingThreshold,
    });

    return NextResponse.json({ success: true, data });
  } catch (err) {
    console.error("GET /api/analytics/admin/intelligence error:", err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load intelligence metrics" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const studentId = String(body.studentId || "").trim();
    const status = String(body.status || "") as InterventionStatus;

    if (!studentId || !VALID_STATUSES.includes(status)) {
      return NextResponse.json({ success: false, error: "Invalid intervention update payload" }, { status: 400 });
    }

    const updated = await updateInterventionCase({
      studentId,
      status,
      note: typeof body.note === "string" ? body.note : undefined,
      followUpDate: typeof body.followUpDate === "string" ? body.followUpDate : undefined,
      actor: { userId: admin.userId, role: admin.role },
    });

    return NextResponse.json({ success: true, updated });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to update intervention" },
      { status: 400 }
    );
  }
}
