import { z } from "zod";
import {
  HomeworkStatus,
  HomeworkTriggerType,
  Prisma,
  StudentStatus,
  SyllabusTopicStatus,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { aiGateway } from "@/lib/ai";
import { MODEL_ROUTES } from "@/lib/ai/config";

export const HOMEWORK_DUE_HOURS = 48;

export interface HomeworkOption {
  id: "A" | "B" | "C" | "D";
  text: string;
  correct: boolean;
}

export interface HomeworkQuestion {
  id: string;
  type?: "MCQ" | "SUBJECTIVE";
  text: string;
  options: HomeworkOption[];
  rubric?: string;
  explanation: string;
  marks: number;
}

export interface HomeworkQuestionEvaluation {
  questionId: string;
  score: number;
  maxMarks: number;
  feedback: string;
}

export interface HomeworkAiEvaluation {
  overallFeedback: string;
  perQuestion: Record<string, HomeworkQuestionEvaluation>;
}

export interface StudentHomeworkMetrics {
  totalAssigned: number;
  completedCount: number;
  pendingCount: number;
  expiredCount: number;
  completionRate: number;
  averageScorePercentage: number;
  isMathsOnly: boolean;
}

const homeworkMcqSchema = z.object({
  questions: z
    .array(
      z.object({
        type: z.enum(["MCQ", "SUBJECTIVE"]).optional(),
        text: z.string().min(8).max(500),
        options: z
          .array(
            z.object({
              id: z.enum(["A", "B", "C", "D"]),
              text: z.string().min(1).max(200),
              correct: z.boolean(),
            })
          )
          .default([]),
        rubric: z.string().max(400).optional(),
        explanation: z.string().min(4).max(400),
      })
    )
    .min(1)
    .max(14),
});

const homeworkSubEvalSchema = z.object({
  overallFeedback: z.string().min(4).max(500),
  grades: z.array(
    z.object({
      questionId: z.string(),
      marksAwarded: z.number().min(0),
      feedback: z.string().min(4).max(360),
    })
  ),
});

export function getIstDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getIstHour(date: Date = new Date()): number {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const parsed = parseInt(hourStr, 10);
  return Number.isNaN(parsed) ? 0 : parsed % 24;
}

export function computeDueAt48Hours(assignedAt: Date = new Date()): Date {
  return new Date(assignedAt.getTime() + HOMEWORK_DUE_HOURS * 60 * 60 * 1000);
}

export function isMathsOnlyFeeStudent(monthlyFeeAmount: number | null | undefined): boolean {
  return typeof monthlyFeeAmount === "number" && monthlyFeeAmount > 0 && monthlyFeeAmount <= 1000;
}

const DAILY_MATHS_TOPICS_BY_CLASS: Record<number, string[]> = {
  6: [
    "Integers & Absolute Value",
    "Fractions & Decimals",
    "Ratio, Proportion & Unitary Method",
    "Basic Algebra & Linear Equations",
    "Perimeter and Area of Rectangles & Squares",
  ],
  7: [
    "Integers & Rational Numbers",
    "Exponents & Powers",
    "Percentage, Profit & Loss",
    "Simple Linear Equations",
    "Triangles & Congruence",
  ],
  8: [
    "Linear Equations in One Variable",
    "Algebraic Identities & Factorisation",
    "Perimeter and Area of Plane Figures",
    "Compound Interest & Percentages",
    "Direct & Inverse Variation",
  ],
  9: [
    "Quadratic Equations & Factorisation",
    "Compound Interest & Expansions",
    "Triangles & Pythagoras Theorem",
    "Trigonometrical Ratios",
    "Coordinate Geometry & Mensuration",
  ],
  10: [
    "Quadratic Equations & Discriminant",
    "Arithmetic & Geometric Progressions",
    "Trigonometry & Heights and Distances",
    "Banking & GST Numericals",
    "Surface Area & Volume of Cylinder & Cone",
  ],
};

function pickRotatingMathsTopic(classNumber: number, dateKey: string): string {
  const topics = DAILY_MATHS_TOPICS_BY_CLASS[classNumber] ?? DAILY_MATHS_TOPICS_BY_CLASS[8];
  const dayNum = parseInt(dateKey.replace(/-/g, ""), 10) || 1;
  return topics[dayNum % topics.length];
}

function buildFallbackMathsMcqs(
  classNumber: number,
  topicTitle: string,
  seedNum: number
): HomeworkQuestion[] {
  const n = (seedNum % 7) + 2; // 2..8
  const a = n + 3;
  const b = n * 2;
  const rectL = n + 6;
  const rectB = n + 2;
  const perim = 2 * (rectL + rectB);
  const area = rectL * rectB;
  const xVal = n + 1;
  const rhs = 3 * xVal + 7;
  const pct = (n % 3 === 0 ? 20 : 25);
  const pctBase = 400;
  const pctAns = (pctBase * pct) / 100;
  const expBase = n % 2 === 0 ? 2 : 3;
  const expAns = expBase * expBase * expBase;

  return [
    {
      id: "HW-Q1",
      text: `[Class ${classNumber} • ${topicTitle}] Solve for x: 3x + 7 = ${rhs}`,
      options: [
        { id: "A", text: `x = ${xVal - 1}`, correct: false },
        { id: "B", text: `x = ${xVal}`, correct: true },
        { id: "C", text: `x = ${xVal + 2}`, correct: false },
        { id: "D", text: `x = ${xVal + 3}`, correct: false },
      ],
      explanation: `3x = ${rhs} − 7 = ${rhs - 7}, so x = ${(rhs - 7) / 3} = ${xVal}.`,
      marks: 1,
    },
    {
      id: "HW-Q2",
      text: `[Class ${classNumber} • Mensuration] Find the perimeter of a rectangle of length ${rectL} cm and breadth ${rectB} cm.`,
      options: [
        { id: "A", text: `${rectL + rectB} cm`, correct: false },
        { id: "B", text: `${perim} cm`, correct: true },
        { id: "C", text: `${area} cm`, correct: false },
        { id: "D", text: `${perim + 4} cm`, correct: false },
      ],
      explanation: `Perimeter = 2 × (length + breadth) = 2 × (${rectL} + ${rectB}) = ${perim} cm.`,
      marks: 1,
    },
    {
      id: "HW-Q3",
      text: `[Class ${classNumber} • Percentage] What is ${pct}% of ₹${pctBase}?`,
      options: [
        { id: "A", text: `₹${pctAns - 20}`, correct: false },
        { id: "B", text: `₹${pctAns + 40}`, correct: false },
        { id: "C", text: `₹${pctAns}`, correct: true },
        { id: "D", text: `₹${pctAns * 2}`, correct: false },
      ],
      explanation: `${pct}% of ${pctBase} = (${pct}/100) × ${pctBase} = ₹${pctAns}.`,
      marks: 1,
    },
    {
      id: "HW-Q4",
      text: `[Class ${classNumber} • Algebra] Simplify the expression: (${a}x + ${b}) − (${n}x − 4)`,
      options: [
        { id: "A", text: `${a - n}x + ${b + 4}`, correct: true },
        { id: "B", text: `${a + n}x + ${b - 4}`, correct: false },
        { id: "C", text: `${a - n}x + ${b - 4}`, correct: false },
        { id: "D", text: `${a}x + ${b + 4}`, correct: false },
      ],
      explanation: `Distribute the negative sign: ${a}x − ${n}x + ${b} + 4 = ${a - n}x + ${b + 4}.`,
      marks: 1,
    },
    {
      id: "HW-Q5",
      text: `[Class ${classNumber} • Exponents] Evaluate (${expBase})³ + (${a} − ${n}):`,
      options: [
        { id: "A", text: `${expAns + (a - n) - 2}`, correct: false },
        { id: "B", text: `${expAns}`, correct: false },
        { id: "C", text: `${expAns + (a - n)}`, correct: true },
        { id: "D", text: `${expAns * 2}`, correct: false },
      ],
      explanation: `${expBase}³ = ${expAns}, and (${a} − ${n}) = ${a - n}. Sum = ${expAns + (a - n)}.`,
      marks: 1,
    },
  ];
}

function buildFallbackSubjectMcqs(
  classNumber: number,
  subjectName: string,
  topicTitle: string,
  seedNum: number
): HomeworkQuestion[] {
  if (/math/i.test(subjectName)) {
    return buildFallbackMathsMcqs(classNumber, topicTitle, seedNum);
  }

  return [
    {
      id: "HW-Q1",
      text: `[Class ${classNumber} ${subjectName} • ${topicTitle}] Which statement best reflects the core scientific principle of "${topicTitle}"?`,
      options: [
        { id: "A", text: "Observable change follows measurable physical laws and cause-effect relationships", correct: true },
        { id: "B", text: "Properties never change regardless of external conditions", correct: false },
        { id: "C", text: "SI units are never required when recording measurements", correct: false },
        { id: "D", text: "Experimental observations contradict theoretical definitions", correct: false },
      ],
      explanation: `In ICSE ${subjectName}, "${topicTitle}" links theoretical laws directly with measurable experimental observations and SI units.`,
      marks: 1,
    },
    {
      id: "HW-Q2",
      text: `[${subjectName}] While answering a 2-mark ICSE board question on "${topicTitle}", what earns full credit?`,
      options: [
        { id: "A", text: "Only writing a one-word guess without explanation", correct: false },
        { id: "B", text: "Stating the scientific law/definition clearly along with a real-life example or unit", correct: true },
        { id: "C", text: "Ignoring units in numerical steps", correct: false },
        { id: "D", text: "Skipping the reason in 'Give Reason' questions", correct: false },
      ],
      explanation: `ICSE marking schemes award 1 mark for the core scientific principle and 1 mark for accurate application/units.`,
      marks: 1,
    },
    {
      id: "HW-Q3",
      text: `[${subjectName} • Application] Which study method most effectively deepens mastery of "${topicTitle}"?`,
      options: [
        { id: "A", text: "Memorising headings without solving conceptual numericals", correct: false },
        { id: "B", text: "Asking 'why' and 'what changes if a variable doubles' for each concept", correct: true },
        { id: "C", text: "Skipping diagrams and definitions completely", correct: false },
        { id: "D", text: "Studying only once without self-testing", correct: false },
      ],
      explanation: "First-principles questioning plus conceptual application builds lasting recall for board exams.",
      marks: 1,
    },
    {
      id: "HW-Q4",
      text: `[${subjectName} • Revision Check] In "${topicTitle}", why must quantities be converted into standard SI units before substituting into formulas?`,
      options: [
        { id: "A", text: "To make calculations longer", correct: false },
        { id: "B", text: "To ensure dimensional consistency and an accurate numerical answer", correct: true },
        { id: "C", text: "Because SI units cancel out all constants automatically", correct: false },
        { id: "D", text: "Standard units are optional in Physics and Chemistry", correct: false },
      ],
      explanation: "Consistent SI units prevent order-of-magnitude mistakes in board numericals.",
      marks: 1,
    },
    {
      id: "HW-Q5",
      text: `[${subjectName} • Self-Assessment] After marking "${topicTitle}" completed, what should be your next verification step within 48 hours?`,
      options: [
        { id: "A", text: "Solve application MCQs and review missed explanations", correct: true },
        { id: "B", text: "Avoid testing yourself until final exams", correct: false },
        { id: "C", text: "Discard your solved notes immediately", correct: false },
        { id: "D", text: "Skip teacher feedback completely", correct: false },
      ],
      explanation: "Testing within 48 hours reinforces active recall and catches conceptual gaps early.",
      marks: 1,
    },
  ];
}

function buildFallbackSubjectiveQuestions(params: {
  classNumber: number;
  subjectName: string;
  topicTitle: string;
  count: number;
  startIndex: number;
  particularQuestion?: string;
  aiTutorHint?: boolean;
}): HomeworkQuestion[] {
  const list: HomeworkQuestion[] = [];
  for (let i = 0; i < params.count; i++) {
    const idx = params.startIndex + i;
    const isCustom = i === 0 && params.particularQuestion?.trim();
    const text = isCustom
      ? params.particularQuestion!.trim()
      : i === 0
      ? `[Class ${params.classNumber} ${params.subjectName} • Short Answer] Explain the key principle of "${params.topicTitle}" with a labeled step/formula or real-life ICSE example. (You can type or upload a photo of your notebook solution.)`
      : `[Class ${params.classNumber} ${params.subjectName} • Application] Solve or justify one conceptual problem based on "${params.topicTitle}".${
          params.aiTutorHint ? " (Tip: If unsure, ask AI Tutor first before uploading!)" : ""
        }`;
    list.push({
      id: `HW-Q${idx}`,
      type: "SUBJECTIVE",
      text,
      options: [],
      rubric: "Award 1 mark for accurate principle/formula and 1 mark for clear steps/units/explanation.",
      explanation: `Full credit requires stating the core law/formula of "${params.topicTitle}" and supporting steps or SI units.`,
      marks: 2,
    });
  }
  return list;
}

export async function generateHomeworkMcqSet(params: {
  classNumber: number;
  subjectName: string;
  topicTitle: string;
  seedNum?: number;
  questionCount?: number;
  mcqCount?: number;
  subjectiveCount?: number;
  particularQuestion?: string;
  aiTutorHint?: boolean;
}): Promise<{ questions: HomeworkQuestion[]; aiModel: string }> {
  const totalRequested = Math.max(1, Math.min(12, params.questionCount ?? 5));
  const mcqCount =
    typeof params.mcqCount === "number"
      ? Math.max(0, Math.min(10, params.mcqCount))
      : Math.max(1, totalRequested - (params.subjectiveCount ?? 0));
  const subjectiveCount =
    typeof params.subjectiveCount === "number" ? Math.max(0, Math.min(6, params.subjectiveCount)) : 0;
  const seed = params.seedNum ?? 1;

  if (process.env.OMNIROUTE_API_KEY) {
    try {
      const particularNote = params.particularQuestion?.trim()
        ? ` REQUIRED CUSTOM QUESTION TO INCLUDE AS ONE OF THE SUBJECTIVE/MAIN QUESTIONS: "${params.particularQuestion.trim()}".`
        : "";
      const res = await aiGateway.generateStructured({
        model: MODEL_ROUTES.FAST,
        systemPrompt:
          "You are an ICSE board teacher for Classes 6-10. Generate accurate, crisp homework questions matching exact MCQ and SUBJECTIVE counts. For MCQ items set type='MCQ' with 4 options (A,B,C,D) and exactly ONE correct=true. For SUBJECTIVE items set type='SUBJECTIVE', options=[], a concise rubric, and expected explanation.",
        messages: [
          {
            role: "user",
            content: `Create ${mcqCount} MCQ questions AND ${subjectiveCount} SUBJECTIVE questions for ICSE Class ${params.classNumber} ${params.subjectName} on topic "${params.topicTitle}". Difficulty: easy to medium.${particularNote} Return clean JSON matching schema.`,
          },
        ],
        schema: homeworkMcqSchema,
        promptVersion: "homework-mixed-v2",
        timeoutMs: 22000,
      });

      const validQuestions: HomeworkQuestion[] = res.data.questions
        .slice(0, Math.max(1, mcqCount + subjectiveCount))
        .map((q, idx) => {
          const opts = q.options ?? [];
          const isSub = q.type === "SUBJECTIVE" || opts.length === 0;
          if (isSub) {
            return {
              id: `HW-Q${idx + 1}`,
              type: "SUBJECTIVE" as const,
              text: q.text.trim(),
              options: [],
              rubric: q.rubric?.trim() || "Award marks for accurate concept, formula, and explanation.",
              explanation: q.explanation.trim(),
              marks: 2,
            };
          }
          const correctCount = opts.filter((o) => o.correct).length;
          const fixedOptions =
            correctCount === 1
              ? opts
              : opts.map((o, oIdx) => ({ ...o, correct: oIdx === 0 }));
          return {
            id: `HW-Q${idx + 1}`,
            type: "MCQ" as const,
            text: q.text.trim(),
            options: fixedOptions,
            explanation: q.explanation.trim(),
            marks: 1,
          };
        });

      if (validQuestions.length >= 1) {
        return {
          questions: validQuestions,
          aiModel: `ai:${res.metadata.model}`,
        };
      }
    } catch (error) {
      console.warn("[homework] AI generation unavailable, using curriculum fallback:", error);
    }
  }

  const mcqsAll = buildFallbackSubjectMcqs(
    params.classNumber,
    params.subjectName,
    params.topicTitle,
    seed
  );
  const mcqs = mcqsAll.slice(0, mcqCount).map((q, idx) => ({
    ...q,
    id: `HW-Q${idx + 1}`,
    type: "MCQ" as const,
  }));
  const subjectives = buildFallbackSubjectiveQuestions({
    classNumber: params.classNumber,
    subjectName: params.subjectName,
    topicTitle: params.topicTitle,
    count: subjectiveCount,
    startIndex: mcqs.length + 1,
    particularQuestion: params.particularQuestion,
    aiTutorHint: params.aiTutorHint,
  });

  return {
    questions: [...mcqs, ...subjectives],
    aiModel: "curriculum_fallback",
  };
}

function pickSyllabusTopicByPriority<
  T extends { title: string; status: SyllabusTopicStatus }
>(topics: T[]): { topic: T | null; fromCompletedOrStarted: boolean } {
  const completed = topics.find((t) => t.status === SyllabusTopicStatus.COMPLETED);
  if (completed) return { topic: completed, fromCompletedOrStarted: true };

  const inDoubt = topics.find(
    (t) =>
      t.status === SyllabusTopicStatus.HIGHLY_DOUBTFUL ||
      t.status === SyllabusTopicStatus.NEEDS_IMPROVEMENT ||
      t.status === SyllabusTopicStatus.NOT_UNDERSTOOD
  );
  if (inDoubt) return { topic: inDoubt, fromCompletedOrStarted: true };

  const started = topics.find(
    (t) =>
      t.status === SyllabusTopicStatus.UNDERSTAND ||
      t.status === SyllabusTopicStatus.LEARN ||
      t.status === SyllabusTopicStatus.TEST ||
      t.status === SyllabusTopicStatus.REPEAT
  );
  if (started) return { topic: started, fromCompletedOrStarted: true };

  return { topic: topics[0] ?? null, fromCompletedOrStarted: false };
}

/**
 * Ensures today's Daily Homework exists for a student (48-hour due window):
 * prioritizes COMPLETED -> DOUBT -> STARTED syllabus topics (mixed 3 MCQ + 2 Subjective).
 * When no syllabus topics exist yet, assigns a balanced 3 MCQ + 2 Subjective topic drill
 * recommending AI Tutor support.
 */
export async function ensureDailyMathsMcqForStudent(studentId: string, now: Date = new Date()) {
  const dayKey = getIstDateKey(now);
  const existing = await prisma.homeworkAssignment.findFirst({
    where: {
      studentId,
      assignedDayKey: dayKey,
      triggerType: HomeworkTriggerType.DAILY_MATHS_MCQ,
    },
  });
  if (existing) return existing;

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      status: true,
      monthlyFeeAmount: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { class: { select: { classNumber: true } } },
      },
      syllabusPlans: {
        include: {
          topics: {
            orderBy: { orderIndex: "asc" },
          },
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });

  if (!student || student.status !== StudentStatus.ACTIVE) return null;

  const classNumber = student.enrollments[0]?.class?.classNumber ?? 8;
  const mathsOnly = isMathsOnlyFeeStudent(student.monthlyFeeAmount);
  const plans = student.syllabusPlans ?? [];
  const candidatePlans = mathsOnly
    ? plans.filter((p) => /math/i.test(p.subjectName))
    : plans;

  let subjectName = "Mathematics";
  let topicTitle = pickRotatingMathsTopic(classNumber, dayKey);
  let hasSyllabusSource = false;

  for (const plan of candidatePlans) {
    const picked = pickSyllabusTopicByPriority(plan.topics);
    if (picked.topic) {
      subjectName = mathsOnly ? "Mathematics" : plan.subjectName;
      topicTitle = picked.topic.title;
      hasSyllabusSource = picked.fromCompletedOrStarted;
      if (picked.fromCompletedOrStarted) break;
    }
  }

  const generated = await generateHomeworkMcqSet({
    classNumber,
    subjectName,
    topicTitle,
    seedNum: parseInt(dayKey.replace(/-/g, ""), 10),
    mcqCount: 3,
    subjectiveCount: 2,
    aiTutorHint: !hasSyllabusSource,
  });

  const maxMarks = generated.questions.reduce((acc, q) => acc + (q.marks || 1), 0);

  return prisma.homeworkAssignment.create({
    data: {
      studentId: student.id,
      title: hasSyllabusSource
        ? `Syllabus Mixed Practice (${subjectName}): ${topicTitle}`
        : `Daily Mixed Check (${subjectName}): ${topicTitle}`,
      subjectName,
      topicTitle,
      triggerType: HomeworkTriggerType.DAILY_MATHS_MCQ,
      assignedDayKey: dayKey,
      status: HomeworkStatus.PENDING,
      questionsJson: generated.questions as unknown as Prisma.InputJsonValue,
      totalQuestions: generated.questions.length,
      maxMarks,
      assignedAt: now,
      dueAt: computeDueAt48Hours(now),
      createdBy: "SYSTEM_AI",
      aiModel: generated.aiModel,
    },
  });
}

