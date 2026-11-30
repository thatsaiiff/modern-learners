import { z } from "zod";
import prisma from "@/lib/prisma";
import { PaperStatus, PracticeSourceType, PracticeVisibility, SyllabusTopicStatus } from "@prisma/client";
import { aiGateway } from "@/lib/ai";
import { MODEL_ROUTES } from "@/lib/ai/config";
import { generatePracticeCode } from "./roll.service";
import { buildPracticeQuestionSnapshot } from "./practice-paper.service";
import type { ImportedQuestion } from "./exam-importer.service";
import { logAudit } from "./audit.service";

export interface CompletedSyllabusTopicPracticeItem {
  id: string;
  planId: string;
  planTitle: string;
  subjectName: string;
  unitName: string | null;
  title: string;
  completedAt: string | null;
  completionRecency: "COMPLETED_JUST_NOW" | "MARKED_COMPLETED";
  completedLabel: "Completed just now" | "Marked completed";
  hasGeneratedPaper: boolean;
}

const JUST_NOW_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function getCompletedSyllabusTopicsForPractice(
  studentId: string
): Promise<CompletedSyllabusTopicPracticeItem[]> {
  const [topics, existingPapers] = await Promise.all([
    prisma.syllabusTopic.findMany({
      where: { studentId, status: SyllabusTopicStatus.COMPLETED },
      include: {
        plan: {
          select: { title: true, subjectName: true },
        },
      },
      orderBy: [{ completedAt: "desc" }, { updatedAt: "desc" }],
    }),
    prisma.practicePaper.findMany({
      where: {
        ownerStudentId: studentId,
        status: PaperStatus.ACTIVE,
        sourceType: PracticeSourceType.AI_GENERATED,
      },
      select: { chapter: true, topic: true },
    }),
  ]);

  const generatedKeys = new Set(
    existingPapers
      .flatMap((p) => [p.chapter?.toLowerCase().trim(), p.topic?.toLowerCase().trim()])
      .filter((v): v is string => Boolean(v))
  );

  const now = Date.now();
  return topics.map((t) => {
    const completedDate = t.completedAt ?? t.updatedAt;
    const isJustNow = now - completedDate.getTime() <= JUST_NOW_WINDOW_MS;
    return {
      id: t.id,
      planId: t.planId,
      planTitle: t.plan.title,
      subjectName: t.plan.subjectName,
      unitName: t.unitName,
      title: t.title,
      completedAt: completedDate.toISOString(),
      completionRecency: isJustNow ? "COMPLETED_JUST_NOW" : "MARKED_COMPLETED",
      completedLabel: isJustNow ? "Completed just now" : "Marked completed",
      hasGeneratedPaper: generatedKeys.has(t.title.toLowerCase().trim()),
    };
  });
}

const aiOptionSchema = z.object({
  id: z.string().min(1).max(16),
  text: z.string().min(1).max(600),
  correct: z.boolean(),
});

const aiQuestionSchema = z.object({
  type: z.enum(["mcq", "true_false", "numerical", "fill_in_blank", "short_answer"]),
  marks: z.number().min(1).max(10).optional().default(1),
  questionText: z.string().min(6).max(2000),
  options: z.array(aiOptionSchema).optional().default([]),
  answer: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional().nullable(),
  explanation: z.string().min(3).max(1500),
  boardTag: z.string().max(120).optional(),
});

const aiPaperResponseSchema = z.object({
  paperTitle: z.string().min(3).max(160),
  description: z.string().min(6).max(500),
  instructions: z.string().min(6).max(800),
  questions: z.array(aiQuestionSchema).min(3).max(20),
});

