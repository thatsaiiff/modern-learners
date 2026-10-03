import { describe, it, expect, vi, beforeEach } from "vitest";
import { TeacherReviewAction, ResultStatus, AttemptStatus } from "@prisma/client";
import { evaluateAndCreateResult } from "@/lib/services/grading.service";
import { updateOfficialAttemptSelection } from "@/lib/services/retake.service";
import {
  isAttemptSubjectiveReviewComplete,
  getSubjectiveExamQuestionIds,
} from "@/lib/services/result-eligibility.service";

/**
 * Prerequisite P — official-result invariant.
 *
 * An attempt whose subjective (long_answer) answers are not yet teacher-reviewed
 * must NEVER become the official result. Before this fix, evaluateAndCreateResult
 * correctly computed isOfficial = false, then immediately called
 * updateOfficialAttemptSelection, which selected the only active result and
 * overwrote isOfficial back to true.
 *
 * The existing AI-01E tests cannot catch this because they mock
 * result.findMany to [], which makes updateOfficialAttemptSelection return early.
 * Every test below therefore supplies a REAL result row.
 */

const { getSharedState } = vi.hoisted(() => {
  const shared = { prismaInstance: null as any };
  return { getSharedState: () => shared };
});

vi.mock("@/lib/prisma", () => ({
  default: {
    examAttempt: { findUnique: vi.fn() },
    subjectiveSubmission: { findMany: vi.fn(), findFirst: vi.fn() },
    attemptAnswer: { update: vi.fn() },
    auditLog: { create: vi.fn() },
    examAssignment: { update: vi.fn() },
    result: { upsert: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    exam: { findUnique: vi.fn() },
  },
}));

const db = () => getSharedState().prismaInstance;

function attemptQuestions(kind: "objective" | "subjective" | "mixed") {
  const objective = {
    id: "aq-obj",
    examQuestionId: "eq-obj",
    questionId: "q-obj",
    displayOrder: 1,
    questionSnapshot: {
      type: "mcq",
      marks: 2,
      correctAnswer: "B",
      options: [{ id: "B", text: "ok", correct: true }],
    },
  };
  const subjective = {
    id: "aq-sub",
    examQuestionId: "eq-sub",
    questionId: "q-sub",
    displayOrder: 2,
    questionSnapshot: { type: "long_answer", marks: 5 },
  };
  if (kind === "objective") return [objective];
  if (kind === "subjective") return [subjective];
  return [objective, subjective];
}

function makeExam(overrides: Record<string, unknown> = {}) {
  return {
    id: "exam-1",
    multiAttemptRule: "BEST",
    passingPercentage: 80,
    negativeMarkingEnabled: false,
    negativeMarkValue: 0,
    gradingRules: [],
    examQuestions: [
      { id: "eq-obj", orderNumber: 1, marks: 2, questionSnapshot: { type: "mcq", marks: 2 } },
      { id: "eq-sub", orderNumber: 2, marks: 5, questionSnapshot: { type: "long_answer", marks: 5 } },
    ],
    ...overrides,
  };
}

function makeAttempt(kind: "objective" | "subjective" | "mixed" = "mixed") {
  return {
    id: "att-1",
    examId: "exam-1",
    studentId: "stu-1",
    status: AttemptStatus.SUBMITTED,
    // evaluateAndCreateResult reads attempt.exam, so the include is materialised here.
    exam: makeExam(),
    attemptQuestions: attemptQuestions(kind),
    attemptAnswers:
      kind === "objective"
        ? [{ id: "aa-1", questionId: "q-obj", selectedOptions: ["B"], isCorrect: null, marksAwarded: 0 }]
        : [
            { id: "aa-1", questionId: "q-obj", selectedOptions: ["B"], isCorrect: null, marksAwarded: 0 },
            { id: "aa-2", questionId: "q-sub", selectedOptions: [], isCorrect: null, marksAwarded: 0 },
          ],
  };
}

/** A Result row shaped as Prisma returns it for updateOfficialAttemptSelection. */
function makeResult(overrides: Record<string, unknown> = {}) {
  return {
    id: "r-1",
    attemptId: "att-1",
    studentId: "stu-1",
    examId: "exam-1",
    status: ResultStatus.ACTIVE,
    isOfficial: false,
    percentage: 0,
    rawMarks: 0,
    ...overrides,
  };
}

/** The attempt payload updateOfficialAttemptSelection now selects. */
function makeResultAttempt(kind: "objective" | "subjective" | "mixed", submissions: unknown[]) {
  return {
    id: "att-1",
    attemptQuestions: attemptQuestions(kind),
    subjectiveSubmissions: submissions,
  };
}

const approvedSubmission = [
  { id: "sub-1", examQuestionId: "eq-sub", teacherReviews: [{ id: "tr-1", action: TeacherReviewAction.APPROVED, officialMarks: 5 }] },
];
const rejectedSubmission = [
  { id: "sub-1", examQuestionId: "eq-sub", teacherReviews: [{ id: "tr-1", action: TeacherReviewAction.REJECTED, officialMarks: 0 }] },
];
const pendingSubmission = [{ id: "sub-1", examQuestionId: "eq-sub", teacherReviews: [] }];
type GateSubmission = { examQuestionId: string | null; teacherReviews?: unknown[] | null };
const noSubmission: GateSubmission[] = [];

/** Rows the current test handed to result.findMany, for asserting final state. */
let lastConfiguredRows: any[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  lastConfiguredRows = [];
  getSharedState().prismaInstance = {
    examAttempt: { findUnique: vi.fn() },
    subjectiveSubmission: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
    attemptAnswer: { update: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    examAssignment: { update: vi.fn().mockResolvedValue({}) },
    result: {
      upsert: vi.fn().mockImplementation((args: any) => ({ ...args.create })),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
    },
    exam: { findUnique: vi.fn().mockResolvedValue(makeExam()) },
  };
});

/** Registers the Result rows the pipeline will see, for asserting final state. */
function configureResultRows(rows: unknown[]) {
  lastConfiguredRows = rows as any[];
  db().result.findMany.mockResolvedValue(rows);
}

/** Registers the Result rows for updateOfficialAttemptSelection tests. */
function setup(results: unknown[], examOverrides: Record<string, unknown> = {}) {
  db().exam.findUnique.mockResolvedValue(makeExam(examOverrides));
  configureResultRows(results);
}
function finalIsOfficial(resultId = "r-1") {
  const updates = db().result.update.mock.calls.filter((c: any[]) => c[0].where.id === resultId);
  if (updates.length > 0) {
    return updates[updates.length - 1][0].data.isOfficial;
  }
  // No update issued means the stored value already matched the intended value.
  return lastConfiguredRows.find((r) => r.id === resultId)?.isOfficial;
}

/**
 * Ids of results that end up official. Merges the initially-stored state with
 * every issued update, because updateOfficialAttemptSelection deliberately
 * skips the write when a row already holds the value it should have.
 */
function officialResultIds(): string[] {
  const state = new Map<string, boolean>(lastConfiguredRows.map((r) => [r.id, r.isOfficial]));
  for (const call of db().result.update.mock.calls) {
    state.set(call[0].where.id, call[0].data.isOfficial);
  }
  return [...state.entries()].filter(([, official]) => official === true).map(([id]) => id).sort();
}

describe("Prerequisite P — isAttemptSubjectiveReviewComplete (pure predicate)", () => {
  it("is complete when the attempt has no subjective questions", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: attemptQuestions("objective"),
        subjectiveSubmissions: [],
      })
    ).toBe(true);
  });

  it("is incomplete when a long_answer has no teacher review", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: attemptQuestions("subjective"),
        subjectiveSubmissions: pendingSubmission,
      })
    ).toBe(false);
  });

  it("is incomplete when a long_answer has no SubjectiveSubmission at all", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: attemptQuestions("subjective"),
        subjectiveSubmissions: noSubmission,
      })
    ).toBe(false);
  });

  it("treats REJECTED as reviewed", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: attemptQuestions("subjective"),
        subjectiveSubmissions: rejectedSubmission,
      })
    ).toBe(true);
  });

  it("ignores a submission whose examQuestionId does not match the question", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: attemptQuestions("subjective"),
        subjectiveSubmissions: [{ examQuestionId: "eq-other", teacherReviews: [{ id: "tr-1" }] }],
      })
    ).toBe(false);
  });

  it("exposes the subjective question ids using the strict top-level type check", () => {
    const ids = getSubjectiveExamQuestionIds({
      attemptQuestions: [
        { examQuestionId: "eq-a", questionSnapshot: { type: "long_answer" } },
        { examQuestionId: "eq-b", questionSnapshot: { type: "mcq" } },
        // nested question.type is NOT how subjective is detected
        { examQuestionId: "eq-c", questionSnapshot: { question: { type: "long_answer" } } },
      ],
      subjectiveSubmissions: [],
    });
    expect([...ids]).toEqual(["eq-a"]);
  });
});

