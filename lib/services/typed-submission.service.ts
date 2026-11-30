import { Prisma, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { logAudit } from "@/lib/services/audit.service";
import {
  isTypedSubjectiveType,
  SUBJECTIVE_QUESTION_TYPES,
} from "./official-question-types";

/**
 * Typed subjective answers — the create path.
 *
 * WHY THIS FILE EXISTS
 *
 * The AI-01C typed evaluation engine has been complete and unused since it was
 * written. subjective-evaluation.service.ts states it is "the single shared
 * evaluation engine for BOTH AI-01C typed answers and AI-01I handwritten
 * answers", it reads `SubjectiveSubmission.typedContent`, and
 * teacher-review.service.ts carries an explicit typed branch that resolves a
 * reviewable evaluation for a submission with no extraction.
 *
 * What was missing was the front door: nothing ever created a `TYPED_TEXT`
 * SubjectiveSubmission. The only create path in the repository was the
 * handwritten upload route, which sets `HANDWRITTEN_DOCUMENT`. So the typed
 * engine, the typed review branch, and the typed provenance rules were all
 * unreachable from a student action.
 *
 * This module creates that record. It deliberately adds NO new evaluation
 * architecture: it produces the same `SubjectiveSubmission` the existing engine
 * already reads, so `EvaluationJob` -> `AIEvaluation` -> `TeacherEvaluationReview`
 * -> `evaluateAndCreateResult` all run unmodified.
 */

/**
 * Snapshot question types that require a typed subjective submission.
 *
 * `long_answer` was the historical gate type. `short_answer` is included because
 * a short answer that is AI-graded must be subject to exactly the same review
 * requirement as a long one; excluding it previously allowed a typed short answer
 * to be scored as an objective UNANSWERED with no review at all.
 *
 * Kept in step with result-eligibility.service.SUBJECTIVE_SNAPSHOT_TYPES.
 */
/*
 * Membership now comes from official-question-types.ts. This is the invariant
 * that matters most in the codebase: the set of types that get a TYPED_TEXT
 * submission and the set of types whose marks require review MUST be the same
 * set. If a type were gated for review without a submission path, a student's
 * typed answer would be published as an official zero with no evaluation and no
 * review. Both sides now read one declaration, so they cannot disagree.
 */
export { isTypedSubjectiveType, SUBJECTIVE_QUESTION_TYPES as TYPED_SUBJECTIVE_SNAPSHOT_TYPES };

/** Word count, matching how the handwritten pipeline records its own. */
function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
}

export interface CreateTypedSubmissionInput {
  attemptId: string;
  examQuestionId: string;
  typedContent: string;
  /** For the audit row. */
  actorId: string;
  ipAddress?: string | null;
}

/**
 * Creates or refreshes the TYPED_TEXT SubjectiveSubmission for one question.
 *
 * Idempotent: keyed on the existing `@@unique([attemptId, examQuestionId])`, so a
 * re-submission updates the existing row rather than creating a second one. That
 * matters because a second row would be a second, unreviewed answer to the same
 * question, and `evaluateAndCreateResult` resolves the review by finding the
 * first submission for the question.
 *
 * Never grades, never touches Result, and never creates an EvaluationJob. Job
 * creation is the worker's responsibility, deliberately not this function's.
 */
export async function upsertTypedSubmission(
  db: Prisma.TransactionClient | typeof prisma,
  input: CreateTypedSubmissionInput
): Promise<{ id: string; created: boolean }> {
  const typedContent = input.typedContent.trim();

  const existing = await db.subjectiveSubmission.findUnique({
    where: { attemptId_examQuestionId: { attemptId: input.attemptId, examQuestionId: input.examQuestionId } },
    select: { id: true, submissionFormat: true },
  });

  /*
   * A handwritten submission already exists for this question. Typed text must
   * NOT silently replace it: the student has already uploaded work, its
   * extraction and mapping are immutable audit records, and overwriting
   * `typedContent` would strand that provenance. The handwritten path owns this
   * question.
   */
  if (existing && existing.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT) {
    throw new Error(
      `Question ${input.examQuestionId} already has a handwritten submission. A typed answer cannot replace it.`
    );
  }

  const row = await db.subjectiveSubmission.upsert({
    where: {
      attemptId_examQuestionId: { attemptId: input.attemptId, examQuestionId: input.examQuestionId },
    },
    create: {
      attemptId: input.attemptId,
      examQuestionId: input.examQuestionId,
      submissionFormat: SubmissionFormat.TYPED_TEXT,
      typedContent,
      wordCount: countWords(typedContent),
    },
    update: {
      submissionFormat: SubmissionFormat.TYPED_TEXT,
      typedContent,
      wordCount: countWords(typedContent),
      // Stamped so a later reader can see the answer changed after a job may
      // already have been queued for it. The worker's stale check reads this.
      updatedAt: new Date(),
    },
    select: { id: true },
  });

  await logAudit(
    {
      actorId: input.actorId,
      actorRole: "STUDENT",
      action: existing ? "TYPED_SUBMISSION_UPDATED" : "TYPED_SUBMISSION_CREATED",
      entityType: "SubjectiveSubmission",
      entityId: row.id,
      // Values are deliberately not recorded: an audit log is readable by admins
      // and duplicating a student's answer text there would spread the student's
      // own words beyond the review surface that is entitled to them.
      newValue: { examQuestionId: input.examQuestionId, wordCount: countWords(typedContent) },
      ipAddress: input.ipAddress,
    },
    db
  );

  return { id: row.id, created: !existing };
}

