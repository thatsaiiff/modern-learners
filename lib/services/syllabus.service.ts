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
import { maybeAssignHomeworkOnTopicCompleted } from "./homework.service";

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

  const normalizedSubject = (input.subjectName?.trim() || extracted.subjectName || "General").toLowerCase();
  const normTopicTitle = (t: string) =>
    t
      .toLowerCase()
      .replace(/^\d+[\.)\s-]+/, "")
      .replace(/\s+/g, " ")
      .trim();

  // Deduplicate within the incoming batch itself
  const seenBatch = new Set<string>();
  const uniqueIncoming: typeof extracted.topics = [];
  for (const t of extracted.topics) {
    const key = normTopicTitle(t.title);
    if (!key || seenBatch.has(key)) continue;
    seenBatch.add(key);
    uniqueIncoming.push(t);
  }

  const findExistingPlans = async () => {
    try {
      const found = await Promise.resolve(
        prisma.syllabusPlan.findMany({
          where: { studentId },
          include: { topics: { orderBy: { orderIndex: "asc" } } },
        }),
      );
      return Array.isArray(found) ? found : [];
    } catch {
      return [];
    }
  };
  const existingPlans = await findExistingPlans();
  const matchingPlan = existingPlans.find(
    (p) => p.subjectName.trim().toLowerCase() === normalizedSubject
  );

  if (matchingPlan) {
    const existingKeys = new Set(matchingPlan.topics.map((t) => normTopicTitle(t.title)));
    const newTopicsToAdd = uniqueIncoming.filter((t) => !existingKeys.has(normTopicTitle(t.title)));
    const skippedDuplicates = uniqueIncoming.length - newTopicsToAdd.length;
    const baseIndex = matchingPlan.topics.length;

    const draftNew = newTopicsToAdd.map((t, idx) => ({
      unitName: t.unitName ?? "Core Syllabus",
      title: t.title.trim(),
      orderIndex: baseIndex + idx,
      status: SyllabusTopicStatus.NOT_STARTED,
      currentStage: "INQUIRE",
      estimatedMinutes: t.estimatedMinutes ?? 45,
      socraticPrompt:
        t.socraticPrompt ??
        `Before memorizing "${t.title}", why does this principle hold and what would break if a key assumption changed?`,
      youtubeQuery: t.youtubeQuery ?? `${t.title} ${matchingPlan.subjectName} revision`,
    }));

    if (draftNew.length > 0) {
      const schedule = buildSocraticSchedule(draftNew, {
        examTargetDate: examTargetDate ?? matchingPlan.examTargetDate,
        dailyMinutes: matchingPlan.dailyMinutes,
      });
      await prisma.syllabusTopic.createMany({
        data: draftNew.map((topic, idx) => ({
          planId: matchingPlan.id,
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
      });
    }

    const updatedPlan = await prisma.syllabusPlan.findUniqueOrThrow({
      where: { id: matchingPlan.id },
      include: { topics: { orderBy: { orderIndex: "asc" } } },
    });
    return Object.assign(updatedPlan, {
      mergedIntoExisting: true,
      addedCount: draftNew.length,
      skippedDuplicates,
    });
  }

  const draftTopics = uniqueIncoming.map((t, idx) => ({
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
    include: { plan: { select: { subjectName: true } } },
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

  if (
    existing.status !== SyllabusTopicStatus.COMPLETED &&
    nextStatus === SyllabusTopicStatus.COMPLETED
  ) {
    try {
      await maybeAssignHomeworkOnTopicCompleted(studentId, {
        title: updated.title,
        planSubjectName: existing.plan?.subjectName,
      });
    } catch (hwErr) {
      console.warn("[syllabus] Auto-homework generation skipped:", hwErr);
    }
  }

  return { topic: updated, videos };
}

export async function deleteSyllabusTopic(topicId: string, studentId: string) {
  const existing = await prisma.syllabusTopic.findUnique({
    where: { id: topicId },
    select: { id: true, studentId: true, title: true },
  });
  if (!existing || existing.studentId !== studentId) {
    throw new Error("Syllabus topic not found.");
  }
  await prisma.syllabusTopic.delete({ where: { id: topicId } });
  return { deletedTopicId: topicId, title: existing.title };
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

export interface AdminSyllabusRosterStudent {
  id: string;
  studentCode: string;
  name: string;
  status: string;
  classNumber: number | null;
  className: string | null;
  rollNumber: string | null;
  planCount: number;
  totalTopics: number;
  completedCount: number;
  inProgressCount: number;
  flaggedCount: number;
  notStartedCount: number;
  completionRate: number;
  subjects: string[];
  lastUpdatedAt: string | null;
}

export interface AdminSyllabusRosterResponse {
  students: AdminSyllabusRosterStudent[];
  summary: {
    totalStudents: number;
    studentsWithPlans: number;
    totalTopics: number;
    completedTopics: number;
    flaggedTopics: number;
    averageCompletionRate: number;
  };
}

/**
 * Lists all enrolled students along with per-student syllabus plan and topic progress
 * for the Admin individual syllabus tracker.
 */
export async function getAdminSyllabusRoster(filters?: {
  classNumber?: number;
  search?: string;
  attentionOnly?: boolean;
}): Promise<AdminSyllabusRosterResponse> {
  const students = await prisma.student.findMany({
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      studentCode: true,
      name: true,
      status: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: {
          rollNumber: true,
          class: {
            select: {
              classNumber: true,
              name: true,
            },
          },
        },
      },
      syllabusPlans: {
        select: {
          id: true,
          subjectName: true,
          updatedAt: true,
        },
      },
      syllabusTopics: {
        select: {
          status: true,
          updatedAt: true,
        },
      },
    },
  });

  const rows: AdminSyllabusRosterStudent[] = students.map((s) => {
    const enrollment = s.enrollments[0] ?? null;
    const totalTopics = s.syllabusTopics.length;
    const completedCount = s.syllabusTopics.filter(
      (t) => t.status === SyllabusTopicStatus.COMPLETED
    ).length;
    const flaggedCount = s.syllabusTopics.filter(
      (t) =>
        t.status === SyllabusTopicStatus.HIGHLY_DOUBTFUL ||
        t.status === SyllabusTopicStatus.NOT_UNDERSTOOD ||
        t.status === SyllabusTopicStatus.NEEDS_IMPROVEMENT
    ).length;
    const inProgressCount = s.syllabusTopics.filter(
      (t) =>
        t.status === SyllabusTopicStatus.UNDERSTAND ||
        t.status === SyllabusTopicStatus.LEARN ||
        t.status === SyllabusTopicStatus.TEST ||
        t.status === SyllabusTopicStatus.REPEAT
    ).length;
    const notStartedCount = s.syllabusTopics.filter(
      (t) => t.status === SyllabusTopicStatus.NOT_STARTED
    ).length;
    const completionRate =
      totalTopics > 0 ? Number(((completedCount / totalTopics) * 100).toFixed(1)) : 0;

    const latestTimestamp = [
      ...s.syllabusPlans.map((p) => p.updatedAt.getTime()),
      ...s.syllabusTopics.map((t) => t.updatedAt.getTime()),
    ].sort((a, b) => b - a)[0];

    const subjects = Array.from(
      new Set(s.syllabusPlans.map((p) => p.subjectName).filter(Boolean))
    );

    return {
      id: s.id,
      studentCode: s.studentCode,
      name: s.name,
      status: s.status,
      classNumber: enrollment?.class?.classNumber ?? null,
      className: enrollment?.class?.name ?? null,
      rollNumber: enrollment?.rollNumber ?? null,
      planCount: s.syllabusPlans.length,
      totalTopics,
      completedCount,
      inProgressCount,
      flaggedCount,
      notStartedCount,
      completionRate,
      subjects,
      lastUpdatedAt: latestTimestamp ? new Date(latestTimestamp).toISOString() : null,
    };
  });

  const totalStudents = rows.length;
  const studentsWithPlans = rows.filter((r) => r.planCount > 0).length;
  const totalTopics = rows.reduce((sum, r) => sum + r.totalTopics, 0);
  const completedTopics = rows.reduce((sum, r) => sum + r.completedCount, 0);
  const flaggedTopics = rows.reduce((sum, r) => sum + r.flaggedCount, 0);
  const trackedRows = rows.filter((r) => r.totalTopics > 0);
  const averageCompletionRate =
    trackedRows.length > 0
      ? Number(
          (
            trackedRows.reduce((sum, r) => sum + r.completionRate, 0) / trackedRows.length
          ).toFixed(1)
        )
      : 0;

  let filtered = rows;
  if (filters?.classNumber) {
    filtered = filtered.filter((r) => r.classNumber === filters.classNumber);
  }
  if (filters?.search && filters.search.trim().length > 0) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q) ||
        (r.rollNumber ?? "").toLowerCase().includes(q) ||
        r.subjects.some((subj) => subj.toLowerCase().includes(q))
    );
  }
  if (filters?.attentionOnly) {
    filtered = filtered.filter((r) => r.flaggedCount > 0 || r.planCount === 0);
  }

  return {
    students: filtered,
    summary: {
      totalStudents,
      studentsWithPlans,
      totalTopics,
      completedTopics,
      flaggedTopics,
      averageCompletionRate,
    },
  };
}

/**
 * Returns full student profile metadata plus all syllabus plans & topics for Admin inspection.
 */
export async function getAdminStudentSyllabusDetail(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      studentCode: true,
      name: true,
      status: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: {
          rollNumber: true,
          class: {
            select: {
              classNumber: true,
              name: true,
            },
          },
        },
      },
    },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  const overview = await getStudentSyllabusOverview(studentId);
  const enrollment = student.enrollments[0] ?? null;

  return {
    student: {
      id: student.id,
      studentCode: student.studentCode,
      name: student.name,
      status: student.status,
      classNumber: enrollment?.class?.classNumber ?? null,
      className: enrollment?.class?.name ?? null,
      rollNumber: enrollment?.rollNumber ?? null,
    },
    ...overview,
  };
}

