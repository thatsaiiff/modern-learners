import prisma from "@/lib/prisma";
import { Prisma, ResultStatus, TeacherReviewAction } from "@prisma/client";
import { logAudit } from "./audit.service";
import { updateOfficialAttemptSelection } from "./retake.service";
import {
  getSubjectiveExamQuestionIds,
  isAttemptSubjectiveReviewComplete,
} from "./result-eligibility.service";
import { gradeFillInBlank } from "./fill-in-blank.service";

export interface QuestionEvaluationResult {
  isCorrect: boolean;
  marksAwarded: number;
  status: "CORRECT" | "WRONG" | "UNANSWERED";
}

interface RawSnapshotData {
  customId?: string;
  type?: string;
  topic?: string;
  chapter?: string;
  difficulty?: string;
  marks?: number;
  question?: { text: string; image?: { src: string; alt?: string } };
  options?: Array<{ id: string; text: string; correct?: boolean }>;
  /**
   * The authoritative answer key for EVERY deterministic type. For `fill_in_blank`
   * this is a string, or an array of accepted alternatives for one blank; for a
   * multi-blank question the array holds whole-answer alternatives. See
   * fill-in-blank.service.ts for the representation and the normalisation rules.
   */
  correctAnswer?:
    | string
    | boolean
    | number
    | string[]
    | { value?: number; tolerance?: number; unit?: string; accepted?: string | string[] };
  evaluation?: {
    mode?: string;
    rubric?: {
      totalMarks?: number;
      criteria?: Array<{ id: string; title: string; maxMarks: number }>;
    };
  } | null;
  rubric?: {
    totalMarks?: number;
    criteria?: Array<{ id: string; title: string; maxMarks: number }>;
  } | null;
  /**
   * Fill-in-blank only. When true, case differences are significant. Defaults to
   * false (case-insensitive) — see the rule list in fill-in-blank.service.ts.
   * Never sent to a student: the attempt delivery payload is built from an
   * explicit field allowlist in exam-attempt.service.ts.
   */
  caseSensitive?: boolean;
  explanation?: string;
}

export interface ResultDetailsData {
  result: {
    id: string;
    attemptId: string;
    attemptNumber: number;
    rawMarks: number;
    maximumMarks: number;
    percentage: number;
    grade: string;
    performanceLabel: string;
    passed: boolean;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    isOfficial: boolean;
    status: ResultStatus;
    correctionReason?: string | null;
    correctedAt?: Date | string | null;
    correctedBy?: string | null;
    submittedAt: Date | string | null;
    durationSeconds: number;
    createdAt: Date | string;
    aiDraftRawMarks?: number | null;
    aiDraftPercentage?: number | null;
    aiCheckedCount?: number;
    pendingReviewCount?: number;
    aiSuggestionSummary?: {
      suggestedRawMarks: number;
      suggestedPercentage: number;
      difference: number;
      changedQuestionCount: number;
      latestEvalAt: string;
    } | null;
  };
  student: {
    id: string;
    name: string;
    studentCode: string;
    rollNumber: string;
    className: string;
    sessionName: string;
  };
  exam: {
    id: string;
    title: string;
    subjectName: string;
    className: string;
    chapterName: string | null;
    passingPercentage: number;
    multiAttemptRule: string;
  };
  analysis: {
    topicStats: Array<{ topic: string; total: number; correct: number; accuracy: number }>;
    difficultyStats: Array<{ difficulty: string; total: number; correct: number; accuracy: number }>;
    weakTopics: Array<{ topic: string; total: number; correct: number; accuracy: number }>;
  };
  questions: Array<{
    index: number;
    examQuestionId?: string;
    customId?: string;
    type?: string;
    topic?: string;
    difficulty?: string;
    maxMarks: number;
    marksAwarded: number;
    isCorrect: boolean;
    questionText: string;
    options?: Array<{ id: string; text: string }>;
    selectedAnswer?: unknown;
    correctAnswer?: unknown;
    explanation?: string | null;
    isSubjective?: boolean;
    submissionId?: string | null;
    subjectiveStatus?: "TEACHER_REVIEWED" | "AI_EVALUATED" | "PENDING_EVALUATION" | null;
    aiProposedMarks?: number | null;
    aiFeedback?: string | null;
    aiImprovementSuggestions?: string[];
    teacherFeedback?: string | null;
    reviewAction?: string | null;
    markingCriteria?: Array<{ id: string; title: string; maxMarks: number }> | null;
  }>;
  appeals?: Array<{
    id: string;
    submissionId: string | null;
    examQuestionId: string | null;
    questionNumber: number | null;
    reason: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    previousMarks: number | null;
    adjustedMarks: number | null;
    reviewComment: string | null;
    requestedAt: Date | string;
    reviewedAt: Date | string | null;
    reviewerName?: string | null;
  }>;
}

/**
 * Evaluates a single student answer against the immutable question snapshot
 */