function toImportedQuestion(
  q: z.input<typeof aiQuestionSchema>,
  index: number,
  chapter: string
): ImportedQuestion {
  const boardSuffix = q.boardTag ? ` <em>(${q.boardTag})</em>` : "";
  const formattedText = `<p>${q.questionText}${boardSuffix}</p>`;

  if (q.type === "mcq") {
    let options = (q.options ?? []).slice(0, 4);
    if (options.length < 2) {
      options = [
        { id: "A", text: "Statement aligns with ICSE standard rule", correct: true },
        { id: "B", text: "Statement contradicts experimental evidence", correct: false },
        { id: "C", text: "Cannot be determined from given data", correct: false },
        { id: "D", text: "None of the above", correct: false },
      ];
    }
    const anyCorrect = options.some((o) => o.correct);
    if (!anyCorrect && options[0]) {
      options[0] = { ...options[0], correct: true };
    }
    return {
      id: `AI-${index}`,
      type: "mcq",
      topic: chapter,
      chapter,
      difficulty: "medium",
      marks: q.marks || 1,
      question: { text: formattedText },
      options,
      explanation: q.explanation,
    };
  }

  if (q.type === "true_false") {
    const boolVal =
      typeof q.answer === "boolean"
        ? q.answer
        : String(q.answer ?? "true").trim().toLowerCase() !== "false";
    return {
      id: `AI-${index}`,
      type: "true_false",
      topic: chapter,
      chapter,
      difficulty: "easy",
      marks: q.marks || 1,
      question: { text: formattedText },
      options: [],
      answer: boolVal,
      explanation: q.explanation,
    };
  }

  if (q.type === "numerical") {
    const num =
      typeof q.answer === "number"
        ? q.answer
        : Number.parseFloat(String(q.answer ?? "0")) || 0;
    return {
      id: `AI-${index}`,
      type: "numerical",
      topic: chapter,
      chapter,
      difficulty: "medium",
      marks: q.marks || 2,
      question: { text: formattedText },
      options: [],
      answer: { value: num, tolerance: 0.05 },
      explanation: q.explanation,
    };
  }

  if (q.type === "fill_in_blank") {
    const accepted = Array.isArray(q.answer)
      ? q.answer.map(String)
      : [String(q.answer ?? "answer").trim() || "answer"];
    return {
      id: `AI-${index}`,
      type: "fill_in_blank",
      topic: chapter,
      chapter,
      difficulty: "medium",
      marks: q.marks || 1,
      question: { text: formattedText },
      options: [],
      answer: accepted,
      explanation: q.explanation,
    };
  }

  // short_answer
  const expectedText = Array.isArray(q.answer)
    ? q.answer.join("; ")
    : String(q.answer ?? q.explanation).trim();

  return {
    id: `AI-${index}`,
    type: "short_answer",
    topic: chapter,
    chapter,
    difficulty: "medium",
    marks: q.marks || 2,
    question: { text: formattedText },
    options: [],
    answer: expectedText,
    explanation: q.explanation,
  };
}