/**
 * Allows an admin to append a topic to an existing student's syllabus plan.
 */
export async function addTopicToSyllabusPlan(
  planId: string,
  input: {
    title: string;
    unitName?: string | null;
    estimatedMinutes?: number;
    status?: SyllabusTopicStatus;
    assignedDate?: string | null;
    assignedTimeSlot?: string | null;
    studentNotes?: string | null;
  }
) {
  const plan = await prisma.syllabusPlan.findUnique({
    where: { id: planId },
    include: {
      topics: {
        orderBy: { orderIndex: "desc" },
        take: 1,
      },
    },
  });

  if (!plan) {
    throw new Error("Syllabus plan not found.");
  }

  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    throw new Error("Topic title is required.");
  }

  const nextOrder = (plan.topics[0]?.orderIndex ?? -1) + 1;
  const status = input.status ?? SyllabusTopicStatus.NOT_STARTED;

  return prisma.syllabusTopic.create({
    data: {
      planId: plan.id,
      studentId: plan.studentId,
      unitName: input.unitName?.trim() || "Core Syllabus",
      title: trimmedTitle.slice(0, 200),
      orderIndex: nextOrder,
      status,
      currentStage: status === SyllabusTopicStatus.COMPLETED ? "REPEAT" : "INQUIRE",
      estimatedMinutes: Math.max(15, Math.min(180, input.estimatedMinutes ?? 45)),
      assignedDate: input.assignedDate ? new Date(input.assignedDate) : null,
      assignedTimeSlot: input.assignedTimeSlot?.trim() || null,
      studentNotes: input.studentNotes?.trim() || null,
      completedAt: status === SyllabusTopicStatus.COMPLETED ? new Date() : null,
      youtubeQuery: `${trimmedTitle} ${plan.subjectName} revision`,
      socraticPrompt: `Why does "${trimmedTitle}" behave the way it does, and what happens if one condition changes?`,
    },
  });
}

/**
 * Allows an admin to delete a syllabus plan and its child topics.
 */
export async function deleteSyllabusPlan(planId: string) {
  const existing = await prisma.syllabusPlan.findUnique({
    where: { id: planId },
    select: { id: true },
  });
  if (!existing) {
    throw new Error("Syllabus plan not found.");
  }
  await prisma.syllabusPlan.delete({ where: { id: planId } });
  return { deletedId: planId };
}
