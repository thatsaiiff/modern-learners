import { NextRequest, NextResponse } from "next/server";
import { SubmissionFormat } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { materialiseTypedSubmissions } from "@/lib/services/typed-submission.service";
import {
  closeSkippedSubjectiveQuestions,
  evaluateAndAutoReviewSubmission,
} from "@/lib/services/auto-evaluation.service";
import { subjectiveEvaluationService } from "@/lib/services/subjective-evaluation.service";
import { evaluateAndCreateResult } from "@/lib/services/grading.service";
import { AI_RATE_LIMIT_USER_MESSAGE, isRateLimitError } from "@/lib/ai/errors";

export const maxDuration = 60;

const REQUEST_BUDGET_MS = 45_000;

/**
 * One-by-one AI evaluation endpoint for unreviewed, unevaluated subjective
 * submissions belonging to a single Result.
 *
 * Also supports `forceReevaluate: true` with `autoReview: false` (or `suggestOnly: true`)
 * to generate fresh `AIEvaluation` proposals on an already-finalized result WITHOUT
 * modifying `TeacherEvaluationReview` or `Result.rawMarks`.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestAbort = new AbortController();
  const requestTimer = setTimeout(() => {
    requestAbort.abort(new Error("Request time budget reached"));
  }, REQUEST_BUDGET_MS);

  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    let limit = 1;
    let autoReview = false;
    let forceReevaluate = false;
    const skipIds = new Set<string>();
    try {
      const contentType = req.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = (await req.json()) as {
          limit?: unknown;
          autoReview?: unknown;
          forceReevaluate?: unknown;
          suggestOnly?: unknown;
          skipSubmissionIds?: unknown;
        };
        if (typeof body?.limit === "number" && body.limit >= 1 && body.limit <= 10) {
          limit = Math.floor(body.limit);
        }
        if (typeof body?.forceReevaluate === "boolean") {
          forceReevaluate = body.forceReevaluate;
        }
        if (body?.suggestOnly === true) {
          forceReevaluate = true;
          autoReview = false;
        } else if (typeof body?.autoReview === "boolean") {
          autoReview = forceReevaluate ? false : body.autoReview;
        }
        if (Array.isArray(body?.skipSubmissionIds)) {
          for (const id of body.skipSubmissionIds) {
            if (typeof id === "string" && id.trim().length > 0) {
              skipIds.add(id.trim());
            }
          }
        }
      }
    } catch {
      // Optional body — keep defaults for callers with empty POST bodies
    }

    const { id: resultId } = await params;
    const result = await prisma.result.findUnique({
      where: { id: resultId },
      select: {
        id: true,
        attemptId: true,
        studentId: true,
        attempt: {
          select: {
            subjectiveSubmissions: {
              select: {
                id: true,
                submissionFormat: true,
                typedContent: true,
                aiEvaluations: { select: { id: true }, take: 1 },
                teacherReviews: { select: { id: true }, take: 1 },
              },
            },
          },
        },
      },
    });

    if (!result || !result.attempt) {
      return NextResponse.json({ success: false, error: "Result not found" }, { status: 404 });
    }

    let submissions = result.attempt.subjectiveSubmissions;

    // Backfill typed submissions cleanly ONLY when an already-submitted pre-fix attempt had none recorded
    if (
      submissions.length === 0 &&
      result.attemptId &&
      result.studentId &&
      typeof prisma.subjectiveSubmission?.findMany === "function"
    ) {
      await materialiseTypedSubmissions(prisma, {
        attemptId: result.attemptId,
        studentId: result.studentId,
      });
      submissions = await prisma.subjectiveSubmission.findMany({
        where: { attemptId: result.attemptId },
        select: {
          id: true,
          submissionFormat: true,
          typedContent: true,
          aiEvaluations: { select: { id: true }, take: 1 },
          teacherReviews: { select: { id: true }, take: 1 },
        },
      });
    }

    let evaluatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let rateLimited = false;
    const evaluatedSubmissionIds: string[] = [];
    const failedSubmissionIds: string[] = [];
    const errors: Array<{ submissionId: string; error: string; code?: string }> = [];

    const pendingTargets: Array<{
      id: string;
      submissionFormat: SubmissionFormat;
      needsAi: boolean;
      needsReview: boolean;
    }> = [];

    for (const sub of submissions) {
      const hasAi = sub.aiEvaluations.length > 0;
      const hasReview = sub.teacherReviews.length > 0;

      if (forceReevaluate) {
        if (
          sub.submissionFormat === SubmissionFormat.TYPED_TEXT &&
          (sub.typedContent || "").trim().length > 0
        ) {
          pendingTargets.push({
            id: sub.id,
            submissionFormat: sub.submissionFormat,
            needsAi: true,
            needsReview: false,
          });
        } else if (
          sub.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT &&
          !hasAi
        ) {
          pendingTargets.push({
            id: sub.id,
            submissionFormat: sub.submissionFormat,
            needsAi: true,
            needsReview: false,
          });
        } else {
          skippedCount += 1;
        }
        continue;
      }

      if (hasReview || (hasAi && !autoReview)) {
        skippedCount += 1;
        continue;
      }

      if (
        sub.submissionFormat === SubmissionFormat.HANDWRITTEN_DOCUMENT ||
        sub.submissionFormat === SubmissionFormat.TYPED_TEXT
      ) {
        pendingTargets.push({
          id: sub.id,
          submissionFormat: sub.submissionFormat,
          needsAi: !hasAi,
          needsReview: autoReview && !hasReview,
        });
      } else {
        skippedCount += 1;
      }
    }

    const eligibleTargets = pendingTargets.filter((t) => !skipIds.has(t.id));
    const slice = eligibleTargets.slice(0, limit);
    const startMs = Date.now();
    const deadlineMs = startMs + REQUEST_BUDGET_MS;

    for (const target of slice) {
      if (requestAbort.signal.aborted || Date.now() + 8_000 > deadlineMs) {
        break;
      }
      try {
        if (forceReevaluate) {
          if (target.submissionFormat === SubmissionFormat.TYPED_TEXT) {
            await subjectiveEvaluationService.evaluateSubmissionDirect(target.id, {
              signal: requestAbort.signal,
              timeoutMs: 34_000,
            });
          } else {
            await evaluateAndAutoReviewSubmission(target.id, {
              autoReview: false,
              signal: requestAbort.signal,
              deadlineMs,
              timeoutMs: 34_000,
              skipResultRecalc: true,
            });
          }
        } else {
          await evaluateAndAutoReviewSubmission(target.id, {
            autoReview,
            signal: requestAbort.signal,
            deadlineMs,
            preferredReviewerId: admin.userId,
          });
        }
        evaluatedCount += 1;
        evaluatedSubmissionIds.push(target.id);
      } catch (err) {
        failedCount += 1;
        failedSubmissionIds.push(target.id);
        const hitRateLimit = isRateLimitError(err);
        if (hitRateLimit) rateLimited = true;
        errors.push({
          submissionId: target.id,
          error: hitRateLimit
            ? AI_RATE_LIMIT_USER_MESSAGE
            : err instanceof Error
              ? err.message
              : "Evaluation failed",
          ...(hitRateLimit ? { code: "AI_RATE_LIMITED" } : {}),
        });
      }
    }

    const remainingCount = Math.max(0, pendingTargets.length - evaluatedCount);
    const eligibleRemainingCount = Math.max(
      0,
      eligibleTargets.length - evaluatedCount - failedCount
    );

    if (autoReview && !forceReevaluate && result.attemptId) {
      if (remainingCount === 0 && failedCount === 0) {
        await closeSkippedSubjectiveQuestions(result.attemptId);
      }
      await evaluateAndCreateResult(result.attemptId);
    }

    const payload = {
      totalSubmissions: submissions.length,
      evaluatedCount,
      skippedCount,
      failedCount,
      remainingCount,
      eligibleRemainingCount,
      evaluatedSubmissionIds,
      failedSubmissionIds,
      rateLimited,
      ...(rateLimited ? { code: "AI_RATE_LIMITED" } : {}),
      errors,
    };

    if (rateLimited && evaluatedCount === 0) {
      return NextResponse.json(
        {
          success: false,
          code: "AI_RATE_LIMITED",
          error: AI_RATE_LIMIT_USER_MESSAGE,
          data: payload,
        },
        { status: 429 }
      );
    }

    return NextResponse.json({
      success: true,
      data: payload,
    });
  } catch (error) {
    console.error("POST /api/admin/results/[id]/evaluate-pending error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to run AI evaluation" },
      { status: 500 }
    );
  } finally {
    clearTimeout(requestTimer);
  }
}