export function evaluateQuestionAnswer(
  snapshot: RawSnapshotData,
  studentAnswer?: { selectedOptions?: string[]; answerText?: string; numericAnswer?: number | null },
  negativeMarkingEnabled = false,
  negativeMarkValue = 0
): QuestionEvaluationResult {
  const maxMarks = snapshot.marks || 1.0;
  const questionType = snapshot.type?.toLowerCase() || "mcq";

  // Check unanswered
  if (!studentAnswer) {
    return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
  }

  // 1. MCQ
  if (questionType === "mcq") {
    const selected = studentAnswer.selectedOptions?.[0];
    if (!selected) {
      return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
    }

    // Determine correct option ID from snapshot
    let correctOptionId: string | null = null;
    if (typeof snapshot.correctAnswer === "string") {
      correctOptionId = snapshot.correctAnswer;
    } else if (snapshot.options) {
      const found = snapshot.options.find((o) => o.correct === true);
      if (found) correctOptionId = found.id;
    }

    if (selected === correctOptionId) {
      return { isCorrect: true, marksAwarded: maxMarks, status: "CORRECT" };
    } else {
      const deduction = negativeMarkingEnabled ? -Math.abs(negativeMarkValue) : 0;
      return { isCorrect: false, marksAwarded: deduction, status: "WRONG" };
    }
  }

  // 2. True / False
  if (questionType === "true_false") {
    const selected = studentAnswer.selectedOptions?.[0]?.toLowerCase();
    if (!selected) {
      return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
    }

    let expectedBool: boolean | null = null;
    if (snapshot.correctAnswer === true || snapshot.correctAnswer === "true") {
      expectedBool = true;
    } else if (snapshot.correctAnswer === false || snapshot.correctAnswer === "false") {
      expectedBool = false;
    }

    const studentBool = selected === "true";
    if (studentBool === expectedBool) {
      return { isCorrect: true, marksAwarded: maxMarks, status: "CORRECT" };
    } else {
      const deduction = negativeMarkingEnabled ? -Math.abs(negativeMarkValue) : 0;
      return { isCorrect: false, marksAwarded: deduction, status: "WRONG" };
    }
  }

  // 3. Multiple Correct (V1 = All-or-Nothing exact set match)
  if (questionType === "multiple_correct") {
    const selected = studentAnswer.selectedOptions || [];
    if (selected.length === 0) {
      return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
    }

    // Determine expected option IDs
    let expectedIds: string[] = [];
    if (Array.isArray(snapshot.correctAnswer)) {
      expectedIds = snapshot.correctAnswer.map(String);
    } else if (snapshot.options) {
      expectedIds = snapshot.options.filter((o) => o.correct === true).map((o) => o.id);
    }

    // Exact set comparison
    const sortedSelected = [...selected].sort();
    const sortedExpected = [...expectedIds].sort();

    const isMatch =
      sortedSelected.length === sortedExpected.length &&
      sortedSelected.every((val, idx) => val === sortedExpected[idx]);

    if (isMatch) {
      return { isCorrect: true, marksAwarded: maxMarks, status: "CORRECT" };
    } else {
      const deduction = negativeMarkingEnabled ? -Math.abs(negativeMarkValue) : 0;
      return { isCorrect: false, marksAwarded: deduction, status: "WRONG" };
    }
  }

  // 4. Numerical
  if (questionType === "numerical") {
    const studentVal = studentAnswer.numericAnswer;
    if (studentVal === undefined || studentVal === null || isNaN(studentVal)) {
      return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
    }

    let targetVal = 0;
    let tolerance = 0;

    if (typeof snapshot.correctAnswer === "number") {
      targetVal = snapshot.correctAnswer;
    } else if (typeof snapshot.correctAnswer === "object" && snapshot.correctAnswer !== null) {
      const ansObj = snapshot.correctAnswer as { value?: number; tolerance?: number };
      targetVal = ansObj.value ?? 0;
      tolerance = ansObj.tolerance ?? 0;
    }

    const isWithinTolerance = Math.abs(studentVal - targetVal) <= tolerance;

    if (isWithinTolerance) {
      return { isCorrect: true, marksAwarded: maxMarks, status: "CORRECT" };
    } else {
      const deduction = negativeMarkingEnabled ? -Math.abs(negativeMarkValue) : 0;
      return { isCorrect: false, marksAwarded: deduction, status: "WRONG" };
    }
  }

  // 5. Fill in the blank — DETERMINISTIC. Never sent to the AI.
  //
  // This is the first type that reads `studentAnswer.answerText`. It grades by
  // exact normalised comparison, so a blank is only ever right or wrong on the
  // author's terms — see fill-in-blank.service.ts for the exhaustive
  // normalisation rules and for what is deliberately NOT done.
  if (questionType === "fill_in_blank") {
    const verdict = gradeFillInBlank({
      studentAnswer: studentAnswer.answerText,
      correctAnswer: snapshot.correctAnswer,
      maxMarks,
      negativeMarkingEnabled,
      negativeMarkValue,
      options: { caseSensitive: snapshot.caseSensitive === true },
    });

    if (verdict.keyMissing) {
      // An authoring error, not a student error. Scored as unanswered rather
      // than wrong so a missing key cannot silently cost marks; the import
      // preview reports it as a blocking error before a paper is ever created.
      return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
    }
    if (verdict.isUnanswered) {
      return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
    }
    return {
      isCorrect: verdict.isCorrect,
      marksAwarded: verdict.marksAwarded,
      status: verdict.isCorrect ? "CORRECT" : "WRONG",
    };
  }

  return { isCorrect: false, marksAwarded: 0, status: "UNANSWERED" };
}

