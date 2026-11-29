import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { searchStudyVideos } from "@/lib/services/youtube-study.service";

export async function GET(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const query = req.nextUrl.searchParams.get("query") || "";
    const subject = req.nextUrl.searchParams.get("subject") || "";
    const videos = await searchStudyVideos({
      query,
      subject,
      classNumber: student.classNumber,
    });

    return NextResponse.json({ success: true, videos });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/student/study-videos error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load study videos" },
      { status: 500 }
    );
  }
}
