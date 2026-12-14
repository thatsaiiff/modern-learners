import { z } from "zod";
import { aiGateway } from "@/lib/ai";
import { MODEL_ROUTES, getAiGatewayConfig, hasOmniRouteFallbackConfig } from "@/lib/ai/config";
import {
  parseAndValidateExamHtml,
  type ImportPreviewResult,
  type ImportedQuestion,
} from "./exam-importer.service";
import { sanitizeQuestionHtml } from "./sanitizer.service";

export const examAiGenerationCountsSchema = z.object({
  mcq: z.number().int().min(0).max(35).default(0),
  true_false: z.number().int().min(0).max(20).default(0),
  multiple_correct: z.number().int().min(0).max(15).default(0),
  numerical: z.number().int().min(0).max(20).default(0),
  fill_in_blank: z.number().int().min(0).max(20).default(0),
  short_answer: z.number().int().min(0).max(25).default(0),
  long_answer: z.number().int().min(0).max(12).default(0),
});

export const examAiMarksSchema = z.object({
  objective: z.number().positive().max(5).default(1),
  numerical: z.number().positive().max(10).default(2),
  short_answer: z.number().positive().max(10).default(3),
  long_answer: z.number().positive().max(15).default(5),
});

export const generateExamFromTopicsInputSchema = z
  .object({
    title: z.string().trim().max(160).optional(),
    classNumber: z.number().int().min(1).max(12).default(8),
    subject: z.string().trim().min(1, "Subject is required").max(80),
    chapter: z.string().trim().max(160).optional(),
    topicsText: z.string().trim().max(2500).optional().default(""),
    sourceText: z.string().trim().max(24000).optional().default(""),
    instructions: z.string().trim().max(1500).optional(),
    durationMinutes: z.number().int().min(10).max(180).default(60),
    passingPercentage: z.number().min(0).max(100).default(80),
    difficulty: z.enum(["easy", "medium", "hard", "mixed"]).default("mixed"),
    generationMode: z.enum(["topics_and_notes", "convert_source_text"]).default("topics_and_notes"),
    counts: examAiGenerationCountsSchema.optional(),
    marks: examAiMarksSchema.optional(),
  })
  .refine((val) => val.topicsText.trim().length > 0 || val.sourceText.trim().length > 0, {
    message: "Provide at least one syllabus topic or paste source text / notes.",
  });

export type GenerateExamFromTopicsInput = z.infer<typeof generateExamFromTopicsInputSchema>;

const aiGeneratedOptionSchema = z.object({
  id: z.string().trim().min(1).max(8),
  text: z.string().trim().min(1).max(500),
  correct: z.boolean(),
});

const aiGeneratedRubricCriterionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(800).optional(),
  maxMarks: z.number().positive(),
  keywords: z.array(z.string().trim().min(1)).max(15).optional(),
});

const aiGeneratedQuestionSchema = z.object({
  type: z.enum([
    "mcq",
    "true_false",
    "multiple_correct",
    "numerical",
    "fill_in_blank",
    "short_answer",
    "long_answer",
  ]),
  topic: z.string().trim().max(120).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional().default("medium"),
  marks: z.number().positive().max(15).optional(),
  questionText: z.string().trim().min(4).max(3500),
  options: z.array(aiGeneratedOptionSchema).optional().default([]),
  answer: z
    .union([
      z.string(),
      z.number(),
      z.boolean(),
      z.array(z.string()),
      z.object({ value: z.number(), tolerance: z.number().optional() }),
    ])
    .optional()
    .nullable(),
  explanation: z.string().trim().min(2).max(2000).optional(),
  rubricCriteria: z.array(aiGeneratedRubricCriterionSchema).optional(),
});

const aiExamPaperResponseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(500).optional(),
  instructions: z.string().trim().max(1200).optional(),
  chapter: z.string().trim().max(160).optional(),
  questions: z.array(aiGeneratedQuestionSchema).min(1).max(45),
});

