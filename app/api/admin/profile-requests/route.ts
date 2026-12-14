import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  getProfileAutoApproveSetting,
  listPendingProfileRequests,
  resolveProfileRequest,
  setProfileAutoApproveSetting,
} from "@/lib/services/profile-request.service";

export async function GET() {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const [requests, autoApprove] = await Promise.all([
      listPendingProfileRequests(),
      getProfileAutoApproveSetting(),
    ]);
    return NextResponse.json({ success: true, requests, autoApprove });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load profile requests" },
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
    const ip = req.headers.get("x-forwarded-for") || undefined;

    if (typeof body.autoApprove === "boolean") {
      const enabled = await setProfileAutoApproveSetting(
        body.autoApprove,
        { userId: admin.userId, role: admin.role },
        ip
      );
      return NextResponse.json({ success: true, autoApprove: enabled });
    }

    if (typeof body.requestId === "string" && (body.decision === "APPROVE" || body.decision === "REJECT")) {
      const res = await resolveProfileRequest(
        body.requestId,
        body.decision,
        { userId: admin.userId, role: admin.role },
        ip
      );
      return NextResponse.json({ success: true, ...res });
    }

    return NextResponse.json({ success: false, error: "Invalid request payload" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to process request" },
      { status: 400 }
    );
  }
}
