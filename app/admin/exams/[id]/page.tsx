import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth/session";
import {
  ArrowLeft,
  FileText,
  Clock,
  Award,
  Layers,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface SnapshotOption {
  id: string;
  text: string;
  correct: boolean;
}

interface QuestionSnapshot {
  customId?: string;
  type?: string;
  difficulty?: string;
  marks?: number;
  question?: { text?: string };
  options?: SnapshotOption[];
  correctAnswer?: string | boolean | number | string[] | { value?: number; unit?: string };
  explanation?: string;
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
}

export default async function ExamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await getAdminSession();
  if (!admin) {
    redirect("/auth/admin-login");
  }

  const { id } = await params;
  const exam = await prisma.exam.findUnique({
    where: { id },
    include: {
      class: true,
      subject: true,
      chapter: true,
      gradingRules: {
        orderBy: { displayOrder: "asc" },
      },
      examQuestions: {
        orderBy: { orderNumber: "asc" },
      },
      _count: {
        select: {
          assignments: true,
          attempts: true,
        },
      },
    },
  });

  if (!exam) {
    notFound();
  }

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb */}
      <div>
        <Link
          href="/admin/exams"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Exams
        </Link>
      </div>

      {/* Header Banner */}
      <div className="rounded-panel bg-surface-raised border border-ink-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="h-14 w-14 rounded-panel bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center font-bold">
            <FileText className="h-8 w-8" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-title sm:text-title-lg font-extrabold text-ink-900">{exam.title}</h2>
              <Badge variant="info">Class {exam.class.classNumber}</Badge>
              <Badge variant="default">{exam.status}</Badge>
            </div>
            <p className="text-body-sm text-ink-500 mt-1">
              Subject: <strong className="text-ink-700">{exam.subject.name}</strong>
              {exam.chapter && ` • Chapter: ${exam.chapter.name}`} • Format:{" "}
              <span className="font-mono text-brand-600">v{exam.formatVersion}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2 shrink-0">
          <Link href={`/admin/exams/${exam.id}/assign`}>
            <Button size="sm" className="space-x-1.5 bg-brand-600 hover:bg-brand-700">
              <Users className="h-4 w-4" />
              <span>
                {exam._count.assignments > 0
                  ? `Manage Eligibility (${exam._count.assignments})`
                  : "Assign Exam to Class"}
              </span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Exam Parameters Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Total Questions
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-extrabold text-ink-900">
              {exam.examQuestions.length}
            </div>
            <p className="text-body-sm text-ink-400">Snapshotted Qs</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Total Marks
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-extrabold text-ink-900">{exam.totalMarks}</div>
            <p className="text-body-sm text-ink-400">Passing: {exam.passingPercentage}%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Duration
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-extrabold text-ink-900 flex items-center">
              <Clock className="h-5 w-5 mr-1.5 text-brand-600" />
              {exam.durationMinutes}m
            </div>
            <p className="text-body-sm text-ink-400">Authoritative timer</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <span className="text-body-sm font-semibold text-ink-500 uppercase tracking-wider">
              Negative Marking
            </span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-title-lg font-extrabold text-ink-900">
              {exam.negativeMarkingEnabled ? `-${exam.negativeMarkValue}` : "None"}
            </div>
            <p className="text-body-sm text-ink-400">Per wrong answer</p>
          </CardContent>
        </Card>
      </div>

      {/* Snapshotted Questions List */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body-md font-bold flex items-center">
            <Layers className="h-4 w-4 mr-2 text-brand-600" />
            Immutable Question Snapshots ({exam.examQuestions.length})
          </CardTitle>
          <span className="text-body-sm text-ink-400">
            Snapshotted on {new Date(exam.createdAt).toLocaleDateString()}
          </span>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          {exam.examQuestions.map((eq, idx) => {
            const snap = eq.questionSnapshot as unknown as QuestionSnapshot;
            return (
              <div
                key={eq.id}
                className="p-4 rounded-control border border-ink-200 bg-surface-raised text-body-sm space-y-2 shadow-raised"
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-ink-900 text-body">Q{idx + 1}.</span>
                    <span className="font-mono text-body-sm font-semibold text-brand-600">
                      {snap?.customId || "Q-" + eq.id.slice(0, 8)}
                    </span>
                    <Badge variant="default">{snap?.type?.toUpperCase()}</Badge>
                    {snap?.difficulty && (
                      <Badge variant="outline">{snap.difficulty.toUpperCase()}</Badge>
                    )}
                  </div>
                  <span className="font-bold text-ink-900">
                    {eq.marks} mark{eq.marks === 1 ? "" : "s"}
                  </span>
                </div>

                {/* Question Text (Sanitized) */}
                <div
                  className="text-ink-900 font-medium text-body pt-1"
                  dangerouslySetInnerHTML={{ __html: snap?.question?.text || "" }}
                />

                {/* Options List */}
                {snap?.options && snap.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                    {snap.options.map((opt) => (
                      <div
                        key={opt.id}
                        className={`p-2.5 rounded-base border text-body-sm flex items-center justify-between ${
                          opt.correct
                            ? "bg-success-bg/80 border-success-border text-success-fg font-semibold"
                            : "bg-surface-sunken border-ink-200 text-ink-700"
                        }`}
                      >
                        <span>
                          <strong>{opt.id}.</strong> {opt.text}
                        </span>
                        {opt.correct && (
                          <span className="text-label uppercase font-bold text-success-fg shrink-0">
                            ✓ Correct
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* True/False or Numerical Answer */}
                {snap?.type === "true_false" && (
                  <div className="p-2.5 rounded-base bg-success-bg border border-success-border text-success-fg font-semibold">
                    Correct Answer: {snap.correctAnswer ? "TRUE" : "FALSE"}
                  </div>
                )}

                {snap?.type === "numerical" && (
                  <div className="p-2.5 rounded-base bg-success-bg border border-success-border text-success-fg font-semibold">
                    Correct Value: {typeof snap?.correctAnswer === "object" && snap?.correctAnswer !== null && "value" in snap.correctAnswer ? snap.correctAnswer.value : String(snap?.correctAnswer || "")}{" "}
                    {typeof snap?.correctAnswer === "object" && snap?.correctAnswer !== null && "unit" in snap.correctAnswer ? snap.correctAnswer.unit : ""}
                  </div>
                )}

                {/* Marking Scheme Criteria */}
                {(() => {
                  const criteria = snap?.evaluation?.rubric?.criteria ?? snap?.rubric?.criteria ?? [];
                  const hasCriteria = Array.isArray(criteria) && criteria.length > 0;
                  const isSubjectiveType = snap?.type === "short_answer" || snap?.type === "long_answer";
                  const showScalar =
                    snap?.type === "fill_in_blank" ||
                    (isSubjectiveType && snap?.correctAnswer !== undefined && snap?.correctAnswer !== null);
                  if (!hasCriteria && !showScalar) return null;
                  return (
                    <div className="mt-2 p-2.5 rounded-base bg-brand-50/70 border border-brand-200 text-body-sm space-y-1.5">
                      <p className="text-label font-bold uppercase tracking-wider text-brand-700">
                        Marking Scheme &amp; Criteria
                      </p>
                      {showScalar && (
                        <p className="text-ink-900 font-semibold">
                          Expected Answer:{" "}
                          {Array.isArray(snap?.correctAnswer)
                            ? snap.correctAnswer.join(" / ")
                            : String(snap?.correctAnswer ?? "")}
                        </p>
                      )}
                      {hasCriteria && (
                        <ul className="space-y-1">
                          {criteria.map((c) => (
                            <li key={c.id} className="flex items-start justify-between gap-2 text-ink-800">
                              <span>• {c.title}</span>
                              <span className="font-mono font-bold text-brand-700 shrink-0">
                                {c.maxMarks}m
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}

                {/* Explanation */}
                {snap?.explanation && (
                  <div className="mt-2 p-2.5 rounded-base bg-surface-sunken border border-ink-200 text-ink-500 text-body-sm">
                    <strong>Explanation:</strong> {snap.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Grading Rules Card */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100">
          <CardTitle className="text-body-md font-bold flex items-center">
            <Award className="h-4 w-4 mr-2 text-warning-fg" />
            Grading Tiers Configuration
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {exam.gradingRules.map((rule) => (
              <div
                key={rule.id}
                className="p-3 rounded-control border border-ink-200 bg-surface-sunken text-center text-body-sm space-y-1"
              >
                <p className="font-mono font-bold text-ink-900">
                  {rule.minPercentage}% – {rule.maxPercentage}%
                </p>
                <p className="font-semibold text-brand-700">{rule.label}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
