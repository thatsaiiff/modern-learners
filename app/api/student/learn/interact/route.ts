import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStudentSession } from "@/lib/auth/session";
import { recordLearnInteraction } from "@/lib/services/learn-feed.service";
import { evaluateStudentAchievements } from "@/lib/services/achievement-engine.service";

const interactSchema = z.object({
  action: z.enum(["like", "save", "view", "quiz", "unlock_batch", "report"]),
  contentId: z.string().optional(),
  optionId: z.enum(["A", "B", "C", "D"]).optional(),
  unlockAnswers: z
    .array(
      z.object({
        contentId: z.string(),
        optionId: z.enum(["A", "B", "C", "D"]),
      }),
    )
    .optional(),
  reason: z.string().max(200).optional(),
  details: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = interactSchema.parse(body);

    const result = await recordLearnInteraction({
      studentId: session.studentId,
      action: parsed.action,
      contentId: parsed.contentId,
      optionId: parsed.optionId,
      unlockAnswers: parsed.unlockAnswers,
      reason: parsed.reason,
      details: parsed.details,
    });

    const evalRes =
      parsed.action === "quiz" || parsed.action === "save" || parsed.action === "unlock_batch"
        ? await evaluateStudentAchievements(session.studentId, { persist: true }).catch(() => null)
        : null;

    return NextResponse.json({
      success: true,
      ...result,
      newlyUnlocked: evalRes?.newlyUnlocked ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record action." },
      { status: 400 },
    );
  }
}
