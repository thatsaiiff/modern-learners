import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import {
  getAdminContentStudioDashboard,
  reviewLearnContentItem,
} from "@/lib/services/learn-content.service";
import prisma from "@/lib/prisma";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_channel"),
    platform: z.enum(["YOUTUBE", "INSTAGRAM"]),
    channelIdentifier: z.string().min(2).max(160),
    displayName: z.string().min(2).max(160),
    defaultSubject: z.string().max(80).optional(),
  }),
  z.object({
    action: z.literal("toggle_channel_block"),
    channelId: z.string(),
    isBlocked: z.boolean(),
  }),
  z.object({
    action: z.literal("toggle_student_access"),
    studentId: z.string(),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal("bulk_approve"),
    ids: z.array(z.string()).min(1).max(50),
  }),
  z.object({
    action: z.literal("resolve_report"),
    reportId: z.string(),
    unpublishContent: z.boolean().optional(),
  }),
]);

export async function GET() {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await getAdminContentStudioDashboard();
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.parse(body);

    if (parsed.action === "add_channel") {
      const channel = await prisma.learnContentSourceChannel.upsert({
        where: { channelIdentifier: parsed.channelIdentifier.trim() },
        create: {
          platform: parsed.platform,
          channelIdentifier: parsed.channelIdentifier.trim(),
          displayName: parsed.displayName.trim(),
          defaultSubject: parsed.defaultSubject?.trim() || null,
          isWhitelisted: true,
          isBlocked: false,
        },
        update: {
          displayName: parsed.displayName.trim(),
          defaultSubject: parsed.defaultSubject?.trim() || null,
          isWhitelisted: true,
          isBlocked: false,
        },
      });
      return NextResponse.json({ success: true, channel });
    }

    if (parsed.action === "toggle_channel_block") {
      const channel = await prisma.learnContentSourceChannel.update({
        where: { id: parsed.channelId },
        data: { isBlocked: parsed.isBlocked },
      });
      return NextResponse.json({ success: true, channel });
    }

    if (parsed.action === "toggle_student_access") {
      const student = await prisma.student.update({
        where: { id: parsed.studentId },
        data: { learnFeedEnabled: parsed.enabled },
        select: { id: true, learnFeedEnabled: true },
      });
      return NextResponse.json({ success: true, student });
    }

    if (parsed.action === "bulk_approve") {
      for (const id of parsed.ids) {
        await reviewLearnContentItem({
          id,
          action: "approve",
          adminId: admin.userId,
        });
      }
      return NextResponse.json({ success: true, count: parsed.ids.length });
    }

    // resolve_report
    const report = await prisma.learnContentReport.update({
      where: { id: parsed.reportId },
      data: { resolved: true },
    });
    if (parsed.unpublishContent) {
      await reviewLearnContentItem({
        id: report.contentId,
        action: "reject",
        adminId: admin.userId,
      });
    }
    return NextResponse.json({ success: true, report });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Action failed." },
      { status: 400 },
    );
  }
}