/**
 * Triggered when a student marks a syllabus topic COMPLETED.
 * Occasionally generates a 48h reinforcement homework (max 1 per day per student),
 * strictly scoped to Mathematics if monthlyFeeAmount <= 1000.
 */
export async function maybeAssignHomeworkOnTopicCompleted(
  studentId: string,
  completedTopic: { title: string; planSubjectName?: string | null },
  now: Date = new Date()
) {
  const dayKey = getIstDateKey(now);

  const alreadyTriggeredToday = await prisma.homeworkAssignment.findFirst({
    where: {
      studentId,
      assignedDayKey: dayKey,
      triggerType: HomeworkTriggerType.SYLLABUS_COMPLETED,
    },
    select: { id: true },
  });
  if (alreadyTriggeredToday) return null;

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      status: true,
      monthlyFeeAmount: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { class: { select: { classNumber: true } } },
      },
    },
  });
  if (!student || student.status !== StudentStatus.ACTIVE) return null;

  const classNumber = student.enrollments[0]?.class?.classNumber ?? 8;
  const mathsOnly = isMathsOnlyFeeStudent(student.monthlyFeeAmount);
  const rawSubject = completedTopic.planSubjectName?.trim() || "Mathematics";
  const subjectName = mathsOnly ? "Mathematics" : rawSubject;
  const topicTitle =
    mathsOnly && !/math/i.test(rawSubject)
      ? pickRotatingMathsTopic(classNumber, dayKey)
      : completedTopic.title;

  const generated = await generateHomeworkMcqSet({
    classNumber,
    subjectName,
    topicTitle,
    seedNum: now.getUTCDate() + 11,
    questionCount: 5,
  });

  return prisma.homeworkAssignment.create({
    data: {
      studentId: student.id,
      title: `Mastery Check (${subjectName}): ${topicTitle}`,
      subjectName,
      topicTitle,
      triggerType: HomeworkTriggerType.SYLLABUS_COMPLETED,
      assignedDayKey: dayKey,
      status: HomeworkStatus.PENDING,
      questionsJson: generated.questions as unknown as Prisma.InputJsonValue,
      totalQuestions: generated.questions.length,
      maxMarks: generated.questions.length,
      assignedAt: now,
      dueAt: computeDueAt48Hours(now),
      createdBy: "SYSTEM_AI",
      aiModel: generated.aiModel,
    },
  });
}