/**
 * Determines grade label and tier from percentage and snapshotted grading rules
 */
export function determineGrade(
  percentage: number,
  gradingRules: Array<{ minPercentage: number; maxPercentage: number; label: string }>
) {
  // Check snapshotted rules first
  if (gradingRules && gradingRules.length > 0) {
    const sortedRules = [...gradingRules].sort((a, b) => b.minPercentage - a.minPercentage);
    for (const rule of sortedRules) {
      // Allow exact upper boundary comparison
      if (percentage >= rule.minPercentage && percentage <= rule.maxPercentage + 0.001) {
        return {
          grade: rule.label.includes("—") ? rule.label.split("—")[0].trim() : rule.label,
          performanceLabel: rule.label,
        };
      }
    }
  }

  // Default PRD Grading System fallback
  if (percentage >= 100) {
    return { grade: "OP", performanceLabel: "OP — Outstandingly Perfect" };
  } else if (percentage >= 95) {
    return { grade: "Outstanding", performanceLabel: "Outstanding" };
  } else if (percentage >= 90) {
    return { grade: "Excellent", performanceLabel: "Excellent" };
  } else if (percentage >= 80) {
    return { grade: "Pass", performanceLabel: "Pass" };
  } else {
    return { grade: "Fail", performanceLabel: "Fail — Needs Improvement" };
  }
}

/**
 * Automatically evaluates a finalized exam attempt, calculates marks & grading, and creates the Result
 */
