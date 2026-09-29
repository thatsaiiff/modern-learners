import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
    const { id: docId } = await params;
    const doc = await prisma.submissionDocument.findUnique({ where: { id: docId } });
    if (!doc) return NextResponse.json({ success: false }, { status: 404 });
    return NextResponse.json({ success: true, extraction: doc.structuredExtraction });
}
