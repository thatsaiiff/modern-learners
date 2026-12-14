import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import {
  createSyllabusPlan,
  getAdminStudentSyllabusDetail,
  getAdminSyllabusRoster,
} from "@/lib/services/syllabus.service";

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId")?.trim();

    if (studentId) {
      const detail = await getAdminStudentSyllabusDetail(studentId);
      return NextResponse.json({ success: true, ...detail });
    }

    const classRaw = searchParams.get("classNumber");
    const classNumber = classRaw ? parseInt(classRaw, 10) : undefined;
    const search = searchParams.get("search") || undefined;
    const attentionOnly = searchParams.get("attentionOnly") === "true";

    const roster = await getAdminSyllabusRoster({
      classNumber: classNumber && !Number.isNaN(classNumber) ? classNumber : undefined,
      search,
      attentionOnly,
    });

    return NextResponse.json({ success: true, ...roster });
  } catch (error: unknown) {
    const err = error as Error;
    const status = err.message === "Student not found." ? 404 : 500;
    console.error("GET /api/admin/syllabus error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load syllabus tracker" },
      { status }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const contentType = req.headers.get("content-type") || "";
    let studentId: string | undefined;
    let title: string | undefined;
    let subjectName: string | undefined;
    let examTargetDate: string | null | undefined;
    let dailyMinutes: number | undefined;
    let syllabusText: string | undefined;
    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      studentId = (formData.get("studentId") as string | null) || undefined;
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
      studentId = body.studentId;
      title = body.title;
      subjectName = body.subjectName;
      examTargetDate = body.examTargetDate;
      dailyMinutes = body.dailyMinutes;
      syllabusText = body.syllabusText;
      imageBase64 = body.imageBase64;
      imageMimeType = body.imageMimeType;
    }

    if (!studentId || !studentId.trim()) {
      return NextResponse.json(
        { success: false, error: "Please select an enrolled student." },
        { status: 400 }
      );
    }

    const plan = await createSyllabusPlan({
      studentId: studentId.trim(),
      title,
      subjectName,
      examTargetDate,
      dailyMinutes,
      syllabusText,
      imageBase64,
      imageMimeType,
    });

    return NextResponse.json({ success: true, plan });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/syllabus error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create student syllabus plan" },
      { status: 400 }
    );
  }
}