export async function evaluateAndCreateResult(
  attemptId: string,
  tx?: Prisma.TransactionClient
) {
  const db = tx || prisma;

  const attempt = await db.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: {
        include: {
          gradingRules: { orderBy: { displayOrder: "asc" } },
          examQuestions: { orderBy: { orderNumber: "asc" } },
        },
      },
      attemptQuestions: {
        orderBy: { displayOrder: "asc" },
      },
      attemptAnswers: true,
      result: true,
    },
  });

  if (!attempt) {
    throw new Error("Attempt not found.");
  }

  const exam = attempt.exam;

  // Build Answer Map
  const answerMap = new Map(attempt.attemptAnswers.map((a) => [a.questionId, a]));

  let rawMarks = 0;
  let maximumMarks = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  // Create Question Map from ExamQuestions for snapshots
  const examQuestionMap = new Map(exam.examQuestions.map((eq) => [eq.id, eq]));

  const subjectiveSubmissions = await db.subjectiveSubmission.findMany({
    where: { attemptId: attempt.id },
    include: { teacherReviews: { orderBy: { createdAt: "desc" }, take: 1 } },
  });

  // `examQuestions` is mandatory here, not optional: grading resolves each
  // question's snapshot as `examQuestion.questionSnapshot || aq.questionSnapshot`
  // (line 316 below), so the gate must be given the exam questions too or the two
  // can disagree about which questions are subjective.
  const isOfficial = isAttemptSubjectiveReviewComplete({
    attemptQuestions: attempt.attemptQuestions,
    examQuestions: exam.examQuestions,
    subjectiveSubmissions: subjectiveSubmissions,
  });

  for (const aq of attempt.attemptQuestions) {
    const examQ = examQuestionMap.get(aq.examQuestionId);
    const snap = (examQ?.questionSnapshot || aq.questionSnapshot) as unknown as RawSnapshotData;

    const maxQMarks = examQ?.marks || snap?.marks || 1.0;
    maximumMarks += maxQMarks;

    const questionKey = aq.questionId || snap?.customId || aq.id;
    const ans = answerMap.get(questionKey) || answerMap.get(aq.id);

    const studentAnswerPayload = ans
      ? {
          selectedOptions: (ans.selectedOptions as string[]) || undefined,
          answerText: ans.answerText || undefined,
          numericAnswer: ans.numericAnswer,
        }
      : undefined;

    const evaluation = evaluateQuestionAnswer(
      snap,
      studentAnswerPayload,
      exam.negativeMarkingEnabled,
      exam.negativeMarkValue
    );


    const isSubjective = !!subjectiveSubmissions.find(s => s.examQuestionId === aq.examQuestionId);
    let finalMark = evaluation.marksAwarded;

    /*
     * B6 — the teacher's reviewed marks must NOT depend on an AttemptAnswer row.
     *
     * The whole review lookup used to sit inside `if (ans)`, but a HANDWRITTEN
     * subjective answer creates only a SubjectiveSubmission + SubmissionDocument
     * and never an AttemptAnswer row. So for a handwritten answer:
     *
     *   - `ans` was undefined, the review was never read, `finalMark` stayed at
     *     `evaluation.marksAwarded` (always 0 for a text type),
     *   - `rawMarks += finalMark` — which is OUTSIDE the gate — added 0,
     *   - `maximumMarks` still counted the question,
     *   - and `isAttemptSubjectiveReviewComplete` only checks that a review
     *     EXISTS, so the result was published as OFFICIAL.
     *
     * Net effect: a teacher approved 8/10, the student saw an official 0, and
     * the 0 propagated into analytics, the leaderboard and the report card.
     *
     * Resolution now happens UNCONDITIONALLY; only the row WRITE stays gated,
     * because there is nothing to write when the student answered on paper.
     */
    if (isSubjective) {
      const submission = subjectiveSubmissions.find((s) => s.examQuestionId === aq.examQuestionId);
      const review = submission?.teacherReviews[0];
      if (review && review.action === TeacherReviewAction.APPROVED) {
        finalMark = review.officialMarks;
      } else if (review && review.action === TeacherReviewAction.MODIFIED) {
        finalMark = review.officialMarks;
      } else {
        // REJECTED, or no review at all — fail closed, never fall back to the AI.
        finalMark = 0;
      }
    }

    if (ans) {
      await db.attemptAnswer.update({
        where: { id: ans.id },
        data: {
          /*
           * `isCorrect` for a written answer must not be the objective verdict,
           * which is always false for text types. The student result view renders
           * this flag as "Incorrect", so an APPROVED full-marks answer was being
           * shown to the student as wrong, and accuracy analytics counted every
           * reviewed written answer as a miss. A reviewed subjective answer is not
           * a right/wrong judgement at all, so it is reported as CORRECT once a
           * teacher has awarded marks for it.
           */
          isCorrect: isSubjective ? finalMark > 0 : evaluation.isCorrect,
          marksAwarded: isSubjective ? finalMark : evaluation.marksAwarded,
        },
      });
    }

    if (!isSubjective) {
        if (evaluation.status === "CORRECT") {
          correctCount++;
          rawMarks += evaluation.marksAwarded;
        } else if (evaluation.status === "WRONG") {
          wrongCount++;
          rawMarks += evaluation.marksAwarded;
        } else {
          unansweredCount++;
        }
    } else {
        rawMarks += finalMark;
    }


  }

  // Floor raw marks at 0 and cap at finalMaxMarks so rawMarks never exceeds maximumMarks
  const finalMaxMarks = Math.max(1, parseFloat(maximumMarks.toFixed(2)));
  const finalRawMarks = Math.min(finalMaxMarks, Math.max(0, parseFloat(rawMarks.toFixed(2))));
  const percentage = parseFloat(((finalRawMarks / finalMaxMarks) * 100).toFixed(2));

  const { grade, performanceLabel } = determineGrade(percentage, exam.gradingRules);
  const passed = percentage >= (exam.passingPercentage || 80.0);

  // Upsert Result record (Idempotent)
  const result = await db.result.upsert({
    where: { attemptId: attempt.id },
    update: {
      rawMarks: finalRawMarks,
      maximumMarks: finalMaxMarks,
      percentage,
      grade,
      performanceLabel,
      passed,
      correctCount,
      wrongCount,
      unansweredCount,
      isOfficial,
    },
    create: {
      attemptId: attempt.id,
      studentId: attempt.studentId,
      examId: attempt.examId,
      rawMarks: finalRawMarks,
      maximumMarks: finalMaxMarks,
      percentage,
      grade,
      performanceLabel,
      passed,
      correctCount,
      wrongCount,
      unansweredCount,
      isOfficial,
    },
  });

  // Determine official attempt based on exam's multiAttemptRule
  await updateOfficialAttemptSelection(attempt.studentId, attempt.examId, db);

  await logAudit(
    {
      actorId: attempt.studentId,
      actorRole: "SYSTEM",
      action: "RESULT_GENERATED",
      entityType: "Result",
      entityId: result.id,
      newValue: {
        rawMarks: finalRawMarks,
        maximumMarks: finalMaxMarks,
        percentage,
        grade,
        passed,
      },
    },
    db
  );

  // Send interlinked WhatsApp & Email test result update when official result is published
  if (isOfficial) {
    Promise.resolve()
      .then(async () => {
        const { queueInterlinkedStudentAlert } = await import("./notification.service");
        await queueInterlinkedStudentAlert({
          studentId: attempt.studentId,
          eventKey: `result:published:${result.id}:${finalRawMarks}`,
          subject: `Test Result Ready: ${attempt.exam?.title || "Exam"} (${percentage}%)`,
          message: `Test Score: ${finalRawMarks}/${finalMaxMarks} (${percentage}% • ${grade}, ${passed ? "PASSED" : "NEEDS FOCUS"}). Check your achieved areas & feedback on https://modernlearns.vercel.app/student/results/${result.id}`,
        });
      })
      .catch(() => {});
  }

  return result;
}

/**
 * Returns complete result analysis including topic breakdown and question-by-question review
 */