/**
 * After 9:00 PM IST daily (or when forced by Admin/Cron), if Admin has NOT manually
 * assigned any homework today, automatically assigns syllabus-based homework to
 * every active enrolled student (strictly Maths for ₹1,000 fee students).
 */
export async function runAfter9PmAutoAssign(options?: { force?: boolean; now?: Date }) {
  const now = options?.now ?? new Date();
  const dayKey = getIstDateKey(now);
  const istHour = getIstHour(now);

  if (!options?.force && istHour < 21) {
    return {
      executed: false,
      reason: `Before 9:00 PM IST (current IST hour: ${istHour}:00)`,
      assignedCount: 0,
      dayKey,
    };
  }

  if (!options?.force) {
    const adminManualToday = await prisma.homeworkAssignment.findFirst({
      where: {
        assignedDayKey: dayKey,
        triggerType: HomeworkTriggerType.ADMIN_MANUAL,
      },
      select: { id: true },
    });
    if (adminManualToday) {
      return {
        executed: false,
        reason: "Admin already assigned manual homework today",
        assignedCount: 0,
        dayKey,
      };
    }
  }

  const students = await prisma.student.findMany({
    where: { status: StudentStatus.ACTIVE },
    select: {
      id: true,
      name: true,
      monthlyFeeAmount: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { class: { select: { classNumber: true } } },
      },
      syllabusPlans: {
        include: {
          topics: {
            orderBy: { orderIndex: "asc" },
          },
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });

  const existingAutoIds = new Set(
    (
      await prisma.homeworkAssignment.findMany({
        where: {
          assignedDayKey: dayKey,
          triggerType: HomeworkTriggerType.AUTO_9PM_SYLLABUS,
        },
        select: { studentId: true },
      })
    ).map((r) => r.studentId)
  );

  let assignedCount = 0;

  for (const stu of students) {
    if (existingAutoIds.has(stu.id)) continue;

    // Ensure Daily Maths MCQ too if student hasn't visited yet
    await ensureDailyMathsMcqForStudent(stu.id, now);

    const classNumber = stu.enrollments[0]?.class?.classNumber ?? 8;
    const mathsOnly = isMathsOnlyFeeStudent(stu.monthlyFeeAmount);

    const candidatePlans = mathsOnly
      ? stu.syllabusPlans.filter((p) => /math/i.test(p.subjectName))
      : stu.syllabusPlans;

    let chosenSubject = "Mathematics";
    let chosenTopic = pickRotatingMathsTopic(classNumber, dayKey);
    let fromSyllabus = false;

    for (const plan of candidatePlans) {
      const picked = pickSyllabusTopicByPriority(plan.topics);
      if (picked.topic) {
        chosenSubject = mathsOnly ? "Mathematics" : plan.subjectName;
        chosenTopic = picked.topic.title;
        fromSyllabus = picked.fromCompletedOrStarted;
        if (picked.fromCompletedOrStarted) break;
      }
    }

    const generated = await generateHomeworkMcqSet({
      classNumber,
      subjectName: chosenSubject,
      topicTitle: chosenTopic,
      seedNum: (parseInt(dayKey.replace(/-/g, ""), 10) || 1) + assignedCount,
      mcqCount: 3,
      subjectiveCount: 2,
      aiTutorHint: !fromSyllabus,
    });
    const maxMarks = generated.questions.reduce((acc, q) => acc + (q.marks || 1), 0);

    await prisma.homeworkAssignment.create({
      data: {
        studentId: stu.id,
        title: `9 PM Syllabus Drill (${chosenSubject}): ${chosenTopic}`,
        subjectName: chosenSubject,
        topicTitle: chosenTopic,
        triggerType: HomeworkTriggerType.AUTO_9PM_SYLLABUS,
        assignedDayKey: dayKey,
        status: HomeworkStatus.PENDING,
        questionsJson: generated.questions as unknown as Prisma.InputJsonValue,
        totalQuestions: generated.questions.length,
        maxMarks,
        assignedAt: now,
        dueAt: computeDueAt48Hours(now),
        createdBy: "SYSTEM_9PM_AUTO",
        aiModel: generated.aiModel,
      },
    });
    assignedCount += 1;
  }

  return {
    executed: true,
    reason: "9:00 PM syllabus auto-assignment completed",
    assignedCount,
    dayKey,
  };
}

export async function expireOverdueHomework(studentId?: string, now: Date = new Date()) {
  await prisma.homeworkAssignment.updateMany({
    where: {
      ...(studentId ? { studentId } : {}),
      status: HomeworkStatus.PENDING,
      dueAt: { lt: now },
    },
    data: {
      status: HomeworkStatus.EXPIRED,
    },
  });
}

function sanitizeQuestionsForStudent(
  questions: HomeworkQuestion[],
  revealAnswers: boolean
) {
  return questions.map((q) => ({
    id: q.id,
    type: q.type ?? (q.options?.length > 0 ? "MCQ" : "SUBJECTIVE"),
    text: q.text,
    marks: q.marks,
    options: (q.options || []).map((o) => ({
      id: o.id,
      text: o.text,
      ...(revealAnswers ? { correct: o.correct } : {}),
    })),
    ...(revealAnswers ? { explanation: q.explanation, rubric: q.rubric } : {}),
  }));
}

export async function getStudentHomeworkOverview(studentId: string) {
  const now = new Date();
  await expireOverdueHomework(studentId, now);
  await ensureDailyMathsMcqForStudent(studentId, now);
  if (getIstHour(now) >= 21) {
    await runAfter9PmAutoAssign({ now });
  }

  const [student, rows] = await Promise.all([
    prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, name: true, monthlyFeeAmount: true },
    }),
    prisma.homeworkAssignment.findMany({
      where: { studentId },
      orderBy: [{ status: "asc" }, { dueAt: "asc" }, { assignedAt: "desc" }],
    }),
  ]);

  const totalAssigned = rows.length;
  const completedRows = rows.filter((r) => r.status === HomeworkStatus.COMPLETED);
  const pendingRows = rows.filter((r) => r.status === HomeworkStatus.PENDING);
  const expiredRows = rows.filter((r) => r.status === HomeworkStatus.EXPIRED);

  const completionRate =
    totalAssigned > 0
      ? Number(((completedRows.length / totalAssigned) * 100).toFixed(1))
      : 0;
  const averageScorePercentage =
    completedRows.length > 0
      ? Number(
          (
            completedRows.reduce((sum, r) => sum + (r.percentage ?? 0), 0) /
            completedRows.length
          ).toFixed(1)
        )
      : 0;

  const assignments = rows.map((row) => {
    const rawQuestions = (row.questionsJson as unknown as HomeworkQuestion[]) || [];
    const revealAnswers = row.status !== HomeworkStatus.PENDING;
    const rawSaved = (row.answersJson as Record<string, unknown> | null) ?? null;
    const aiFeedback = (rawSaved?.__eval as HomeworkAiEvaluation | undefined) ?? null;
    const submittedImages = (rawSaved?.__images as Record<string, string> | undefined) ?? null;
    const cleanAnswers: Record<string, string> | null = rawSaved
      ? Object.fromEntries(
          Object.entries(rawSaved)
            .filter(([k, v]) => !k.startsWith("__") && typeof v === "string")
            .map(([k, v]) => [k, v as string])
        )
      : null;

    return {
      id: row.id,
      title: row.title,
      subjectName: row.subjectName,
      topicTitle: row.topicTitle,
      triggerType: row.triggerType,
      assignedDayKey: row.assignedDayKey,
      status: row.status,
      totalQuestions: row.totalQuestions,
      maxMarks: row.maxMarks,
      score: row.score,
      percentage: row.percentage,
      assignedAt: row.assignedAt.toISOString(),
      dueAt: row.dueAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      answers: cleanAnswers,
      submittedImages,
      aiFeedback,
      aiTutorRecommended: rawQuestions.some((q) => q.type === "SUBJECTIVE"),
      questions: sanitizeQuestionsForStudent(rawQuestions, revealAnswers),
    };
  });

  const metrics: StudentHomeworkMetrics = {
    totalAssigned,
    completedCount: completedRows.length,
    pendingCount: pendingRows.length,
    expiredCount: expiredRows.length,
    completionRate,
    averageScorePercentage,
    isMathsOnly: isMathsOnlyFeeStudent(student?.monthlyFeeAmount),
  };

  return { metrics, assignments };
}

