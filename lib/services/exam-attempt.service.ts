import prisma from "@/lib/prisma";
import { AttemptStatus, AssignmentStatus, StudentStatus, Prisma } from "@prisma/client";
import { logAudit } from "./audit.service";
import { evaluateAndCreateResult } from "./grading.service";
import { materialiseTypedSubmissions } from "./typed-submission.service";
import { subjectiveEvaluationService } from "./subjective-evaluation.service";

export interface SaveAnswerInput {
  attemptId: string;
  questionId: string;
  selectedOptions?: string[];
  answerText?: string;
  numericAnswer?: number;
}

interface RawOption {
  id: string;
  text: string;
}

interface RawSnapshot {
  customId?: string;
  type?: string;
  topic?: string;
  difficulty?: string;
  /**
   * Per-question maximum marks. Written into the attempt snapshot from
   * `ExamQuestion.marks` at attempt start, so it is the frozen authority for what
   * this attempt is worth. Only the number is ever delivered to a student.
   */
  marks?: number;
  question?: { text: string; image?: { src: string; alt?: string; width?: number } };
  options?: RawOption[];
}

/**
 * Deterministically shuffles an array using Fisher-Yates
 */
function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Validates eligibility, initializes a server-authoritative timer, and starts/resumes an exam attempt
 */
