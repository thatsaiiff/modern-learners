import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { deleteHomeworkAssignment } from "@/lib/services/homework.service";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    const result = await deleteHomeworkAssignment(id);
    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("DELETE /api/admin/homework/[id] error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete homework assignment" },
      { status: 400 }
    );
  }
}
