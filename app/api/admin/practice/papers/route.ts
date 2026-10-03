import { NextRequest, NextResponse } from "next/server";
import { PaperStatus, PracticeVisibility } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import {
  listAdminPracticePapers,
  getAdminPracticeLibrarySummary,
} from "@/lib/services/admin-practice.service";

/**
 * GET /api/admin/practice/papers
 *
 * The admin Practice library index.
 *
 * AUTHORIZATION: `getAdminSession` only. A student session is a DIFFERENT cookie
 * (`ml_student_session`) and is rejected here with 401, so a student can never
 * reach this surface — which is what keeps admin visibility of a private paper
 * from becoming a student visibility of it.
 *
 * Query parameters are validated against explicit allowlists rather than passed
 * straight into Prisma, so an unknown enum value is a 400 and not a filter that
 * silently matches nothing (or, worse, an object shape Prisma would interpret).
 */
export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const rawVisibility = sp.get("visibility");
    const rawStatus = sp.get("status");
    const rawLimit = sp.get("limit");

    if (rawVisibility && !Object.values(PracticeVisibility).includes(rawVisibility as PracticeVisibility)) {
      return NextResponse.json({ success: false, error: "Unknown visibility filter" }, { status: 400 });
    }
    if (rawStatus && !Object.values(PaperStatus).includes(rawStatus as PaperStatus)) {
      return NextResponse.json({ success: false, error: "Unknown status filter" }, { status: 400 });
    }
    const limit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
    if (rawLimit && (Number.isNaN(limit) || (limit ?? 0) < 1)) {
      return NextResponse.json({ success: false, error: "Invalid limit" }, { status: 400 });
    }

    const [result, summary] = await Promise.all([
      listAdminPracticePapers({
        search: sp.get("search"),
        visibility: (rawVisibility as PracticeVisibility) ?? null,
        status: (rawStatus as PaperStatus) ?? null,
        classId: sp.get("classId"),
        limit,
      }),
      getAdminPracticeLibrarySummary(),
    ]);

    return NextResponse.json({ success: true, ...result, summary });
  } catch (err) {
    // Never surface a raw database error.
    console.error("GET /api/admin/practice/papers error:", err);
    return NextResponse.json(
      { success: false, error: "Could not load the practice library" },
      { status: 500 }
    );
  }
}
