import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { processVisionExtractionJob } from "@/lib/services/vision-extraction.service";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> }
) {
    // Basic API scaffold: Authenticate student/admin, trigger job
    return NextResponse.json({ success: true });
}