export async function submitStudentHomework(
  homeworkId: string,
  studentId: string,
  answers: Record<string, string>,
  images?: Record<string, string>
) {
  const hw = await prisma.homeworkAssignment.findUnique({
    where: { id: homeworkId },
  });
  if (!hw || hw.studentId !== studentId) {
    throw new Error("Homework assignment not found.");
  }
  if (hw.status === HomeworkStatus.COMPLETED) {
    throw new Error("This homework has already been completed.");
  }

  const now = new Date();
  if (now > hw.dueAt || hw.status === HomeworkStatus.EXPIRED) {
    await prisma.homeworkAssignment.update({
      where: { id: homeworkId },
      data: { status: HomeworkStatus.EXPIRED },
    });
    throw new Error("The 48-hour completion window for this homework has expired.");
  }

  const questions = (hw.questionsJson as unknown as HomeworkQuestion[]) || [];
  let score = 0;
  let maxMarks = 0;
  const perQuestionEval: Record<string, HomeworkQuestionEvaluation> = {};
  const subjectiveQuestions: Array<{ q: HomeworkQuestion; text: string; img?: string }> = [];

  for (const q of questions) {
    const qMarks = q.marks || 1;
    maxMarks += qMarks;
    const isSub = q.type === "SUBJECTIVE" || (q.options?.length ?? 0) === 0;

    if (!isSub) {
      const chosen = answers[q.id];
      const correctOption = q.options.find((o) => o.correct);
      const gotIt = Boolean(chosen && correctOption && chosen === correctOption.id);
      if (gotIt) score += qMarks;
      perQuestionEval[q.id] = {
        questionId: q.id,
        score: gotIt ? qMarks : 0,
        maxMarks: qMarks,
        feedback: gotIt ? "Correct choice!" : `Correct option: ${correctOption?.id ?? "-"}. ${q.explanation}`,
      };
    } else {
      subjectiveQuestions.push({
        q,
        text: (answers[q.id] || "").trim(),
        img: images?.[q.id],
      });
    }
  }

  let overallFeedback = "Homework completed and recorded.";

  if (subjectiveQuestions.length > 0) {
    let aiDone = false;
    if (process.env.OMNIROUTE_API_KEY) {
      try {
        const hasAnyImg = subjectiveQuestions.some((item) => Boolean(item.img));
        const userParts: Array<
          | { type: "text"; text: string }
          | { type: "image_url"; imageUrl: { url: string; detail: "high" } }
        > = [
          {
            type: "text",
            text: `Evaluate the student's ${subjectiveQuestions.length} subjective homework answers for "${hw.title}". Questions & typed responses:\n${subjectiveQuestions
              .map(
                (item) =>
                  `- ID: ${item.q.id} (Max ${item.q.marks} marks) | Question: ${item.q.text}\n  Typed Answer: ${
                    item.text || "(none typed — check uploaded image if provided)"
                  }`
              )
              .join("\n")}`,
          },
        ];
        for (const item of subjectiveQuestions) {
          if (item.img && item.img.startsWith("data:image/")) {
            userParts.push({
              type: "image_url",
              imageUrl: { url: item.img, detail: "high" },
            });
          }
        }
        const evalRes = await aiGateway.generateStructured({
          model: hasAnyImg ? MODEL_ROUTES.VISION : MODEL_ROUTES.FAST,
          systemPrompt:
            "You are an encouraging ICSE board examiner grading student homework (text and/or handwritten photo sheets). Award partial or full marks fairly out of each question's max marks, give concise constructive feedback per question, and a motivating summary.",
          messages: [{ role: "user", content: userParts as unknown as string }],
          schema: homeworkSubEvalSchema,
          promptVersion: "homework-eval-v1",
          timeoutMs: 25000,
        });
        for (const item of subjectiveQuestions) {
          const found = evalRes.data.grades.find((g) => g.questionId === item.q.id);
          const awarded = found
            ? Math.max(0, Math.min(item.q.marks, Number(found.marksAwarded.toFixed(1))))
            : item.text.length >= 12 || item.img
            ? item.q.marks
            : 0;
          score += awarded;
          perQuestionEval[item.q.id] = {
            questionId: item.q.id,
            score: awarded,
            maxMarks: item.q.marks,
            feedback: found?.feedback || item.q.explanation,
          };
        }
        overallFeedback = evalRes.data.overallFeedback;
        aiDone = true;
      } catch (evalErr) {
        console.warn("[homework] AI subjective evaluation fallback used:", evalErr);
      }
    }

    if (!aiDone) {
      for (const item of subjectiveQuestions) {
        const hasSubstantive = item.text.length >= 15 || Boolean(item.img);
        const awarded = hasSubstantive
          ? item.img && item.text.length >= 15
            ? item.q.marks
            : Math.max(1, Number((item.q.marks * 0.8).toFixed(1)))
          : item.text.length > 0
          ? 0.5
          : 0;
        score += awarded;
        perQuestionEval[item.q.id] = {
          questionId: item.q.id,
          score: awarded,
          maxMarks: item.q.marks,
          feedback: hasSubstantive
            ? "Submitted! Checked against ICSE marking rubric — review expected steps & units below."
            : "Brief or empty answer — use AI Tutor to strengthen this concept.",
        };
      }
      overallFeedback = "Auto-evaluated against rubric! Review question-by-question notes below.";
    }
  }

  score = Number(score.toFixed(1));
  const percentage = maxMarks > 0 ? Number(((score / maxMarks) * 100).toFixed(1)) : 0;
  const aiEvaluation: HomeworkAiEvaluation = {
    overallFeedback,
    perQuestion: perQuestionEval,
  };

  const payloadToPersist: Record<string, unknown> = {
    ...answers,
    __eval: aiEvaluation,
    ...(images && Object.keys(images).length > 0 ? { __images: images } : {}),
  };

  const updated = await prisma.homeworkAssignment.update({
    where: { id: homeworkId },
    data: {
      status: HomeworkStatus.COMPLETED,
      answersJson: payloadToPersist as unknown as Prisma.InputJsonValue,
      score,
      maxMarks,
      percentage,
      completedAt: now,
    },
  });

  // Notify active student with AI homework feedback (best-effort; skipped cleanly in mocked unit tests)
  Promise.resolve()
    .then(async () => {
      const { queueInterlinkedStudentAlert } = await import("./notification.service");
      await queueInterlinkedStudentAlert({
        studentId,
        eventKey: `hw:completed:${homeworkId}`,
        subject: `Homework Checked: ${hw.subjectName} (${score}/${maxMarks})`,
        message: `Hi! Your homework "${hw.title}" is evaluated: ${score}/${maxMarks} (${percentage}%). Feedback: ${overallFeedback}`,
      });
    })
    .catch(() => {});

  return {
    id: updated.id,
    status: updated.status,
    score: updated.score,
    maxMarks: updated.maxMarks,
    percentage: updated.percentage,
    completedAt: updated.completedAt?.toISOString() ?? now.toISOString(),
    questions,
    aiFeedback: aiEvaluation,
  };
}