export async function startExamAttempt(
  examId: string,
  studentId: string,
  ipAddress?: string | null
) {
  const now = new Date();

  // 1. Verify Student is Active
  const student = await prisma.student.findUnique({
    where: { id: studentId },
  });

  if (!student || student.status !== StudentStatus.ACTIVE) {
    throw new Error("Student account is inactive or not found.");
  }

  // 2. Fetch Exam & Assignment
  const assignment = await prisma.examAssignment.findUnique({
    where: {
      examId_studentId: {
        examId,
        studentId,
      },
    },
    include: {
      exam: {
        include: {
          examQuestions: {
            orderBy: { orderNumber: "asc" },
          },
          class: true,
          subject: true,
        },
      },
      attempts: {
        orderBy: { attemptNumber: "desc" },
      },
    },
  });

  if (!assignment) {
    throw new Error("This examination has not been assigned to you.");
  }

  // Check student eligibility (set by admin during assignment)
  if (!assignment.isEligible) {
    throw new Error(
      assignment.ineligibilityReason
        ? `You are not eligible to attempt this assessment: ${assignment.ineligibilityReason}`
        : "You are not eligible to attempt this examination."
    );
  }

  const exam = assignment.exam;

  if (exam.examQuestions.length === 0) {
    throw new Error("This examination has no questions configured.");
  }

  // 3. Timing Validation (Server-Authoritative)
  if (now < new Date(exam.startAt)) {
    throw new Error(
      `This exam is scheduled to open at ${new Date(exam.startAt).toLocaleString()}.`
    );
  }

  if (now > new Date(exam.loginDeadline)) {
    throw new Error(
      `The exam entry window closed at ${new Date(exam.loginDeadline).toLocaleString()}.`
    );
  }

  // 4. Check for active In-Progress attempt
  const inProgressAttempt = assignment.attempts.find((a) => a.status === "IN_PROGRESS");

  if (inProgressAttempt) {
    if (now <= inProgressAttempt.serverDeadline) {
      // Resume existing active attempt
      return await getAttemptDeliveryPayload(inProgressAttempt.id, studentId);
    } else {
      // Auto-submit expired attempt
      await submitAttempt(inProgressAttempt.id, studentId);
    }
  }

  /*
   * 5. Check Attempt Limit.
   *
   * B6: this previously re-filtered `assignment.attempts` — the array read
   * BEFORE the auto-submit above. That stale copy still showed the just-closed
   * attempt as IN_PROGRESS, so it was not counted, and a student who let attempt 1
   * expire was granted attempt 2 despite allowedAttempts === 1.
   *
   * The count is now taken from the current database state, after the auto-submit
   * has committed.
   */
  const settledAttempts = await prisma.examAttempt.findMany({
    where: {
      assignmentId: assignment.id,
      status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED] },
    },
    select: { id: true },
  });
  const completedAttemptsCount = settledAttempts.length;

  if (completedAttemptsCount >= assignment.allowedAttempts) {
    throw new Error("You have reached the maximum allowed attempts for this exam.");
  }

  // 6. Create New Attempt in Transaction
  return await prisma.$transaction(async (tx) => {
    const attemptNumber = assignment.attempts.length + 1;
    const startedAt = new Date();
    // Default PRD Rule: Full duration granted upon valid start within availability window
    const serverDeadline = new Date(startedAt.getTime() + exam.durationMinutes * 60 * 1000);

    const attempt = await tx.examAttempt.create({
      data: {
        examId: exam.id,
        studentId,
        assignmentId: assignment.id,
        attemptNumber,
        startedAt,
        serverDeadline,
        status: AttemptStatus.IN_PROGRESS,
        autoSubmitted: false,
      },
    });

    // Prepare Questions for Student
    let questionsToPrepare = [...exam.examQuestions];
    if (exam.randomizeQuestions) {
      questionsToPrepare = shuffleArray(questionsToPrepare);
    }

    for (let i = 0; i < questionsToPrepare.length; i++) {
      const eq = questionsToPrepare[i];
      const snap = eq.questionSnapshot as unknown as RawSnapshot;

      let optionOrder: string[] | null = null;
      if (snap?.options && Array.isArray(snap.options)) {
        if (exam.randomizeOptions) {
          const shuffledOptions = shuffleArray(snap.options);
          optionOrder = shuffledOptions.map((o) => o.id);
        } else {
          optionOrder = snap.options.map((o) => o.id);
        }
      }

      // Strip correct answers from delivery snapshot
      const sanitizedStudentSnapshot = {
        customId: snap?.customId || "Q-" + eq.id.slice(0, 8),
        type: snap?.type,
        topic: snap?.topic,
        difficulty: snap?.difficulty,
        marks: eq.marks,
        question: snap?.question,
        options: snap?.options?.map((opt) => ({
          id: opt.id,
          text: opt.text,
          // Never disclose correct: true/false before submission!
        })),
      };

      await tx.attemptQuestion.create({
        data: {
          attemptId: attempt.id,
          examQuestionId: eq.id,
          questionId: eq.questionId || null,
          displayOrder: i + 1,
          optionOrder: optionOrder ? (optionOrder as unknown as Prisma.InputJsonValue) : undefined,
          questionSnapshot: sanitizedStudentSnapshot as unknown as Prisma.InputJsonValue,
        },
      });
    }

    await tx.examAssignment.update({
      where: { id: assignment.id },
      data: { status: AssignmentStatus.STARTED },
    });

    await logAudit(
      {
        actorId: student.id,
        actorRole: "STUDENT",
        action: "EXAM_STARTED",
        entityType: "ExamAttempt",
        entityId: attempt.id,
        newValue: {
          examTitle: exam.title,
          attemptNumber,
          startedAt,
          serverDeadline,
        },
        ipAddress,
      },
      tx
    );

    return await getAttemptDeliveryPayload(attempt.id, studentId, tx);
  });
}

/**
 * Returns the student-safe exam payload with saved answers and server-authoritative timer countdown
 */