export interface GeneratedExamPaperResult {
  htmlContent: string;
  preview: ImportPreviewResult;
  generatedByModel: string;
  provider: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseTopicsList(topicsText: string): string[] {
  return topicsText
    .split(/[\n,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function buildSubjectPrefix(subject: string): string {
  const letters = subject.replace(/[^a-zA-Z]/g, "").toUpperCase();
  if (!letters) return "EXM";
  return letters.slice(0, 4);
}

function normalizeNumericalAnswer(raw: z.infer<typeof aiGeneratedQuestionSchema>["answer"]): {
  value: number;
  tolerance: number;
} {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "value" in raw) {
    const val = Number(raw.value);
    const tol = raw.tolerance !== undefined ? Math.abs(Number(raw.tolerance)) : 0.05;
    return {
      value: Number.isFinite(val) ? val : 0,
      tolerance: Number.isFinite(tol) ? tol : 0.05,
    };
  }
  const parsed = typeof raw === "number" ? raw : Number.parseFloat(String(raw ?? "0"));
  return {
    value: Number.isFinite(parsed) ? parsed : 0,
    tolerance: 0.05,
  };
}

function normalizeRubricCriteria(
  rawCriteria: z.infer<typeof aiGeneratedRubricCriterionSchema>[] | undefined,
  totalMarks: number,
  fallbackAnswer: string
) {
  if (!rawCriteria || rawCriteria.length === 0) {
    return [
      {
        id: "c1",
        title: "Core concept & accurate board terminology",
        description: fallbackAnswer.slice(0, 320),
        maxMarks: totalMarks,
      },
    ];
  }

  const sanitized = rawCriteria.slice(0, 8).map((c, idx) => ({
    id: c.id || `c${idx + 1}`,
    title: c.title,
    ...(c.description ? { description: c.description } : {}),
    maxMarks: Number(Math.max(0.5, c.maxMarks).toFixed(2)),
    ...(c.keywords && c.keywords.length > 0 ? { keywords: c.keywords } : {}),
  }));

  const currentSum = sanitized.reduce((acc, c) => acc + c.maxMarks, 0);
  if (Math.abs(currentSum - totalMarks) > 0.01 && currentSum > 0) {
    // Scale criteria proportionally and align last criterion to avoid floating drift
    let running = 0;
    for (let i = 0; i < sanitized.length; i++) {
      if (i === sanitized.length - 1) {
        sanitized[i].maxMarks = Number(Math.max(0.25, totalMarks - running).toFixed(2));
      } else {
        const scaled = Number(((sanitized[i].maxMarks / currentSum) * totalMarks).toFixed(2));
        sanitized[i].maxMarks = Math.max(0.25, scaled);
        running += sanitized[i].maxMarks;
      }
    }
  }

  return sanitized;
}

function normalizeGeneratedQuestion(
  q: z.input<typeof aiGeneratedQuestionSchema>,
  index: number,
  prefix: string,
  classNumber: number,
  fallbackTopic: string,
  chapterName: string,
  marksConfig: z.infer<typeof examAiMarksSchema>,
  defaultDifficulty: "easy" | "medium" | "hard" | "mixed"
): ImportedQuestion {
  const qId = `${prefix}${classNumber}-${String(index + 1).padStart(3, "0")}`;
  const rawHtml = q.questionText.includes("<")
    ? q.questionText
    : `<p>${escapeHtml(q.questionText)}</p>`;
  const sanitizedQuestionHtml = sanitizeQuestionHtml(rawHtml) || `<p>${escapeHtml(q.questionText)}</p>`;

  const difficulty: "easy" | "medium" | "hard" =
    q.difficulty ??
    (defaultDifficulty === "mixed"
      ? index % 3 === 0
        ? "easy"
        : index % 3 === 1
          ? "medium"
          : "hard"
      : defaultDifficulty);

  const resolvedMarks =
    q.marks && q.marks > 0
      ? Number(q.marks)
      : q.type === "long_answer"
        ? marksConfig.long_answer
        : q.type === "short_answer"
          ? marksConfig.short_answer
          : q.type === "numerical"
            ? marksConfig.numerical
            : marksConfig.objective;

  const topic = q.topic?.trim() || fallbackTopic;
  const explanation = q.explanation?.trim() || "Verify concept with ICSE syllabus standard steps.";

  if (q.type === "mcq") {
    const rawOpts = (q.options ?? []).slice(0, 4);
    const defaultLabels = ["A", "B", "C", "D"];
    let options =
      rawOpts.length >= 2
        ? rawOpts.map((opt, idx) => ({
            id: opt.id?.trim() || defaultLabels[idx] || String(idx + 1),
            text: opt.text.trim(),
            correct: Boolean(opt.correct),
          }))
        : [
            { id: "A", text: "Statement is scientifically accurate", correct: true },
            { id: "B", text: "Statement is false", correct: false },
            { id: "C", text: "Insufficient data", correct: false },
            { id: "D", text: "None of the above", correct: false },
          ];

    // Official MCQ allows exact 1 correct option
    const firstCorrectIdx = options.findIndex((o) => o.correct);
    options = options.map((o, idx) => ({
      ...o,
      correct: firstCorrectIdx >= 0 ? idx === firstCorrectIdx : idx === 0,
    }));

    return {
      id: qId,
      type: "mcq",
      topic,
      chapter: chapterName,
      difficulty,
      marks: resolvedMarks,
      question: { text: sanitizedQuestionHtml },
      options,
      explanation,
    };
  }

  if (q.type === "multiple_correct") {
    const rawOpts = (q.options ?? []).slice(0, 5);
    const defaultLabels = ["A", "B", "C", "D", "E"];
    const options =
      rawOpts.length >= 2
        ? rawOpts.map((opt, idx) => ({
            id: opt.id?.trim() || defaultLabels[idx] || String(idx + 1),
            text: opt.text.trim(),
            correct: Boolean(opt.correct),
          }))
        : [
            { id: "A", text: "First valid property", correct: true },
            { id: "B", text: "Second valid property", correct: true },
            { id: "C", text: "Unrelated condition", correct: false },
            { id: "D", text: "Contradictory statement", correct: false },
          ];
    if (!options.some((o) => o.correct)) {
      options[0].correct = true;
    }

    return {
      id: qId,
      type: "multiple_correct",
      topic,
      chapter: chapterName,
      difficulty,
      marks: resolvedMarks,
      question: { text: sanitizedQuestionHtml },
      options,
      explanation,
    };
  }

  if (q.type === "true_false") {
    const boolVal =
      typeof q.answer === "boolean"
        ? q.answer
        : String(q.answer ?? "true").trim().toLowerCase() !== "false";

    return {
      id: qId,
      type: "true_false",
      topic,
      chapter: chapterName,
      difficulty,
      marks: resolvedMarks,
      question: { text: sanitizedQuestionHtml },
      options: [],
      answer: boolVal,
      explanation,
    };
  }

  if (q.type === "numerical") {
    return {
      id: qId,
      type: "numerical",
      topic,
      chapter: chapterName,
      difficulty,
      marks: resolvedMarks,
      question: { text: sanitizedQuestionHtml },
      options: [],
      answer: normalizeNumericalAnswer(q.answer),
      explanation,
    };
  }

  if (q.type === "fill_in_blank") {
    const accepted = Array.isArray(q.answer)
      ? q.answer.map((a) => String(a).trim()).filter(Boolean)
      : [String(q.answer ?? "answer").trim() || "answer"];

    return {
      id: qId,
      type: "fill_in_blank",
      topic,
      chapter: chapterName,
      difficulty,
      marks: resolvedMarks,
      question: { text: sanitizedQuestionHtml },
      options: [],
      answer: accepted.length > 0 ? accepted : ["answer"],
      caseSensitive: false,
      explanation,
    };
  }

  // short_answer | long_answer
  const expectedAnswer = Array.isArray(q.answer)
    ? q.answer.join("; ")
    : String(q.answer ?? explanation).trim() || explanation;

  const criteria = normalizeRubricCriteria(q.rubricCriteria, resolvedMarks, expectedAnswer);

  return {
    id: qId,
    type: q.type,
    topic,
    chapter: chapterName,
    difficulty,
    marks: resolvedMarks,
    question: { text: sanitizedQuestionHtml },
    options: [],
    explanation,
    evaluation: {
      mode: "teacher_or_ai",
      rubric: {
        totalMarks: resolvedMarks,
        criteria,
      },
    },
  };
}

/**
 * Generates a self-contained Mindora / modern-learners-exam v1.0 HTML file
 * embedding the validated structured JSON payload and clean printable preview body.
 */
export function buildExamHtmlDocument(params: {
  title: string;
  classNumber: number;
  subject: string;
  chapter: string;
  description: string;
  instructions: string;
  totalMarks: number;
  durationMinutes: number;
  passingPercentage: number;
  questions: ImportedQuestion[];
}): string {
  const payload = {
    formatVersion: "1.0" as const,
    exam: {
      title: params.title,
      class: params.classNumber,
      subject: params.subject,
      chapter: params.chapter,
      description: params.description,
      instructions: params.instructions,
      totalMarks: params.totalMarks,
      durationMinutes: params.durationMinutes,
      passingPercentage: params.passingPercentage,
    },
    questions: params.questions,
  };

  const jsonSafe = JSON.stringify(payload, null, 2).replace(/<\/script>/gi, "<\\/script>");
  const bodyQuestions = params.questions
    .map((q, idx) => {
      const opts =
        q.options && q.options.length > 0
          ? `<ol type="A">${q.options.map((o) => `<li>${escapeHtml(o.text)}</li>`).join("")}</ol>`
          : "";
      return `<section style="margin-bottom:16px"><strong>Q${idx + 1}. [${q.marks} mark${q.marks === 1 ? "" : "s"} · ${q.type}]</strong><div>${q.question.text}</div>${opts}</section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="modern-learners-format" content="1.0">
  <title>${escapeHtml(params.title)}</title>
  <script type="application/json" id="modern-learners-exam">
${jsonSafe}
  </script>
</head>
<body style="font-family:system-ui,sans-serif;max-width:780px;margin:2rem auto;padding:0 1rem;color:#181715;">
  <header style="border-bottom:2px solid #d9bc85;padding-bottom:12px;margin-bottom:20px;">
    <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#9a7228;margin:0 0 6px;">Mindora · ICSE Class ${params.classNumber} · ${escapeHtml(params.subject)}</p>
    <h1 style="margin:0 0 8px;font-size:24px;">${escapeHtml(params.title)}</h1>
    <p style="margin:0;color:#555;font-size:14px;">Duration: ${params.durationMinutes} min · Total Marks: ${params.totalMarks} · Passing: ${params.passingPercentage}%</p>
    <p style="margin:8px 0 0;color:#444;font-size:13px;">${escapeHtml(params.instructions)}</p>
  </header>
  ${bodyQuestions}
</body>
</html>`;
}

export async function generateExamPaperFromTopicsAndText(
  rawInput: unknown
): Promise<GeneratedExamPaperResult> {
  const parsed = generateExamFromTopicsInputSchema.parse(rawInput);

  const activeConfig = getAiGatewayConfig();
  if (!activeConfig.apiKey && !hasOmniRouteFallbackConfig()) {
    throw new Error(
      "AI generation credentials are not configured on the server. Configure OMNIROUTE_API_KEY (or GEMINI_API_KEY / OPENAI_API_KEY / GROQ_API_KEY) to generate exam papers."
    );
  }

  const topicsList = parseTopicsList(parsed.topicsText);
  const counts = parsed.counts ?? {
    mcq: 8,
    true_false: 0,
    multiple_correct: 0,
    numerical: 0,
    fill_in_blank: 0,
    short_answer: 4,
    long_answer: 2,
  };
  const requestedTotal =
    counts.mcq +
    counts.true_false +
    counts.multiple_correct +
    counts.numerical +
    counts.fill_in_blank +
    counts.short_answer +
    counts.long_answer;

  if (requestedTotal < 1 || requestedTotal > 45) {
    throw new Error("Total requested question count must be between 1 and 45.");
  }

  const marks = parsed.marks ?? {
    objective: 1,
    numerical: 2,
    short_answer: 3,
    long_answer: 5,
  };

  const chapterLabel =
    parsed.chapter?.trim() || topicsList[0] || `${parsed.subject} Assessment`;
  const fallbackTopic = topicsList[0] || chapterLabel;

  const mixPlan = [
    counts.mcq > 0 ? `- ${counts.mcq} "mcq" (${marks.objective} mark each, exact 4 options A/B/C/D with exact 1 correct: true)` : "",
    counts.true_false > 0 ? `- ${counts.true_false} "true_false" (${marks.objective} mark each, boolean answer)` : "",
    counts.multiple_correct > 0 ? `- ${counts.multiple_correct} "multiple_correct" (${marks.objective} mark each, 4 options with 2 correct: true)` : "",
    counts.fill_in_blank > 0 ? `- ${counts.fill_in_blank} "fill_in_blank" (${marks.objective} mark each, exact accepted short answer array)` : "",
    counts.numerical > 0 ? `- ${counts.numerical} "numerical" (${marks.numerical} marks each, answer: { value: number, tolerance: 0.05 })` : "",
    counts.short_answer > 0 ? `- ${counts.short_answer} "short_answer" (${marks.short_answer} marks each, include model answer + 2-3 rubricCriteria totaling ${marks.short_answer})` : "",
    counts.long_answer > 0 ? `- ${counts.long_answer} "long_answer" (${marks.long_answer} marks each, include detailed model answer + 3-4 rubricCriteria totaling ${marks.long_answer})` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const modeDirective =
    parsed.generationMode === "convert_source_text"
      ? "Convert and structure the provided pasted source text / rough questions into clean, typo-free, exam-ready ICSE board format preserving the teacher's core problems, adding missing options/answers/rubrics so the mix reaches the target counts."
      : "Author an original, rigorous, classroom-ready ICSE board assessment aligned strictly with the provided topics and grounded in any supplied notes or source passages.";

  const systemPrompt = [
    `You are a senior CISCE / ICSE examination paper setter for Class ${parsed.classNumber} ${parsed.subject}.`,
    modeDirective,
    `Ensure unambiguous wording, accurate formulas/units (SI / CGS), zero duplicate stems, and board-precision marking schemes.`,
    `Difficulty preference: ${parsed.difficulty}.`,
    `Return ONLY valid JSON matching the exact requested structure and question count.`,
  ].join(" ");

  const userPrompt = [
    `Target Examination Metadata:`,
    `- Class: ${parsed.classNumber}`,
    `- Subject: ${parsed.subject}`,
    parsed.title ? `- Requested Title: ${parsed.title}` : "- Generate a crisp academic title.",
    `- Chapter / Unit: ${chapterLabel}`,
    `- Duration: ${parsed.durationMinutes} minutes`,
    parsed.instructions ? `- Teacher Instructions: ${parsed.instructions}` : "",
    topicsList.length > 0 ? `\nTopics to cover:\n${topicsList.map((t, i) => `${i + 1}. ${t}`).join("\n")}` : "",
    parsed.sourceText
      ? `\nReference Notes / Source Text / Draft Questions:\n${parsed.sourceText.slice(0, 14000)}`
      : "",
    `\nExact Question Breakdown (${requestedTotal} total questions):\n${mixPlan}`,
  ]
    .filter(Boolean)
    .join("\n");

  const aiResult = await aiGateway.generateStructured({
    model: MODEL_ROUTES.REASONING,
    systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
    schema: aiExamPaperResponseSchema,
    promptVersion: "admin-exam-topics-gen-v1",
    temperature: parsed.generationMode === "convert_source_text" ? 0.2 : 0.35,
    maxTokens: 7000,
    timeoutMs: 90000,
  });

  const prefix = buildSubjectPrefix(parsed.subject);
  const normalizedQuestions = aiResult.data.questions
    .slice(0, Math.max(requestedTotal, aiResult.data.questions.length))
    .map((q, idx) =>
      normalizeGeneratedQuestion(
        q,
        idx,
        prefix,
        parsed.classNumber,
        topicsList[idx % Math.max(1, topicsList.length)] || fallbackTopic,
        chapterLabel,
        marks,
        parsed.difficulty
      )
    );

  const serverTotalMarks = Number(
    normalizedQuestions.reduce((sum, q) => sum + q.marks, 0).toFixed(2)
  );

  const finalTitle = parsed.title?.trim() || aiResult.data.title || `${chapterLabel} Examination`;
  const finalDescription =
    aiResult.data.description?.trim() ||
    `Class ${parsed.classNumber} ${parsed.subject} examination covering ${topicsList.slice(0, 3).join(", ") || chapterLabel}.`;
  const finalInstructions =
    parsed.instructions?.trim() ||
    aiResult.data.instructions?.trim() ||
    "Attempt all questions carefully. Show complete steps for numericals and structured answers.";

  const htmlContent = buildExamHtmlDocument({
    title: finalTitle,
    classNumber: parsed.classNumber,
    subject: parsed.subject,
    chapter: aiResult.data.chapter?.trim() || chapterLabel,
    description: finalDescription,
    instructions: finalInstructions,
    totalMarks: serverTotalMarks,
    durationMinutes: parsed.durationMinutes,
    passingPercentage: parsed.passingPercentage,
    questions: normalizedQuestions,
  });

  const preview = parseAndValidateExamHtml(htmlContent);
  if (!preview.isValid || !preview.sanitizedPayload) {
    throw new Error(
      `Generated paper failed structural validation: ${preview.errors.join("; ")}`
    );
  }

  return {
    htmlContent,
    preview,
    generatedByModel: aiResult.metadata.model,
    provider: aiResult.metadata.provider,
  };
}