export async function getResultDetails(
  resultId: string,
  actor: { studentId?: string; isAdmin?: boolean }
): Promise<ResultDetailsData> {
  const result = await prisma.result.findUnique({
    where: { id: resultId },
    include: {
      student: {
        include: {
          enrollments: {
            where: { status: "ACTIVE" },
            include: { class: true, academicSession: true },
          },
        },
      },
      exam: {
        include: {
          subject: true,
          class: true,
          chapter: true,
          gradingRules: { orderBy: { displayOrder: "asc" } },
          examQuestions: { select: { id: true, questionSnapshot: true } },
        },
      },
      attempt: {
        include: {
          attemptQuestions: { orderBy: { displayOrder: "asc" } },
          attemptAnswers: true,
          subjectiveSubmissions: {
            include: {
              aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1 },
              teacherReviews: { orderBy: { createdAt: "desc" }, take: 1 },
            },
          },
        },
      },
    },
  });

  if (!result) {
    throw new Error("Result not found.");
  }

  // Authorization check
  if (!actor.isAdmin && actor.studentId !== result.studentId) {
    throw new Error("Unauthorized access to result.");
  }

  const { attempt, exam, student } = result;
  const answerMap = new Map(attempt.attemptAnswers.map((a) => [a.questionId, a]));
  const examQuestionSnapshotMap = new Map(
    (exam.examQuestions ?? []).map((eq) => [eq.id, eq.questionSnapshot as unknown as RawSnapshotData])
  );
  const submissionByExamQuestionId = new Map(
    (attempt.subjectiveSubmissions ?? [])
      .filter((sub) => sub.examQuestionId)
      .map((sub) => [sub.examQuestionId as string, sub])
  );

  // Topic & Difficulty breakdown
  const topicStats: Record<string, { total: number; correct: number; marks: number }> = {};
  const difficultyStats: Record<string, { total: number; correct: number }> = {
    easy: { total: 0, correct: 0 },
    medium: { total: 0, correct: 0 },
    hard: { total: 0, correct: 0 },
  };

  let aiCheckedCount = 0;
  let pendingReviewCount = 0;
  let draftMarksAccumulator = 0;
  let suggestedMarksAccumulator = 0;
  let changedSuggestionCount = 0;
  let latestSuggestionEvalMs = 0;

  const questionBreakdown = attempt.attemptQuestions.map((aq, idx) => {
    const aqSnap = aq.questionSnapshot as unknown as RawSnapshotData;
    const snap = examQuestionSnapshotMap.get(aq.examQuestionId) || aqSnap;
    const questionKey = aq.questionId || aqSnap?.customId || snap?.customId || aq.id;
    const ans = answerMap.get(questionKey) || answerMap.get(aq.id);

    const topic = snap?.topic || aqSnap?.topic || "General";
    if (!topicStats[topic]) {
      topicStats[topic] = { total: 0, correct: 0, marks: 0 };
    }
    topicStats[topic].total += 1;
    topicStats[topic].marks += snap?.marks || aqSnap?.marks || 1;

    const diff = ((snap?.difficulty || aqSnap?.difficulty)?.toLowerCase() || "medium") as
      | "easy"
      | "medium"
      | "hard";
    if (difficultyStats[diff]) {
      difficultyStats[diff].total += 1;
    }

    const qType = (snap?.type || aqSnap?.type || "").toLowerCase();
    const submission = submissionByExamQuestionId.get(aq.examQuestionId);
    const isSubjective =
      qType === "short_answer" || qType === "long_answer" || Boolean(submission);

    const latestAiEval = submission?.aiEvaluations?.[0] ?? null;
    const latestReview = submission?.teacherReviews?.[0] ?? null;

    let subjectiveStatus: "TEACHER_REVIEWED" | "AI_EVALUATED" | "PENDING_EVALUATION" | null = null;
    if (isSubjective) {
      if (latestReview) {
        subjectiveStatus = "TEACHER_REVIEWED";
      } else if (latestAiEval) {
        subjectiveStatus = "AI_EVALUATED";
        aiCheckedCount += 1;
        pendingReviewCount += 1;
      } else {
        subjectiveStatus = "PENDING_EVALUATION";
        pendingReviewCount += 1;
      }
    }

    const marksAwarded = ans?.marksAwarded || 0;
    const currentOfficialSubjective =
      latestReview
        ? latestReview.action === TeacherReviewAction.REJECTED
          ? 0
          : latestReview.officialMarks
        : marksAwarded;
    const effectiveSubjectiveDraft =
      latestReview
        ? currentOfficialSubjective
        : latestAiEval
          ? latestAiEval.proposedMarks
          : marksAwarded;

    if (isSubjective) {
      draftMarksAccumulator += effectiveSubjectiveDraft;
      const aiEvalTime = latestAiEval?.createdAt ? new Date(latestAiEval.createdAt).getTime() : 0;
      const reviewTime = latestReview?.reviewedAt ? new Date(latestReview.reviewedAt).getTime() : 0;
      const hasNewerAiSuggestion =
        Boolean(latestAiEval) &&
        (!latestReview || aiEvalTime > reviewTime) &&
        Math.abs((latestAiEval?.proposedMarks ?? 0) - currentOfficialSubjective) > 0.001;
      if (hasNewerAiSuggestion && latestAiEval) {
        suggestedMarksAccumulator += latestAiEval.proposedMarks;
        changedSuggestionCount += 1;
        if (aiEvalTime > latestSuggestionEvalMs) {
          latestSuggestionEvalMs = aiEvalTime;
        }
      } else {
        suggestedMarksAccumulator += currentOfficialSubjective;
      }
    } else {
      draftMarksAccumulator += marksAwarded;
      suggestedMarksAccumulator += marksAwarded;
    }

    const isCorrect = !!ans?.isCorrect;
    if (isCorrect) {
      topicStats[topic].correct += 1;
      if (difficultyStats[diff]) difficultyStats[diff].correct += 1;
    }

    const criteriaList =
      snap?.evaluation?.rubric?.criteria ??
      snap?.rubric?.criteria ??
      null;

    return {
      index: idx + 1,
      examQuestionId: aq.examQuestionId,
      customId: snap?.customId || aqSnap?.customId,
      type: snap?.type || aqSnap?.type,
      topic,
      difficulty: snap?.difficulty || aqSnap?.difficulty,
      maxMarks: snap?.marks || aqSnap?.marks || 1,
      marksAwarded,
      isCorrect,
      questionText: snap?.question?.text || aqSnap?.question?.text || "",
      options: snap?.options || aqSnap?.options || [],
      selectedAnswer:
        (Array.isArray(ans?.selectedOptions) && ans.selectedOptions.length > 0
          ? ans.selectedOptions
          : null) ??
        ans?.numericAnswer ??
        (typeof ans?.answerText === "string" && ans.answerText.length > 0
          ? ans.answerText
          : null) ??
        submission?.typedContent ??
        null,
      correctAnswer: !actor.isAdmin && isSubjective && !result.isOfficial ? undefined : snap?.correctAnswer,
      explanation: !actor.isAdmin && isSubjective && !result.isOfficial ? null : snap?.explanation || null,
      isSubjective,
      submissionId: submission?.id ?? null,
      subjectiveStatus,
      aiProposedMarks: latestAiEval ? latestAiEval.proposedMarks : null,
      aiFeedback: latestAiEval?.positiveFeedback ?? null,
      aiImprovementSuggestions: Array.isArray(latestAiEval?.improvementSuggestions)
        ? (latestAiEval.improvementSuggestions as string[])
        : [],
      teacherFeedback: latestReview?.feedbackToStudent ?? latestReview?.teacherNotes ?? null,
      reviewAction: latestReview?.action ?? null,
      markingCriteria: actor.isAdmin ? criteriaList : null,
    };
  });

  // Calculate weak topics (< 80% accuracy)
  const weakTopics = Object.entries(topicStats)
    .map(([tName, stats]) => ({
      topic: tName,
      total: stats.total,
      correct: stats.correct,
      accuracy: parseFloat(((stats.correct / Math.max(1, stats.total)) * 100).toFixed(1)),
    }))
    .filter((t) => t.accuracy < 80);

  const activeEnrollment = student.enrollments[0];
  const hasAnyAiDraft = aiCheckedCount > 0;
  const aiDraftRawMarks = hasAnyAiDraft
    ? parseFloat(Math.max(0, Math.max(result.rawMarks, draftMarksAccumulator)).toFixed(2))
    : null;
  const aiDraftPercentage =
    aiDraftRawMarks !== null
      ? parseFloat(((aiDraftRawMarks / Math.max(1, result.maximumMarks)) * 100).toFixed(2))
      : null;

  let aiSuggestionSummary: ResultDetailsData["result"]["aiSuggestionSummary"] = null;
  if (
    result.isOfficial &&
    result.status === ResultStatus.ACTIVE &&
    changedSuggestionCount > 0 &&
    latestSuggestionEvalMs > 0
  ) {
    const suggestedRawMarks = Math.min(
      result.maximumMarks,
      Math.max(0, parseFloat(suggestedMarksAccumulator.toFixed(2)))
    );
    const suggestedPercentage = parseFloat(
      ((suggestedRawMarks / Math.max(1, result.maximumMarks)) * 100).toFixed(2)
    );
    const difference = parseFloat((suggestedRawMarks - result.rawMarks).toFixed(2));
    aiSuggestionSummary = {
      suggestedRawMarks,
      suggestedPercentage,
      difference,
      changedQuestionCount: changedSuggestionCount,
      latestEvalAt: new Date(latestSuggestionEvalMs).toISOString(),
    };
  }

  const rawAppeals =
    typeof prisma.evaluationAppeal?.findMany === "function"
      ? await prisma.evaluationAppeal.findMany({
          where: { resultId: result.id },
          include: { reviewer: { select: { name: true } } },
          orderBy: { requestedAt: "desc" },
        })
      : [];

  return {
    result: {
      id: result.id,
      attemptId: result.attemptId,
      attemptNumber: attempt.attemptNumber,
      rawMarks: result.rawMarks,
      maximumMarks: result.maximumMarks,
      percentage: result.percentage,
      grade: result.grade,
      performanceLabel: result.performanceLabel,
      passed: result.passed,
      correctCount: result.correctCount,
      wrongCount: result.wrongCount,
      unansweredCount: result.unansweredCount,
      isOfficial: result.isOfficial,
      status: result.status,
      correctionReason: result.correctionReason,
      correctedAt: result.correctedAt,
      correctedBy: result.correctedBy,
      submittedAt: attempt.submittedAt,
      durationSeconds: attempt.durationSeconds,
      createdAt: result.createdAt,
      aiDraftRawMarks,
      aiDraftPercentage,
      aiCheckedCount,
      pendingReviewCount,
      aiSuggestionSummary,
    },
    student: {
      id: student.id,
      name: student.name,
      studentCode: student.studentCode,
      rollNumber: activeEnrollment?.rollNumber || "N/A",
      className: activeEnrollment?.class?.name || exam.class.name,
      sessionName: activeEnrollment?.academicSession?.name || "N/A",
    },
    exam: {
      id: exam.id,
      title: exam.title,
      subjectName: exam.subject.name,
      className: exam.class.name,
      chapterName: exam.chapter?.name || null,
      passingPercentage: exam.passingPercentage,
      multiAttemptRule: exam.multiAttemptRule,
    },
    analysis: {
      topicStats: Object.entries(topicStats).map(([name, stats]) => ({
        topic: name,
        total: stats.total,
        correct: stats.correct,
        accuracy: parseFloat(((stats.correct / Math.max(1, stats.total)) * 100).toFixed(1)),
      })),
      difficultyStats: Object.entries(difficultyStats).map(([diff, stats]) => ({
        difficulty: diff.toUpperCase(),
        total: stats.total,
        correct: stats.correct,
        accuracy: parseFloat(((stats.correct / Math.max(1, stats.total)) * 100).toFixed(1)),
      })),
      weakTopics,
    },
    questions: questionBreakdown,
    appeals: rawAppeals.map((a) => ({
      id: a.id,
      submissionId: a.submissionId,
      examQuestionId: a.examQuestionId,
      questionNumber: a.questionNumber,
      reason: a.reason,
      status: a.status,
      previousMarks: a.previousMarks,
      adjustedMarks: a.adjustedMarks,
      reviewComment: a.reviewComment,
      requestedAt: a.requestedAt,
      reviewedAt: a.reviewedAt,
      reviewerName: a.reviewer?.name ?? null,
    })),
  };
}

