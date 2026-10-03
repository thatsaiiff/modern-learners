import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getClasses } from "@/lib/services/academic.service";

/**
 * SECURITY (B6): this route had NO session check.
 *
 * It returned the entire `Class` model to an anonymous caller. Its sibling
 * `academic/chapters` was already gated with `getAdminSession()`, and the only
 * consumer of this endpoint in the whole app is the admin-only promotion page —
 * so there is no legitimate non-admin caller to preserve. Gated to match the
 * sibling rather than leaving an unauthenticated database read surface.
 */
export async function GET() {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const classes = await getClasses();
    return NextResponse.json({ success: true, classes });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/academic/classes error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch classes" },
      { status: 500 }
    );
  }
}
