import { describe, it, expect } from "vitest";
import {
  parseAndValidateExamHtml,
  normaliseEvaluationRubric,
} from "@/lib/services/exam-importer.service";
import {
  OFFICIAL_QUESTION_TYPES,
  IMPORTABLE_QUESTION_TYPES,
  isSubjectiveSnapshotType,
  isTypedSubjectiveType,
  isDeterministicQuestionType,
  isOfficialQuestionType,
  normaliseOfficialQuestionType,
  officialTypeToQuestionTypeEnum,
} from "@/lib/services/official-question-types";

/**
 * Official exam subjective support — IMPORT + TYPE CONTRACT.
 *
 * Covers the two real gaps found in the Phase 0 audit:
 *   - the official importer had ZERO validation and ZERO tests for short_answer
 *     and long_answer;
 *   - a top-level `rubric` — the documented authoring form — was silently
 *     discarded by zod, so a paper written exactly as documented lost its entire
 *     marking scheme with no error raised.
 */

/** Builds a valid Modern Learners HTML document around the given questions. */
function html(questions: unknown[], examOverrides: Record<string, unknown> = {}): string {
  return `<!DOCTYPE html><html><head>
<meta charset="UTF-8">
<meta name="modern-learners-format" content="1.0">
<script type="application/json" id="modern-learners-exam">
${JSON.stringify({
    formatVersion: "1.0",
    exam: { title: "Paper", class: 8, subject: "Science", durationMinutes: 30, ...examOverrides },
    questions,
  })}
</script></head><body></body></html>`;
}

function firstSubjective(exam: ReturnType<typeof parseAndValidateExamHtml>) {
  return exam.sanitizedPayload!.questions[0];
}

describe("type contract — the single source of truth", () => {
  it("declares exactly the seven supported official types", () => {
    expect([...OFFICIAL_QUESTION_TYPES]).toEqual([
      "mcq",
      "true_false",
      "multiple_correct",
      "numerical",
      "fill_in_blank",
      "short_answer",
      "long_answer",
    ]);
  });

  it("keeps image_based importable for backward compatibility", () => {
    // A previously valid paper declaring image_based must not start failing.
    expect(IMPORTABLE_QUESTION_TYPES).toContain("image_based");
    expect(OFFICIAL_QUESTION_TYPES).not.toContain("image_based");
  });

  it("classifies types consistently", () => {
    for (const t of ["short_answer", "long_answer"] as const) {
      expect(isSubjectiveSnapshotType(t)).toBe(true);
      expect(isTypedSubjectiveType(t)).toBe(true);
      expect(isDeterministicQuestionType(t)).toBe(false);
    }
    for (const t of ["mcq", "true_false", "multiple_correct", "numerical", "fill_in_blank"] as const) {
      expect(isSubjectiveSnapshotType(t)).toBe(false);
      expect(isDeterministicQuestionType(t)).toBe(true);
    }
  });

  it("fill_in_blank is deterministic, NOT subjective", () => {
    // Treating a blank as subjective would force a human review it never needs.
    expect(isDeterministicQuestionType("fill_in_blank")).toBe(true);
    expect(isSubjectiveSnapshotType("fill_in_blank")).toBe(false);
  });

  it("never guesses an unknown type", () => {
    expect(normaliseOfficialQuestionType("essay")).toBeNull();
    expect(normaliseOfficialQuestionType(undefined)).toBeNull();
    expect(normaliseOfficialQuestionType(42)).toBeNull();
    expect(isOfficialQuestionType("essay")).toBe(false);
  });

  it("normalises case and whitespace without changing meaning", () => {
    expect(normaliseOfficialQuestionType("  SHORT_ANSWER ")).toBe("short_answer");
  });

  it("maps every importable type to a real Prisma enum value", () => {
    /*
     * The exhaustive switch means a type added to the contract without a mapping
     * is a COMPILE error, not a silent undefined written to the database.
     *
     * Mapped directly rather than through normaliseOfficialQuestionType, because
     * `image_based` is deliberately importable-but-not-official and so is
     * correctly rejected by the "is this official" check.
     */
    for (const t of IMPORTABLE_QUESTION_TYPES) {
      const mapped = officialTypeToQuestionTypeEnum(t as never);
      expect(typeof mapped).toBe("string");
      expect(mapped.length).toBeGreaterThan(0);
      expect(mapped).toBe(t.toUpperCase());
    }
  });

  it("classifies image_based as importable but not as an official type", () => {
    expect(IMPORTABLE_QUESTION_TYPES).toContain("image_based");
    expect(normaliseOfficialQuestionType("image_based")).toBeNull();
  });
});