export async function getAttemptDeliveryPayload(
  attemptId: string,
  studentId: string,
  tx?: Prisma.TransactionClient
) {
  const db = tx || prisma;
  const now = new Date();

  const attempt = await db.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      exam: {
        include: {
          class: true,
          subject: true,
        },
      },
      attemptQuestions: {
        orderBy: { displayOrder: "asc" },
      },
      attemptAnswers: true,
    },
  });

  if (!attempt) {
    throw new Error("Exam attempt not found.");
  }

  // Authorization: Student ownership check
  if (attempt.studentId !== studentId) {
    throw new Error("Unauthorized access to this examination attempt.");
  }

  // Check if deadline has passed
  if (attempt.status === AttemptStatus.IN_PROGRESS && now > attempt.serverDeadline) {
    // Auto-submit expired attempt
    await submitAttempt(attemptId, studentId);
    attempt.status = AttemptStatus.AUTO_SUBMITTED;
  }

  const remainingSeconds =
    attempt.status === AttemptStatus.IN_PROGRESS
      ? Math.max(0, Math.floor((new Date(attempt.serverDeadline).getTime() - Date.now()) / 1000))
      : 0;

  // Build answer lookup map
  const answersMap: Record<
    string,
    { selectedOptions?: string[]; answerText?: string; numericAnswer?: number }
  > = {};

  for (const ans of attempt.attemptAnswers) {
    const key = ans.questionId || ans.id;
    answersMap[key] = {
      selectedOptions: (ans.selectedOptions as string[]) || undefined,
      answerText: ans.answerText || undefined,
      numericAnswer: ans.numericAnswer !== null ? ans.numericAnswer : undefined,
    };
  }

  // Build clean delivery questions
  const questions = attempt.attemptQuestions.map((aq) => {
    const snap = aq.questionSnapshot as unknown as RawSnapshot;
    const optionOrder = aq.optionOrder as string[] | null;

    let orderedOptions: RawOption[] = snap?.options || [];
    if (optionOrder && Array.isArray(optionOrder)) {
      const optMap = new Map(orderedOptions.map((o) => [o.id, o]));
      orderedOptions = optionOrder.map((id) => optMap.get(id)).filter(Boolean) as RawOption[];
    }

    const questionKey = aq.questionId || snap?.customId || aq.id;

    return {
      id: aq.id,
      questionKey,
      displayOrder: aq.displayOrder,
      customId: snap?.customId,
      type: snap?.type || "mcq",
      topic: snap?.topic,
      difficulty: snap?.difficulty,
      /*
       * Per-question maximum marks, from the immutable attempt snapshot.
       *
       * This was hardcoded to 1. A 10-mark long answer displayed to the student
       * as "1 Mark", and a 5-mark MCQ likewise. The snapshot's own `marks` is
       * written from `ExamQuestion.marks` when the attempt is created
       * (see buildAttemptQuestions), so it is the frozen authority for this
       * attempt; the snapshot row column is the fallback for a snapshot that
       * predates that normalisation.
       *
       * Only the NUMBER is exposed. The key, rubric and evaluation metadata stay
       * out of the student payload.
       */
      marks: typeof snap?.marks === "number" ? snap.marks : 1,
      question: snap?.question || { text: "" },
      options: orderedOptions.map((o) => ({
        id: o.id,
        text: o.text,
      })),
      currentAnswer: answersMap[questionKey] || null,
    };
  });

  return {
    attemptId: attempt.id,
    examId: attempt.examId,
    examTitle: attempt.exam.title,
    className: attempt.exam.class.name,
    subjectName: attempt.exam.subject.name,
    instructions: attempt.exam.instructions,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    serverDeadline: attempt.serverDeadline,
    durationMinutes: attempt.exam.durationMinutes,
    remainingSeconds,
    totalQuestions: questions.length,
    questions,
  };
}

/**
 * Autosaves student answers. Validates that server deadline has not passed.
 */
