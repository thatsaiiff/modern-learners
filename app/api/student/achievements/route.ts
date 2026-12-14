import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { evaluateStudentAchievements } from "@/lib/services/achievement-engine.service";

export async function GET() {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await evaluateStudentAchievements(session.studentId, { persist: true });

  return NextResponse.json({
    earnedCount: data.earnedCount,
    eligibleCount: data.eligibleCount,
    totalCount: data.trophies.length,
    studyMinutesTotal: data.studyMinutesTotal,
    newlyUnlocked: data.newlyUnlocked,
    trophies: data.trophies,
    badges: data.trophies,
  });
}
