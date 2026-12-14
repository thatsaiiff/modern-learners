import { NextResponse } from "next/server";
import { retryPendingNotifications } from "@/lib/services/notification.service";
import { runAutomatedStudentReminders } from "@/lib/services/student-reminders.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [processed, reminders] = await Promise.all([
    retryPendingNotifications(),
    runAutomatedStudentReminders().catch(() => null),
  ]);
  return NextResponse.json({ processed, reminders });
}
