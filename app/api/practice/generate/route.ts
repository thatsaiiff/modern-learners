import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { generateIcsePracticePaper } from "@/lib/services/practice-ai-generator.service";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const contentType = req.headers.get("content-type") || "";
    let chapterTitle = "";
    let subjectName: string | undefined;
    let topicId: string | undefined;
    let questionCount: number | undefined;
    let durationMinutes: number | undefined;
    let studentPrompt: string | undefined;
    let referenceText: string | undefined;
    let referenceImageBase64: string | undefined;
    let referenceImageMimeType: string | undefined;
    let shareWithClass = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      chapterTitle = String(formData.get("chapterTitle") || "");
      subjectName = (formData.get("subjectName") as string | null) || undefined;
      topicId = (formData.get("topicId") as string | null) || undefined;
      questionCount = Number(formData.get("questionCount") || 8);
      durationMinutes = Number(formData.get("durationMinutes") || 25);
      studentPrompt = (formData.get("studentPrompt") as string | null) || undefined;
      referenceText = (formData.get("referenceText") as string | null) || undefined;
      shareWithClass = formData.get("shareWithClass") === "true";

      const file = formData.get("referenceFile") as File | null;
      if (file && file.size > 0) {
        if (file.size > 6 * 1024 * 1024) {
          return NextResponse.json(
            { success: false, error: "Reference file must be 6MB or smaller." },
            { status: 400 }
          );
        }

        if (file.type === "text/plain" || file.type === "text/html" || file.name.endsWith(".txt") || file.name.endsWith(".html")) {
          const textContent = await file.text();
          referenceText = [referenceText, textContent].filter(Boolean).join("\n\n");
        } else if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          const buf = Buffer.from(await file.arrayBuffer());
          referenceImageBase64 = buf.toString("base64");
          referenceImageMimeType = file.type;
        } else {
          return NextResponse.json(
            { success: false, error: "Attach a JPEG, PNG, WebP photo or TXT/HTML question paper." },
            { status: 400 }
          );
        }
      }
    } else {
      const body = await req.json();
      chapterTitle = String(body.chapterTitle || "");
      subjectName = body.subjectName;
      topicId = body.topicId;
      questionCount = body.questionCount;
      durationMinutes = body.durationMinutes;
      studentPrompt = body.studentPrompt;
      referenceText = body.referenceText;
      referenceImageBase64 = body.referenceImageBase64;
      referenceImageMimeType = body.referenceImageMimeType;
      shareWithClass = Boolean(body.shareWithClass);
    }

    if (!chapterTitle.trim()) {
      return NextResponse.json(
        { success: false, error: "Enter or select a completed chapter name first." },
        { status: 400 }
      );
    }

    const result = await generateIcsePracticePaper({
      studentId: student.studentId,
      studentClassId: student.classId ?? null,
      classNumber: student.classNumber ?? null,
      chapterTitle,
      subjectName,
      topicId,
      questionCount,
      durationMinutes,
      studentPrompt,
      referenceText,
      referenceImageBase64,
      referenceImageMimeType,
      shareWithClass,
    });

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/practice/generate error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Could not generate practice paper." },
      { status: 500 }
    );
  }
}