/**
 * Regression: the gate and the grader resolved snapshot types from DIFFERENT
 * columns.
 *
 * Official grading reads a question's snapshot as
 *   `examQuestion.questionSnapshot || attemptQuestion.questionSnapshot`
 * (grading.service.ts), while the gate read only `attemptQuestion.questionSnapshot`.
 * When the attempt snapshot carried no top-level `type` but the exam snapshot did,
 * the gate's subjective set came back EMPTY, it returned TRUE, and a Result whose
 * subjective question had been scored zero with no review was published
 * `isOfficial: true`.
 *
 * These tests pin both halves of the fix: the gate must see the exam questions,
 * and it must union the snapshot signal with the "has a submission" signal that
 * grading itself uses to decide `isSubjective`.
 */
describe("Regression — subjective-review gate must agree with grading's snapshot resolution", () => {
  const LONG_ANSWER_EXAM_Q = { id: "eq-sub", questionSnapshot: { type: "long_answer" } };

  it("finds a long_answer that only the EXAM snapshot declares", () => {
    const ids = getSubjectiveExamQuestionIds({
      // The attempt snapshot is exactly the failure shape: present, but with no
      // usable top-level `type`.
      attemptQuestions: [{ examQuestionId: "eq-sub", questionSnapshot: { marks: 5 } }],
      examQuestions: [LONG_ANSWER_EXAM_Q],
      subjectiveSubmissions: [],
    });
    expect([...ids]).toEqual(["eq-sub"]);
  });

  it("is INCOMPLETE when the exam snapshot declares long_answer and the attempt snapshot does not", () => {
    // This is the exact bug: previously TRUE (official), now FALSE (not official).
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [{ examQuestionId: "eq-sub", questionSnapshot: { marks: 5 } }],
        examQuestions: [LONG_ANSWER_EXAM_Q],
        subjectiveSubmissions: [{ examQuestionId: "eq-sub", teacherReviews: [] }],
      })
    ).toBe(false);
  });

  it("is INCOMPLETE when the exam snapshot declares long_answer and there is no submission at all", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [{ examQuestionId: "eq-sub", questionSnapshot: {} }],
        examQuestions: [LONG_ANSWER_EXAM_Q],
        subjectiveSubmissions: [],
      })
    ).toBe(false);
  });

  it("is COMPLETE only once that question carries a review", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [{ examQuestionId: "eq-sub", questionSnapshot: { marks: 5 } }],
        examQuestions: [LONG_ANSWER_EXAM_Q],
        subjectiveSubmissions: [{ examQuestionId: "eq-sub", teacherReviews: [{ id: "tr-1" }] }],
      })
    ).toBe(true);
  });

  it("treats a question as subjective when it HAS a submission, even if no snapshot says long_answer", () => {
    // Second half of the union. Grading decides `isSubjective` from the mere
    // existence of a SubjectiveSubmission, so the gate must demand a review for
    // exactly the questions grading will grade subjectively.
    const ids = getSubjectiveExamQuestionIds({
      attemptQuestions: [{ examQuestionId: "eq-typed", questionSnapshot: { type: "long_answer" } }],
      examQuestions: [{ id: "eq-typed", questionSnapshot: { type: "short_answer" } }],
      subjectiveSubmissions: [{ examQuestionId: "eq-typed", teacherReviews: [] }],
    });
    expect([...ids]).toEqual(["eq-typed"]);
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [{ examQuestionId: "eq-typed", questionSnapshot: { type: "long_answer" } }],
        examQuestions: [{ id: "eq-typed", questionSnapshot: { type: "short_answer" } }],
        subjectiveSubmissions: [{ examQuestionId: "eq-typed", teacherReviews: [] }],
      })
    ).toBe(false);
  });

  it("gives the EXAM snapshot precedence over the attempt snapshot, matching grading", () => {
    // grading.service.ts reads `examQuestion.questionSnapshot || aq.questionSnapshot`,
    // so the exam's copy wins. Verified in both directions so the precedence
    // cannot silently invert.
    const asSubjective = getSubjectiveExamQuestionIds({
      attemptQuestions: [{ examQuestionId: "eq-x", questionSnapshot: { type: "mcq" } }],
      examQuestions: [{ id: "eq-x", questionSnapshot: { type: "long_answer" } }],
      subjectiveSubmissions: [],
    });
    expect([...asSubjective]).toEqual(["eq-x"]);

    const asObjective = getSubjectiveExamQuestionIds({
      attemptQuestions: [{ examQuestionId: "eq-x", questionSnapshot: { type: "long_answer" } }],
      examQuestions: [{ id: "eq-x", questionSnapshot: { type: "mcq" } }],
      subjectiveSubmissions: [],
    });
    // The exam says objective and there is no submission, so nothing is pending.
    expect([...asObjective]).toEqual([]);
  });

  it("still treats a purely objective attempt as complete", () => {
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [
          { examQuestionId: "eq-mcq", questionSnapshot: { type: "mcq" } },
          { examQuestionId: "eq-num", questionSnapshot: { type: "numerical" } },
        ],
        examQuestions: [
          { id: "eq-mcq", questionSnapshot: { type: "mcq" } },
          { id: "eq-num", questionSnapshot: { type: "numerical" } },
        ],
        subjectiveSubmissions: [],
      })
    ).toBe(true);
  });

  it("remains fail-closed when examQuestions is omitted entirely", () => {
    // A caller that forgets to pass examQuestions must degrade to the old
    // attempt-snapshot behaviour, never to a permissive one.
    expect(
      isAttemptSubjectiveReviewComplete({
        attemptQuestions: [{ examQuestionId: "eq-sub", questionSnapshot: { type: "long_answer" } }],
        subjectiveSubmissions: [{ examQuestionId: "eq-sub", teacherReviews: [] }],
      })
    ).toBe(false);
  });
});