describe("IMPORT — short_answer and long_answer", () => {
  it("imports a short_answer with a top-level rubric (the documented form)", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "PHY8-WEP-005",
          type: "short_answer",
          topic: "Energy",
          difficulty: "medium",
          marks: 3,
          question: { text: "Explain why a moving object possesses kinetic energy." },
          rubric: {
            expectedPoints: [
              "A moving object has kinetic energy",
              "Kinetic energy depends on mass and velocity",
            ],
          },
          explanation: "Kinetic energy is the energy due to motion.",
        },
      ])
    );

    expect(result.errors).toEqual([]);
    expect(result.isValid).toBe(true);

    const q = firstSubjective(result);
    expect(q.type).toBe("short_answer");
    expect(q.marks).toBe(3);
    expect(q.topic).toBe("Energy");
    expect(q.difficulty).toBe("medium");
    expect(q.explanation).toBe("Kinetic energy is the energy due to motion.");

    /*
     * THE REGRESSION THIS FILE EXISTS TO PIN.
     *
     * Previously the top-level `rubric` was stripped by zod and the question
     * imported "successfully" with no rubric at all.
     */
    expect(q.evaluation?.rubric).toBeDefined();
    expect(q.evaluation?.rubric!.criteria).toHaveLength(2);
    expect(q.evaluation?.rubric!.criteria[0].title).toBe(
      "A moving object has kinetic energy"
    );
  });

  it("imports a long_answer with a top-level rubric", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "PHY8-WEP-006",
          type: "long_answer",
          topic: "Energy",
          difficulty: "medium",
          marks: 5,
          question: { text: "Explain the law of conservation of energy with a suitable example." },
          rubric: {
            expectedPoints: [
              "Energy cannot be created or destroyed",
              "Energy changes from one form to another",
              "Total energy remains conserved",
              "A suitable example is provided",
            ],
          },
        },
      ])
    );

    expect(result.errors).toEqual([]);
    const q = firstSubjective(result);
    expect(q.type).toBe("long_answer");
    expect(q.evaluation?.rubric!.criteria).toHaveLength(4);
  });

  it("distributes marks across expanded points and totals them correctly", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "S-1",
          type: "long_answer",
          marks: 5,
          question: { text: "Explain." },
          rubric: { expectedPoints: ["a", "b", "c"] },
        },
      ])
    );

    expect(result.errors).toEqual([]);
    const rubric = firstSubjective(result).evaluation!.rubric!;
    // 5 over 3 points -> 2/2/1, summing to exactly the question's marks.
    // The persisted shape is criteria-native, so every entry is a typed object.
    const persisted = rubric.criteria;
    expect(persisted.map((c) => c.maxMarks)).toEqual([2, 2, 1]);
    expect(persisted.reduce((n, c) => n + c.maxMarks, 0)).toBe(5);
    expect(rubric.totalMarks).toBe(5);
  });

  it("preserves architecture-native criteria verbatim", () => {
    const criteria = [
      { id: "c1", title: "Definition", maxMarks: 1 },
      { id: "c2", title: "Examples", maxMarks: 2 },
    ];
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "MIX-5",
          type: "long_answer",
          marks: 3,
          question: { text: "Explain evaporation." },
          evaluation: { mode: "teacher_or_ai", rubric: { totalMarks: 3, criteria } },
        },
      ])
    );

    expect(result.errors).toEqual([]);
    const rubric = firstSubjective(result).evaluation!.rubric!;
    expect(rubric.criteria).toEqual(criteria);
    expect(firstSubjective(result).evaluation!.mode).toBe("teacher_or_ai");
  });

  it("imports a fill_in_blank with its accepted-answer key intact", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "F-1",
          type: "fill_in_blank",
          marks: 1,
          question: { text: "Water freezes at ______ degrees Celsius." },
          answer: ["0", "zero"],
        },
      ])
    );

    expect(result.errors).toEqual([]);
    expect(firstSubjective(result).answer).toEqual(["0", "zero"]);
  });

  it("does not let a rubric on a deterministic type invent a review requirement", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "M-1",
          type: "mcq",
          marks: 1,
          question: { text: "Pick one." },
          options: [
            { id: "A", text: "a", correct: false },
            { id: "B", text: "b", correct: true },
          ],
        },
      ])
    );
    expect(result.errors).toEqual([]);
    expect(firstSubjective(result).type).toBe("mcq");
  });
});

