import { BlobNotFoundError, get, put } from "@vercel/blob";
import sharp from "sharp";
import { getStudentSession } from "@/lib/auth/session";

const location = (studentId: string) => `student-profiles/${studentId}/avatar.webp`;
const noCache = { "Cache-Control": "private, no-store" };

async function readDbAvatar(studentId: string): Promise<Buffer | null> {
  try {
    const { default: prisma } = await import("@/lib/prisma");
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { avatarUrl: true },
    });
    if (!student?.avatarUrl) return null;
    const prefix = "data:image/webp;base64,";
    const rawBase64 = student.avatarUrl.startsWith(prefix)
      ? student.avatarUrl.slice(prefix.length)
      : student.avatarUrl.replace(/^data:image\/[a-z+]+;base64,/i, "");
    return Buffer.from(rawBase64, "base64");
  } catch {
    return null;
  }
}

export async function GET() {
  const session = await getStudentSession();
  if (!session) return new Response(null, { status: 401 });

  try {
    const photo = await get(location(session.studentId), {
      access: "private",
      useCache: false,
    });
    if (photo?.stream) {
      return new Response(photo.stream, {
        headers: { ...noCache, "Content-Type": "image/webp" },
      });
    }
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) {
      const dbPhoto = await readDbAvatar(session.studentId);
      if (dbPhoto) {
        return new Response(new Uint8Array(dbPhoto), {
          headers: { ...noCache, "Content-Type": "image/webp" },
        });
      }
      return new Response(null, { status: 503, headers: noCache });
    }
  }

  const dbPhoto = await readDbAvatar(session.studentId);
  if (dbPhoto) {
    return new Response(new Uint8Array(dbPhoto), {
      headers: { ...noCache, "Content-Type": "image/webp" },
    });
  }

  return new Response(null, { status: 404, headers: noCache });
}

export async function PUT(req: Request) {
  const session = await getStudentSession();
  if (!session) return new Response(null, { status: 401 });

  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > 3_000_000) {
    return new Response("Choose an image under 3 MB.", { status: 413 });
  }

  let photo: Buffer;
  try {
    const source = sharp(bytes, { limitInputPixels: 24_000_000 });
    const { format } = await source.metadata();
    if (!["jpeg", "png", "webp"].includes(format ?? "")) throw new Error();
    photo = await source
      .rotate()
      .resize(320, 320, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return new Response("Choose a JPEG, PNG or WebP photo.", { status: 400 });
  }

  let storedInBlob = false;
  try {
    await put(location(session.studentId), photo, {
      access: "private",
      contentType: "image/webp",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    storedInBlob = true;
  } catch {
    storedInBlob = false;
  }

  if (storedInBlob) {
    return new Response(null, { status: 204 });
  }

  try {
    const { default: prisma } = await import("@/lib/prisma");
    const dataUrl = `data:image/webp;base64,${photo.toString("base64")}`;
    await prisma.student.update({
      where: { id: session.studentId },
      data: { avatarUrl: dataUrl },
    });
    return new Response(null, { status: 204 });
  } catch {
    return new Response("Photo storage is unavailable. Please try again.", { status: 503 });
  }
}

export async function DELETE() {
  const session = await getStudentSession();
  if (!session) return new Response(null, { status: 401 });

  try {
    const { default: prisma } = await import("@/lib/prisma");
    await prisma.student.update({
      where: { id: session.studentId },
      data: { avatarUrl: null },
    });
  } catch {
    // Ignore if already null
  }
  return new Response(null, { status: 204 });
}
