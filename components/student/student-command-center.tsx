"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  BookCheck,
  AlertCircle,
  Clock,
  ArrowRight,
  Target,
  TrendingUp,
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
  studentName,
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
      className="liquid-glass-card rounded-panel p-5 sm:p-6 transition-all duration-500"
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
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#06b6d4" />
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

          <div className="min-w-0 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Welcome back, {studentName.split(" ")[0]}</span>
            </div>
            <h2 className="text-title-sm font-extrabold text-ink-900 sm:text-title">
              {remainingTopics > 0
                ? `${remainingTopics} syllabus ${remainingTopics === 1 ? "topic" : "topics"} left to master`
                : totalTopics > 0
                ? "All assigned syllabus topics completed!"
                : "Your AI-powered learning workspace is ready"}
            </h2>
            <p className="text-body-sm text-ink-600">
              {openExamsCount > 0
                ? `You have ${openExamsCount} open ${openExamsCount === 1 ? "examination" : "examinations"} waiting below.`
                : completedExamsCount > 0
                ? `${completedExamsCount} ${completedExamsCount === 1 ? "exam" : "exams"} completed. Keep your momentum going with AI Tutor or Practice.`
                : "Start with the AI Tutor for step-by-step explanations or explore your syllabus."}
            </p>
          </div>
        </div>

        {/* Right: Primary Ask AI Tutor CTA */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/student/tutor"
            className="inline-flex items-center justify-center gap-2 rounded-control bg-brand-600 px-5 py-3 text-body-sm font-bold text-white shadow-sm transition-all hover:bg-brand-700 hover:shadow-md active:scale-[0.98]"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Ask AI Tutor
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/student/syllabus"
            className="inline-flex items-center justify-center gap-1.5 rounded-control border border-ink-200 bg-surface-raised px-4 py-3 text-body-sm font-semibold text-ink-800 transition-colors hover:bg-surface-sunken"
          >
            <BookCheck className="h-4 w-4 text-brand-600" aria-hidden="true" />
            Syllabus
          </Link>
          <Link
            href="/practice"
            className="inline-flex items-center justify-center gap-1.5 rounded-control border border-ink-200 bg-surface-raised px-4 py-3 text-body-sm font-semibold text-ink-800 transition-colors hover:bg-surface-sunken"
          >
            <Target className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Practice
          </Link>
        </div>
      </div>

      {/* Bottom: 3 Live Status Pills */}
      <div className="mt-5 grid grid-cols-1 gap-3 border-t border-ink-200/70 pt-4 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-control bg-surface-sunken/70 px-3.5 py-2.5">
          <BookCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
              Completed Topics
            </p>
            <p className="text-body-sm font-bold tabular-nums text-ink-900">
              {loading ? "Loading…" : `${completedTopics} of ${totalTopics}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-control bg-surface-sunken/70 px-3.5 py-2.5">
          <AlertCircle
            className={`h-4 w-4 shrink-0 ${doubtfulTopics > 0 ? "text-amber-600" : "text-ink-400"}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
              Needs Revision
            </p>
            <p className="text-body-sm font-bold tabular-nums text-ink-900">
              {loading
                ? "Loading…"
                : doubtfulTopics > 0
                ? `${doubtfulTopics} doubtful ${doubtfulTopics === 1 ? "topic" : "topics"}`
                : "No doubtful topics"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-control bg-surface-sunken/70 px-3.5 py-2.5">
          <Clock className="h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
              Next Study Slot
            </p>
            <p className="truncate text-body-sm font-bold text-ink-900">
              {loading
                ? "Loading…"
                : overview?.nextSlot
                ? `${overview.nextSlot.subjectName}: ${overview.nextSlot.topicTitle}`
                : "Schedule in Syllabus"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
