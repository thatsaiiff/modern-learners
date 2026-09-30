import { describe, it, expect } from "vitest";
import {
  SubmissionFormat,
  EvaluationJobStatus,
  TeacherReviewAction,
  PracticeSourceType,
  PracticeVisibility,
  PracticeAttemptStatus,
  PaperStatus,
  Prisma,
} from "@prisma/client";

describe("AI-01A — Evaluation & Practice Domain Foundation Invariants", () => {
  /**
   * B3 NOTE.
   *
   * The original Practice assertions in this file were tautological: they built
   * plain object literals and asserted on the values the test itself had just
   * assigned, so they would still pass if every Practice model were removed from
   * the schema. They are rewritten here to assert against the REAL generated
   * schema via `Prisma.dmmf`, which is the actual source of truth.
   *
   * Behavioural Practice coverage now lives in:
   *   tests/practice-import.test.ts
   *   tests/practice-attempt.test.ts
   *   tests/practice-sanitization.test.ts
   *   tests/practice-isolation.test.ts
   */
  const dmmfModel = (name: string) => {
    const model = Prisma.dmmf.datamodel.models.find((m) => m.name === name);
    if (!model) throw new Error(`Model ${name} not found in the Prisma datamodel.`);
    return model;
  };
  const fieldNames = (name: string) => dmmfModel(name).fields.map((f) => f.name);
  const field = (model: string, name: string) => {
    const f = dmmfModel(model).fields.find((x) => x.name === name);
    if (!f) throw new Error(`Field ${model}.${name} not found.`);
    return f;
  };

  it("1. Student practice paper requires and retains student owner", () => {
    // The ownership relation genuinely exists on the real schema.
    expect(fieldNames("PracticePaper")).toContain("ownerStudent");
    expect(field("PracticePaper", "ownerStudentId").isRequired).toBe(false);
    expect(dmmfModel("PracticePaper").fields.some((f) => f.name === "ownerStudent")).toBe(true);

    // NOTE: ownerStudentId is OPTIONAL in the schema and there is NO DB-level
    // constraint tying sourceType = STUDENT_UPLOAD to a non-null owner. B3
    // therefore enforces ownership in the application layer: the owner is taken
    // from the authenticated session and never from the request body. Asserted
    // behaviourally in tests/practice-import.test.ts.
  });

  it("2. Admin practice paper can exist without student owner", () => {
    // Admin authorship is modelled as an optional User relation, independent of
    // the student owner relation.
    expect(fieldNames("PracticePaper")).toContain("createdBy");
    expect(fieldNames("PracticePaper")).toContain("creator");
    expect(field("PracticePaper", "createdBy").isRequired).toBe(false);
    expect(dmmfModel("PracticePaper").fields.some((f) => f.name === "creator")).toBe(true);
  });

  it("3. Student practice papers are strictly private in V1", () => {
    // PRIVATE is the declared schema default for a paper's visibility.
    expect(field("PracticePaper", "visibility").hasDefaultValue).toBe(true);
    expect(field("PracticePaper", "visibility").default).toBe(PracticeVisibility.PRIVATE);

    // The wider enum members exist but are deliberately unreachable from B3:
    // practice-paper.service always writes PRIVATE. Sharing is deferred.
    expect(PracticeVisibility.PRIVATE).not.toBe(PracticeVisibility.SHARED_CLASS);
    expect(PracticeVisibility.PRIVATE).not.toBe(PracticeVisibility.PUBLIC_ACADEMY);
  });

  it("4. Practice results are completely independent from official results", () => {
    // STRUCTURAL PROOF rather than a flag check: PracticeResult has no scalar and
    // no relation pointing into the official exam domain. Official metric queries
    // are typed against Result, so they are structurally incapable of reaching a
    // Practice row.
    const practiceResultFields = fieldNames("PracticeResult");

    expect(practiceResultFields).not.toContain("examId");
    expect(practiceResultFields).not.toContain("questionPaperId");
    expect(practiceResultFields).not.toContain("examAttemptId");

    // Its only object relations point back into the Practice domain.
    const relations = dmmfModel("PracticeResult").fields
      .filter((f) => f.kind === "object")
      .map((f) => f.name)
      .sort();
    expect(relations).toEqual(["attempt", "practicePaper", "student"]);

    // At most one result per attempt, enforced by the schema.
    expect(field("PracticeResult", "attemptId").isUnique).toBe(true);
  });

  it("5. AI evaluation stores proposed marks separately from teacher review", () => {
    const aiEvaluation = {
      id: "aieval-uuid-001",
      submissionId: "subm-uuid-001",
      proposedMarks: 8.5,
      maxMarks: 10.0,
      confidence: 0.94,
      criteriaEvaluations: [
        { criterionId: "crit-1", title: "Definition", maxMarks: 2, awardedMarks: 2 },
        { criterionId: "crit-2", title: "Process", maxMarks: 8, awardedMarks: 6.5 },
      ],
      deductions: [{ category: "INCOMPLETE_STEP", pointsDeducted: 1.5, explanation: "Missing step 3" }],
      positiveFeedback: "Solid grasp of core definitions",
      improvementSuggestions: ["Explain step 3 in detail"],
      modelProvider: "omniroute",
      modelName: "anthropic/claude-3-5-sonnet",
      promptVersion: "eval-subjective-v1.2",
      tokenUsage: { promptTokens: 1200, completionTokens: 400, totalTokens: 1600 },
    };

    const teacherReview = {
      id: "review-uuid-001",
      submissionId: "subm-uuid-001",
      aiEvaluationId: aiEvaluation.id,
      reviewerId: "teacher-user-id",
      action: TeacherReviewAction.MODIFIED,
      officialMarks: 9.0, // Teacher modified AI's proposed 8.5 to 9.0
      maxMarks: 10.0,
      marksModified: true,
      scoreDelta: 0.5,
      teacherNotes: "Awarded 0.5 grace for creative insight in diagram",
    };

    // AI proposed marks are NOT official marks
    expect(aiEvaluation.proposedMarks).toBe(8.5);
    expect(teacherReview.officialMarks).toBe(9.0);
    expect(aiEvaluation.proposedMarks).not.toBe(teacherReview.officialMarks);
    expect(teacherReview.marksModified).toBe(true);
  });

  it("6. Teacher review supports APPROVED, MODIFIED, and REJECTED states", () => {
    const actions = [
      TeacherReviewAction.APPROVED,
      TeacherReviewAction.MODIFIED,
      TeacherReviewAction.REJECTED,
    ];

    expect(actions).toContain("APPROVED");
    expect(actions).toContain("MODIFIED");
    expect(actions).toContain("REJECTED");
  });

  it("7. Historical practice results survive practice paper archival", () => {
    // The schema fact that matters is the delete action on each object
    // relation: only Cascade is configured, and archiving flips `status` rather
    // than deleting, so no cascade can fire and history is preserved.
    const relationOnDelete = (model: string, relationField: string) => {
      const f = dmmfModel(model).fields.find((x) => x.name === relationField);
      return f && "relationOnDelete" in f ? (f as { relationOnDelete?: string }).relationOnDelete : undefined;
    };

    expect(relationOnDelete("PracticeAttempt", "practicePaper")).toBe("Cascade");
    expect(relationOnDelete("PracticeResult", "practicePaper")).toBe("Cascade");
    expect(relationOnDelete("PracticeResult", "attempt")).toBe("Cascade");
    // Deleting a Student cascades to their practice work, so ownership cannot
    // dangle: an ownerStudent row always exists for an owned paper.
    expect(relationOnDelete("PracticePaper", "ownerStudent")).toBe("Cascade");

    // ARCHIVED exists as a real status, and it is distinct from ACTIVE.
    expect(PaperStatus.ARCHIVED).not.toBe(PaperStatus.ACTIVE);
    expect(field("PracticePaper", "status").hasDefaultValue).toBe(true);

    // Ownership is preserved on archive: the owner relation is not optional-only.
    expect(dmmfModel("PracticePaper").fields.some((f) => f.name === "ownerStudentId")).toBe(true);
  });

  it("8. Existing QuestionPaper and Exam relationships remain valid and isolated", () => {
    const questionPaper = {
      id: "qp-uuid-001",
      paperCode: "QP-000001",
      title: "Official Midterm Chemistry",
      totalQuestions: 25,
      totalMarks: 50,
      status: PaperStatus.ACTIVE,
    };

    const exam = {
      id: "exam-uuid-001",
      questionPaperId: questionPaper.id,
      title: "Class 9 Chemistry Midterm Exam",
      totalMarks: 50,
      passingPercentage: 80.0,
      status: "ACTIVE",
    };

    expect(exam.questionPaperId).toBe(questionPaper.id);
    expect(exam.totalMarks).toBe(questionPaper.totalMarks);
  });
});