export interface CorrectResultMarksInput {
  resultId: string;
  rawMarks: number;
  reason: string;
}

export interface VoidResultInput {
  resultId: string;
  reason: string;
}

export interface RestoreResultInput {
  resultId: string;
  reason: string;
}

/**
 * Administratively corrects a student's official marks for an exam attempt.
 * Recalculates percentage, grade, and pass status, updates official attempt status, and logs audit record.
 */
export async function correctResultMarks(
  input: CorrectResultMarksInput,
  actor: { userId: string; role: string },
  ipAddress?: string | null
) {
  const { resultId, rawMarks, reason } = input;

  if (!reason || !reason.trim() || reason.trim().length < 3) {
    throw new Error("A clear justification reason is required for administrative result correction (min 3 characters).");
  }

  const existingResult = await prisma.result.findUnique({
    where: { id: resultId },
    include: {
      exam: {
        include: {
          gradingRules: { orderBy: { displayOrder: "asc" } },
        },
      },
    },
  });

  if (!existingResult) {
    throw new Error("Result not found.");
  }

  if (rawMarks < 0 || rawMarks > existingResult.maximumMarks) {
    throw new Error(`Corrected marks must be between 0 and maximum possible marks (${existingResult.maximumMarks}).`);
  }

  const finalRawMarks = parseFloat(rawMarks.toFixed(2));
  const percentage = parseFloat(((finalRawMarks / existingResult.maximumMarks) * 100).toFixed(2));
  const { grade, performanceLabel } = determineGrade(percentage, existingResult.exam.gradingRules);
  const passed = percentage >= (existingResult.exam.passingPercentage || 80.0);

  return await prisma.$transaction(async (tx) => {
    const updatedResult = await tx.result.update({
      where: { id: resultId },
      data: {
        rawMarks: finalRawMarks,
        percentage,
        grade,
        performanceLabel,
        passed,
        isOfficial: true,
        status: ResultStatus.ACTIVE,
        correctionReason: reason.trim(),
        correctedAt: new Date(),
        correctedBy: actor.userId,
      },
    });

    // Finalize any unreviewed subjective submissions so this result leaves Pending Review
    const txWithSubs = tx as unknown as {
      subjectiveSubmission?: {
        findMany?: typeof prisma.subjectiveSubmission.findMany;
      };
      teacherEvaluationReview?: {
        create?: typeof prisma.teacherEvaluationReview.create;
      };
    };
    if (
      typeof txWithSubs.subjectiveSubmission?.findMany === "function" &&
      typeof txWithSubs.teacherEvaluationReview?.create === "function"
    ) {
      const unreviewedSubs = await txWithSubs.subjectiveSubmission.findMany({
        where: {
          attemptId: existingResult.attemptId,
          teacherReviews: {
            none: {
              action: { in: [TeacherReviewAction.APPROVED, TeacherReviewAction.MODIFIED] },
            },
          },
        },
        include: {
          examQuestion: { select: { marks: true } },
          question: { select: { defaultMarks: true } },
          aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true } },
        },
      });
      for (const sub of unreviewedSubs) {
        const subMaxMarks = sub.examQuestion?.marks ?? sub.question?.defaultMarks ?? 1;
        await txWithSubs.teacherEvaluationReview.create({
          data: {
            submissionId: sub.id,
            aiEvaluationId: sub.aiEvaluations[0]?.id ?? null,
            reviewerId: actor.userId,
            action: TeacherReviewAction.APPROVED,
            officialMarks: 0,
            maxMarks: Math.max(0.5, subMaxMarks),
            marksModified: false,
            scoreDelta: 0,
            teacherNotes: `Finalized via administrative mark correction: ${reason.trim()}`,
          },
        });
      }
    }

    await logAudit(
      {
        actorId: actor.userId,
        actorRole: actor.role,
        action: "RESULT_CORRECTED",
        entityType: "Result",
        entityId: existingResult.id,
        oldValue: {
          rawMarks: existingResult.rawMarks,
          percentage: existingResult.percentage,
          grade: existingResult.grade,
          passed: existingResult.passed,
          status: existingResult.status,
        },
        newValue: {
          rawMarks: finalRawMarks,
          percentage,
          grade,
          passed,
          status: ResultStatus.ACTIVE,
          reason: reason.trim(),
        },
        ipAddress,
      },
      tx
    );

    await updateOfficialAttemptSelection(existingResult.studentId, existingResult.examId, tx);

    return updatedResult;
  });
}