export async function saveAttemptAnswer(
  input: SaveAnswerInput,
  studentId: string
) {
  const { attemptId, questionId, selectedOptions, answerText, numericAnswer } = input;

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
  });

  if (!attempt) {
    throw new Error("Exam attempt not found.");
  }

  // Authorization check
  if (attempt.studentId !== studentId) {
    throw new Error("Unauthorized to modify this attempt.");
  }

  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    throw new Error("Cannot save answer: This exam attempt has already been finalized.");
  }

  // Authoritative Server Deadline Check (with 15s network latency grace period)
  const deadlineWithGrace = new Date(attempt.serverDeadline.getTime() + 15000);
  if (new Date() > deadlineWithGrace) {
    await submitAttempt(attemptId, studentId);
    throw new Error(
      "Your exam time limit has expired. Your attempt has been automatically submitted."
    );
  }

  /*
   * B6 — `questionId` is client-supplied and must address a question that belongs
   * to THIS attempt.
   *
   * It was previously used unvalidated: the only filter was `(attemptId,
   * questionId)`, so a student could create arbitrary orphan `AttemptAnswer` rows
   * against their own attempt by sending an id belonging to another attempt, or to
   * no question at all. Marks could not be inflated — grading iterates the
   * attempt's own `attemptQuestions` — but it is an unvalidated foreign key on a
   * write path, leaving junk that `getResultDetails`' answerMap silently ignores.
   *
   * THE CHECK MUST ACCEPT ALL THREE KEY FORMS, because the delivery payload
   * defines the key as `aq.questionId || snap?.customId || aq.id`
   * (see getAttemptDeliveryPayload). `AttemptQuestion.questionId` is nullable —
   * it is written `eq.questionId || null` — so for an exam-only inline question
   * the client legitimately sends a `customId` or the `AttemptQuestion` id.
   * Filtering on `AttemptQuestion.questionId` alone would reject those answers and
   * break the real exam flow.
   *
   * `practice-attempt.service` applies the equivalent rule to `questionIndex`
   * (its INVALID_QUESTION branch); this is the same invariant for the official
   * path. The scan is over the attempt's own questions, so it is bounded.
   */
  const attemptQuestions = await prisma.attemptQuestion.findMany({
    where: { attemptId },
    select: { id: true, questionId: true, questionSnapshot: true },
  });

  const isKeyOfThisAttempt = attemptQuestions.some((aq) => {
    if (aq.id === questionId) return true;
    if (aq.questionId && aq.questionId === questionId) return true;
    const customId = (aq.questionSnapshot as { customId?: unknown } | null)?.customId;
    return typeof customId === "string" && customId === questionId;
  });

  if (!isKeyOfThisAttempt) {
    throw new Error("Question does not belong to this attempt.");
  }

  // Find existing answer or create
  const existingAnswer = await prisma.attemptAnswer.findFirst({
    where: {
      attemptId,
      questionId,
    },
  });

  if (existingAnswer) {
    await prisma.attemptAnswer.update({
      where: { id: existingAnswer.id },
      data: {
        selectedOptions: selectedOptions ? (selectedOptions as unknown as Prisma.InputJsonValue) : undefined,
        answerText: answerText !== undefined ? answerText : existingAnswer.answerText,
        numericAnswer: numericAnswer !== undefined ? numericAnswer : existingAnswer.numericAnswer,
        answeredAt: new Date(),
      },
    });
  } else {
    await prisma.attemptAnswer.create({
      data: {
        attemptId,
        questionId,
        selectedOptions: selectedOptions ? (selectedOptions as unknown as Prisma.InputJsonValue) : undefined,
        answerText: answerText || null,
        numericAnswer: numericAnswer !== undefined ? numericAnswer : null,
        answeredAt: new Date(),
      },
    });
  }

  return {
    success: true,
    savedAt: new Date(),
  };
}

/**
 * Closes an exam attempt (manual or automatic). Idempotent.
 */
