import { describe, it, expect } from "vitest";
import {
  sanitizePracticeQuestionForDelivery,
  sanitizePracticeQuestionsForDelivery,
  serializeStudentAnswer,
  stripAnswerKeyDeep,
} from "@/lib/services/practice-sanitizer.service";

/**
 * B3 — MANDATORY security coverage.
 *
 * PracticePaperQuestion.questionSnapshot stores the answer key and rubric
 * (prisma/schema.prisma). Unlike the official exam domain — which writes a
 * separate pre-sanitized AttemptQuestion snapshot — Practice has no per-attempt
 * copy, so this sanitizer is the ONLY barrier between the key and a student.
 *
 * These tests assert on the actual snapshot shape produced by
 * practice-paper.service.buildPracticeQuestionSnapshot / the HTML importer.
 */

const SECRET = "SUPER_SECRET_ANSWER_KEY";
const RUBRIC_SECRET = "RUBRIC_SECRET_MARKING_SCHEME";
const EXPLANATION_SECRET = "EXPLANATION_SECRET_WORKED_STEPS";

/** A snapshot shaped exactly like one the practice importer persists. */
const hostileSnapshot = {
  customId: "Q-1",
  type: "mcq",
  topic: "Forces",
  chapter: "Newton",
  difficulty: "medium",
  marks: 2,
  question: { text: "<p>Which law applies?</p>" },
  options: [
    { id: "A", text: "First law", correct: true },
    { id: "B", text: "Second law", correct: false },
    { id: "C", text: "Third law", correct: false },
  ],
  correctAnswer: "A",
  answer: SECRET,
  explanation: EXPLANATION_SECRET,
  evaluation: {
    mode: "rubric",
    rubric: {
      criteria: [
        { id: "c1", title: "States the law", answer: RUBRIC_SECRET, maxMarks: 2 },
      ],
    },
  },
};

