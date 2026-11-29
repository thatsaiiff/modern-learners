/**
 * student-tutor.service.ts
 *
 * OmniRoute-powered Student AI Chatbot & Socratic Doubt Solver.
 * Connects student questions to:
 *  - Their current academic Class (6-10) & syllabus doubt profile
 *  - Socratic Dialectic (Elenchus) or Direct Explanation mode
 *  - Curated YouTube Study & Revision links per topic
 *  - AI_PRACTICE_QUOTA_CONFIG daily limit & token/cost accounting
 */

import prisma from "@/lib/prisma";
import { aiGateway } from "@/lib/ai";
import { MODEL_ROUTES } from "@/lib/ai/config";
import { getStudentQuotaStatus } from "./ai-quota.service";
import { searchStudyVideos, type StudyVideoResource } from "./youtube-study.service";
import type { Prisma } from "@prisma/client";

export interface StudentTutorHistoryPayload {
  messages: Array<{
    id: string;
    role: string;
    mode: string;
    content: string;
    topicId: string | null;
    youtubeQueries: StudyVideoResource[] | null;
    createdAt: Date;
  }>;
  quota: Awaited<ReturnType<typeof getStudentQuotaStatus>>;
  doubtTopics: Array<{
    id: string;
    title: string;
    status: string;
    subjectName: string;
  }>;
  omnirouteConfigured: boolean;
}

export async function getStudentTutorHistory(
  studentId: string
): Promise<StudentTutorHistoryPayload> {
  const [messages, quota, topics] = await Promise.all([
    prisma.studentTutorMessage.findMany({
      where: { studentId },
      orderBy: { createdAt: "asc" },
      take: 40,
    }),
    getStudentQuotaStatus(studentId),
    prisma.syllabusTopic.findMany({
      where: {
        studentId,
        status: {
          in: ["NOT_UNDERSTOOD", "HIGHLY_DOUBTFUL", "NEEDS_IMPROVEMENT", "NOT_STARTED"],
        },
      },
      include: { plan: { select: { subjectName: true } } },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
  ]);

  return {
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      mode: m.mode,
      content: m.content,
      topicId: m.topicId,
      youtubeQueries: Array.isArray(m.youtubeQueries)
        ? (m.youtubeQueries as unknown as StudyVideoResource[])
        : null,
      createdAt: m.createdAt,
    })),
    quota,
    doubtTopics: topics.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      subjectName: t.plan.subjectName,
    })),
    omnirouteConfigured: Boolean(process.env.OMNIROUTE_API_KEY),
  };
}

export async function askStudentAiTutor(input: {
  studentId: string;
  classNumber?: number | null;
  studentName?: string;
  question: string;
  mode?: "SOCRATIC" | "DIRECT";
  topicId?: string | null;
  subjectHint?: string;
}) {
  const question = input.question.trim();
  if (question.length < 2) {
    throw new Error("Please enter a question or doubt.");
  }

  const quota = await getStudentQuotaStatus(input.studentId);
  if (quota.quotasEnabled && quota.remainingToday <= 0) {
    throw new Error(
      `Daily AI Tutor limit reached (${quota.dailyTutorLimit} questions/day). Review your syllabus notes & revision videos, or try again tomorrow.`
    );
  }

  const mode = input.mode === "DIRECT" ? "DIRECT" : "SOCRATIC";

  let topicContext = "";
  let subjectContext = input.subjectHint?.trim() || "Science & Mathematics";
  let topicTitle = "";

  if (input.topicId) {
    const topic = await prisma.syllabusTopic.findUnique({
      where: { id: input.topicId },
      include: { plan: { select: { subjectName: true, title: true } } },
    });
    if (topic && topic.studentId === input.studentId) {
      topicTitle = topic.title;
      subjectContext = topic.plan.subjectName;
      topicContext = `Focused Syllabus Topic: "${topic.title}" (${topic.plan.subjectName}, Status: ${topic.status}, Stage: ${topic.currentStage}).`;
    }
  }

  const recentHistory = await prisma.studentTutorMessage.findMany({
    where: { studentId: input.studentId },
    orderBy: { createdAt: "desc" },
    take: 6,
  });

  const historyMessages = recentHistory.reverse().map((m) => ({
    role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
    content: m.content,
  }));

  const classLabel = input.classNumber ? `Class ${input.classNumber}` : "Classes 6–10";

  const systemPrompt =
    mode === "SOCRATIC"
      ? `You are the Modern Learners AI Socratic Tutor for ${classLabel} (${subjectContext}).
Follow the Socratic ULTR method (Inquire -> Understand -> Learn -> Test -> Repeat):
1. Give a crisp, encouraging intuition anchor (2-3 sentences max) explaining the core 'Why?' without overwhelming jargon.
2. Connect clearly to a concrete everyday or Class 6-10 exam example.
3. End with ONE sharp guiding Socratic check-question so the student proves understanding before moving to Test & Repeat.
${topicContext} Keep formatting clean with short bullet points.`
      : `You are the Modern Learners AI Study Mentor for ${classLabel} (${subjectContext}).
Provide a crystal-clear, step-by-step exam-ready explanation with exact formulas/definitions, common mistakes to avoid in board/tuition tests, and one quick self-test prompt at the end.
${topicContext}`;

  // Persist user message first
  await prisma.studentTutorMessage.create({
    data: {
      studentId: input.studentId,
      topicId: input.topicId ?? null,
      role: "user",
      mode,
      content: question,
    },
  });

  const youtubeMatches = await searchStudyVideos({
    query: topicTitle || question.slice(0, 80),
    subject: subjectContext,
    classNumber: input.classNumber,
  });

  let replyText = "";
  let modelName: string | null = null;
  let totalTokens: number | null = null;
  let estimatedCostUsd: number | null = null;

  if (!process.env.OMNIROUTE_API_KEY) {
    throw new Error(
      "OmniRoute API credentials (OMNIROUTE_BASE_URL and OMNIROUTE_API_KEY) are not configured on the server environment yet. Once configured, the AI Tutor will answer live using your OmniRoute endpoint."
    );
  }

  const aiRes = await aiGateway.generateText({
    model: mode === "SOCRATIC" ? MODEL_ROUTES.REASONING : MODEL_ROUTES.AUTO,
    systemPrompt,
    messages: [...historyMessages, { role: "user", content: question }],
    temperature: 0.35,
    maxTokens: 700,
    promptVersion: `tutor-${mode.toLowerCase()}-v1`,
    timeoutMs: 45000,
  });

  replyText = aiRes.text;
  modelName = aiRes.metadata.model;
  totalTokens = aiRes.metadata.totalTokens ?? null;
  estimatedCostUsd = aiRes.metadata.estimatedCostUsd ?? null;

  const savedAssistant = await prisma.studentTutorMessage.create({
    data: {
      studentId: input.studentId,
      topicId: input.topicId ?? null,
      role: "assistant",
      mode,
      content: replyText,
      youtubeQueries: youtubeMatches as unknown as Prisma.InputJsonValue,
      modelName,
      totalTokens,
      estimatedCostUsd,
    },
  });

  const updatedQuota = await getStudentQuotaStatus(input.studentId);

  return {
    message: {
      id: savedAssistant.id,
      role: savedAssistant.role,
      mode: savedAssistant.mode,
      content: savedAssistant.content,
      topicId: savedAssistant.topicId,
      youtubeQueries: youtubeMatches,
      createdAt: savedAssistant.createdAt,
    },
    quota: updatedQuota,
  };
}