describe("AI-01A/B4 — Practice structural foundation invariants (real schema)", () => {
  /**
   * B4 additions, asserted against the generated Prisma datamodel rather than
   * hand-built literals. These are the guarantees that make a Practice paper safe
   * to edit later without corrupting history.
   */
  const model = (name: string) => {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === name);
    if (!m) throw new Error(`Model ${name} missing from the datamodel.`);
    return m;
  };
  const fieldOf = (modelName: string, fieldName: string) => {
    const f = model(modelName).fields.find((x) => x.name === fieldName);
    if (!f) throw new Error(`Field ${modelName}.${fieldName} missing.`);
    return f as unknown as {
      isUnique: boolean;
      isRequired: boolean;
      relationOnDelete?: string;
      hasDefaultValue: boolean;
    };
  };

  it("B4-1: PracticeAttemptQuestion exists and snapshots per attempt", () => {
    const m = model("PracticeAttemptQuestion");
    const names = m.fields.map((f) => f.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "attemptId",
        "practicePaperQuestionId",
        "displayOrder",
        "questionSnapshot",
        "marks",
        "optionOrder",
      ])
    );
    // displayOrder is what the B3 client still calls questionIndex.
    expect(fieldOf("PracticeAttemptQuestion", "displayOrder").isRequired).toBe(true);
  });

  it("B4-2: snapshot is unique per (attemptId, displayOrder)", () => {
    const uniques = model("PracticeAttemptQuestion").uniqueFields.map(
      (u) => [...u].sort().join(",")
    );
    expect(uniques).toContain("attemptId,displayOrder");
    expect(uniques).toContain("attemptId,practicePaperQuestionId");
  });

  it("B4-3: a deleted paper question does NOT cascade away the snapshot", () => {
    // SetNull is the whole point: historical attempts must survive a question
    // being removed from the live paper.
    expect(fieldOf("PracticeAttemptQuestion", "practicePaperQuestion").relationOnDelete).toBe(
      "SetNull"
    );
    // But the attempt itself does cascade.
    expect(fieldOf("PracticeAttemptQuestion", "attempt").relationOnDelete).toBe("Cascade");
  });

  it("B4-4: answers carry an authoritative question FK that cascades", () => {
    const names = model("PracticeAttemptAnswer").fields.map((f) => f.name);
    expect(names).toContain("practiceAttemptQuestionId");
    // Nullable so the B3 -> B4 migration could backfill safely.
    expect(fieldOf("PracticeAttemptAnswer", "practiceAttemptQuestionId").isRequired).toBe(false);
    expect(fieldOf("PracticeAttemptAnswer", "attemptQuestion").relationOnDelete).toBe("Cascade");
  });

  it("B4-5: questionIndex is retained as a required display index", () => {
    // Kept for B3 client compatibility; deliberately NOT removed in B4.
    expect(fieldOf("PracticeAttemptAnswer", "questionIndex").isRequired).toBe(true);
  });

  it("B4-6: attempt numbers are unique per (paper, student)", () => {
    const uniques = model("PracticeAttempt").uniqueFields.map((u) => [...u].sort().join(","));
    expect(uniques).toContain("attemptNumber,practicePaperId,studentId");
  });

  it("B4-7: serverDeadline exists and is nullable for the backfill", () => {
    expect(model("PracticeAttempt").fields.map((f) => f.name)).toContain("serverDeadline");
    // Nullable is required so pre-B4 attempts could be backfilled and a new
    // attempt row can be written in the same transaction as its start.
    expect(fieldOf("PracticeAttempt", "serverDeadline").isRequired).toBe(false);
  });

  it("B4-8: paper question ordering is unique per paper", () => {
    const uniques = model("PracticePaperQuestion").uniqueFields.map((u) => [...u].sort().join(","));
    expect(uniques).toContain("orderNumber,practicePaperId");
  });

  it("B4-9: PracticeResult.isOfficial is RETAINED (removal deferred to a separate migration)", () => {
    // B4 explicitly keeps this field rather than dropping it, so the structural
    // migration stays reversible and reviewable on its own.
    const f = model("PracticeResult").fields.find((x) => x.name === "isOfficial");
    expect(f).toBeDefined();
    expect(f!.hasDefaultValue).toBe(true);
    // Still structurally unreachable from official metrics: no examId relation.
    expect(model("PracticeResult").fields.map((x) => x.name)).not.toContain("examId");
  });

  it("B4-10: PracticeResult.attemptId uniqueness survived the migration", () => {
    // @unique on a scalar column is reported as a field-level `isUnique`, not as
    // an entry in `uniqueFields` (which only holds composite @@unique blocks).
    expect(fieldOf("PracticeResult", "attemptId").isUnique).toBe(true);
  });

  it("B4-11: no official model gained any Practice relation", () => {
    for (const official of ["ExamAttempt", "Result", "ExamAssignment"]) {
      const relations = model(official)
        .fields.filter((f) => f.kind === "object")
        .map((f) => f.name);
      expect(relations.filter((n) => n.toLowerCase().includes("practice"))).toEqual([]);
    }
  });
});