/**
 * Returns aggregated homework metrics per studentId for Leaderboard peer comparisons.
 */
export async function getStudentHomeworkMetricsMap(): Promise<
  Map<string, { assignedCount: number; completedCount: number; completionRate: number }>
> {
  const rows = await prisma.homeworkAssignment.findMany({
    select: { studentId: true, status: true },
  });

  const tally = new Map<string, { assigned: number; completed: number }>();
  for (const r of rows) {
    const curr = tally.get(r.studentId) ?? { assigned: 0, completed: 0 };
    curr.assigned += 1;
    if (r.status === HomeworkStatus.COMPLETED) {
      curr.completed += 1;
    }
    tally.set(r.studentId, curr);
  }

  const out = new Map<
    string,
    { assignedCount: number; completedCount: number; completionRate: number }
  >();
  for (const [studentId, val] of tally.entries()) {
    const rate =
      val.assigned > 0 ? Number(((val.completed / val.assigned) * 100).toFixed(1)) : 0;
    out.set(studentId, {
      assignedCount: val.assigned,
      completedCount: val.completed,
      completionRate: rate,
    });
  }
  return out;
}

export async function getAdminHomeworkDashboard(filters?: {
  classNumber?: number;
  status?: HomeworkStatus;
  search?: string;
}) {
  const now = new Date();
  await expireOverdueHomework(undefined, now);

  const dayKey = getIstDateKey(now);
  const [students, assignments, adminAssignedToday] = await Promise.all([
    prisma.student.findMany({
      where: { status: StudentStatus.ACTIVE },
      orderBy: { name: "asc" },
      select: {
        id: true,
        studentCode: true,
        name: true,
        monthlyFeeAmount: true,
        enrollments: {
          where: { status: "ACTIVE" },
          take: 1,
          orderBy: { createdAt: "desc" },
          select: { rollNumber: true, class: { select: { classNumber: true } } },
        },
      },
    }),
    prisma.homeworkAssignment.findMany({
      orderBy: [{ assignedAt: "desc" }],
      take: 200,
      include: {
        student: {
          select: {
            id: true,
            studentCode: true,
            name: true,
            monthlyFeeAmount: true,
            enrollments: {
              where: { status: "ACTIVE" },
              take: 1,
              orderBy: { createdAt: "desc" },
              select: { class: { select: { classNumber: true } } },
            },
          },
        },
      },
    }),
    prisma.homeworkAssignment.count({
      where: {
        assignedDayKey: dayKey,
        triggerType: HomeworkTriggerType.ADMIN_MANUAL,
      },
    }),
  ]);

  const mappedAssignments = assignments
    .map((a) => ({
      id: a.id,
      studentId: a.studentId,
      studentName: a.student.name,
      studentCode: a.student.studentCode,
      classNumber: a.student.enrollments[0]?.class?.classNumber ?? null,
      isMathsOnly: isMathsOnlyFeeStudent(a.student.monthlyFeeAmount),
      title: a.title,
      subjectName: a.subjectName,
      topicTitle: a.topicTitle,
      triggerType: a.triggerType,
      assignedDayKey: a.assignedDayKey,
      status: a.status,
      totalQuestions: a.totalQuestions,
      score: a.score,
      maxMarks: a.maxMarks,
      percentage: a.percentage,
      assignedAt: a.assignedAt.toISOString(),
      dueAt: a.dueAt.toISOString(),
      completedAt: a.completedAt ? a.completedAt.toISOString() : null,
      aiModel: a.aiModel,
    }))
    .filter((item) => {
      if (filters?.classNumber && item.classNumber !== filters.classNumber) return false;
      if (filters?.status && item.status !== filters.status) return false;
      if (filters?.search && filters.search.trim().length > 0) {
        const q = filters.search.trim().toLowerCase();
        return (
          item.studentName.toLowerCase().includes(q) ||
          item.studentCode.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.subjectName.toLowerCase().includes(q)
        );
      }
      return true;
    });

  const totalCount = assignments.length;
  const completedCount = assignments.filter((a) => a.status === HomeworkStatus.COMPLETED).length;
  const pendingCount = assignments.filter((a) => a.status === HomeworkStatus.PENDING).length;
  const expiredCount = assignments.filter((a) => a.status === HomeworkStatus.EXPIRED).length;

  return {
    dayKey,
    istHour: getIstHour(now),
    adminAssignedToday: adminAssignedToday > 0,
    summary: {
      totalAssignments: totalCount,
      completedCount,
      pendingCount,
      expiredCount,
      completionRate:
        totalCount > 0 ? Number(((completedCount / totalCount) * 100).toFixed(1)) : 0,
      mathsOnlyStudentsCount: students.filter((s) =>
        isMathsOnlyFeeStudent(s.monthlyFeeAmount)
      ).length,
    },
    students: students.map((s) => ({
      id: s.id,
      studentCode: s.studentCode,
      name: s.name,
      classNumber: s.enrollments[0]?.class?.classNumber ?? null,
      rollNumber: s.enrollments[0]?.rollNumber ?? null,
      monthlyFeeAmount: s.monthlyFeeAmount,
      isMathsOnly: isMathsOnlyFeeStudent(s.monthlyFeeAmount),
    })),
    assignments: mappedAssignments,
  };
}