describe("B3 — practice question sanitization", () => {
  it("removes the top-level answer key", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(out).not.toHaveProperty("answer");
    expect(out).not.toHaveProperty("correctAnswer");
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("removes the per-option correct flag at every level", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(out.options).toHaveLength(3);
    for (const opt of out.options) {
      expect(opt).not.toHaveProperty("correct");
      expect(Object.keys(opt).sort()).toEqual(["id", "text"]);
    }
    expect(JSON.stringify(out)).not.toContain('"correct"');
  });

  it("removes the explanation", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(out).not.toHaveProperty("explanation");
    expect(JSON.stringify(out)).not.toContain(EXPLANATION_SECRET);
  });

  it("removes the evaluation rubric and any nested answer inside it", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(out).not.toHaveProperty("evaluation");
    expect(out).not.toHaveProperty("rubric");
    expect(JSON.stringify(out)).not.toContain(RUBRIC_SECRET);
    expect(JSON.stringify(out)).not.toContain("criteria");
  });

  it("keeps exactly the intended student-safe fields", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(Object.keys(out).sort()).toEqual([
      "chapter",
      "customId",
      "difficulty",
      "marks",
      "options",
      "question",
      "questionIndex",
      "topic",
      "type",
    ]);
  });

  it("preserves legitimate question content", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(out.questionIndex).toBe(1);
    expect(out.marks).toBe(2);
    expect(out.type).toBe("mcq");
    expect(out.customId).toBe("Q-1");
    expect(out.question.text).toBe("<p>Which law applies?</p>");
    expect(out.options.map((o) => o.id)).toEqual(["A", "B", "C"]);
    expect(out.options[0].text).toBe("First law");
  });

  it("does not mutate the stored snapshot", () => {
    const snapshot = structuredClone(hostileSnapshot);

    sanitizePracticeQuestionForDelivery(snapshot, 1);

    // The DB value must remain complete and authoritative for grading.
    expect(snapshot).toEqual(hostileSnapshot);
    expect(snapshot.correctAnswer).toBe("A");
    expect(snapshot.options[0].correct).toBe(true);
    expect(snapshot.evaluation).not.toBeNull();
  });

  it("returns a NEW object, not a reference into the snapshot", () => {
    const snapshot = structuredClone(hostileSnapshot);

    const out = sanitizePracticeQuestionForDelivery(snapshot, 1);

    expect(out).not.toBe(snapshot);
    expect(out.options[0]).not.toBe(snapshot.options[0]);
    expect(out.question).not.toBe(snapshot.question);
  });

  it("strips deeply nested answer-key material", () => {
    const deep = {
      ...hostileSnapshot,
      evaluation: {
        rubric: {
          level1: {
            level2: {
              level3: { answer: RUBRIC_SECRET, marks: 5 },
            },
          },
        },
      },
    };

    const out = sanitizePracticeQuestionForDelivery(deep, 1);

    expect(JSON.stringify(out)).not.toContain(RUBRIC_SECRET);
  });

  it("handles a numeric and true/false answer key without leaking it", () => {
    const numeric = {
      customId: "Q-2",
      type: "numerical",
      marks: 3,
      question: { text: "Compute force." },
      options: [],
      correctAnswer: { value: 9.8, tolerance: 0.1, unit: "N" },
      answer: { value: 9.8, tolerance: 0.1, unit: "N" },
      explanation: EXPLANATION_SECRET,
    };

    const out = sanitizePracticeQuestionForDelivery(numeric, 2);

    expect(out).not.toHaveProperty("correctAnswer");
    expect(out).not.toHaveProperty("answer");
    expect(JSON.stringify(out)).not.toContain("9.8");
    expect(JSON.stringify(out)).not.toContain(EXPLANATION_SECRET);
    expect(out.marks).toBe(3);
  });

  it("strips a multiple_correct key from the options list", () => {
    const multi = {
      customId: "Q-3",
      type: "multiple_correct",
      marks: 4,
      question: { text: "Select all that apply." },
      options: [
        { id: "A", text: "One", correct: true },
        { id: "B", text: "Two", correct: true },
        { id: "C", text: "Three", correct: false },
      ],
      correctAnswer: ["A", "B"],
    };

    const out = sanitizePracticeQuestionForDelivery(multi, 1);

    expect(JSON.stringify(out)).not.toContain('"correct"');
    expect(JSON.stringify(out)).not.toContain("correctAnswer");
    expect(out.options).toHaveLength(3);
  });

  it("tolerates malformed snapshots without throwing", () => {
    expect(() => sanitizePracticeQuestionForDelivery(null, 1)).not.toThrow();
    expect(() => sanitizePracticeQuestionForDelivery("garbage", 1)).not.toThrow();
    expect(() => sanitizePracticeQuestionForDelivery({ options: "nope" }, 1)).not.toThrow();

    const out = sanitizePracticeQuestionForDelivery(null, 1);
    expect(out.question.text).toBe("");
    expect(out.options).toEqual([]);
    expect(out.marks).toBe(1);
  });

  it("falls back to the row marks when the snapshot marks are invalid", () => {
    const out = sanitizePracticeQuestionForDelivery({ marks: -5 }, 1, 4);
    expect(out.marks).toBe(4);

    const out2 = sanitizePracticeQuestionForDelivery({ marks: "ten" }, 1, 2);
    expect(out2.marks).toBe(2);
  });

  it("orders questions by orderNumber and assigns 1-based indexes", () => {
    const rows = [
      { orderNumber: 3, marks: 1, questionSnapshot: { type: "mcq", customId: "C" } },
      { orderNumber: 1, marks: 1, questionSnapshot: { type: "mcq", customId: "A" } },
      { orderNumber: 2, marks: 1, questionSnapshot: { type: "mcq", customId: "B" } },
    ];

    const out = sanitizePracticeQuestionsForDelivery(rows);

    expect(out.map((q) => q.customId)).toEqual(["A", "B", "C"]);
    expect(out.map((q) => q.questionIndex)).toEqual([1, 2, 3]);
  });
});

