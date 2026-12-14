import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/session", () => ({
  getAdminSession: vi.fn(),
}));

const generateStructuredMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/ai", () => ({
  aiGateway: {
    generateStructured: generateStructuredMock,
  },
}));

vi.mock("@/lib/ai/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/config")>();
  return {
    ...actual,
    getAiGatewayConfig: vi.fn(() => ({
      providerName: "omniroute",
      baseUrl: "https://example.test/v1",
      apiKey: "test-key",
      defaultModel: "auto",
      defaultTimeoutMs: 28000,
      defaultMaxRetries: 1,
      initialBackoffMs: 500,
      backoffFactor: 2,
    })),
    hasOmniRouteFallbackConfig: vi.fn(() => true),
  };
});

import { getAdminSession } from "@/lib/auth/session";
import {
  buildExamHtmlDocument,
  generateExamPaperFromTopicsAndText,
} from "@/lib/services/exam-ai-generator.service";
import { parseAndValidateExamHtml } from "@/lib/services/exam-importer.service";
import { POST as generatePost } from "@/app/api/exams/generate/route";

function makeReq(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/exams/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Exam paper AI generator from topics & text", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects empty topics and empty sourceText at schema validation", async () => {
    await expect(
      generateExamPaperFromTopicsAndText({
        classNumber: 8,
        subject: "Physics",
        topicsText: "   ",
        sourceText: "",
      })
    ).rejects.toThrow(/topic|source text/i);
  });

  it("generates a validated modern-learners-exam HTML document with exact server total marks and rubrics", async () => {
    generateStructuredMock.mockResolvedValue({
      data: {
        title: "Heat & Thermal Expansion Unit Test",
        description: "Class 8 Physics assessment covering heat units and bimetallic strips.",
        instructions: "Answer all questions with clear units.",
        chapter: "Heat",
        questions: [
          {
            type: "mcq",
            topic: "Units of Heat",
            difficulty: "easy",
            marks: 1,
            questionText: "What is the SI unit of heat energy?",
            options: [
              { id: "A", text: "Calorie", correct: false },
              { id: "B", text: "Joule", correct: true },
              { id: "C", text: "Kelvin", correct: false },
              { id: "D", text: "Watt", correct: false },
            ],
            explanation: "Heat is a form of energy measured in Joules (J) in SI.",
          },
          {
            type: "numerical",
            topic: "Temperature Scales",
            difficulty: "medium",
            marks: 2,
            questionText: "Convert 27 degree Celsius to Kelvin scale.",
            options: [],
            answer: { value: 300, tolerance: 0.5 },
            explanation: "K = C + 273 = 27 + 273 = 300 K.",
          },
          {
            type: "short_answer",
            topic: "Bimetallic Strip",
            difficulty: "medium",
            marks: 3,
            questionText: "Explain how a bimetallic strip functions as a thermostat switch.",
            options: [],
            answer: "Brass expands more than iron on heating, bending the strip to break circuit.",
            rubricCriteria: [
              {
                id: "c1",
                title: "Differential expansion of metals",
                maxMarks: 1.5,
                keywords: ["brass", "iron", "unequal expansion"],
              },
              {
                id: "c2",
                title: "Bending action breaks contact",
                maxMarks: 1.5,
                keywords: ["bend", "circuit"],
              },
            ],
            explanation: "Award marks for differential expansion and circuit switching action.",
          },
        ],
      },
      metadata: {
        model: "auto/reasoning",
        provider: "omniroute",
      },
    });

    const res = await generateExamPaperFromTopicsAndText({
      classNumber: 8,
      subject: "Physics",
      topicsText: "Units of Heat, Temperature Scales, Bimetallic Strip",
      sourceText: "Include 1 MCQ on SI units, 1 Kelvin conversion numerical, and 1 bimetallic strip question.",
      counts: {
        mcq: 1,
        true_false: 0,
        multiple_correct: 0,
        numerical: 1,
        fill_in_blank: 0,
        short_answer: 1,
        long_answer: 0,
      },
    });

    expect(res.preview.isValid).toBe(true);
    expect(res.preview.errors).toEqual([]);
    expect(res.preview.examSummary?.calculatedMarks).toBe(6);
    expect(res.preview.examSummary?.totalQuestions).toBe(3);
    expect(res.generatedByModel).toBe("auto/reasoning");
    expect(res.htmlContent).toContain('<script type="application/json" id="modern-learners-exam">');

    // Independent validator check
    const reValidated = parseAndValidateExamHtml(res.htmlContent);
    expect(reValidated.isValid).toBe(true);
    expect(reValidated.sanitizedPayload?.questions[2]?.evaluation?.rubric?.criteria).toHaveLength(2);
  });

  it("escapes closing script tags inside HTML embed output safely", () => {
    const html = buildExamHtmlDocument({
      title: "Test</script>Title",
      classNumber: 7,
      subject: "Computer",
      chapter: "Strings",
      description: "Desc",
      instructions: "Read carefully.",
      totalMarks: 1,
      durationMinutes: 30,
      passingPercentage: 80,
      questions: [
        {
          id: "COMP7-001",
          type: "true_false",
          difficulty: "easy",
          marks: 1,
          question: { text: "<p>Strings are immutable in Java.</p>" },
          options: [],
          answer: true,
          explanation: "Java String objects are immutable.",
        },
      ],
    });

    const parsed = parseAndValidateExamHtml(html);
    expect(parsed.isValid).toBe(true);
    expect(parsed.examSummary?.title).toBe("Test</script>Title");
  });

  it("gates POST /api/exams/generate to authenticated admins only", async () => {
    vi.mocked(getAdminSession).mockResolvedValueOnce(null);

    const res = await generatePost(
      makeReq({
        classNumber: 8,
        subject: "Mathematics",
        topicsText: "Mensuration",
      })
    );

    expect(res.status).toBe(401);
  });

  it("returns validated preview JSON from POST /api/exams/generate when admin authenticated", async () => {
    vi.mocked(getAdminSession).mockResolvedValueOnce({
      userId: "admin-1",
      role: "ADMIN",
      username: "admin",
      name: "Admin",
      tokenVersion: 1,
    } as never);

    generateStructuredMock.mockResolvedValueOnce({
      data: {
        title: "Mensuration Quick Assessment",
        questions: [
          {
            type: "mcq",
            marks: 1,
            questionText: "Area of a trapezium is:",
            options: [
              { id: "A", text: "1/2 * (a + b) * h", correct: true },
              { id: "B", text: "(a + b) * h", correct: false },
              { id: "C", text: "a * b", correct: false },
              { id: "D", text: "2 * (a + b) * h", correct: false },
            ],
            explanation: "Area equals half sum of parallel sides times height.",
          },
        ],
      },
      metadata: { model: "auto/reasoning", provider: "omniroute" },
    });

    const res = await generatePost(
      makeReq({
        classNumber: 8,
        subject: "Mathematics",
        topicsText: "Mensuration",
        counts: { mcq: 1, true_false: 0, multiple_correct: 0, numerical: 0, fill_in_blank: 0, short_answer: 0, long_answer: 0 },
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.preview.isValid).toBe(true);
    expect(data.htmlContent).toContain("modern-learners-exam");
  });
});
