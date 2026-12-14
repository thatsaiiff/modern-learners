"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import {
  Sparkles,
  ArrowRight,
} from "lucide-react";

interface SyllabusOverview {
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  notUnderstoodTopics: number;
  completionPercent: number;
  nextSlot: {
    subjectName: string;
    topicTitle: string;
    startTime: string;
  } | null;
}

export function StudentCommandCenter({
  studentName: _studentName,
  completedExamsCount,
  openExamsCount,
}: {
  studentName: string;
  completedExamsCount: number;
  openExamsCount: number;
}) {
  const [overview, setOverview] = useState<SyllabusOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/student/syllabus")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.overview) return;
        setOverview(data.overview);
        requestAnimationFrame(() => {
          setAnimatedPct(data.overview.completionPercent ?? 0);
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalTopics = overview?.totalTopics ?? 0;
  const completedTopics = overview?.completedTopics ?? 0;
  const remainingTopics = Math.max(0, totalTopics - completedTopics);
  const doubtfulTopics = overview?.notUnderstoodTopics ?? 0;
  const pct = overview?.completionPercent ?? 0;

  return (
    <section
      aria-label="Learning Command Center"
      className="ml-glass-card rounded-panel p-5 sm:p-6"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Animated Syllabus & Performance Progress */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {/* Animated Circular Progress Ring */}
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
            <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-ink-200/60 dark:text-white/10"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="url(#ml-progress-grad)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={263.89}
                strokeDashoffset={263.89 - (263.89 * animatedPct) / 100}
                className="transition-all duration-1000 ease-out"
              />
              <defs>
                <linearGradient id="ml-progress-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-title font-extrabold tabular-nums text-ink-900">
                {loading ? "…" : `${pct}%`}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">
                Syllabus
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <p className="text-label font-bold uppercase tracking-wider text-ink-500">
              {loading
                ? "Syllabus Overview"
                : `${completedTopics} of ${totalTopics} topics completed${doubtfulTopics > 0 ? ` · ${doubtfulTopics} needs revision` : ""}`}
            </p>
            <h2 className="text-title-sm font-extrabold text-ink-900 sm:text-title">
              {remainingTopics > 0
                ? `${remainingTopics} syllabus ${remainingTopics === 1 ? "topic" : "topics"} left to master`
                : totalTopics > 0
                ? "All assigned syllabus topics completed!"
                : "Your study workspace is ready"}
            </h2>
            <p className="text-body-sm text-ink-500">
              {overview?.nextSlot
                ? `Up next: ${overview.nextSlot.subjectName} — ${overview.nextSlot.topicTitle}`
                : openExamsCount > 0
                ? `${openExamsCount} open ${openExamsCount === 1 ? "examination" : "examinations"} ready above.`
                : completedExamsCount > 0
                ? `${completedExamsCount} ${completedExamsCount === 1 ? "exam" : "exams"} completed. Keep practicing with AI Tutor.`
                : "Ask the AI Tutor for step-by-step explanations or open your Syllabus."}
            </p>
          </div>
        </div>

        {/* Right: Single Crisp Action */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/student/tutor"
            className={buttonClasses({ variant: "primary", size: "md", className: "ml-agentic-pulse gap-2 px-5" })}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Ask AI Tutor
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/student/syllabus"
            className={buttonClasses({ variant: "outline", size: "md" })}
          >
            Syllabus
          </Link>
        </div>
      </div>
    </section>
  );
}
