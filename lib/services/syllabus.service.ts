/**
 * syllabus.service.ts
 *
 * Syllabus Image Uploader, OmniRoute Vision Extraction, Readiness Tracking,
 * and Socratic ULTR (Inquire -> Understand -> Learn -> Test -> Repeat) Scheduler.
 *
 * Students can upload a syllabus image or paste topics, track completion %,
 * explicitly mark topics as:
 *   - Completed / Understood
 *   - Needs Improvement
 *   - Highly Doubtful
 *   - Not Understood
 * and automatically receive assigned calendar Day, Date & Study Time slots
 * prioritized around exam target dates.
 */

import { z } from "zod";
import prisma from "@/lib/prisma";
import { aiGateway } from "@/lib/ai";
import { MODEL_ROUTES } from "@/lib/ai/config";
import { SyllabusTopicStatus, type Prisma } from "@prisma/client";
import { searchStudyVideos } from "./youtube-study.service";

const syllabusExtractionSchema = z.object({
  title: z.string().min(1).max(160),
  subjectName: z.string().min(1).max(100),
  topics: z
    .array(
      z.object({
        unitName: z.string().max(120).optional().nullable(),
        title: z.string().min(1).max(200),
        estimatedMinutes: z.number().int().min(15).max(180).optional(),
        socraticPrompt: z.string().max(260).optional(),
        youtubeQuery: z.string().max(160).optional(),
      })
    )
    .min(1)
    .max(80),
});

export interface SyllabusOverviewStats {
  totalTopics: number;
  completedCount: number;
  leftCount: number;
  completionRate: number;
  highlyDoubtfulCount: number;
  needsImprovementCount: number;
  notUnderstoodCount: number;
  inProgressCount: number;
  nextScheduledTopic: {
    id: string;
    title: string;
    subjectName: string;
    assignedDate: string | null;
    assignedTimeSlot: string | null;
    currentStage: string;
  } | null;
}

const PRIORITY_WEIGHT: Record<SyllabusTopicStatus, number> = {
  NOT_UNDERSTOOD: 100,
  HIGHLY_DOUBTFUL: 90,
  NEEDS_IMPROVEMENT: 75,
  NOT_STARTED: 60,
  UNDERSTAND: 45,
  LEARN: 40,
  TEST: 35,
  REPEAT: 30,
  COMPLETED: 0,
};

function formatTimeWindow(startMinuteOfDay: number, durationMinutes: number): string {
  const fmt = (mins: number) => {
    const normalized = ((mins % (24 * 60)) + 24 * 60) % (24 * 60);
    const h24 = Math.floor(normalized / 60);
    const m = normalized % 60;
    const ampm = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
  };
  return `${fmt(startMinuteOfDay)} – ${fmt(startMinuteOfDay + durationMinutes)}`;
}

/**
 * Generates deterministic assigned calendar dates & evening study time slots
 * across days leading up to `examTargetDate`. Prioritizes NOT_UNDERSTOOD and
 * HIGHLY_DOUBTFUL topics first so the hardest blockers are resolved earliest.
 */
export function buildSocraticSchedule<
  T extends { id?: string; status: SyllabusTopicStatus; estimatedMinutes: number; orderIndex: number }
