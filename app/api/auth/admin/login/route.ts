import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateAdmin } from "@/lib/auth/service";
import { createAdminToken } from "@/lib/auth/jwt";
import { setAdminSessionCookie } from "@/lib/auth/session";
import {
  getTransportPublicKey,
  NO_STORE_HEADERS,
  TransportDecryptionError,
  unwrapTransportCredentials,
} from "@/lib/auth/transport-crypto";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  identifier: z.string().min(1, "Username or Email is required"),
  password: z.string().min(1, "Password is required"),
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

    const parsed = loginSchema.safeParse(credentialsPayload);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { identifier, password } = parsed.data;
    const authResult = await authenticateAdmin(identifier, password);

    if (!authResult.success || !authResult.data) {
      return NextResponse.json(
        { success: false, error: authResult.error || "Authentication failed" },
        { status: 401 }
      );
    }

    const token = await createAdminToken(authResult.data);
    await setAdminSessionCookie(token);

    return NextResponse.json({
      success: true,
      message: "Admin login successful",
      user: authResult.data,
    });
  } catch (error) {
    console.error("Admin login error:", error);
    return NextResponse.json(
      { success: false, error: "An unexpected error occurred during login." },
      { status: 500 }
    );
  }
}
