"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  FileText,
  ArrowLeft,
  Plus,
  Copy,
  Archive,
  Check,
  Calendar,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface QuestionOptionItem {
  id: string;
  text: string;
  correct?: boolean;
}

interface PaperQuestionItem {
  id: string;
  orderNumber: number;
  marks: number;
  questionSnapshot: {
    customId?: string;
    type?: string;
    topic?: string;
    difficulty?: string;
    question?: { text: string; image?: { src: string; alt?: string } };
    options?: QuestionOptionItem[];
    correctAnswer?: unknown;
    explanation?: string | null;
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
  };
}

interface QuestionPaperDetail {
  id: string;
  paperCode: string;
  title: string;
  description: string | null;
  instructions: string | null;
  class: { classNumber: number; name: string };
  subject: { name: string; code: string };
  chapter: string | null;
  topic: string | null;
  totalQuestions: number;
  totalMarks: number;
  sourceType: string;
  status: string;
  createdAt: string;
  paperQuestions: PaperQuestionItem[];
  exams: Array<{
    id: string;
    title: string;
    class: { name: string };
    status: string;
    createdAt: string;
    _count: { assignments: number; attempts: number };
  }>;
}

export default function QuestionPaperDetailPage() {
  const toast = useToast();
  const params = useParams();
  const router = useRouter();
  const paperId = params.id as string;

  const [paper, setPaper] = useState<QuestionPaperDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPaper = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`/api/papers/${paperId}`);
      const data = await res.json();
      if (data.success) {
        setPaper(data.paper);
      } else {
        setErrorMsg(data.error || "Question paper not found.");
      }
    } catch {
      setErrorMsg("Network error loading question paper.");
    } finally {
      setIsLoading(false);
    }
  }, [paperId]);

  useEffect(() => {
    loadPaper();
  }, [loadPaper]);

  const handleDuplicate = async () => {
    if (!paper) return;
    try {
      const res = await fetch(`/api/papers/${paper.id}/duplicate`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        toast.success("Paper duplicated");
        router.push(`/admin/papers/${data.paper.id}`);
      } else {
        toast.error("Could not duplicate", data.error || "Please try again.");
      }
    } catch {
      toast.error("Network error", "Check your connection and try again.");
    }
  };

  const handleArchive = async () => {
    if (!paper || !confirm(`Archive Question Paper ${paper.paperCode}?`)) return;
    try {
      const res = await fetch(`/api/papers/${paper.id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        toast.success("Paper archived");
        router.push("/admin/papers");
      } else {
        toast.error("Could not archive", data.error || "Please try again.");
      }
    } catch {
      toast.error("Network error", "Check your connection and try again.");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
        <div className="h-10 w-10 border-4 border-brand-600 border-t-transparent rounded-pill animate-spin" />
        <p className="text-body-sm font-semibold text-ink-500">Loading question paper...</p>
      </div>
    );
  }

  if (errorMsg || !paper) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 bg-surface-raised rounded-panel border border-danger-border text-center space-y-4">
        <h3 className="font-bold text-body-md text-ink-900">Question Paper Unavailable</h3>
        <p className="text-body-sm text-ink-500">{errorMsg}</p>
        <Link href="/admin/papers">
          <Button size="sm" variant="outline">
            Back to Question Papers Library
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Breadcrumb */}
      <div>
        <Link
          href="/admin/papers"
          className="inline-flex items-center text-body-sm font-semibold text-ink-500 hover:text-ink-900 transition mb-3"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back to Question Papers Library
        </Link>
      </div>

      {/* Hero Card */}
      <div className="rounded-panel bg-surface-raised border border-ink-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="h-14 w-14 rounded-panel bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center font-bold text-title shrink-0">
            <FileText className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="font-mono text-body font-black text-brand-700 tabular-nums">
                {paper.paperCode}
              </span>
              <Badge variant="info">Class {paper.class.classNumber}</Badge>
              <Badge variant="default">{paper.subject.name}</Badge>
              <Badge variant="outline">{paper.sourceType}</Badge>
            </div>
            <h2 className="text-title sm:text-title-lg font-black text-ink-900 leading-tight">
              {paper.title}
            </h2>
            <p className="text-body-sm text-ink-500">
              {paper.totalQuestions} Questions • {paper.totalMarks} Total Marks
              {paper.chapter && ` • Chapter: ${paper.chapter}`}
            </p>
          </div>
        </div>

        {/* Paper Actions */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link href={`/admin/papers/${paper.id}/create-exam`}>
            <Button size="sm" className="space-x-1.5 bg-brand-600 hover:bg-brand-700 font-bold">
              <Plus className="h-4 w-4" />
              <span>Create Exam from Paper</span>
            </Button>
          </Link>
          <Button size="sm" variant="outline" onClick={handleDuplicate} className="space-x-1 text-body-sm">
            <Copy className="h-3.5 w-3.5 text-ink-500" />
            <span>Duplicate</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleArchive}
            className="space-x-1 text-body-sm text-danger-fg hover:bg-danger-bg"
          >
            <Archive className="h-3.5 w-3.5" />
            <span>Archive</span>
          </Button>
        </div>
      </div>

      {/* Description / Topic Comment */}
      {paper.description && (
        <Card className="bg-surface-sunken/70 border-ink-200/80">
          <CardContent className="p-4 text-body-sm text-ink-700 leading-relaxed">
            <strong className="block text-body-sm font-bold text-ink-900 uppercase tracking-wider mb-1">
              Paper Overview & Coverage
            </strong>
            {paper.description}
          </CardContent>
        </Card>
      )}

      {/* Questions List */}
      <Card>
        <CardHeader className="p-5 border-b border-ink-100 flex flex-row items-center justify-between">
          <CardTitle className="text-body-md font-bold flex items-center">
            <Layers className="h-4 w-4 mr-2 text-brand-600" />
            Questions in this Paper ({paper.paperQuestions.length})
          </CardTitle>
          <span className="text-body-sm text-ink-400 font-mono">Total {paper.totalMarks} Marks</span>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          {paper.paperQuestions.map((pq, idx) => {
            const snap = pq.questionSnapshot;
            return (
              <div
                key={pq.id}
                className="p-4 sm:p-5 rounded-panel border border-ink-200 bg-surface-raised text-body-sm space-y-3 shadow-raised"
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-body text-ink-900">Q{idx + 1}.</span>
                    <span className="font-mono text-body-sm font-semibold text-brand-600">
                      {snap?.customId || `Q-${idx + 1}`}
                    </span>
                    <Badge variant="default">{snap?.type?.toUpperCase()}</Badge>
                    {snap?.difficulty && (
                      <Badge variant="outline">{snap.difficulty.toUpperCase()}</Badge>
                    )}
                    {snap?.topic && <Badge variant="info">{snap.topic}</Badge>}
                  </div>
                  <span className="font-bold text-ink-900">
                    {pq.marks} mark{pq.marks === 1 ? "" : "s"}
                  </span>
                </div>

                {/* Question Text */}
                <div
                  className="text-body sm:text-body-md text-ink-900 font-medium leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: snap?.question?.text || "" }}
                />

                {/* Options with correct answer marked */}
                {snap?.options && snap.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {snap.options.map((opt) => (
                      <div
                        key={opt.id}
                        className={`p-2.5 rounded-control border text-body-sm flex items-center justify-between ${
                          opt.correct
                            ? "bg-success-bg border-success-border text-success-fg font-semibold"
                            : "bg-surface-sunken border-ink-200 text-ink-700"
                        }`}
                      >
                        <span>
                          <strong>{opt.id}.</strong> {opt.text}
                        </span>
                        {opt.correct && (
                          <span className="text-label uppercase font-bold text-success-fg flex items-center">
                            <Check className="h-3 w-3 mr-0.5" /> Correct
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* True/False or Numerical Answer */}
                {snap?.type === "true_false" && (
                  <div className="p-2.5 rounded-control bg-success-bg border border-success-border text-success-fg font-semibold">
                    Correct Answer: {snap.correctAnswer ? "TRUE" : "FALSE"}
                  </div>
                )}

                {snap?.type === "numerical" && (
                  <div className="p-2.5 rounded-control bg-success-bg border border-success-border text-success-fg font-semibold">
                    Correct Value: {typeof snap?.correctAnswer === "object" && snap?.correctAnswer !== null && "value" in snap.correctAnswer ? String((snap.correctAnswer as { value?: unknown }).value) : String(snap?.correctAnswer || "")}{" "}
                    {typeof snap?.correctAnswer === "object" && snap?.correctAnswer !== null && "unit" in snap.correctAnswer ? String((snap.correctAnswer as { unit?: unknown }).unit) : ""}
                  </div>
                )}

                {/* Answer / Marking Scheme (Rubric Criteria & Expected Key) */}
                {(() => {
                  const criteria = snap?.evaluation?.rubric?.criteria ?? snap?.rubric?.criteria ?? [];
                  const hasCriteria = Array.isArray(criteria) && criteria.length > 0;
                  const isSubjectiveType = snap?.type === "short_answer" || snap?.type === "long_answer";
                  const showScalarAnswer =
                    snap?.type === "fill_in_blank" || (isSubjectiveType && snap?.correctAnswer !== undefined && snap?.correctAnswer !== null);

                  if (!hasCriteria && !showScalarAnswer) return null;
                  return (
                    <div className="p-3 rounded-control bg-brand-50/70 border border-brand-200 text-body-sm space-y-2">
                      <p className="text-label font-bold uppercase tracking-wider text-brand-700">
                        Marking Scheme &amp; Model Criteria
                      </p>
                      {showScalarAnswer && (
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
                  <div className="p-2.5 rounded-control bg-surface-sunken border border-ink-200 text-ink-500 text-body-sm">
                    <strong>Explanation:</strong> {snap.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Past Exams Created from this Paper */}
      {paper.exams && paper.exams.length > 0 && (
        <Card>
          <CardHeader className="p-4 sm:p-5 border-b border-ink-100">
            <CardTitle className="text-body-md font-bold flex items-center">
              <Calendar className="h-4 w-4 mr-2 text-brand-600" />
              Exams Created from this Question Paper ({paper.exams.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-ink-100">
              {paper.exams.map((ex) => (
                <div key={ex.id} className="p-4 flex items-center justify-between text-body-sm">
                  <div>
                    <h4 className="font-bold text-ink-900 text-body">{ex.title}</h4>
                    <p className="text-ink-500 mt-0.5">
                      {ex.class.name} • Created on {new Date(ex.createdAt).toLocaleDateString()} • {ex._count.assignments} assigned students
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Badge variant={ex.status === "ACTIVE" ? "success" : "default"}>{ex.status}</Badge>
                    <Link href={`/admin/exams/${ex.id}`}>
                      <Button size="sm" variant="outline" className="text-body-sm h-8">
                        View Exam
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