>(
  topics: T[],
  options: { examTargetDate?: Date | null; dailyMinutes: number; preferredStartHour?: number }
): Array<{ index: number; assignedDate: Date | null; assignedTimeSlot: string | null }> {
  const activeIndices = topics
    .map((t, index) => ({ t, index }))
    .filter(({ t }) => t.status !== SyllabusTopicStatus.COMPLETED)
    .sort((a, b) => {
      const diff = PRIORITY_WEIGHT[b.t.status] - PRIORITY_WEIGHT[a.t.status];
      return diff !== 0 ? diff : a.t.orderIndex - b.t.orderIndex;
    });

  const dailyCap = Math.max(30, Math.min(360, options.dailyMinutes || 60));
  const startBaseMin = (options.preferredStartHour ?? 17) * 60; // 5:00 PM default evening window

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let maxDaysHorizon = 30;
  if (options.examTargetDate) {
    const target = new Date(options.examTargetDate);
    target.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    maxDaysHorizon = Math.max(1, Math.min(90, diffDays));
  }

  let dayOffset = 0;
  let usedMinutesToday = 0;

  const assignments = new Map<number, { assignedDate: Date | null; assignedTimeSlot: string | null }>();

  for (const { t, index } of activeIndices) {
    const duration = Math.max(20, Math.min(120, t.estimatedMinutes || 45));
    if (usedMinutesToday > 0 && usedMinutesToday + duration > dailyCap) {
      dayOffset += 1;
      usedMinutesToday = 0;
    }

    // Wrap cleanly inside exam horizon if plenty of topics exist
    const effectiveDayOffset =
      dayOffset < maxDaysHorizon ? dayOffset : dayOffset % maxDaysHorizon;

    const assignedDate = new Date(today);
    assignedDate.setDate(today.getDate() + effectiveDayOffset + 1); // start tomorrow (or next slot)

    const assignedTimeSlot = formatTimeWindow(startBaseMin + usedMinutesToday, duration);
    usedMinutesToday += duration;

    assignments.set(index, { assignedDate, assignedTimeSlot });
  }

  return topics.map((t, index) => {
    if (t.status === SyllabusTopicStatus.COMPLETED) {
      return { index, assignedDate: null, assignedTimeSlot: "Completed" };
    }
    const found = assignments.get(index);
    return found ? { index, ...found } : { index, assignedDate: null, assignedTimeSlot: null };
  });
}

function parsePlainSyllabusText(
  rawText: string,
  fallbackSubject: string,
  fallbackTitle: string
) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-•*\d.)]+\s*/, ""))
    .filter((l) => l.length >= 2);

  let currentUnit = "Core Syllabus";
  const topics: Array<{
    unitName: string;
    title: string;
    estimatedMinutes: number;
    socraticPrompt: string;
    youtubeQuery: string;
  }> = [];

  for (const line of lines.slice(0, 60)) {
    if (/^(unit|chapter|module|section)\b/i.test(line) && line.length < 80) {
      currentUnit = line;
      continue;
    }
    topics.push({
      unitName: currentUnit,
      title: line.slice(0, 180),
      estimatedMinutes: 45,
      socraticPrompt: `Why does "${line}" work the way it does, and what happens if one core condition changes?`,
      youtubeQuery: `${line} ${fallbackSubject} explanation revision`,
    });
  }

  return {
    title: fallbackTitle || `${fallbackSubject} Study Plan`,
    subjectName: fallbackSubject || "Science & Mathematics",
    topics,
  };
}

