import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminPracticePaperDetail } from "@/lib/services/admin-practice.service";

/**
 * GET /api/admin/practice/papers/[id]
 *
 * Admin detail for one student-created Practice paper.
 *
 * Includes the structured questions WITH answer keys. An admin moderating what
 * students are creating must be able to see what the paper actually contains —
 * that is the whole point of the library. This authority is exclusive to this
 * admin-authorised route and is never reachable from a student session.
 *
 * No archive/mutate verb is exposed here on purpose. Moderating a student paper is
 * a separate decision and is not part of this release; shipping a write path
 * alongside a key-bearing read would widen the blast radius for no benefit.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    if (!id || id.trim().length === 0) {
      return NextResponse.json({ success: false, error: "Practice paper not found" }, { status: 404 });
    }

    const paper = await getAdminPracticePaperDetail(id);
    return NextResponse.json({ success: true, paper });
  } catch (err) {
    if (err instanceof Error && /not found/i.test(err.message)) {
      return NextResponse.json({ success: false, error: "Practice paper not found" }, { status: 404 });
    }
    console.error("GET /api/admin/practice/papers/:id error:", err);
    return NextResponse.json(
      { success: false, error: "Could not load the practice paper" },
      { status: 500 }
    );
  }
}