describe("B3 — student answer serialization", () => {
  it("returns only the student's own input", () => {
    const out = serializeStudentAnswer({
      selectedOptions: ["A"],
      answerText: "my work",
      numericAnswer: 4,
    });

    expect(out).toEqual({
      selectedOptions: ["A"],
      answerText: "my work",
      numericAnswer: 4,
    });
  });

  it("filters non-string option values and nulls", () => {
    const out = serializeStudentAnswer({
      selectedOptions: ["A", 5, null, { evil: true }] as never,
      answerText: null,
      numericAnswer: null,
    });

    expect(out.selectedOptions).toEqual(["A"]);
    expect(out.answerText).toBeNull();
    expect(out.numericAnswer).toBeNull();
  });

  it("handles a missing answer row", () => {
    expect(serializeStudentAnswer(null)).toEqual({
      selectedOptions: [],
      answerText: null,
      numericAnswer: null,
    });
  });
});

describe("B3 — deep strip for result payloads", () => {
  it("removes answer keys from an arbitrary object", () => {
    const out = stripAnswerKeyDeep({
      questionText: "What is 2+2?",
      marks: 1,
      studentAnswer: { selectedOptions: ["A"] },
      correctAnswer: "B",
      explanation: EXPLANATION_SECRET,
      evaluation: { rubric: { criteria: [{ answer: RUBRIC_SECRET }] } },
    });

    expect(out).not.toHaveProperty("correctAnswer");
    expect(out).not.toHaveProperty("explanation");
    expect(out).not.toHaveProperty("evaluation");
    expect(JSON.stringify(out)).not.toContain(EXPLANATION_SECRET);
    expect(JSON.stringify(out)).not.toContain(RUBRIC_SECRET);
    // Legitimate fields survive.
    expect(out.questionText).toBe("What is 2+2?");
    expect(out.marks).toBe(1);
    expect(out.studentAnswer).toEqual({ selectedOptions: ["A"] });
  });

  it("removes a key merely NAMED like answer material", () => {
    const out = stripAnswerKeyDeep({
      safe: 1,
      answerKey: SECRET,
      markingScheme: RUBRIC_SECRET,
      Solution: EXPLANATION_SECRET,
    });

    expect(out).toEqual({ safe: 1 });
  });
});

describe("B4 — the attempt snapshot is sanitized on the new path", () => {
  /**
   * B4 moves the authoritative snapshot to PracticeAttemptQuestion. The delivery
   * guarantee must be unchanged: the snapshot (which now deliberately CONTAINS the
   * answer key, so grading can be reproducible) must never reach a student.
   */
  it("strips the key from a PracticeAttemptQuestion-shaped row", () => {
    const out = sanitizePracticeQuestionForDelivery(hostileSnapshot, 1);

    expect(out).not.toHaveProperty("correctAnswer");
    expect(out).not.toHaveProperty("answer");
    expect(out).not.toHaveProperty("explanation");
    expect(out).not.toHaveProperty("evaluation");
    const serialised = JSON.stringify(out);
    expect(serialised).not.toContain(SECRET);
    expect(serialised).not.toContain(RUBRIC_SECRET);
    expect(serialised).not.toContain(EXPLANATION_SECRET);
    expect(serialised).not.toContain('"correct"');
  });

  it("sanitizes a list of snapshot rows ordered by displayOrder", () => {
    // PracticeAttemptQuestion exposes displayOrder; callers project it onto
    // orderNumber, and the delivered questionIndex must equal displayOrder.
    const rows = [
      { orderNumber: 2, marks: 3, questionSnapshot: { ...hostileSnapshot, customId: "Q-2" } },
      { orderNumber: 1, marks: 2, questionSnapshot: { ...hostileSnapshot, customId: "Q-1" } },
    ];

    const out = sanitizePracticeQuestionsForDelivery(rows);

    expect(out.map((q) => q.customId)).toEqual(["Q-1", "Q-2"]);
    expect(out.map((q) => q.questionIndex)).toEqual([1, 2]);
    expect(JSON.stringify(out)).not.toContain('"correct"');
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("does not mutate the stored snapshot, so grading stays reproducible", () => {
    const stored = structuredClone(hostileSnapshot);
    sanitizePracticeQuestionForDelivery(stored, 1);
    expect(stored.correctAnswer).toBe("A");
    expect(stored.evaluation).not.toBeNull();
  });
});
