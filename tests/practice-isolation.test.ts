import { describe, it, expect, vi, beforeEach } from "vitest";
import { PaperStatus, PracticeAttemptStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { updateOfficialAttemptSelection } from "@/lib/services/retake.service";
import { isResultEligibleForMetrics } from "@/lib/services/result-eligibility.service";
import {
  importPracticePaperFromHtml,
  listPracticePapersForStudent,
  getPracticeHistoryForStudent,
} from "@/lib/services/practice-paper.service";
import {
  startPracticeAttempt,
  savePracticeAnswer,
  submitPracticeAttempt,
  getPracticeResult,
} from "@/lib/services/practice-attempt.service";

/**
 * B3 — ISOLATION REGRESSION SUITE.
 *
 * Practice must be a genuinely separate domain. These tests fail if a future
 * change makes the Practice lifecycle reach into the official exam/result
 * machinery, or if Practice data can influence official academic metrics.
 *
 * Two independent guarantees are asserted:
 *
 *  1. BEHAVIOURAL — across a full Practice lifecycle (import -> start -> answer
 *     -> submit -> read result), no official Prisma delegate is ever called and
 *     updateOfficialAttemptSelection is never invoked.
 *
 *  2. STRUCTURAL — the Practice services do not import retake.service, do not
 *     call evaluateAndCreateResult, and do not import the official
 *     result-eligibility gate. Verified by reading the real source files, so the
 *     guarantee survives refactors of the modules themselves.
 */

vi.mock("@/lib/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    // Practice delegates (allowed)
    practicePaper: { create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    practicePaperQuestion: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    // B4: the immutable per-attempt snapshot.
    practiceAttemptQuestion: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    practiceAttempt: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    practiceAttemptAnswer: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    practiceResult: { findUnique: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    // Neutral delegates
    subject: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
    // OFFICIAL delegates — every one of these must stay untouched.
    result: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
    examAttempt: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    examAssignment: { create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    exam: { create: vi.fn(), findMany: vi.fn() },
    question: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    questionPaper: { create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    questionOption: { create: vi.fn() },
    subjectiveSubmission: { create: vi.fn(), findMany: vi.fn() },
    aIEvaluation: { create: vi.fn(), findMany: vi.fn() },
    attendanceSession: { create: vi.fn(), findMany: vi.fn() },
    studentEnrollment: { create: vi.fn(), findMany: vi.fn() },
    retakeRequest: { create: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock("@/lib/services/audit.service", () => ({
  logAudit: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/services/retake.service", () => ({
  updateOfficialAttemptSelection: vi.fn().mockResolvedValue(null),
  requestRetake: vi.fn(),
  reviewRetakeRequest: vi.fn(),
  getRetakeRequests: vi.fn(),
}));

const STUDENT = "stu-1";
const PAPER = "paper-1";
const ATTEMPT = "attempt-1";
const RESULT = "result-1";

const QUESTION_ROWS = [
  {
    orderNumber: 1,
    marks: 2,
    questionSnapshot: {
      customId: "Q-1",
      type: "mcq",
      marks: 2,
      question: { text: "<p>Which law?</p>" },
      options: [
        { id: "A", text: "First", correct: true },
        { id: "B", text: "Second", correct: false },
      ],
      correctAnswer: "A",
    },
  },
];

function validHtml(): string {
  const payload = {
    formatVersion: "1.0",
    exam: { title: "Practice", class: 9, subject: "Physics", durationMinutes: 20, totalMarks: 2 },
    questions: [
      {
        id: "Q-1",
        type: "mcq",
        difficulty: "easy",
        marks: 2,
        question: { text: "<p>Which law?</p>" },
        options: [
          { id: "A", text: "First", correct: true },
          { id: "B", text: "Second", correct: false },
        ],
      },
    ],
  };
  return `<!DOCTYPE html><html><head><meta name="modern-learners-format" content="1.0"></head><body>
<script type="application/json" id="modern-learners-exam">${JSON.stringify(payload)}</script></body></html>`;
}

/** Every official delegate that must never be touched by Practice. */
function officialDelegates() {
  return {
    result: prisma.result,
    examAttempt: prisma.examAttempt,
    examAssignment: prisma.examAssignment,
    exam: prisma.exam,
    question: prisma.question,
    questionPaper: prisma.questionPaper,
    questionOption: prisma.questionOption,
    subjectiveSubmission: prisma.subjectiveSubmission,
    aIEvaluation: prisma.aIEvaluation,
    attendanceSession: prisma.attendanceSession,
    studentEnrollment: prisma.studentEnrollment,
    retakeRequest: prisma.retakeRequest,
  };
}

function assertNoOfficialDelegateTouched() {
  for (const [name, delegate] of Object.entries(officialDelegates())) {
    for (const [method, fn] of Object.entries(delegate as unknown as Record<string, unknown>)) {
      if (typeof fn !== "function" || !("mock" in (fn as object))) continue;
      expect(
        (fn as unknown as { mock: { calls: unknown[] } }).mock.calls,
        `Practice must not call ${name}.${method}`
      ).toHaveLength(0);
    }
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(
    ((cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)) as never
  );
  vi.mocked(prisma.practicePaper.create).mockResolvedValue({
    id: PAPER,
    practiceCode: "PRAC-000001",
    title: "Practice",
    description: null,
    instructions: null,
    chapter: null,
    topic: null,
    totalQuestions: 1,
    totalMarks: 2,
    durationMinutes: 20,
    sourceType: "STUDENT_UPLOAD",
    visibility: "PRIVATE",
    status: PaperStatus.ACTIVE,
    createdAt: new Date(),
    class: { name: "Class 9" },
    subject: { name: "Physics" },
    _count: { attempts: 0, results: 0 },
  } as never);
  vi.mocked(prisma.practicePaper.findUnique).mockResolvedValue({
    id: PAPER,
    practiceCode: "PRAC-000001",
    title: "Practice",
    status: PaperStatus.ACTIVE,
    visibility: "PRIVATE",
    ownerStudentId: STUDENT,
    durationMinutes: 20,
    totalQuestions: 1,
    totalMarks: 2,
  } as never);
  vi.mocked(prisma.practicePaper.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practicePaperQuestion.create).mockResolvedValue({ id: "pq-1" } as never);
  vi.mocked(prisma.practicePaperQuestion.findMany).mockResolvedValue(QUESTION_ROWS as never);
  vi.mocked(prisma.practiceAttemptQuestion.create).mockResolvedValue({ id: "paq-1" } as never);
  vi.mocked(prisma.practiceAttemptQuestion.findMany).mockResolvedValue(
    QUESTION_ROWS.map((r, i) => ({
      id: `paq-${i + 1}`,
      practicePaperQuestionId: "q1",
      displayOrder: r.orderNumber,
      marks: r.marks,
      questionSnapshot: r.questionSnapshot,
    })) as never
  );
  vi.mocked(prisma.practiceAttemptQuestion.findFirst).mockResolvedValue({
    id: "paq-1",
    marks: 2,
    questionSnapshot: QUESTION_ROWS[0].questionSnapshot,
  } as never);
  vi.mocked(prisma.practicePaperQuestion.findFirst).mockResolvedValue(QUESTION_ROWS[0] as never);
  vi.mocked(prisma.practiceAttempt.create).mockResolvedValue({ id: ATTEMPT } as never);
  vi.mocked(prisma.practiceAttempt.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttempt.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttempt.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttempt.findUnique).mockResolvedValue({
    id: ATTEMPT,
    practicePaperId: PAPER,
    studentId: STUDENT,
    attemptNumber: 1,
    startedAt: new Date(),
    submittedAt: null,
    durationSeconds: 0,
    status: PracticeAttemptStatus.IN_PROGRESS,
    practicePaper: {
      id: PAPER,
      title: "Practice",
      practiceCode: "PRAC-000001",
      status: PaperStatus.ACTIVE,
      visibility: "PRIVATE",
      ownerStudentId: STUDENT,
      durationMinutes: 20,
      totalQuestions: 1,
      totalMarks: 2,
      chapter: null,
      topic: null,
      subject: { name: "Physics" },
      class: { name: "Class 9" },
    },
  } as never);
  vi.mocked(prisma.practiceAttemptAnswer.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceAttemptAnswer.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceAttemptAnswer.create).mockResolvedValue({ id: "ans-1" } as never);
  vi.mocked(prisma.practiceAttemptAnswer.update).mockResolvedValue({} as never);
  vi.mocked(prisma.practiceAttemptAnswer.updateMany).mockResolvedValue({ count: 1 } as never);
  vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.practiceResult.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.practiceResult.create).mockImplementation(
    ((args: { data: Record<string, unknown> }) =>
      Promise.resolve({ id: RESULT, ...args.data })) as never
  );
  vi.mocked(prisma.subject.findFirst).mockResolvedValue(null as never);
});

describe("B3 — isolation: full Practice lifecycle", () => {
  it("touches no official model across import → start → answer → submit → result", async () => {
    // 1. Import
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: "class-9",
    });
    // 2. Start
    await startPracticeAttempt(PAPER, STUDENT);
    // 3. Answer
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });
    // 4. Submit
    await submitPracticeAttempt(ATTEMPT, STUDENT);
    // 5. Read
    vi.mocked(prisma.practiceResult.findUnique).mockResolvedValue({
      id: RESULT,
      attemptId: ATTEMPT,
      practicePaperId: PAPER,
      studentId: STUDENT,
      rawMarks: 2,
      maximumMarks: 2,
      percentage: 100,
      grade: "OP",
      performanceLabel: "OP",
      passed: true,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 0,
      isOfficial: false,
      createdAt: new Date(),
      practicePaper: {
        id: PAPER,
        title: "Practice",
        practiceCode: "PRAC-000001",
        chapter: null,
        topic: null,
        totalQuestions: 1,
        totalMarks: 2,
        durationMinutes: 20,
        subject: null,
        class: null,
      },
      attempt: { attemptNumber: 1, startedAt: new Date(), submittedAt: new Date(), durationSeconds: 10 },
    } as never);
    await getPracticeResult(RESULT, STUDENT);

    assertNoOfficialDelegateTouched();
  });

  it("never invokes updateOfficialAttemptSelection", async () => {
    await importPracticePaperFromHtml({
      htmlContent: validHtml(),
      studentId: STUDENT,
      studentClassId: null,
    });
    await startPracticeAttempt(PAPER, STUDENT);
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    // This is the call that would mutate official attempt selection. Practice
    // must never reach it.
    expect(updateOfficialAttemptSelection).not.toHaveBeenCalled();
  });

  it("does not create an official Result row", async () => {
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(prisma.result.create).not.toHaveBeenCalled();
    // It DOES create a PracticeResult — proving the result went to the right table.
    expect(prisma.practiceResult.create).toHaveBeenCalledTimes(1);
  });

  it("does not create an official ExamAttempt or ExamAssignment", async () => {
    await startPracticeAttempt(PAPER, STUDENT);
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(prisma.examAttempt.create).not.toHaveBeenCalled();
    expect(prisma.examAssignment.create).not.toHaveBeenCalled();
    expect(prisma.examAttempt.update).not.toHaveBeenCalled();
    // PracticeAttempt was created instead.
    expect(prisma.practiceAttempt.create).toHaveBeenCalledTimes(1);
  });

  it("does not write attendance or enrollment records", async () => {
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(prisma.attendanceSession.create).not.toHaveBeenCalled();
    expect(prisma.studentEnrollment.create).not.toHaveBeenCalled();
  });

  it("does not write AI evaluation or subjective submission records", async () => {
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    expect(prisma.aIEvaluation.create).not.toHaveBeenCalled();
    expect(prisma.subjectiveSubmission.create).not.toHaveBeenCalled();
  });

  it("reads practice history without touching official results", async () => {
    await getPracticeHistoryForStudent(STUDENT);

    expect(prisma.result.findMany).not.toHaveBeenCalled();
    expect(prisma.examAttempt.findMany).not.toHaveBeenCalled();
    expect(prisma.practiceResult.findMany).toHaveBeenCalledTimes(1);
  });

  it("lists practice papers without touching official models", async () => {
    await listPracticePapersForStudent(STUDENT);

    assertNoOfficialDelegateTouched();
  });
});

describe("B3 — isolation: structural source guarantees", () => {
  /**
   * Reads the real source so the guarantee holds even if the modules are
   * refactored later. These assertions are intentionally about the source text,
   * not runtime behaviour.
   */
  const readSource = (path: string): string =>
    require("fs").readFileSync(path, "utf8") as string;

  /**
   * Strips comments so these checks assert on real CODE, not on the explanatory
   * comments that document what Practice deliberately avoids. Without this the
   * tests would fail purely because a comment names a forbidden symbol.
   */
  const stripComments = (src: string): string =>
    src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  const practiceAttemptCode = (): string =>
    stripComments(readSource("lib/services/practice-attempt.service.ts"));
  const practicePaperCode = (): string =>
    stripComments(readSource("lib/services/practice-paper.service.ts"));

  it("practice-attempt.service does not import retake.service", () => {
    expect(practiceAttemptCode()).not.toMatch(/from\s+["'][^"']*retake\.service["']/);
  });

  it("practice-attempt.service does not reference updateOfficialAttemptSelection", () => {
    expect(practiceAttemptCode()).not.toContain("updateOfficialAttemptSelection");
  });

  it("practice-attempt.service does not call evaluateAndCreateResult", () => {
    expect(practiceAttemptCode()).not.toContain("evaluateAndCreateResult");
  });

  it("practice-attempt.service does not import the official result-eligibility gate", () => {
    expect(practiceAttemptCode()).not.toMatch(/result-eligibility\.service/);
  });

  it("practice-attempt.service only imports the two pure grading primitives", () => {
    const gradingImport = practiceAttemptCode().match(
      /import\s*\{([^}]*)\}\s*from\s*["'][^"']*grading\.service["']/
    );

    expect(gradingImport).not.toBeNull();
    const imported = (gradingImport?.[1] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .sort();

    // Exactly the two pure functions — no result-creating import.
    expect(imported).toEqual(["determineGrade", "evaluateQuestionAnswer"]);
  });

  it("practice-paper.service does not import retake or grading services", () => {
    const src = practicePaperCode();
    expect(src).not.toMatch(/from\s+["'][^"']*retake\.service["']/);
    expect(src).not.toMatch(/from\s+["'][^"']*grading\.service["']/);
  });

  it("no Practice model is ever written through an official delegate", () => {
    const src = practiceAttemptCode() + practicePaperCode();
    // The only model names written are the five Practice ones.
    expect(src).not.toMatch(/prisma\.result\./);
    expect(src).not.toMatch(/prisma\.examAttempt\./);
    expect(src).not.toMatch(/prisma\.examAssignment\./);
  });

  it("the official eligibility gate is never imported by any Practice module", () => {
    const all = [
      "lib/services/practice-attempt.service.ts",
      "lib/services/practice-paper.service.ts",
      "lib/services/practice-sanitizer.service.ts",
    ]
      .map(readSource)
      .map(stripComments)
      .join("\n");

    expect(all).not.toMatch(/result-eligibility\.service/);
  });
});

describe("B3 — isolation: practice data cannot enter official metrics", () => {
  it("PracticeResult is structurally excluded from official metric eligibility", () => {
    // The official gate is typed against Prisma.ResultWhereInput. It can only
    // ever target the official Result model, so a PracticeResult row is
    // unreachable from official aggregates by construction — not by a flag.
    expect(isResultEligibleForMetrics({ isOfficial: false })).toBe(false);
  });

  it("a practice result never carries an official examId", async () => {
    // REAL schema check (not a hand-built literal): the column does not exist.
    const practiceResultFields = Prisma.dmmf.datamodel.models
      .find((m) => m.name === "PracticeResult")
      ?.fields.map((f) => f.name);

    expect(practiceResultFields).toBeDefined();
    expect(practiceResultFields).not.toContain("examId");
    expect(practiceResultFields).not.toContain("questionPaperId");

    // REAL runtime check: grade an actual attempt and inspect the row that would
    // have been written.
    const { result } = await submitPracticeAttempt(ATTEMPT, STUDENT);
    expect(result).not.toHaveProperty("examId");
    expect(result).not.toHaveProperty("questionPaperId");

    const written = (vi.mocked(prisma.practiceResult.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;
    expect(written).not.toHaveProperty("examId");
    expect(written).toHaveProperty("practicePaperId", PAPER);
  });

  it("the practice result is written with isOfficial false", async () => {
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    const data = (vi.mocked(prisma.practiceResult.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    }).data;

    expect(data.isOfficial).toBe(false);
    expect(data).not.toHaveProperty("examId");
  });
});

describe("B4 — isolation: the new snapshot model is Practice-only", () => {
  const readSource = (path: string): string =>
    require("fs").readFileSync(path, "utf8") as string;
  const stripComments = (src: string): string =>
    src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const attemptCode = (): string =>
    stripComments(readSource("lib/services/practice-attempt.service.ts"));

  it("the full lifecycle still touches zero official delegates", async () => {
    await startPracticeAttempt(PAPER, STUDENT);
    await savePracticeAnswer({
      attemptId: ATTEMPT,
      studentId: STUDENT,
      questionIndex: 1,
      selectedOptions: ["A"],
    });
    await submitPracticeAttempt(ATTEMPT, STUDENT);

    assertNoOfficialDelegateTouched();
    expect(updateOfficialAttemptSelection).not.toHaveBeenCalled();
  });

  it("the attempt service still never references official result machinery", () => {
    const code = attemptCode();
    expect(code).not.toContain("updateOfficialAttemptSelection");
    expect(code).not.toContain("evaluateAndCreateResult");
    expect(code).not.toMatch(/result-eligibility\.service/);
    expect(code).not.toMatch(/prisma\.result\./);
    expect(code).not.toMatch(/prisma\.examAttempt\./);
    expect(code).not.toMatch(/prisma\.examAssignment\./);
  });

  it("the snapshot model only writes Practice tables", () => {
    const code = attemptCode();
    expect(code).toContain("prisma.practiceAttemptQuestion.");
    // No official delegate is referenced at all in this module.
    for (const official of ["prisma.question.", "prisma.questionPaper.", "prisma.exam."]) {
      expect(code).not.toContain(official);
    }
  });

  it("PracticeAttemptQuestion has no official foreign key in the real schema", () => {
    const model = Prisma.dmmf.datamodel.models.find(
      (m) => m.name === "PracticeAttemptQuestion"
    );
    expect(model).toBeDefined();

    // Exactly three object relations, every one of them inside the Practice
    // domain: the attempt, the source paper question, and the back-relation from
    // answers. No official Exam/Question/Result relation exists.
    const relations = (model!.fields as unknown as Array<{ kind: string; name: string }>)
      .filter((f) => f.kind === "object")
      .map((f) => f.name)
      .sort();
    expect(relations).toEqual(["answers", "attempt", "practicePaperQuestion"]);

    // And no official model name appears anywhere in the model.
    const relatedTo = (model!.fields as unknown as Array<{ name: string; type?: string }>).map(
      (f) => f.type ?? ""
    );
    for (const official of ["Exam", "ExamAttempt", "Result", "Question", "QuestionPaper", "AttemptAnswer"]) {
      expect(relatedTo).not.toContain(official);
    }
  });

  it("the answer question FK cascades from the snapshot", () => {
    const model = Prisma.dmmf.datamodel.models.find((m) => m.name === "PracticeAttemptAnswer");
    const fk = (model!.fields as unknown as Array<{ name: string; relationOnDelete?: string }>).find(
      (f) => f.name === "attemptQuestion"
    );
    expect(fk?.relationOnDelete).toBe("Cascade");
  });
});