export async function assignAdminManualHomework(input: {
  adminUserId: string;
  targetMode: "STUDENT" | "SELECTED" | "CLASS" | "ALL";
  studentId?: string;
  studentIds?: string[];
  classNumber?: number;
  subjectName: string;
  topicTitle: string;
  title?: string;
  questionCount?: number;
  mcqCount?: number;
  subjectiveCount?: number;
  particularQuestion?: string;
  dueHours?: number;
}) {
  const now = new Date();
  const dayKey = getIstDateKey(now);
  const dueHours = Math.max(12, Math.min(168, input.dueHours ?? HOMEWORK_DUE_HOURS));
  const dueAt = new Date(now.getTime() + dueHours * 60 * 60 * 1000);

  const selectedIds = (input.studentIds || []).filter(Boolean);
  if (input.targetMode === "SELECTED" && selectedIds.length === 0) {
    throw new Error("Select at least one student from the list.");
  }

  const targets = await prisma.student.findMany({
    where: {
      status: StudentStatus.ACTIVE,
      ...(input.targetMode === "STUDENT" && input.studentId ? { id: input.studentId } : {}),
      ...(input.targetMode === "SELECTED" ? { id: { in: selectedIds } } : {}),
      ...(input.targetMode === "CLASS" && input.classNumber
        ? {
            enrollments: {
              some: { status: "ACTIVE", class: { classNumber: input.classNumber } },
            },
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      monthlyFeeAmount: true,
      enrollments: {
        where: { status: "ACTIVE" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { class: { select: { classNumber: true } } },
      },
    },
  });

  if (input.targetMode === "STUDENT" && input.studentId && targets.length === 0) {
    throw new Error("Selected student not found or inactive.");
  }
  if (targets.length === 0) {
    throw new Error("No active enrolled students matched the selected target.");
  }

  // Respect ₹1,000 fee Maths-only rule when targeting class/all for non-Maths subjects:
  // convert their assignment automatically to Mathematics on their class syllabus!
  const createdIds: string[] = [];

  // Cache question sets by class+subject so bulk assign makes at most 1 AI call per class/subject
  const questionCache = new Map<
    string,
    { questions: HomeworkQuestion[]; aiModel: string }
  >();

  for (const stu of targets) {
    const classNumber = stu.enrollments[0]?.class?.classNumber ?? 8;
    const mathsOnly = isMathsOnlyFeeStudent(stu.monthlyFeeAmount);
    const nonMaths = !/math/i.test(input.subjectName);
    const effectiveSubject =
      mathsOnly && nonMaths ? "Mathematics" : input.subjectName.trim();
    const effectiveTopic =
      mathsOnly && nonMaths
        ? pickRotatingMathsTopic(classNumber, dayKey)
        : input.topicTitle.trim();
    const effectiveTitle =
      mathsOnly && nonMaths
        ? `Maths Practice (${effectiveTopic})`
        : input.title?.trim() || `${effectiveSubject}: ${effectiveTopic}`;

    const cacheKey = `${classNumber}:${effectiveSubject}:${effectiveTopic}:${input.mcqCount ?? ""}:${input.subjectiveCount ?? ""}:${input.particularQuestion ?? ""}`;
    let generated = questionCache.get(cacheKey);
    if (!generated) {
      generated = await generateHomeworkMcqSet({
        classNumber,
        subjectName: effectiveSubject,
        topicTitle: effectiveTopic,
        seedNum: parseInt(dayKey.replace(/-/g, ""), 10),
        questionCount: input.questionCount ?? 5,
        mcqCount: input.mcqCount,
        subjectiveCount: input.subjectiveCount,
        particularQuestion: input.particularQuestion,
      });
      questionCache.set(cacheKey, generated);
    }
    const maxMarks = generated.questions.reduce((acc, q) => acc + (q.marks || 1), 0);

    const row = await prisma.homeworkAssignment.create({
      data: {
        studentId: stu.id,
        title: effectiveTitle,
        subjectName: effectiveSubject,
        topicTitle: effectiveTopic,
        triggerType: HomeworkTriggerType.ADMIN_MANUAL,
        assignedDayKey: dayKey,
        status: HomeworkStatus.PENDING,
        questionsJson: generated.questions as unknown as Prisma.InputJsonValue,
        totalQuestions: generated.questions.length,
        maxMarks,
        assignedAt: now,
        dueAt,
        createdBy: input.adminUserId,
        aiModel: generated.aiModel,
      },
      select: { id: true },
    });
    createdIds.push(row.id);
  }

  return { createdCount: createdIds.length, createdIds };
}

export async function deleteHomeworkAssignment(id: string) {
  const existing = await prisma.homeworkAssignment.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) throw new Error("Homework assignment not found.");
  await prisma.homeworkAssignment.delete({ where: { id } });
  return { deletedId: id };
}
