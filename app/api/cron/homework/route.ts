import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  expireOverdueHomework,
  runAfter9PmAutoAssign,
} from "@/lib/services/homework.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled at 21:00 IST (15:30 UTC) daily via Vercel Cron.
 * Expires overdue homework past 48h and auto-assigns syllabus homework if Admin
 * did not manually assign homework today.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const hasCronAuth = Boolean(
    secret && request.headers.get("authorization") === `Bearer ${secret}`
  );
  const admin = hasCronAuth ? null : await getAdminSession();

  if (!hasCronAuth && !admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await expireOverdueHomework();
  const autoResult = await runAfter9PmAutoAssign({ force: false });

  return NextResponse.json({
    success: true,
    autoResult,
  });
}
