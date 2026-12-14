import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { logAudit } from "@/lib/services/audit.service";

export async function POST(req: Request, { params }: { params: Promise<{ reference: string }> }) {
  const admin = await getAdminSession();
  if (admin?.role !== "ADMIN") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const { reference } = await params;
  const body = z.object({ note: z.string().trim().min(3).max(500) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Add a reconciliation note (3–500 characters)." }, { status: 400 });
  const result = await prisma.$transaction(async (tx) => {
    const changed = await tx.feeGatewayLink.updateMany({ where: { reference, needsReview: true }, data: { needsReview: false } });
    if (changed.count) await logAudit({
      actorId: admin.userId, actorRole: "ADMIN", action: "FEE_GATEWAY_RECONCILED",
      entityType: "FeeGatewayLink", entityId: reference, newValue: { note: body.data.note },
    }, tx);
    return changed;
  });
  return NextResponse.json({ success: Boolean(result.count) }, { status: result.count ? 200 : 409 });
}
