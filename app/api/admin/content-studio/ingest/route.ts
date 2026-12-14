import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import {
  discoverYouTubeShortsForCurriculum,
  ingestInstagramReelUrl,
  ingestYouTubeUrl,
  uploadTeacherLearnVideo,
} from "@/lib/services/learn-content.service";

const jsonIngestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("youtube_url"),
    url: z.string().min(5).max(500),
    classNumber: z.number().int().min(6).max(10),
    subjectName: z.string().min(2).max(60),
    chapterName: z.string().max(120).optional(),
    titleOverride: z.string().max(160).optional(),
    notesOverride: z.string().max(600).optional(),
  }),
  z.object({
    mode: z.literal("instagram_url"),
    url: z.string().min(5).max(500),
    title: z.string().min(3).max(160),
    caption: z.string().max(600).optional(),
    creatorHandle: z.string().max(80).optional(),
    classNumber: z.number().int().min(6).max(10),
    subjectName: z.string().min(2).max(60),
    chapterName: z.string().min(2).max(120),
  }),
  z.object({
    mode: z.literal("discover_youtube"),
    classNumber: z.number().int().min(6).max(10),
    subjectName: z.string().min(2).max(60),
    chapterHint: z.string().max(120).optional(),
    maxResults: z.number().int().min(1).max(8).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const title = String(form.get("title") || "").trim();
      const description = String(form.get("description") || "").trim();
      const subjectName = String(form.get("subjectName") || "").trim();
      const chapterName = String(form.get("chapterName") || "").trim();
      const classNumber = Number(form.get("classNumber") || 9);
      const durationSeconds = Number(form.get("durationSeconds") || 45);

      if (!(file instanceof File)) {
        throw new Error("Please select an MP4 or WebM video file.");
      }
      if (!title || !subjectName || !chapterName) {
        throw new Error("Title, subject, and chapter are required.");
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const res = await uploadTeacherLearnVideo({
        fileBuffer: buf,
        mimeType: file.type || "video/mp4",
        title,
        description,
        classNumber,
        subjectName,
        chapterName,
        durationSeconds,
        adminId: admin.userId,
      });
      return NextResponse.json({ success: true, ...res });
    }

    const body = await req.json();
    const parsed = jsonIngestSchema.parse(body);

    if (parsed.mode === "youtube_url") {
      const res = await ingestYouTubeUrl({
        ...parsed,
        adminId: admin.userId,
      });
      return NextResponse.json({ success: true, ...res });
    }

    if (parsed.mode === "instagram_url") {
      const res = await ingestInstagramReelUrl({
        ...parsed,
        adminId: admin.userId,
      });
      return NextResponse.json({ success: true, ...res });
    }

    const res = await discoverYouTubeShortsForCurriculum({
      ...parsed,
      adminId: admin.userId,
    });
    return NextResponse.json({ success: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to ingest content." },
      { status: 400 },
    );
  }
}