export async function submitAttempt(
  attemptId: string,
  studentId: string,
  /*
   * B6 — `autoSubmitted` is DERIVED, never accepted from the caller.
   *
   * Auto-submission means "the server closed this because the clock ran out", so
   * only the server clock can decide it. It also controls whether `submittedAt`
   * is backdated to the deadline (and therefore whether `durationSeconds` reports
   * the real time taken), so a client able to set it could falsify both the audit
   * trail and the recorded duration.
   */
  ipAddress?: string | null
) {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: { exam: true, assignment: true },
  });

  if (!attempt) {
    throw new Error("Attempt not found.");
  }

  // Authorization check
  if (attempt.studentId !== studentId) {
    throw new Error("Unauthorized.");
  }

  // Idempotency: If already submitted, return cleanly
  if (attempt.status === AttemptStatus.SUBMITTED || attempt.status === AttemptStatus.AUTO_SUBMITTED) {
    return {
      success: true,
      alreadySubmitted: true,
      autoSubmitted: attempt.status === AttemptStatus.AUTO_SUBMITTED,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
    };
  }

  const now = new Date();
  const autoSubmitted = new Date() >= attempt.serverDeadline;
  const submittedAt = autoSubmitted ? attempt.serverDeadline : now;
  const durationSeconds = Math.max(
    0,
    Math.floor((submittedAt.getTime() - new Date(attempt.startedAt).getTime()) / 1000)
  );

  const outcome = await prisma.$transaction(async (tx) => {
    const updatedAttempt = await tx.examAttempt.update({
      where: { id: attemptId },
      data: {
        status: autoSubmitted ? AttemptStatus.AUTO_SUBMITTED : AttemptStatus.SUBMITTED,
        submittedAt,
        durationSeconds,
        autoSubmitted,
      },
    });

    await tx.examAssignment.update({
      where: { id: attempt.assignmentId },
      data: { status: AssignmentStatus.COMPLETED },
    });

    await logAudit(
      {
        actorId: studentId,
        actorRole: "STUDENT",
        action: autoSubmitted ? "EXAM_AUTO_SUBMITTED" : "EXAM_SUBMITTED",
        entityType: "ExamAttempt",
        entityId: attempt.id,
        newValue: {
          durationSeconds,
          autoSubmitted,
          submittedAt,
        },
        ipAddress,
      },
      tx
    );

    /*
     * Typed subjective answers become SubjectiveSubmission rows HERE, inside the
     * submit transaction and BEFORE grading.
     *
     * ORDER IS LOAD-BEARING. `evaluateAndCreateResult` computes the result's
     * isOfficial from `isAttemptSubjectiveReviewComplete`, which requires a
     * SubjectiveSubmission carrying a review for every subjective question.
     * Creating the submissions after this call would let the gate evaluate an
     * attempt that has no subjective submissions at all and publish an official
     * result for answers that were never graded.
     */
    const typed = await materialiseTypedSubmissions(tx, {
      attemptId,
      studentId,
      ipAddress,
    });

    const result = await evaluateAndCreateResult(attemptId, tx);

    return {
      success: true,
      alreadySubmitted: false,
      // Server-derived, so the route can describe the outcome accurately without
      // trusting anything the client sent.
      autoSubmitted,
      status: updatedAttempt.status,
      submittedAt: updatedAttempt.submittedAt,
      durationSeconds,
      // Surfaced so the student can be told honestly that some answers are still
      // awaiting review, rather than being shown a score that will change.
      pendingSubjectiveReview: typed.submissionIds.length,
      submissionIdsToEvaluate: typed.submissionIds.map((s) => s.submissionId),
      resultId: result.id,
      score: result.rawMarks,
      percentage: result.percentage,
      grade: result.grade,
      passed: result.passed,
    };
  });

  // Advisory-only auto-AI evaluation on submit when enabled in system settings
  // (defaulting ON when OmniRoute credentials are configured unless explicitly disabled).
  // Never blocks or fails student submission, and never publishes official marks.
  if (outcome.submissionIdsToEvaluate.length > 0) {
    try {
      const rulesSetting = await prisma.systemSetting?.findUnique({
        where: { key: "DEFAULT_EXAM_RULES" },
      });
      const rules = (rulesSetting?.value as Record<string, unknown> | null) ?? null;
      const shouldAutoEvaluate =
        rules && "autoEvaluateSubjective" in rules
          ? rules.autoEvaluateSubjective === true
          : Boolean(process.env.OMNIROUTE_API_KEY);

      if (shouldAutoEvaluate) {
        const signal =
          typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(46_000)
            : undefined;
        await Promise.race([
          subjectiveEvaluationService.evaluateTypedBatchDirect(
            outcome.submissionIdsToEvaluate,
            { signal }
          ),
          new Promise((resolve) => setTimeout(resolve, 47_000)),
        ]);
      }
    } catch (err) {
      console.error("Auto-AI evaluation on submit skipped/failed:", err);
    }
  }

  const { submissionIdsToEvaluate: _ignored, ...publicOutcome } = outcome;
  return publicOutcome;
}
