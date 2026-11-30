import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getStudentSession } from "@/lib/auth/session";

export async function GET() {
  try {
    const student = await getStudentSession();
    if (!student) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const results = await prisma.result.findMany({
      where: { studentId: student.studentId },
      include: {
        exam: {
          include: { subject: true, class: true, chapter: true },
        },
        attempt: {
          include: {
            subjectiveSubmissions: {
              include: {
                aiEvaluations: {
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  select: { proposedMarks: true },
                },
                teacherReviews: {
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  select: { action: true, officialMarks: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = results.map((r) => {
      const subs = r.attempt.subjectiveSubmissions ?? [];
      const unreviewedWithAi = subs.filter(
        (s) => s.teacherReviews.length === 0 && s.aiEvaluations.length > 0
      );
      const aiDraftBonus = unreviewedWithAi.reduce(
        (sum, s) => sum + (s.aiEvaluations[0]?.proposedMarks ?? 0),
        0
      );
      const hasAiDraft = !r.isOfficial && unreviewedWithAi.length > 0;
      const aiDraftRawMarks = hasAiDraft
        ? parseFloat(Math.min(r.maximumMarks, r.rawMarks + aiDraftBonus).toFixed(2))
        : null;
      const aiDraftPercentage =
        aiDraftRawMarks !== null
          ? parseFloat(((aiDraftRawMarks / Math.max(1, r.maximumMarks)) * 100).toFixed(2))
          : null;

      return {
        id: r.id,
        examId: r.examId,
        examTitle: r.exam.title,
        subjectName: r.exam.subject.name,
        className: r.exam.class.name,
        chapterName: r.exam.chapter?.name || null,
        rawMarks: r.rawMarks,
        maximumMarks: r.maximumMarks,
        percentage: r.percentage,
        grade: r.grade,
        performanceLabel: r.performanceLabel,
        passed: r.passed,
        attemptNumber: r.attempt.attemptNumber,
        isOfficial: r.isOfficial,
        status: r.status,
        correctionReason: r.correctionReason,
        submittedAt: r.attempt.submittedAt,
        createdAt: r.createdAt,
        aiDraftRawMarks,
        aiDraftPercentage,
      };
    });

    return NextResponse.json({
      success: true,
      results: formatted,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("GET /api/student/results error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch student results" },
      { status: 500 }
    );
  }
}