export interface MaterialiseTypedSubmissionsResult {
  /** Submissions now awaiting evaluation, keyed by examQuestionId. */
  submissionIds: Array<{ examQuestionId: string; submissionId: string }>;
  /** Questions whose snapshot type is subjective but which had no answer text. */
  skipped: Array<{ examQuestionId: string; reason: "NO_ANSWER" | "NOT_SUBJECTIVE" }>;
}

/**
 * Creates a typed submission for every subjective question the student actually
 * answered, as part of attempt submission.
 *
 * Called INSIDE the submit transaction and BEFORE `evaluateAndCreateResult`, so
 * that the official-result gate observes the submissions and refuses to publish
 * a result whose subjective answers have not been reviewed.
 *
 * Ordering is load-bearing. Creating them afterwards would let
 * `evaluateAndCreateResult` compute `isOfficial: true` against an attempt with no
 * subjective submissions, and the result would then have to be corrected by hand.
 *
 * Questions with no answer text are skipped rather than stored as empty. An empty
 * submission is still a subjective submission and would still block officiality,
 * which would be a poor outcome for a question the student legitimately skipped.
 */
export async function materialiseTypedSubmissions(
  db: Prisma.TransactionClient | typeof prisma,
  input: {
    attemptId: string;
    studentId: string;
    ipAddress?: string | null;
  }
): Promise<MaterialiseTypedSubmissionsResult> {
  const attempt = await db.examAttempt.findUnique({
    where: { id: input.attemptId },
    select: {
      attemptQuestions: {
        select: { id: true, examQuestionId: true, questionId: true, questionSnapshot: true },
      },
    },
  });

  if (!attempt) {
    throw new Error("Attempt not found.");
  }

  const answers = await db.attemptAnswer.findMany({
    where: { attemptId: input.attemptId },
    select: { questionId: true, answerText: true },
  });

  // Authoritative answer lookup key, matching grading.service and the delivery
  // payload: examQuestionId, questionId, customId, or the attempt-question id.
  const answerByKey = new Map<string, string | null>();
  for (const answer of answers) {
    if (!answer.questionId) continue;
    answerByKey.set(answer.questionId, answer.answerText ?? null);
  }

  const submissionIds: Array<{ examQuestionId: string; submissionId: string }> = [];
  const skipped: MaterialiseTypedSubmissionsResult["skipped"] = [];

  for (const aq of attempt.attemptQuestions) {
    // Type is read from the FROZEN ATTEMPT SNAPSHOT, never from the client and
    // never inferred from the answer's shape. The snapshot is what the student
    // was shown.
    const snap = aq.questionSnapshot as { type?: unknown; customId?: unknown } | null;
    const snapshotType = snap?.type ?? null;
    if (!isTypedSubjectiveType(snapshotType)) continue;

    const customId = typeof snap?.customId === "string" ? snap.customId : null;
    const candidateKeys = [aq.examQuestionId, aq.questionId, customId, aq.id].filter(
      (k): k is string => typeof k === "string" && k.length > 0
    );

    let text: string | null = null;
    for (const key of candidateKeys) {
      const candidate = answerByKey.get(key);
      if (candidate !== undefined && candidate !== null) {
        text = candidate;
        break;
      }
    }
    const trimmed = text?.trim() ?? "";

    if (trimmed.length === 0) {
      skipped.push({ examQuestionId: aq.examQuestionId, reason: "NO_ANSWER" });
      continue;
    }

    const { id } = await upsertTypedSubmission(db, {
      attemptId: input.attemptId,
      examQuestionId: aq.examQuestionId,
      typedContent: trimmed,
      actorId: input.studentId,
      ipAddress: input.ipAddress,
    });
    submissionIds.push({ examQuestionId: aq.examQuestionId, submissionId: id });
  }

  return { submissionIds, skipped };
}