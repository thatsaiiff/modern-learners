import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, getStudentSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const [studentSession, adminSession] = await Promise.all([
    getStudentSession(),
    getAdminSession(),
  ]);

  if (!studentSession && !adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const item = await prisma.learnContentItem.findUnique({
    where: { id },
    select: { mediaBlobKey: true, status: true },
  });

  if (!item?.mediaBlobKey) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  if (!adminSession && item.status !== "PUBLISHED") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { get } = await import("@vercel/blob");
    const token = process.env.BLOB_READ_WRITE_TOKEN || undefined;
    const blobResult = await get(item.mediaBlobKey, {
      access: "private",
      ...(token ? { token } : {}),
    });

    if (!blobResult || blobResult.statusCode !== 200 || !blobResult.stream) {
      return NextResponse.json({ error: "Video unavailable." }, { status: 404 });
    }

    const contentType = item.mediaBlobKey.endsWith(".webm")
      ? "video/webm"
      : item.mediaBlobKey.endsWith(".mov")
        ? "video/quicktime"
        : "video/mp4";

    return new NextResponse(blobResult.stream as unknown as ReadableStream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    const isNotFound =
      error instanceof Error &&
      (error.name === "BlobNotFoundError" || error.message.includes("not found"));
    return NextResponse.json(
      { error: isNotFound ? "Video not found." : "Failed to stream video." },
      { status: isNotFound ? 404 : 500 },
    );
  }
}
