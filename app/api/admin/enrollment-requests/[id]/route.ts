import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { ApplicationError, reviewEnrollment } from "@/lib/services/enrollment-request.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session || session.role !== "ADMIN") return NextResponse.json({ error: "Administrator access required." }, { status: session ? 403 : 401 });
  const input = z.object({ decision: z.enum(["APPROVED", "REJECTED"]) }).safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Choose approve or decline." }, { status: 400 });
  try {
    await reviewEnrollment((await context.params).id, input.data.decision, session);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ApplicationError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Could not review this request. Check that the class and academic session are active, then retry." }, { status: 503 });
  }
}
