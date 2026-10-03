import { NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { listClassSharedPracticePapers } from "@/lib/services/practice-visibility.service";

/**
 * GET /api/practice/papers/class-shared
 *
 * Discovery for papers a classmate has chosen to share with their class.
 *
 * Returns SAFE METADATA ONLY, projected by an allowlist inside
 * `listClassSharedPracticePapers`. The response deliberately contains no answer
 * key, no question text, no owner id, no owner attempt or result data, and no AI
 * evaluation information. Question TYPES are included because they describe the
 * shape of the paper without revealing its content.
 *
 * The query is scoped on (visibility, classId, not-owner, ACTIVE), so a private
 * paper and a cross-class paper are never read from the database by this path.
 */
export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const papers = await listClassSharedPracticePapers({
      studentId: student.studentId,
      classId: student.classId ?? null,
    });

    return NextResponse.json({ success: true, papers });
  } catch (err) {
    console.error("GET /api/practice/papers/class-shared error:", err);
    return NextResponse.json(
      { success: false, error: "Could not load shared practice papers" },
      { status: 500 }
    );
  }
}
