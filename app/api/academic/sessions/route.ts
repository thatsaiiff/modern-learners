import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getAcademicSessions } from "@/lib/services/academic.service";

/**
 * SECURITY (B6): this route had NO session check.
 *
 * `getAcademicSessions()` returns EVERY `AcademicSession` row with no field
 * projection and no active-only filter, so an anonymous caller could enumerate the
 * institution's full academic history — names, start/end dates and which session
 * is flagged active. The only consumer in the app is the admin-only promotion
 * page, so gating costs nothing.
 */
export async function GET() {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const sessions = await getAcademicSessions();
    return NextResponse.json({ success: true, sessions });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/academic/sessions error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch sessions" },
      { status: 500 }
    );
  }
}
