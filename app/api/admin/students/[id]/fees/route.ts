import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import {
  getAdminStudentFeeDetail,
  updateStudentFeeConfig,
} from "@/lib/services/fee.service";

const updateFeeConfigSchema = z.object({
  monthlyFeeAmount: z.number().min(0).optional().nullable(),
  feesActive: z.boolean().optional(),
  feeNotes: z.string().max(1000).optional().nullable(),
  feeStartDate: z.string().optional().nullable(),
});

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
    const detail = await getAdminStudentFeeDetail(id);
    return NextResponse.json({ success: true, ...detail });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/admin/students/:id/fees error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load student fee details" },
      { status: err.message === "Student not found." ? 404 : 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const parsed = updateFeeConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const feeConfig = await updateStudentFeeConfig(
      id,
      parsed.data,
      { userId: admin.userId, role: admin.role },
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      message: "Student fee configuration updated.",
      feeConfig,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/admin/students/:id/fees error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update student fee config" },
      { status: err.message === "Student not found." ? 404 : 400 }
    );
  }
}