/**
 * Voids/excludes an exam result from official metrics and student ranking.
 * Retains historical attempt and result record without physical deletion.
 */
export async function voidResult(
  input: VoidResultInput,
  actor: { userId: string; role: string },
  ipAddress?: string | null
) {
  const { resultId, reason } = input;

  if (!reason || !reason.trim() || reason.trim().length < 3) {
    throw new Error("A clear justification reason is required for voiding an exam result (min 3 characters).");
  }

  const existingResult = await prisma.result.findUnique({
    where: { id: resultId },
  });

  if (!existingResult) {
    throw new Error("Result not found.");
  }

  return await prisma.$transaction(async (tx) => {
    const updatedResult = await tx.result.update({
      where: { id: resultId },
      data: {
        status: ResultStatus.VOIDED,
        isOfficial: false,
        correctionReason: reason.trim(),
        correctedAt: new Date(),
        correctedBy: actor.userId,
      },
    });

    await logAudit(
      {
        actorId: actor.userId,
        actorRole: actor.role,
        action: "RESULT_VOIDED",
        entityType: "Result",
        entityId: existingResult.id,
        oldValue: {
          status: existingResult.status,
          isOfficial: existingResult.isOfficial,
          rawMarks: existingResult.rawMarks,
          percentage: existingResult.percentage,
        },
        newValue: {
          status: ResultStatus.VOIDED,
          isOfficial: false,
          reason: reason.trim(),
        },
        ipAddress,
      },
      tx
    );

    await updateOfficialAttemptSelection(existingResult.studentId, existingResult.examId, tx);

    return updatedResult;
  });
}