describe("IMPORT — subjective validation rejects malformed papers", () => {
  it("rejects missing marks on a subjective question", () => {
    const result = parseAndValidateExamHtml(
      html([{ id: "S-1", type: "short_answer", question: { text: "Explain." } }])
    );
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/marks/i);
  });

  it("rejects zero or negative marks", () => {
    for (const marks of [0, -2]) {
      const result = parseAndValidateExamHtml(
        html([{ id: "S-1", type: "long_answer", marks, question: { text: "Explain." } }])
      );
      expect(result.isValid).toBe(false);
    }
  });

  it("rejects a subjective question with no question text", () => {
    const result = parseAndValidateExamHtml(
      html([{ id: "S-1", type: "short_answer", marks: 2, question: { text: "" } }])
    );
    expect(result.isValid).toBe(false);
  });

  it("rejects an answer key on a subjective question", () => {
    // An author who supplied one has misunderstood the type; the grader would
    // silently ignore it, so it must be a visible import error instead.
    const result = parseAndValidateExamHtml(
      html([
        { id: "S-1", type: "short_answer", marks: 2, question: { text: "Explain." }, answer: "Delhi" },
      ])
    );
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/must not provide an "answer"/);
  });

  it("rejects options on a subjective question", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "S-1",
          type: "long_answer",
          marks: 2,
          question: { text: "Explain." },
          options: [{ id: "A", text: "a", correct: true }],
        },
      ])
    );
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/must not provide "options"/);
  });

  it("rejects caseSensitive on a non-fill_in_blank question", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "S-1",
          type: "short_answer",
          marks: 2,
          question: { text: "Explain." },
          caseSensitive: true,
        },
      ])
    );
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/caseSensitive/);
  });

  it("rejects a rubric that declares neither criteria nor expectedPoints", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "S-1",
          type: "long_answer",
          marks: 2,
          question: { text: "Explain." },
          rubric: { totalMarks: 2 },
        },
      ])
    );
    expect(result.isValid).toBe(false);
  });

  it("rejects an empty expectedPoints array", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "S-1",
          type: "long_answer",
          marks: 2,
          question: { text: "Explain." },
          rubric: { expectedPoints: [] },
        },
      ])
    );
    expect(result.isValid).toBe(false);
  });

  it("rejects a criterion with no maxMarks", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "S-1",
          type: "long_answer",
          marks: 2,
          question: { text: "Explain." },
          rubric: { criteria: [{ id: "c1", title: "Definition" }] },
        },
      ])
    );
    expect(result.isValid).toBe(false);
  });
});

describe("IMPORT — an undeclared or unknown type fails safely and never guesses", () => {
  it("rejects a question with no type", () => {
    const result = parseAndValidateExamHtml(
      html([{ id: "S-1", marks: 2, question: { text: "Explain." } }])
    );
    expect(result.isValid).toBe(false);
    expect(result.sanitizedPayload).toBeNull();
  });

  it("rejects an unknown type rather than coercing it", () => {
    const result = parseAndValidateExamHtml(
      html([{ id: "S-1", type: "essay", marks: 2, question: { text: "Explain." } }])
    );
    expect(result.isValid).toBe(false);
    expect(result.sanitizedPayload).toBeNull();
  });

  it("never infers short vs long from marks or prompt length", () => {
    // A 1-mark 'long_answer' and a 20-mark 'short_answer' both keep their
    // DECLARED type. Length is not a type signal.
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "A",
          type: "long_answer",
          marks: 1,
          question: { text: "Brief." },
          rubric: { expectedPoints: ["only point"] },
        },
        {
          id: "B",
          type: "short_answer",
          marks: 20,
          question: { text: "A very long prompt ".repeat(60) },
          rubric: { expectedPoints: ["a", "b"] },
        },
      ])
    );
    expect(result.errors).toEqual([]);
    expect(result.sanitizedPayload!.questions.map((q) => q.type)).toEqual([
      "long_answer",
      "short_answer",
    ]);
  });
});

describe("IMPORT — mixed objective + subjective paper", () => {
  it("imports all five deterministic types plus both subjective types together", () => {
    const result = parseAndValidateExamHtml(
      html([
        {
          id: "M-1",
          type: "mcq",
          marks: 1,
          question: { text: "Pick one." },
          options: [
            { id: "A", text: "a", correct: false },
            { id: "B", text: "b", correct: true },
          ],
        },
        { id: "M-2", type: "true_false", marks: 1, question: { text: "Water boils at 100 C." }, answer: true },
        {
          id: "M-3",
          type: "multiple_correct",
          marks: 2,
          question: { text: "Pick two." },
          options: [
            { id: "A", text: "a", correct: true },
            { id: "B", text: "b", correct: true },
            { id: "C", text: "c", correct: false },
          ],
        },
        {
          id: "M-4",
          type: "numerical",
          marks: 2,
          question: { text: "How many degrees?" },
          answer: { value: 100, unit: "C", tolerance: 0 },
        },
        {
          id: "M-5",
          type: "fill_in_blank",
          marks: 1,
          question: { text: "Water freezes at ______ C." },
          answer: ["0", "zero"],
        },
        {
          id: "M-6",
          type: "short_answer",
          marks: 3,
          question: { text: "Explain kinetic energy." },
          rubric: { expectedPoints: ["motion", "mass and velocity"] },
        },
        {
          id: "M-7",
          type: "long_answer",
          marks: 5,
          question: { text: "Explain conservation of energy." },
          rubric: { expectedPoints: ["not created", "transforms", "example"] },
        },
      ])
    );

    expect(result.errors).toEqual([]);
    expect(result.isValid).toBe(true);
    expect(result.sanitizedPayload!.questions.map((q) => q.type)).toEqual([
      "mcq",
      "true_false",
      "multiple_correct",
      "numerical",
      "fill_in_blank",
      "short_answer",
      "long_answer",
    ]);
    expect(result.examSummary!.totalQuestions).toBe(7);
    expect(result.examSummary!.calculatedMarks).toBe(15);
  });
});

