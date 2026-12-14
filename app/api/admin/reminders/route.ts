import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  DEFAULT_REMINDER_TEMPLATES,
  getReminderTargets,
  runAutomatedStudentReminders,
  sendStudentReminders,
  type ReminderCategory,
} from "@/lib/services/student-reminders.service";
import {
  getWhatsAppDeliveryLogs,
  getWhatsAppStatus,
  updateWhatsAppSettings,
} from "@/lib/services/notification.service";

const VALID_CATEGORIES: ReminderCategory[] = [
  "MISSING_PHOTO",
  "MISSING_SYLLABUS",
  "PENDING_HOMEWORK",
  "MONTHLY_REPORT",
];

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const raw = req.nextUrl.searchParams.get("category") as ReminderCategory | null;
    if (raw && VALID_CATEGORIES.includes(raw)) {
      const targets = await getReminderTargets(raw);
      return NextResponse.json({
        success: true,
        category: raw,
        template: DEFAULT_REMINDER_TEMPLATES[raw],
        targets,
      });
    }

    const [photo, syllabus, homework, monthly, whatsappStatus, whatsappLogs] = await Promise.all([
      getReminderTargets("MISSING_PHOTO"),
      getReminderTargets("MISSING_SYLLABUS"),
      getReminderTargets("PENDING_HOMEWORK"),
      getReminderTargets("MONTHLY_REPORT"),
      getWhatsAppStatus(),
      getWhatsAppDeliveryLogs(40),
    ]);

    return NextResponse.json({
      success: true,
      templates: DEFAULT_REMINDER_TEMPLATES,
      whatsappStatus,
      whatsappLogs,
      counts: {
        MISSING_PHOTO: photo.length,
        MISSING_SYLLABUS: syllabus.length,
        PENDING_HOMEWORK: homework.length,
        MONTHLY_REPORT: monthly.length,
      },
      targets: {
        MISSING_PHOTO: photo,
        MISSING_SYLLABUS: syllabus,
        PENDING_HOMEWORK: homework,
        MONTHLY_REPORT: monthly,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to load reminders" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const whatsappStatus = await updateWhatsAppSettings({
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      phoneNumberId: typeof body.phoneNumberId === "string" ? body.phoneNumberId : undefined,
      templateName: typeof body.templateName === "string" ? body.templateName : undefined,
    });
    return NextResponse.json({ success: true, whatsappStatus });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to update WhatsApp config" },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    if (body.action === "run_all") {
      const summary = await runAutomatedStudentReminders();
      return NextResponse.json({ success: true, summary });
    }
    const category = body.category as ReminderCategory;
    if (!VALID_CATEGORIES.includes(category)) {
      return NextResponse.json({ success: false, error: "Invalid reminder category" }, { status: 400 });
    }

    const result = await sendStudentReminders({
      category,
      customTemplate: typeof body.template === "string" ? body.template : undefined,
      studentIds: Array.isArray(body.studentIds) ? body.studentIds : undefined,
      onlyOncePerDay: body.force === true ? false : true,
      actor: { userId: admin.userId, role: admin.role },
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to send reminders" },
      { status: 400 }
    );
  }
}
