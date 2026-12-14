import { NextRequest, NextResponse } from "next/server";
import { EvaluationJobStatus, SubmissionFormat } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth/session";
import {
  getPendingEvaluationQueue,
  type EvaluationQueueItem,
} from "@/lib/services/evaluation-queue.service";
import { evaluateAndAutoReviewSubmission } from "@/lib/services/auto-evaluation.service";
import { AI_RATE_LIMIT_USER_MESSAGE, isRateLimitError } from "@/lib/ai/errors";

export const maxDuration = 60;

const REQUEST_BUDGET_MS = 45_000;
const RECENT_FAILURE_WINDOW_MS = 5 * 60_000;

/**
 * Prioritizes ready items (TYPED_TEXT or already-extracted handwritten items without
 * recent failures) ahead of unextracted HANDWRITTEN_DOCUMENT items so a single slow
 * OCR item cannot head-of-line block the rest of the pending queue.
 */
async function prioritizePendingItems(
  items: EvaluationQueueItem[]
): Promise<EvaluationQueueItem[]> {
  if (
    items.length <= 1 ||
    typeof prisma.subjectiveSubmission?.findMany !== "function"
  ) {
    return items;
  }

  const metaRows = await prisma.subjectiveSubmission.findMany({
    where: { id: { in: items.map((i) => i.submissionId) } },
    select: {
      id: true,
      submissionFormat: true,
      documents: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { structuredExtraction: true },
      },
      evaluationJobs: {
        orderBy: { queuedAt: "desc" },
        take: 1,
        select: { status: true, queuedAt: true },
      },
    },
  });

  const metaById = new Map(metaRows.map((row) => [row.id, row]));
  const recentCutoffMs = Date.now() - RECENT_FAILURE_WINDOW_MS;

  const getTier = (item: EvaluationQueueItem): number => {
    const meta = metaById.get(item.submissionId);
    if (!meta) return 0;

    const isReadyFormat =
      meta.submissionFormat !== SubmissionFormat.HANDWRITTEN_DOCUMENT ||
      Boolean(meta.documents[0]?.structuredExtraction);

    const latestJob = meta.evaluationJobs[0];
    const hasRecentIssue =
      latestJob &&
      latestJob.queuedAt.getTime() >= recentCutoffMs &&
      (latestJob.status === EvaluationJobStatus.FAILED ||
        latestJob.status === EvaluationJobStatus.FAILED_VALIDATION ||
        latestJob.status === EvaluationJobStatus.PROCESSING);

    if (isReadyFormat && !hasRecentIssue) return 0;
    if (isReadyFormat) return 1;
    if (!hasRecentIssue) return 2;
    return 3;
  };

  return items
    .map((item, idx) => ({ item, idx, tier: getTier(item) }))
    .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : a.idx - b.idx))
    .map((entry) => entry.item);
}

/**
 * POST /api/admin/evaluations/process-pending
 *
 * Evaluates pending subjective submissions strictly ONE BY ONE (default 1 per
 * request, bounded inside a 45s request AbortSignal), persisting each AI
 * evaluation and optional auto-review immediately in DB.
 */
export async function POST(req: NextRequest) {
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
    let autoReview = true;
    let targetSubmissionId: string | undefined;
    const skipIds = new Set<string>();
    try {
      const contentType = req.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = (await req.json()) as {
          limit?: unknown;
          autoReview?: unknown;
          targetSubmissionId?: unknown;
          skipSubmissionIds?: unknown;
        };
        if (typeof body?.limit === "number" && body.limit >= 1 && body.limit <= 5) {
          limit = Math.floor(body.limit);
        }
        if (typeof body?.autoReview === "boolean") {
          autoReview = body.autoReview;
        }
        if (
          typeof body?.targetSubmissionId === "string" &&
          body.targetSubmissionId.trim().length > 0
        ) {
          targetSubmissionId = body.targetSubmissionId.trim();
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
      // Optional body
    }

    const queue = await getPendingEvaluationQueue();
    const pendingItems = queue.filter((item) => !item.hasAIProposal);

    let eligibleItems: EvaluationQueueItem[];
    let targets: EvaluationQueueItem[];

    if (targetSubmissionId) {
      const target = pendingItems.find(
        (item) => item.submissionId === targetSubmissionId
      );
      eligibleItems = pendingItems;
      targets = target ? [target] : [];
    } else {
      eligibleItems = pendingItems.filter(
        (item) => !skipIds.has(item.submissionId)
      );
      const prioritized = await prioritizePendingItems(eligibleItems);
      targets = prioritized.slice(0, limit);
    }

    let evaluatedCount = 0;
    let failedCount = 0;
    let rateLimited = false;
    const attemptedSubmissionIds: string[] = [];
    const evaluatedSubmissionIds: string[] = [];
    const failedSubmissionIds: string[] = [];
    const errors: Array<{ submissionId: string; error: string; code?: string }> = [];
    const startMs = Date.now();
    const deadlineMs = startMs + REQUEST_BUDGET_MS;

    for (const item of targets) {
      if (requestAbort.signal.aborted || Date.now() + 8_000 > deadlineMs) {
        break;
      }
      attemptedSubmissionIds.push(item.submissionId);
      try {
        await evaluateAndAutoReviewSubmission(item.submissionId, {
          autoReview,
          signal: requestAbort.signal,
          deadlineMs,
          timeoutMs: 34_000,
        });
        evaluatedCount += 1;
        evaluatedSubmissionIds.push(item.submissionId);
      } catch (err) {
        failedCount += 1;
        failedSubmissionIds.push(item.submissionId);
        const hitRateLimit = isRateLimitError(err);
        if (hitRateLimit) rateLimited = true;
        errors.push({
          submissionId: item.submissionId,
          error: hitRateLimit
            ? AI_RATE_LIMIT_USER_MESSAGE
            : err instanceof Error
              ? err.message
              : "Evaluation failed",
          ...(hitRateLimit ? { code: "AI_RATE_LIMITED" } : {}),
        });
      }
    }

    const remainingCount = Math.max(0, pendingItems.length - evaluatedCount);
    const eligibleRemainingCount = Math.max(
      0,
      eligibleItems.length - evaluatedCount - failedCount
    );

    const payload = {
      queuedTotal: queue.length,
      pendingTotal: pendingItems.length,
      attemptedCount: attemptedSubmissionIds.length,
      evaluatedCount,
      processedCount: evaluatedCount,
      failedCount,
      remainingCount,
      eligibleRemainingCount,
      attemptedSubmissionIds,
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
  } catch (error: unknown) {
    const err = error as Error;
    console.error("POST /api/admin/evaluations/process-pending error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to process pending evaluations" },
      { status: 500 }
    );
  } finally {
    clearTimeout(requestTimer);
  }
}
