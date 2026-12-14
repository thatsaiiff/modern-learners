import prisma from "@/lib/prisma";
import { topicKey, preferenceKey } from "@/lib/services/feed-curation";
import { NextRequest, NextResponse } from "next/server";
import { getStudentSession } from "@/lib/auth/session";
import { getStudentLearnFeed } from "@/lib/services/learn-feed.service";

export async function GET(req: NextRequest) {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const rawTab = searchParams.get("tab") || "for_you";
  const tab: "for_you" | "my_syllabus" | "revision" =
    rawTab === "my_syllabus" || rawTab === "revision" ? rawTab : "for_you";
  const subjectFilter = searchParams.get("subject") || "all";
  const rawLang =
    searchParams.get("language") || searchParams.get("lang") || "all";
  const languageFilter: "all" | "EN" | "HI" =
    rawLang === "EN" || rawLang === "HI" ? rawLang : "all";

  const data = await getStudentLearnFeed({
    studentId: session.studentId,
    classNumber: session.classNumber ?? 9,
    tab,
    subjectFilter,
    languageFilter,
  });

  return NextResponse.json(data);
}

export async function PUT(req: NextRequest) {
  const session = await getStudentSession();
  if (!session)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const payload = await req.json().catch(() => null);
  const topics: unknown = payload?.topics;
  if (
    !Array.isArray(topics) ||
    topics.length < 3 ||
    new Set(topics).size !== topics.length ||
    topics.some((t) => typeof t !== "string")
  )
    return NextResponse.json(
      { error: "Choose at least three different chapters coming in your exam." },
      { status: 400 },
    );
  const grade = session.classNumber ?? 9;
  const data = await getStudentLearnFeed({
    studentId: session.studentId,
    classNumber: grade,
  });
  const allowed = new Set(data.setup?.choices.map(topicKey));
  if (!data.enabled || topics.some((t) => !allowed.has(t)))
    return NextResponse.json(
      { error: "Choose from your class topics." },
      { status: 400 },
    );
  const key = preferenceKey(session.studentId, grade);
  await prisma.systemSetting.upsert({
    where: { key },
    create: { key, value: topics },
    update: { value: topics },
  });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const payload = await req.json().catch(() => null);
  const addTopicKey = typeof payload?.topicKey === "string" ? payload.topicKey.trim() : "";
  if (!addTopicKey) {
    return NextResponse.json({ error: "topicKey is required." }, { status: 400 });
  }

  const grade = session.classNumber ?? 9;
  const key = preferenceKey(session.studentId, grade);
  const data = await getStudentLearnFeed({
    studentId: session.studentId,
    classNumber: grade,
  });
  const allowedChoice = data.setup?.choices.find((c) => topicKey(c) === addTopicKey);
  if (!data.enabled || !allowedChoice) {
    return NextResponse.json({ error: "Topic not available for your class." }, { status: 400 });
  }

  if (data.setup?.hasSyllabus) {
    const existingPlan = await prisma.syllabusPlan.findFirst({
      where: {
        studentId: session.studentId,
        subjectName: { equals: allowedChoice.subject, mode: "insensitive" },
      },
      include: { topics: { select: { title: true, orderIndex: true } } },
    });

    if (existingPlan) {
      const hasTopic = existingPlan.topics.some(
        (t) => t.title.toLowerCase() === allowedChoice.title.toLowerCase(),
      );
      if (!hasTopic) {
        const nextOrder =
          existingPlan.topics.reduce((m, t) => Math.max(m, t.orderIndex), 0) + 1;
        await prisma.syllabusTopic.create({
          data: {
            planId: existingPlan.id,
            studentId: session.studentId,
            title: allowedChoice.title,
            orderIndex: nextOrder,
            status: "NOT_STARTED",
          },
        });
      }
    } else {
      await prisma.syllabusPlan.create({
        data: {
          studentId: session.studentId,
          title: `${allowedChoice.subject} — Class ${grade}`,
          subjectName: allowedChoice.subject,
          topics: {
            create: {
              studentId: session.studentId,
              title: allowedChoice.title,
              orderIndex: 1,
              status: "NOT_STARTED",
            },
          },
        },
      });
    }
    return NextResponse.json({ ok: true, mode: "syllabus" });
  }

  const existingPref = await prisma.systemSetting.findUnique({ where: { key } });
  const prevTopics = Array.isArray(existingPref?.value)
    ? existingPref.value.filter((v): v is string => typeof v === "string")
    : [];
  const merged = [...new Set([...prevTopics, addTopicKey])];

  await prisma.systemSetting.upsert({
    where: { key },
    create: { key, value: merged },
    update: { value: merged },
  });

  return NextResponse.json({ ok: true, mode: "topics", count: merged.length });
}