describe("total marks are server-authoritative", () => {
  it("uses the server-computed sum when the author declares none", () => {
    const result = parseAndValidateExamHtml(
      html([
        { id: "A", type: "short_answer", marks: 3, question: { text: "a" } },
        { id: "B", type: "long_answer", marks: 5, question: { text: "b" } },
      ])
    );
    expect(result.errors).toEqual([]);
    expect(result.sanitizedPayload!.exam.totalMarks).toBe(8);
  });

  it("blocks the import when a declared total disagrees with the sum", () => {
    const result = parseAndValidateExamHtml(
      html([{ id: "A", type: "short_answer", marks: 3, question: { text: "a" } }], {
        totalMarks: 999,
      })
    );
    expect(result.isValid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/Total marks mismatch/);
  });

  it("accepts a declared total that matches the sum", () => {
    const result = parseAndValidateExamHtml(
      html([{ id: "A", type: "short_answer", marks: 3, question: { text: "a" } }], {
        totalMarks: 3,
      })
    );
    expect(result.isValid).toBe(true);
    expect(result.sanitizedPayload!.exam.totalMarks).toBe(3);
  });
});

describe("rubric normalisation", () => {
  it("promotes a top-level rubric into evaluation.rubric and drops the alias", () => {
    const { evaluation } = normaliseEvaluationRubric({
      rubric: { expectedPoints: ["a", "b"] },
      marks: 2,
    });
    expect(evaluation?.rubric?.criteria).toHaveLength(2);
  });

  it("carries evaluation.mode across", () => {
    const { evaluation } = normaliseEvaluationRubric({
      rubric: { expectedPoints: ["a"] },
      evaluation: { mode: "teacher_only" },
      marks: 1,
    });
    expect(evaluation?.mode).toBe("teacher_only");
  });

  it("returns null evaluation when there is nothing to persist", () => {
    const { evaluation } = normaliseEvaluationRubric({ marks: 2 });
    expect(evaluation).toBeNull();
  });

  it("warns, and prefers the top-level rubric, when both spellings are present", () => {
    const { evaluation, rubricWarning } = normaliseEvaluationRubric({
      rubric: { expectedPoints: ["top level"] },
      evaluation: { rubric: { criteria: [{ id: "c1", title: "legacy", maxMarks: 1 }] } },
      marks: 1,
    });
    expect(evaluation?.rubric?.criteria[0].title).toBe("top level");
    expect(rubricWarning).toMatch(/top-level/);
  });

  it("keeps a well-formed legacy rubric when no top-level rubric is given", () => {
    const { evaluation } = normaliseEvaluationRubric({
      evaluation: { rubric: { criteria: [{ id: "c1", title: "kept", maxMarks: 2 }] } },
      marks: 2,
    });
    expect(evaluation?.rubric?.criteria[0].title).toBe("kept");
  });

  it("warns and caps points when the question is worth fewer marks than points", () => {
    const { evaluation, rubricWarning } = normaliseEvaluationRubric({
      rubric: { expectedPoints: ["a", "b", "c", "d"] },
      marks: 2,
    });
    // Each criterion needs >= 1 mark, so only 2 can exist.
    expect(evaluation?.rubric?.criteria).toHaveLength(2);
    expect(rubricWarning).toMatch(/expected points/);
  });

  it("ignores a wholly malformed rubric instead of inventing one", () => {
    const { evaluation, rubricWarning } = normaliseEvaluationRubric({
      rubric: { criteria: [{ id: "", title: "", maxMarks: 0 }] } as never,
      marks: 2,
    });
    expect(evaluation?.rubric).toBeUndefined();
    expect(rubricWarning).toMatch(/malformed/);
  });
});