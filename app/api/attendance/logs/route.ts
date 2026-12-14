import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AttendanceMethod, AttendanceStatus } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import {
  correctAttendanceRecord,
  getDateWiseAttendanceLogs,
} from "@/lib/services/attendance.service";

const correctSchema = z.object({
  recordId: z.string().min(1),
  status: z.nativeEnum(AttendanceStatus),
  remarks: z.string().max(300).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date") || undefined;
    const classNumber = searchParams.get("classNumber")
      ? parseInt(searchParams.get("classNumber")!, 10)
      : undefined;
    const rawMethod = searchParams.get("method") || undefined;
    const method =
      rawMethod && Object.values(AttendanceMethod).includes(rawMethod as AttendanceMethod)
        ? (rawMethod as AttendanceMethod)
        : undefined;
    const search = searchParams.get("search") || undefined;

    const logs = await getDateWiseAttendanceLogs({
      date,
      classNumber: classNumber && !Number.isNaN(classNumber) ? classNumber : undefined,
      method,
      search,
    });

    return NextResponse.json({ success: true, logs });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/attendance/logs error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load attendance logs" },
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
    const parsed = correctSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const updated = await correctAttendanceRecord(
      parsed.data.recordId,
      { status: parsed.data.status, remarks: parsed.data.remarks },
      { userId: admin.userId, role: admin.role },
      req.headers.get("x-forwarded-for") || undefined
    );

    return NextResponse.json({
      success: true,
      message: "Attendance record corrected.",
      record: updated,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("PATCH /api/attendance/logs error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update attendance record" },
      { status: 400 }
    );
  }
}