describe("Prerequisite P — evaluateAndCreateResult end-to-end official gate", () => {
  it("P1: single attempt with a PENDING subjective answer is NOT official (the regression)", async () => {
    db().examAttempt.findUnique.mockResolvedValue(makeAttempt("mixed"));
    db().subjectiveSubmission.findMany.mockResolvedValue(pendingSubmission);
    db().subjectiveSubmission.findFirst.mockResolvedValue({ id: "sub-1", teacherReviews: [] });
    configureResultRows([
      makeResult({ attempt: makeResultAttempt("mixed", pendingSubmission) }),
    ]);

    await evaluateAndCreateResult("att-1", db());

    expect(finalIsOfficial()).toBe(false);
    expect(officialResultIds()).toEqual([]);
  });

  it("P2: single attempt with an APPROVED review IS official", async () => {
    db().examAttempt.findUnique.mockResolvedValue(makeAttempt("mixed"));
    db().subjectiveSubmission.findMany.mockResolvedValue(approvedSubmission);
    db().subjectiveSubmission.findFirst.mockResolvedValue({
      id: "sub-1",
      teacherReviews: approvedSubmission[0].teacherReviews,
    });
    configureResultRows([
      makeResult({ attempt: makeResultAttempt("mixed", approvedSubmission) }),
    ]);

    await evaluateAndCreateResult("att-1", db());

    expect(finalIsOfficial()).toBe(true);
  });

  it("P3: a REJECTED review still counts as reviewed, so the attempt is official at 0", async () => {
    db().examAttempt.findUnique.mockResolvedValue(makeAttempt("mixed"));
    db().subjectiveSubmission.findMany.mockResolvedValue(rejectedSubmission);
    db().subjectiveSubmission.findFirst.mockResolvedValue({
      id: "sub-1",
      teacherReviews: rejectedSubmission[0].teacherReviews,
    });
    configureResultRows([
      makeResult({ attempt: makeResultAttempt("mixed", rejectedSubmission) }),
    ]);

    await evaluateAndCreateResult("att-1", db());

    expect(finalIsOfficial()).toBe(true);
  });

  it("P4: an OBJECTIVE-ONLY exam is unaffected and becomes official", async () => {
    db().examAttempt.findUnique.mockResolvedValue(makeAttempt("objective"));
    db().subjectiveSubmission.findMany.mockResolvedValue(noSubmission);
    db().subjectiveSubmission.findFirst.mockResolvedValue(null);
    configureResultRows([
      makeResult({ attempt: makeResultAttempt("objective", noSubmission) }),
    ]);

    await evaluateAndCreateResult("att-1", db());

    expect(finalIsOfficial()).toBe(true);
  });

  it("P10: a long_answer with NO SubjectiveSubmission is never official", async () => {
    db().examAttempt.findUnique.mockResolvedValue(makeAttempt("subjective"));
    db().subjectiveSubmission.findMany.mockResolvedValue(noSubmission);
    db().subjectiveSubmission.findFirst.mockResolvedValue(null);
    configureResultRows([
      makeResult({ attempt: makeResultAttempt("subjective", noSubmission) }),
    ]);

    await evaluateAndCreateResult("att-1", db());

    expect(finalIsOfficial()).toBe(false);
  });
});