export async function createSyllabusPlan(input: {
  studentId: string;
  title?: string;
  subjectName?: string;
  examTargetDate?: string | null;
  dailyMinutes?: number;
  syllabusText?: string;
  imageBase64?: string;
  imageMimeType?: string;
}) {
  const { studentId } = input;
  const fallbackSubject = input.subjectName?.trim() || "Science & Mathematics";
  const fallbackTitle = input.title?.trim() || `${fallbackSubject} Syllabus Plan`;
  const dailyMinutes = Math.max(30, Math.min(360, Number(input.dailyMinutes) || 60));
  const examTargetDate = input.examTargetDate ? new Date(input.examTargetDate) : null;

  let extracted: z.infer<typeof syllabusExtractionSchema> | null = null;
  let extractionSource = "manual_text";

  // Try OmniRoute Vision OCR when image is provided and OmniRoute is configured
  if (input.imageBase64 && input.imageMimeType) {
    if (!process.env.OMNIROUTE_API_KEY) {
      throw new Error(
        "OMNIROUTE_API_KEY is not configured on the server yet. Add your OmniRoute API credentials or paste syllabus topics below to generate your study plan immediately."
      );
    }

    const res = await aiGateway.generateStructured({
      model: MODEL_ROUTES.VISION,
      systemPrompt:
        "You are an expert academic curriculum parser for Classes 6-10. Extract all units, chapters, and distinct subtopics from the uploaded syllabus image cleanly in sequential order. For each topic, suggest estimated study minutes (30-60), one Socratic inquiry question starting with 'Why' or 'How' to test first-principles understanding, and a concise YouTube search query.",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Subject context: ${fallbackSubject}. Title hint: ${fallbackTitle}. Extract structured syllabus units and topics as JSON.`,
            },
            {
              type: "image_url",
              imageUrl: {
                url: `data:${input.imageMimeType};base64,${input.imageBase64}`,
                detail: "high",
              },
            },
          ],
        },
      ],
      schema: syllabusExtractionSchema,
      promptVersion: "syllabus-vision-v1",
      timeoutMs: 60000,
    });
    extracted = res.data;
    extractionSource = `omniroute_vision:${res.metadata.model}`;
  } else if (input.syllabusText && input.syllabusText.trim().length > 0) {
    // Use OmniRoute text structuring if configured, else deterministic parser
    if (process.env.OMNIROUTE_API_KEY) {
      try {
        const res = await aiGateway.generateStructured({
          model: MODEL_ROUTES.FAST,
          systemPrompt:
            "Extract academic syllabus text into clean units and topics with realistic study duration (30-60m), a short Socratic 'Why/How?' prompt, and a YouTube search query.",
          messages: [
            {
              role: "user",
              content: `Subject: ${fallbackSubject}\nTitle: ${fallbackTitle}\n\n${input.syllabusText}`,
            },
          ],
          schema: syllabusExtractionSchema,
          promptVersion: "syllabus-text-v1",
          timeoutMs: 30000,
        });
        extracted = res.data;
        extractionSource = `omniroute_text:${res.metadata.model}`;
      } catch {
        extracted = parsePlainSyllabusText(input.syllabusText, fallbackSubject, fallbackTitle);
      }
    } else {
      extracted = parsePlainSyllabusText(input.syllabusText, fallbackSubject, fallbackTitle);
    }
  }

  if (!extracted || extracted.topics.length === 0) {
    throw new Error("No syllabus topics could be extracted. Please provide a clearer image or paste at least one topic.");
  }

  const draftTopics = extracted.topics.map((t, idx) => ({
    unitName: t.unitName ?? "Core Syllabus",
    title: t.title,
    orderIndex: idx,
    status: SyllabusTopicStatus.NOT_STARTED,
    currentStage: "INQUIRE",
    estimatedMinutes: t.estimatedMinutes ?? 45,
    socraticPrompt:
      t.socraticPrompt ??
      `Before memorizing "${t.title}", why does this principle hold and what would break if a key assumption changed?`,
    youtubeQuery: t.youtubeQuery ?? `${t.title} ${extracted!.subjectName} revision`,
  }));

  const schedule = buildSocraticSchedule(draftTopics, {
    examTargetDate,
    dailyMinutes,
  });

  const plan = await prisma.syllabusPlan.create({
    data: {
      studentId,
      title: input.title?.trim() || extracted.title,
      subjectName: input.subjectName?.trim() || extracted.subjectName,
      examTargetDate,
      dailyMinutes,
      sourceMimeType: input.imageMimeType ?? "text/plain",
      rawExtraction: { source: extractionSource, raw: extracted } as unknown as Prisma.InputJsonValue,
      topics: {
        create: draftTopics.map((topic, idx) => ({
          studentId,
          unitName: topic.unitName,
          title: topic.title,
          orderIndex: topic.orderIndex,
          status: topic.status,
          currentStage: topic.currentStage,
          estimatedMinutes: topic.estimatedMinutes,
          socraticPrompt: topic.socraticPrompt,
          youtubeQuery: topic.youtubeQuery,
          assignedDate: schedule[idx]?.assignedDate ?? null,
          assignedTimeSlot: schedule[idx]?.assignedTimeSlot ?? null,
        })),
      },
    },
    include: {
      topics: { orderBy: { orderIndex: "asc" } },
    },
  });

  return plan;
}

export async function getStudentSyllabusOverview(studentId: string) {
  const plans = await prisma.syllabusPlan.findMany({
    where: { studentId },
    include: {
      topics: {
        orderBy: [{ orderIndex: "asc" }],
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const allTopics = plans.flatMap((p) =>
    p.topics.map((t) => ({ ...t, subjectName: p.subjectName }))
  );
  const totalTopics = allTopics.length;
  const completedCount = allTopics.filter((t) => t.status === SyllabusTopicStatus.COMPLETED).length;
  const highlyDoubtfulCount = allTopics.filter(
    (t) => t.status === SyllabusTopicStatus.HIGHLY_DOUBTFUL
  ).length;
  const needsImprovementCount = allTopics.filter(
    (t) => t.status === SyllabusTopicStatus.NEEDS_IMPROVEMENT
  ).length;
  const notUnderstoodCount = allTopics.filter(
    (t) => t.status === SyllabusTopicStatus.NOT_UNDERSTOOD
  ).length;
  const leftCount = totalTopics - completedCount;
  const inProgressCount = allTopics.filter(
    (t) =>
      t.status === SyllabusTopicStatus.UNDERSTAND ||
      t.status === SyllabusTopicStatus.LEARN ||
      t.status === SyllabusTopicStatus.TEST ||
      t.status === SyllabusTopicStatus.REPEAT
  ).length;

  const completionRate =
    totalTopics > 0 ? Number(((completedCount / totalTopics) * 100).toFixed(1)) : 0;

  const next = allTopics
    .filter((t) => t.status !== SyllabusTopicStatus.COMPLETED && t.assignedDate)
    .sort((a, b) => (a.assignedDate!.getTime() - b.assignedDate!.getTime()))[0];

  const stats: SyllabusOverviewStats = {
    totalTopics,
    completedCount,
    leftCount,
    completionRate,
    highlyDoubtfulCount,
    needsImprovementCount,
    notUnderstoodCount,
    inProgressCount,
    nextScheduledTopic: next
      ? {
          id: next.id,
          title: next.title,
          subjectName: next.subjectName,
          assignedDate: next.assignedDate ? next.assignedDate.toISOString() : null,
          assignedTimeSlot: next.assignedTimeSlot,
          currentStage: next.currentStage,
        }
      : null,
  };

  return { plans, stats };
}

export async function updateSyllabusTopic(
  topicId: string,
  studentId: string,
  patch: {
    status?: SyllabusTopicStatus;
    currentStage?: string;
    studentNotes?: string;
    assignedDate?: string | null;
    assignedTimeSlot?: string | null;
  }
) {
  const existing = await prisma.syllabusTopic.findUnique({
    where: { id: topicId },
  });
  if (!existing || existing.studentId !== studentId) {
    throw new Error("Syllabus topic not found.");
  }

  const nextStatus = patch.status ?? existing.status;
  const completedAt =
    nextStatus === SyllabusTopicStatus.COMPLETED
      ? existing.completedAt ?? new Date()
      : null;

  const updated = await prisma.syllabusTopic.update({
    where: { id: topicId },
    data: {
      status: nextStatus,
      currentStage: patch.currentStage ?? existing.currentStage,
      studentNotes: patch.studentNotes !== undefined ? patch.studentNotes : existing.studentNotes,
      assignedDate:
        patch.assignedDate !== undefined
          ? patch.assignedDate
            ? new Date(patch.assignedDate)
            : null
          : existing.assignedDate,
      assignedTimeSlot:
        patch.assignedTimeSlot !== undefined
          ? patch.assignedTimeSlot
          : existing.assignedTimeSlot,
      completedAt,
    },
  });

  const videos = await searchStudyVideos({
    query: updated.youtubeQuery || updated.title,
    classNumber: undefined,
  });

  return { topic: updated, videos };
}

export async function replanSyllabusSchedule(
  planId: string,
  studentId: string,
  options?: { examTargetDate?: string | null; dailyMinutes?: number }
) {
  const plan = await prisma.syllabusPlan.findUnique({
    where: { id: planId },
    include: { topics: { orderBy: { orderIndex: "asc" } } },
  });

  if (!plan || plan.studentId !== studentId) {
    throw new Error("Syllabus plan not found.");
  }

  const nextExamDate =
    options?.examTargetDate !== undefined
      ? options.examTargetDate
        ? new Date(options.examTargetDate)
        : null
      : plan.examTargetDate;
  const nextDailyMinutes = options?.dailyMinutes
    ? Math.max(30, Math.min(360, options.dailyMinutes))
    : plan.dailyMinutes;

  const schedule = buildSocraticSchedule(plan.topics, {
    examTargetDate: nextExamDate,
    dailyMinutes: nextDailyMinutes,
  });

  await prisma.$transaction(async (tx) => {
    await tx.syllabusPlan.update({
      where: { id: planId },
      data: {
        examTargetDate: nextExamDate,
        dailyMinutes: nextDailyMinutes,
      },
    });

    for (let i = 0; i < plan.topics.length; i++) {
      const topic = plan.topics[i];
      const slot = schedule[i];
      await tx.syllabusTopic.update({
        where: { id: topic.id },
        data: {
          assignedDate: slot?.assignedDate ?? null,
          assignedTimeSlot: slot?.assignedTimeSlot ?? null,
        },
      });
    }
  });

  return prisma.syllabusPlan.findUnique({
    where: { id: planId },
    include: { topics: { orderBy: { orderIndex: "asc" } } },
  });
}
