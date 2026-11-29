import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import {
  createSyllabusPlan,
  getStudentSyllabusOverview,
} from "@/lib/services/syllabus.service";
import { getStudentQuotaStatus } from "@/lib/services/ai-quota.service";

export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const overview = await getStudentSyllabusOverview(student.studentId);
    return NextResponse.json({ success: true, ...overview });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/student/syllabus error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load syllabus plans" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const quota = await getStudentQuotaStatus(student.studentId);
    if (quota.quotasEnabled && quota.syllabusUsedToday >= quota.dailySyllabusUploadsLimit) {
      return NextResponse.json(
        {
          success: false,
          error: `Daily syllabus upload limit (${quota.dailySyllabusUploadsLimit}/day) reached.`,
        },
        { status: 429 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let title: string | undefined;
    let subjectName: string | undefined;
    let examTargetDate: string | null | undefined;
    let dailyMinutes: number | undefined;
    let syllabusText: string | undefined;
    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      title = (formData.get("title") as string | null) || undefined;
      subjectName = (formData.get("subjectName") as string | null) || undefined;
      examTargetDate = (formData.get("examTargetDate") as string | null) || undefined;
      const minsRaw = formData.get("dailyMinutes") as string | null;
      dailyMinutes = minsRaw ? parseInt(minsRaw, 10) : undefined;
      syllabusText = (formData.get("syllabusText") as string | null) || undefined;

      const file = formData.get("image") as File | null;
      if (file && file.size > 0) {
        if (file.size > 6 * 1024 * 1024) {
          return NextResponse.json(
            { success: false, error: "Syllabus image must be 6MB or smaller." },
            { status: 400 }
          );
        }
        const allowedMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
        if (!allowedMimes.has(file.type)) {
          return NextResponse.json(
            { success: false, error: "Upload a JPEG, PNG, or WebP syllabus image." },
            { status: 400 }
          );
        }
        const buf = Buffer.from(await file.arrayBuffer());
        imageBase64 = buf.toString("base64");
        imageMimeType = file.type;
      }
    } else {
      const body = await req.json();
      title = body.title;
      subjectName = body.subjectName;
      examTargetDate = body.examTargetDate;
      dailyMinutes = body.dailyMinutes;
      syllabusText = body.syllabusText;
      imageBase64 = body.imageBase64;
      imageMimeType = body.imageMimeType;
    }

    const plan = await createSyllabusPlan({
      studentId: student.studentId,
      title,
      subjectName,
      examTargetDate,
      dailyMinutes,
      syllabusText,
      imageBase64,
      imageMimeType,
    });

    return NextResponse.json({ success: true, plan }, { status: 201 });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/student/syllabus error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create syllabus plan" },
      { status: 400 }
    );
  }
}