describe("Prerequisite P — updateOfficialAttemptSelection candidate filtering", () => {
  it("P5: BEST is unchanged when every attempt is reviewed", async () => {
    setup([
      makeResult({ id: "r-1", percentage: 70, attempt: makeResultAttempt("mixed", approvedSubmission) }),
      makeResult({ id: "r-2", percentage: 90, attempt: makeResultAttempt("mixed", approvedSubmission) }),
    ]);

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual(["r-2"]);
  });

  it("P6: FIRST is unchanged when every attempt is reviewed", async () => {
    setup(
      [
        makeResult({ id: "r-1", percentage: 95, attempt: makeResultAttempt("mixed", approvedSubmission) }),
        makeResult({ id: "r-2", percentage: 20, attempt: makeResultAttempt("mixed", approvedSubmission) }),
      ],
      { multiAttemptRule: "FIRST" }
    );

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual(["r-1"]);
  });

  it("P7: LATEST is unchanged when every attempt is reviewed", async () => {
    setup(
      [
        makeResult({ id: "r-1", percentage: 95, attempt: makeResultAttempt("mixed", approvedSubmission) }),
        makeResult({ id: "r-2", percentage: 20, attempt: makeResultAttempt("mixed", approvedSubmission) }),
      ],
      { multiAttemptRule: "LATEST" }
    );

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual(["r-2"]);
  });

  it("P7b: TEACHER_SELECTED is unchanged when every attempt is reviewed", async () => {
    setup(
      [
        makeResult({ id: "r-1", percentage: 95, isOfficial: true, attempt: makeResultAttempt("mixed", approvedSubmission) }),
        makeResult({ id: "r-2", percentage: 20, attempt: makeResultAttempt("mixed", approvedSubmission) }),
      ],
      { multiAttemptRule: "TEACHER_SELECTED" }
    );

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual(["r-1"]);
  });

  it("P8: a PENDING attempt is excluded from selection", async () => {
    setup([
      makeResult({ id: "r-1", percentage: 90, attempt: makeResultAttempt("mixed", approvedSubmission) }),
      // Higher percentage but never reviewed: must not be selected.
      makeResult({ id: "r-2", percentage: 100, attempt: makeResultAttempt("mixed", pendingSubmission) }),
    ]);

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual(["r-1"]);
  });

  it("P9: when ALL attempts are pending, no result becomes official", async () => {
    setup([
      makeResult({ id: "r-1", percentage: 90, isOfficial: true, attempt: makeResultAttempt("mixed", pendingSubmission) }),
      makeResult({ id: "r-2", percentage: 80, attempt: makeResultAttempt("mixed", pendingSubmission) }),
    ]);

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual([]);
    // The previously-official pending result is actively demoted.
    expect(db().result.update).toHaveBeenCalledWith({
      where: { id: "r-1" },
      data: { isOfficial: false },
    });
  });

  it("P11: when all results are VOIDED nothing is official", async () => {
    setup([
      makeResult({ id: "r-1", status: ResultStatus.VOIDED, isOfficial: true, attempt: makeResultAttempt("mixed", approvedSubmission) }),
      makeResult({ id: "r-2", status: ResultStatus.VOIDED, attempt: makeResultAttempt("mixed", approvedSubmission) }),
    ]);

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual([]);
  });

  it("objective-only results are all eligible and BEST still applies", async () => {
    setup([
      makeResult({ id: "r-1", percentage: 40, attempt: makeResultAttempt("objective", noSubmission) }),
      makeResult({ id: "r-2", percentage: 85, attempt: makeResultAttempt("objective", noSubmission) }),
    ]);

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(officialResultIds()).toEqual(["r-2"]);
  });

  it("returns early without touching results when there are none", async () => {
    setup([]);

    await updateOfficialAttemptSelection("stu-1", "exam-1", db());

    expect(db().result.update).not.toHaveBeenCalled();
  });
});
