import { NextRequest, NextResponse } from "next/server";
import { getStudentSession, setStudentSessionCookie } from "@/lib/auth/session";
import { createStudentToken } from "@/lib/auth/jwt";
import {
  changeStudentPin,
  getStudentProfileState,
  submitStudentProfileUpdate,
} from "@/lib/services/profile-request.service";

export async function GET() {
  try {
    const session = await getStudentSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const state = await getStudentProfileState(session.studentId);
    return NextResponse.json({ success: true, ...state });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load profile" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getStudentSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    if (body.action === "change_pin") {
      const pinRes = await changeStudentPin(
        session.studentId,
        typeof body.oldPin === "string" ? body.oldPin : "",
        typeof body.newPin === "string" ? body.newPin : "",
        req.headers.get("x-forwarded-for") || undefined
      );
      return NextResponse.json({ success: true, message: pinRes.message });
    }

    const result = await submitStudentProfileUpdate(
      session.studentId,
      {
        name: typeof body.name === "string" ? body.name : undefined,
        phone: typeof body.phone === "string" ? body.phone : undefined,
        email: typeof body.email === "string" ? body.email : undefined,
      },
      req.headers.get("x-forwarded-for") || undefined
    );

    if (result.status === "APPROVED") {
      const nextToken = await createStudentToken({
        studentId: session.studentId,
        studentCode: session.studentCode,
        rollNumber: session.rollNumber,
        classId: session.classId,
        classNumber: session.classNumber,
        name: result.student.name,
        role: "STUDENT",
      });
      await setStudentSessionCookie(nextToken);
    }

    const latest = await getStudentProfileState(session.studentId);
    return NextResponse.json({
      success: true,
      status: result.status,
      message: result.message,
      ...latest,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Could not update profile" },
      { status: 400 }
    );
  }
}