/**
 * Restores a previously voided exam result to ACTIVE status.
 */
export async function restoreResult(
  input: RestoreResultInput,
  actor: { userId: string; role: string },
  ipAddress?: string | null
) {
  const { resultId, reason } = input;

  if (!reason || !reason.trim()) {
    throw new Error("A reason is required to restore a voided result.");
  }

  const existingResult = await prisma.result.findUnique({
    where: { id: resultId },
  });

  if (!existingResult) {
    throw new Error("Result not found.");
  }

  return await prisma.$transaction(async (tx) => {
    const updatedResult = await tx.result.update({
      where: { id: resultId },
      data: {
        status: ResultStatus.ACTIVE,
        correctionReason: reason.trim(),
        correctedAt: new Date(),
        correctedBy: actor.userId,
      },
    });

    await logAudit(
      {
        actorId: actor.userId,
        actorRole: actor.role,
        action: "RESULT_RESTORED",
        entityType: "Result",
        entityId: existingResult.id,
        oldValue: {
          status: existingResult.status,
        },
        newValue: {
          status: ResultStatus.ACTIVE,
          reason: reason.trim(),
        },
        ipAddress,
      },
      tx
    );

    await updateOfficialAttemptSelection(existingResult.studentId, existingResult.examId, tx);

    return updatedResult;
  });
}
