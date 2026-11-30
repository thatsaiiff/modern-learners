import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateStudent } from "@/lib/auth/service";
import { createStudentToken } from "@/lib/auth/jwt";
import { setStudentSessionCookie } from "@/lib/auth/session";
import {
  getTransportPublicKey,
  NO_STORE_HEADERS,
  TransportDecryptionError,
  unwrapTransportCredentials,
} from "@/lib/auth/transport-crypto";

export const dynamic = "force-dynamic";

const studentLoginSchema = z.object({
  rollNumber: z.string().min(1, "Roll number is required"),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

export async function GET() {
  return NextResponse.json(
    { success: true, ...getTransportPublicKey() },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json();

    let credentialsPayload: Record<string, unknown>;
    try {
      credentialsPayload = unwrapTransportCredentials(rawBody);
    } catch (err) {
      if (err instanceof TransportDecryptionError) {
        return NextResponse.json({ success: false, error: err.message }, { status: 400 });
      }
      throw err;
    }

    const parsed = studentLoginSchema.safeParse(credentialsPayload);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { rollNumber, pin } = parsed.data;
    const authResult = await authenticateStudent(rollNumber, pin);

    if (!authResult.success || !authResult.data) {
      return NextResponse.json(
        { success: false, error: authResult.error || "Authentication failed" },
        { status: 401 }
      );
    }

    const token = await createStudentToken(authResult.data);
    await setStudentSessionCookie(token);

    return NextResponse.json({
      success: true,
      message: "Student login successful",
      student: authResult.data,
    });
  } catch (error) {
    console.error("Student login error:", error);
    return NextResponse.json(
      { success: false, error: "An unexpected error occurred during login." },
      { status: 500 }
    );
  }
}
