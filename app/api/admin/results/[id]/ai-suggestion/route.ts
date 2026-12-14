import { NextRequest, NextResponse } from "next/server";
import { TeacherReviewAction } from "@prisma/client";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { evaluateAndCreateResult } from "@/lib/services/grading.service";
import { logAudit } from "@/lib/services/audit.service";

export const maxDuration = 60;

/**
 * POST /api/admin/results/[id]/ai-suggestion
 *
 * Applies (`APPROVE`) or dismisses (`DISMISS`) pending AI re-evaluation mark
 * suggestions on an already-finalized/official result without unexpectedly
 * mutating the teacher's fixed result before explicit confirmation.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAdminSession();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    let decision: "APPROVE" | "DISMISS" | null = null;
    try {
      const body = (await req.json()) as { decision?: unknown };
      if (body?.decision === "APPROVE" || body?.decision === "DISMISS") {
        decision = body.decision;
      }
    } catch {
      // handled below
    }

    if (!decision) {
      return NextResponse.json(
        { success: false, error: "Invalid decision. Expected 'APPROVE' or 'DISMISS'." },
        { status: 400 }
      );
    }

    const { id: resultId } = await params;
    const result = await prisma.result.findUnique({
      where: { id: resultId },
      include: {
        attempt: {
          include: {
            subjectiveSubmissions: {
              include: {
                examQuestion: { select: { marks: true } },
                question: { select: { defaultMarks: true } },
                aiEvaluations: { orderBy: { createdAt: "desc" }, take: 1 },
                teacherReviews: { orderBy: { createdAt: "desc" }, take: 1 },
              },
            },
          },
        },
      },
    });

    if (!result || !result.attempt) {
      return NextResponse.json({ success: false, error: "Result not found" }, { status: 404 });
    }

    const ipAddress = req.headers.get("x-forwarded-for") || null;

    if (decision === "APPROVE") {
      const updatedResult = await prisma.$transaction(async (tx) => {
        for (const sub of result.attempt.subjectiveSubmissions) {
          const latestAiEval = sub.aiEvaluations[0];
          if (!latestAiEval) continue;

          const latestReview = sub.teacherReviews[0];
          const maxMarks =
            sub.examQuestion?.marks ??
            sub.question?.defaultMarks ??
            latestAiEval.maxMarks;
          const clampedMarks = Math.min(
            Math.max(0, parseFloat(latestAiEval.proposedMarks.toFixed(2))),
            Math.max(0.5, maxMarks)
          );

          const suggestions = Array.isArray(latestAiEval.improvementSuggestions)
            ? (latestAiEval.improvementSuggestions as unknown[]).filter(
                (item): item is string => typeof item === "string" && item.trim().length > 0
              )
            : [];
          const feedbackParts = [latestAiEval.positiveFeedback, ...suggestions].filter(
            (s): s is string => typeof s === "string" && s.trim().length > 0
          );

          if (latestReview) {
            await tx.teacherEvaluationReview.update({
              where: { id: latestReview.id },
              data: {
                reviewerId: admin.userId,
                aiEvaluationId: latestAiEval.id,
                action: TeacherReviewAction.APPROVED,
                officialMarks: clampedMarks,
                maxMarks: Math.max(0.5, maxMarks),
                marksModified: false,
                scoreDelta: 0,
                teacherNotes: "Approved AI re-evaluation suggestion.",
                feedbackToStudent: feedbackParts.join(" "),
                reviewedAt: new Date(),
              },
            });
          } else {
            await tx.teacherEvaluationReview.create({
              data: {
                submissionId: sub.id,
                aiEvaluationId: latestAiEval.id,
                reviewerId: admin.userId,
                action: TeacherReviewAction.APPROVED,
                officialMarks: clampedMarks,
                maxMarks: Math.max(0.5, maxMarks),
                marksModified: false,
                scoreDelta: 0,
                teacherNotes: "Approved AI re-evaluation suggestion.",
                feedbackToStudent: feedbackParts.join(" "),
                reviewedAt: new Date(),
              },
            });
          }
        }

        const recalculated = await evaluateAndCreateResult(result.attemptId, tx);

        await logAudit(
          {
            actorId: admin.userId,
            actorRole: admin.role,
            action: "RESULT_AI_SUGGESTION_APPROVED",
            entityType: "Result",
            entityId: result.id,
            oldValue: {
              rawMarks: result.rawMarks,
              percentage: result.percentage,
            },
            newValue: {
              rawMarks: recalculated.rawMarks,
              percentage: recalculated.percentage,
            },
            ipAddress,
          },
          tx
        );

        return recalculated;
      });

      return NextResponse.json({
        success: true,
        data: {
          decision,
          resultId: result.id,
          updatedResult: {
            rawMarks: updatedResult.rawMarks,
            maximumMarks: updatedResult.maximumMarks,
            percentage: updatedResult.percentage,
            grade: updatedResult.grade,
            isOfficial: updatedResult.isOfficial,
          },
        },
      });
    }

    // decision === "DISMISS": keep fixed marks and reviews untouched, only advance review timestamp past latest AI eval
    await prisma.$transaction(async (tx) => {
      for (const sub of result.attempt.subjectiveSubmissions) {
        const latestAiEval = sub.aiEvaluations[0];
        const latestReview = sub.teacherReviews[0];
        if (!latestAiEval || !latestReview) continue;

        if (latestAiEval.createdAt.getTime() > latestReview.reviewedAt.getTime()) {
          await tx.teacherEvaluationReview.update({
            where: { id: latestReview.id },
            data: {
              reviewedAt: new Date(Math.max(Date.now(), latestAiEval.createdAt.getTime() + 1)),
            },
          });
        }
      }

      await logAudit(
        {
          actorId: admin.userId,
          actorRole: admin.role,
          action: "RESULT_AI_SUGGESTION_DISMISSED",
          entityType: "Result",
          entityId: result.id,
          oldValue: { rawMarks: result.rawMarks },
          newValue: { rawMarks: result.rawMarks, keptFixed: true },
          ipAddress,
        },
        tx
      );
    });

    return NextResponse.json({
      success: true,
      data: {
        decision,
        resultId: result.id,
        updatedResult: {
          rawMarks: result.rawMarks,
          maximumMarks: result.maximumMarks,
          percentage: result.percentage,
          grade: result.grade,
          isOfficial: result.isOfficial,
        },
      },
    });
  } catch (error) {
    console.error("POST /api/admin/results/[id]/ai-suggestion error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to process AI suggestion decision" },
      { status: 500 }
    );
  }
}
