import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { reviewLearnContentItem } from "@/lib/services/learn-content.service";
import prisma from "@/lib/prisma";

const patchSchema = z.object({
  action: z.enum(["approve", "reject", "unpublish", "update"]),
  chapterName: z.string().min(2).max(120).optional(),
  subjectName: z.string().min(2).max(60).optional(),
  classNumber: z.number().int().min(6).max(10).optional(),
  learningObjective: z.string().max(200).optional(),
  notesSummary: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const parsed = patchSchema.parse(body);

    if (parsed.action === "update") {
      const updated = await prisma.learnContentItem.update({
        where: { id },
        data: {
          ...(parsed.chapterName ? { chapterName: parsed.chapterName.trim() } : {}),
          ...(parsed.subjectName ? { subjectName: parsed.subjectName.trim() } : {}),
          ...(parsed.classNumber ? { classNumber: parsed.classNumber } : {}),
          ...(parsed.learningObjective !== undefined
            ? { learningObjective: parsed.learningObjective.trim() }
            : {}),
          ...(parsed.notesSummary !== undefined
            ? { notesSummary: parsed.notesSummary.trim() }
            : {}),
        },
      });
      return NextResponse.json({ success: true, item: updated });
    }

    const updated = await reviewLearnContentItem({
      id,
      action: parsed.action,
      adminId: admin.userId,
    });
    return NextResponse.json({ success: true, item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update content item." },
      { status: 400 },
    );
  }
}