export async function generateIcsePracticePaper(input: {
  studentId: string;
  studentClassId: string | null;
  classNumber?: number | null;
  chapterTitle: string;
  subjectName?: string;
  topicId?: string;
  questionCount?: number;
  durationMinutes?: number;
  studentPrompt?: string;
  referenceText?: string;
  referenceImageBase64?: string;
  referenceImageMimeType?: string;
  shareWithClass?: boolean;
}) {
  if (!process.env.OMNIROUTE_API_KEY) {
    throw new Error(
      "OMNIROUTE_API_KEY is not configured on the server. Live AI paper generation requires OmniRoute API credentials."
    );
  }

  const chapterTitle = input.chapterTitle.trim();
  if (!chapterTitle) {
    throw new Error("Chapter or completed topic name is required.");
  }

  const count = Math.max(5, Math.min(15, Number(input.questionCount) || 8));
  const durationMinutes = Math.max(10, Math.min(90, Number(input.durationMinutes) || 25));

  // Verify optional syllabus topic ownership if passed
  let subjectName = input.subjectName?.trim() || "";
  if (input.topicId) {
    const ownedTopic = await prisma.syllabusTopic.findUnique({
      where: { id: input.topicId },
      include: { plan: { select: { subjectName: true } } },
    });
    if (ownedTopic && ownedTopic.studentId === input.studentId) {
      if (!subjectName) subjectName = ownedTopic.plan.subjectName;
    }
  }

  const classLabel = input.classNumber ? `Class ${input.classNumber}` : "Classes 6–10";
  const effectiveSubject = subjectName || "Science & Mathematics";

  const systemPrompt = [
    `You are a senior ICSE / CISCE board examination paper setter for ${classLabel} (${effectiveSubject}).`,
    `Create an authentic, exam-ready ${count}-question practice paper strictly on the completed syllabus chapter: "${chapterTitle}".`,
    `Focus primarily on:`,
    `1) Questions based on ICSE board past papers that already appeared in previous years (tag them clearly in boardTag like "ICSE Past Paper Pattern" or "High-Yield Expected").`,
    `2) The most important conceptual, numerical, and application questions likely to appear in upcoming school & ICSE board exams.`,
    `Mix question types across: "mcq" (4 options A/B/C/D with exact 1 correct: true), "true_false" (boolean answer), "numerical" (numeric answer), "fill_in_blank" (concise answer array e.g. ["isotopes"]), and "short_answer" (concise board-precision key answer).`,
    `For every question provide a clear step-by-step ICSE marking explanation.`,
  ].join(" ");

  const userInstructions = [
    `Chapter: ${chapterTitle}`,
    `Subject: ${effectiveSubject} (${classLabel})`,
    `Target Question Count: ${count}`,
    input.studentPrompt?.trim()
      ? `Student prompt focus: ${input.studentPrompt.trim()}`
      : `Focus on high-probability ICSE board past-year & expected exam questions.`,
    input.referenceText?.trim()
      ? `Reference previous paper / notes attached by student:\n${input.referenceText.trim().slice(0, 6000)}`
      : "",
    `Return strict JSON matching the schema with ${count} questions.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const useVision = Boolean(input.referenceImageBase64 && input.referenceImageMimeType);

  const aiResult = await aiGateway.generateStructured({
    model: useVision ? MODEL_ROUTES.VISION : MODEL_ROUTES.REASONING,
    systemPrompt,
    messages: [
      {
        role: "user",
        content: useVision
          ? [
              {
                type: "text",
                text: `${userInstructions}\n\nAlso analyze the attached previous question paper image to mirror its question rigor, phrasing style, and important concepts.`,
              },
              {
                type: "image_url",
                imageUrl: {
                  url: `data:${input.referenceImageMimeType};base64,${input.referenceImageBase64}`,
                  detail: "high",
                },
              },
            ]
          : userInstructions,
      },
    ],
    schema: aiPaperResponseSchema,
    promptVersion: "practice-icse-gen-v1",
    temperature: 0.35,
    maxTokens: 4000,
    timeoutMs: 90000,
  });

  const normalizedQuestions = aiResult.data.questions
    .slice(0, count)
    .map((q, idx) => toImportedQuestion(q, idx + 1, chapterTitle));

  const totalMarks = normalizedQuestions.reduce((sum, q) => sum + (q.marks || 1), 0);

  const matchedSubject = effectiveSubject
    ? await prisma.subject.findFirst({
        where: { name: { contains: effectiveSubject.split(" ")[0], mode: "insensitive" } },
        select: { id: true, name: true },
      })
    : null;

  const visibility =
    input.shareWithClass && input.studentClassId
      ? PracticeVisibility.SHARED_CLASS
      : PracticeVisibility.PRIVATE;

  const paper = await prisma.$transaction(async (tx) => {
    const practiceCode = await generatePracticeCode(tx);

    const created = await tx.practicePaper.create({
      data: {
        practiceCode,
        title: aiResult.data.paperTitle || `${chapterTitle} — ICSE Board Practice`,
        description: aiResult.data.description,
        instructions: aiResult.data.instructions,
        classId: input.studentClassId,
        subjectId: matchedSubject?.id ?? null,
        chapter: chapterTitle,
        topic: chapterTitle,
        totalQuestions: normalizedQuestions.length,
        totalMarks,
        durationMinutes,
        sourceType: PracticeSourceType.AI_GENERATED,
        sourceMeta: {
          board: "ICSE",
          generatedByModel: aiResult.metadata.model,
          provider: aiResult.metadata.provider,
          hasReferencePaper: Boolean(useVision || input.referenceText?.trim()),
          studentPrompt: input.studentPrompt?.trim() ?? null,
        },
        visibility,
        ownerStudentId: input.studentId,
        status: PaperStatus.ACTIVE,
      },
    });

    for (let i = 0; i < normalizedQuestions.length; i++) {
      const q = normalizedQuestions[i];
      await tx.practicePaperQuestion.create({
        data: {
          practicePaperId: created.id,
          questionSnapshot: buildPracticeQuestionSnapshot(q, i + 1, chapterTitle, chapterTitle) as never,
          marks: q.marks || 1,
          orderNumber: i + 1,
        },
      });
    }

    return created;
  });

  await logAudit({
    actorId: input.studentId,
    actorRole: "STUDENT",
    action: "PRACTICE_AI_PAPER_GENERATED",
    entityType: "PracticePaper",
    entityId: paper.id,
    newValue: {
      practiceCode: paper.practiceCode,
      chapter: chapterTitle,
      totalQuestions: paper.totalQuestions,
      totalMarks: paper.totalMarks,
      durationMinutes,
    },
  });

  return {
    paper: {
      id: paper.id,
      practiceCode: paper.practiceCode,
      title: paper.title,
      description: paper.description,
      chapter: paper.chapter,
      totalQuestions: paper.totalQuestions,
      totalMarks: paper.totalMarks,
      durationMinutes: paper.durationMinutes,
      visibility: paper.visibility,
    },
    model: aiResult.metadata.model,
  };
}
