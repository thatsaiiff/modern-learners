import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getStudentSession } from "@/lib/auth/session";

export interface PublicCommentReply {
  id: string;
  body: string;
  authorName: string;
  classNumber: number;
  isMine: boolean;
  createdAt: string;
}

export interface PublicVideoComment extends PublicCommentReply {
  replies: PublicCommentReply[];
}

function firstNameOnly(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || "Student";
  return `${parts[0]} ${parts[1][0]}.`;
}

export async function GET(req: NextRequest) {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentId = new URL(req.url).searchParams.get("contentId")?.trim();
  if (!contentId) {
    return NextResponse.json({ error: "contentId is required." }, { status: 400 });
  }

  const rows = await prisma.learnContentComment.findMany({
    where: { contentId, parentId: null },
    orderBy: { createdAt: "desc" },
    take: 40,
    include: {
      student: {
        select: {
          id: true,
          name: true,
          enrollments: {
            where: { status: "ACTIVE" },
            take: 1,
            orderBy: { createdAt: "desc" },
            select: { class: { select: { classNumber: true } } },
          },
        },
      },
      replies: {
        orderBy: { createdAt: "asc" },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              enrollments: {
                where: { status: "ACTIVE" },
                take: 1,
                orderBy: { createdAt: "desc" },
                select: { class: { select: { classNumber: true } } },
              },
            },
          },
        },
      },
    },
  });

  const comments: PublicVideoComment[] = rows.map((row) => ({
    id: row.id,
    body: row.body,
    authorName: firstNameOnly(row.student.name),
    classNumber: row.student.enrollments[0]?.class?.classNumber ?? 9,
    isMine: row.student.id === session.studentId,
    createdAt: row.createdAt.toISOString(),
    replies: row.replies.map((rep) => ({
      id: rep.id,
      body: rep.body,
      authorName: firstNameOnly(rep.student.name),
      classNumber: rep.student.enrollments[0]?.class?.classNumber ?? 9,
      isMine: rep.student.id === session.studentId,
      createdAt: rep.createdAt.toISOString(),
    })),
  }));

  return NextResponse.json({ comments });
}

export async function POST(req: NextRequest) {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = await req.json().catch(() => null);
  const contentId = typeof payload?.contentId === "string" ? payload.contentId.trim() : "";
  const parentId = typeof payload?.parentId === "string" ? payload.parentId.trim() : null;
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";

  if (!contentId || body.length < 1 || body.length > 400) {
    return NextResponse.json(
      { error: "Comment must be between 1 and 400 characters." },
      { status: 400 },
    );
  }

  // Ensure referenced content row exists cleanly even for synthetic studyPosts
  const exists = await prisma.learnContentItem.findUnique({
    where: { id: contentId },
    select: { id: true },
  });
  if (!exists) {
    return NextResponse.json(
      { error: "Comments are available on curated feed video items." },
      { status: 404 },
    );
  }

  const comment = await prisma.learnContentComment.create({
    data: {
      contentId,
      studentId: session.studentId,
      parentId: parentId || null,
      body,
    },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          enrollments: {
            where: { status: "ACTIVE" },
            take: 1,
            orderBy: { createdAt: "desc" },
            select: { class: { select: { classNumber: true } } },
          },
        },
      },
    },
  });

  return NextResponse.json({
    comment: {
      id: comment.id,
      body: comment.body,
      authorName: firstNameOnly(comment.student.name),
      classNumber: comment.student.enrollments[0]?.class?.classNumber ?? session.classNumber ?? 9,
      isMine: true,
      createdAt: comment.createdAt.toISOString(),
      replies: [],
    },
  });
}
