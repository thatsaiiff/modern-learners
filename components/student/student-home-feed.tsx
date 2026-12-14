"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Heart,
  MessageCircle,
  MoreHorizontal,
  PlayCircle,
  Plus,
  Repeat2,
  Send,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import {
  mixStudyStream,
  subjectKey,
  type FeedSetup,
  type StudyPost,
} from "@/lib/services/feed-curation";
import type { LearnFeedCard } from "@/lib/services/learn-feed.service";
import { FeedLessonMedia } from "./feed-lesson-media";
import {
  FeedTopics,
  SuggestionsForYouRow,
  SyllabusPost,
  type SuggestedTopicItem,
} from "./feed-topics";
import { VideoCommentsDrawer } from "./video-comments-drawer";
import { dispatchTrophyUnlocks } from "./trophy-unlock-banner";
import { useToast } from "@/components/ui/toast";
import { ViewportPortal } from "@/components/ui/viewport-portal";
import { trackStudyEvent } from "@/components/analytics/study-telemetry-tracker";

export interface HomeAssignedExamSummary {
  examId: string;
  title: string;
  subjectName: string;
  chapterName?: string | null;
  durationMinutes: number;
  totalQuestions: number;
  totalMarks: number;
  isEligible?: boolean;
  ineligibilityReason?: string | null;
  activeAttemptId?: string | null;
}

export interface StudentHomeFeedProps {
  firstName: string;
  greetingText: string;
  classNumber: number;
  pendingHwCount: number;
  nearestDueHours: number;
  attendanceRate: number;
  attendancePresent: number;
  attendanceTotal: number;
  latestScorePct: number | null;
  earnedBadgesCount: number;
  totalBadgesCount: number;
  hasDueFee: boolean;
  isFeeLate: boolean;
  openExams: HomeAssignedExamSummary[];
  upcomingCount: number;
  completedExamCount: number;
  syllabusPct: number;
  completedTopics: number;
  totalTopics: number;
  feedState: "ready" | "paused" | "unavailable";
  setup: FeedSetup | null;
  studyPosts: StudyPost[];
  suggestions?: SuggestedTopicItem[];
  availableSubjects?: string[];
  initialFeed: LearnFeedCard[];
}

export function StudentHomeFeed({
  firstName,
  classNumber,
  pendingHwCount,
  openExams,
  earnedBadgesCount,
  feedState,
  setup,
  studyPosts,
  suggestions = [],
  availableSubjects = [],
  initialFeed,
}: StudentHomeFeedProps) {
  const toast = useToast();
  const router = useRouter();

  const [streamCards, setStreamCards] = useState<LearnFeedCard[]>(initialFeed);
  const [visibleCount, setVisibleCount] = useState(10);
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [languageFilter, setLanguageFilter] = useState<"all" | "EN" | "HI">("all");
  const [expandedCaptions, setExpandedCaptions] = useState<Record<string, boolean>>({});
  const [openQuizIds, setOpenQuizIds] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [quizFeedback, setQuizFeedback] = useState<
    Record<string, { isCorrect: boolean; explanation: string }>
  >({});

  // Random Challenge Quiz popup after scrolling through 4+ videos
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [challengePick, setChallengePick] = useState<"A" | "B" | "C" | "D" | null>(null);
  const [challengeCard, setChallengeCard] = useState<LearnFeedCard | null>(null);
  const [commentTarget, setCommentTarget] = useState<{ id: string; title: string } | null>(null);
  const [examsModalOpen, setExamsModalOpen] = useState(false);
  const cardsSeenRef = useRef<Set<string>>(new Set());
  const challengeShownRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setStreamCards(initialFeed);
  }, [initialFeed]);

  const filteredLessons = useMemo(() => {
    return streamCards.filter((card) => {
      if (
        subjectFilter !== "all" &&
        subjectKey(card.subjectName) !== subjectKey(subjectFilter)
      ) {
        return false;
      }
      if (languageFilter === "EN" && card.language === "HI") return false;
      if (languageFilter === "HI" && card.language === "EN") return false;
      return true;
    });
  }, [streamCards, subjectFilter, languageFilter]);

  const filteredStudyPosts = useMemo(() => {
    if (languageFilter !== "all") return [];
    return studyPosts.filter(
      (post) =>
        subjectFilter === "all" ||
        subjectKey(post.subject) === subjectKey(subjectFilter),
    );
  }, [studyPosts, subjectFilter, languageFilter]);

  const stream = useMemo(
    () => mixStudyStream(filteredLessons, filteredStudyPosts),
    [filteredLessons, filteredStudyPosts],
  );

  // Smooth infinite reveal on scroll
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + 6);
        }
      },
      { rootMargin: "260px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [stream.length]);

  const registerCardInteraction = useCallback((card: LearnFeedCard) => {
    if (!cardsSeenRef.current.has(card.id)) {
      cardsSeenRef.current.add(card.id);
      trackStudyEvent("home_feed_view", {
        route: "/student",
        section: "Home Feed",
        contentId: card.id,
        subject: card.subjectName,
      });
      fetch("/api/student/learn/interact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "view", contentId: card.id }),
      }).catch(() => {});
    }
    if (
      cardsSeenRef.current.size >= 4 &&
      !challengeShownRef.current &&
      card.quiz
    ) {
      challengeShownRef.current = true;
      setChallengeCard(card);
      setChallengeOpen(true);
    }
  }, []);

  const handleToggleLike = async (card: LearnFeedCard, forceLike?: boolean) => {
    registerCardInteraction(card);
    if (forceLike && card.liked) return;

    const nextLiked = forceLike ? true : !card.liked;
    setStreamCards((prev) =>
      prev.map((item) =>
        item.id === card.id
          ? {
              ...item,
              liked: nextLiked,
              likesCount: Math.max(0, item.likesCount + (nextLiked === item.liked ? 0 : nextLiked ? 1 : -1)),
            }
          : item,
      ),
    );
    await fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "like", contentId: card.id }),
    }).catch(() => {});
  };

  const handleToggleSave = async (card: LearnFeedCard) => {
    registerCardInteraction(card);
    setStreamCards((prev) =>
      prev.map((item) =>
        item.id === card.id
          ? {
              ...item,
              saved: !item.saved,
              savesCount: Math.max(0, item.savesCount + (item.saved ? -1 : 1)),
            }
          : item,
      ),
    );
    const res = await fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save", contentId: card.id }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok) {
      toast.success(!card.saved ? "Saved to Revision vault" : "Removed from saved");
      if (data?.newlyUnlocked?.length) {
        dispatchTrophyUnlocks(data.newlyUnlocked);
      } else if (data?.newlyEarnedBadges?.length) {
        for (const b of data.newlyEarnedBadges) {
          toast.success(`You have earned Trophy: ${b.title}!`);
        }
      }
    }
  };

  const handleShare = async (card: LearnFeedCard) => {
    const shareUrl = `${window.location.origin}/student/learn?subject=${encodeURIComponent(card.subjectName)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: card.title,
          text: `${card.subjectName} · ${card.chapterName}`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success("Lesson link copied");
      }
    } catch {
      // Cancelled
    }
  };

  const handleQuizAnswer = async (card: LearnFeedCard, optionId: "A" | "B" | "C" | "D") => {
    registerCardInteraction(card);
    setQuizAnswers((prev) => ({ ...prev, [card.id]: optionId }));
    const res = await fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "quiz", contentId: card.id, optionId }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data) {
      setQuizFeedback((prev) => ({
        ...prev,
        [card.id]: {
          isCorrect: Boolean(data.isCorrect),
          explanation: data.explanation || "",
        },
      }));
      trackStudyEvent("home_feed_quiz", {
        route: "/student",
        section: "Home Feed",
        contentId: card.id,
        isCorrect: Boolean(data.isCorrect),
      });
      if (data.newlyUnlocked?.length) {
        dispatchTrophyUnlocks(data.newlyUnlocked);
      } else if (data.newlyEarnedBadges?.length) {
        for (const b of data.newlyEarnedBadges) {
          toast.success(`You have earned Trophy: ${b.title}!`);
        }
      }
    }
  };

  const handleFollowSuggestion = async (key: string) => {
    const res = await fetch("/api/student/learn/feed", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topicKey: key }),
    });
    if (!res.ok) {
      toast.error("Could not add topic right now.");
      return;
    }
    toast.success("Added to your study feed!");
    router.refresh();
  };

  const primaryOpenExam = openExams.find((e) => e.isEligible !== false) ?? null;

  if (feedState === "paused") {
    return (
      <div className="mx-auto max-w-[540px] py-10">
        <div className="ml-sh-card p-6 text-center space-y-3">
          <h1 className="text-lg font-bold text-[var(--sh-ink)]">Study Feed Paused</h1>
          <p className="text-xs text-[var(--sh-muted)]">
            Your teacher temporarily paused video feed access. Focus on Homework and Syllabus below.
          </p>
          <div className="flex justify-center gap-2">
            <Link href="/student/homework" className="ml-sh-gold-btn h-9 px-4 rounded-full text-xs font-bold inline-flex items-center">
              Open Homework
            </Link>
            <Link href="/student/syllabus" className="h-9 px-4 rounded-full border border-[var(--sh-border)] text-xs font-semibold text-[var(--sh-ink)] inline-flex items-center">
              Open Syllabus
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Strict 3-Topic Onboarding Gate when student has NO syllabus yet
  if (setup?.needsTopics) {
    return (
      <div className="mx-auto max-w-[600px] pb-24">
        <FeedTopics
          setup={setup}
          classNumber={classNumber}
          onSaved={() => router.refresh()}
        />
      </div>
    );
  }

  const renderedEntries = stream.slice(0, visibleCount);

  return (
    <div className="mx-auto max-w-[540px] w-full pb-28 md:pb-10 space-y-4">
      {feedState === "unavailable" && (
        <section className="ml-sh-card p-4 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--sh-muted)]">Your study feed could not refresh cleanly.</p>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="text-xs font-bold text-[var(--sh-gold)]"
          >
            Try again
          </button>
        </section>
      )}

      {/* ── INSTAGRAM STORIES RAIL (Exams, Homework, Subject Filters, Add Topics) ── */}
      <section aria-label="Study stories and quick filters" className="-mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar py-1">
          {/* Story 1: Always visible Exams Ring to open available examinations */}
          <button
            type="button"
            onClick={() => {
              if (openExams.length === 1 && primaryOpenExam) {
                router.push(`/student/exams/${primaryOpenExam.examId}`);
              } else {
                setExamsModalOpen(true);
              }
            }}
            className="flex w-[68px] shrink-0 flex-col items-center gap-1.5 group"
          >
            <span
              className={`relative flex h-[62px] w-[62px] items-center justify-center rounded-full p-[2.5px] ${
                openExams.length > 0
                  ? "bg-gradient-to-tr from-rose-500 via-amber-400 to-[var(--sh-gold)] animate-pulse"
                  : "bg-[var(--sh-border)]"
              }`}
            >
              <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-canvas)] border-2 border-[var(--sh-canvas)]">
                <PlayCircle
                  className={`h-6 w-6 ${
                    openExams.length > 0 ? "text-rose-400" : "text-[var(--sh-gold)]"
                  }`}
                />
              </span>
              {openExams.length > 0 && (
                <span className="absolute -bottom-0.5 right-0 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums border-2 border-[var(--sh-canvas)]">
                  {openExams.length}
                </span>
              )}
            </span>
            <span className="text-[11px] font-semibold text-[var(--sh-ink)] truncate w-full text-center">
              Exams
            </span>
          </button>

          {/* Story 2: Trophies Story Ring */}
          <Link
            href="/student/leaderboard#achievements"
            className="flex w-[68px] shrink-0 flex-col items-center gap-1.5 group"
          >
            <span className="flex h-[62px] w-[62px] items-center justify-center rounded-full p-[2px] bg-gradient-to-tr from-[var(--sh-gold)] via-amber-400 to-rose-400">
              <span className="flex h-full w-full flex-col items-center justify-center rounded-full bg-[var(--sh-surface)] border-2 border-[var(--sh-canvas)] text-xs font-extrabold text-[var(--sh-gold)] tabular-nums">
                {earnedBadgesCount}
                <span className="text-[8px] font-semibold uppercase tracking-wider text-[var(--sh-muted)]">
                  Trophies
                </span>
              </span>
            </span>
            <span className="text-[11px] font-medium text-[var(--sh-ink)] truncate w-full text-center">
              {firstName}
            </span>
          </Link>

          {/* Story 2: Homework Ring */}
          <Link
            href="/student/homework"
            className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
          >
            <span
              className={`relative flex h-[62px] w-[62px] items-center justify-center rounded-full p-[2px] ${
                pendingHwCount > 0
                  ? "bg-gradient-to-tr from-amber-500 to-[var(--sh-gold)]"
                  : "bg-[var(--sh-border)]"
              }`}
            >
              <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-surface)] border-2 border-[var(--sh-canvas)]">
                <ClipboardList className="h-5 w-5 text-[var(--sh-gold)]" />
              </span>
              {pendingHwCount > 0 && (
                <span className="absolute -bottom-0.5 right-0 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums border-2 border-[var(--sh-canvas)]">
                  {pendingHwCount}
                </span>
              )}
            </span>
            <span className="text-[11px] font-medium text-[var(--sh-ink)] truncate w-full text-center">
              Homework
            </span>
          </Link>

          {/* Story 3: Mixed All Subjects Ring */}
          <button
            type="button"
            onClick={() => setSubjectFilter("all")}
            className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
          >
            <span
              className={`flex h-[62px] w-[62px] items-center justify-center rounded-full p-[2px] ${
                subjectFilter === "all"
                  ? "bg-gradient-to-tr from-[var(--sh-gold)] via-amber-300 to-emerald-400"
                  : "bg-[var(--sh-border)]"
              }`}
            >
              <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-surface)] border-2 border-[var(--sh-canvas)]">
                <Sparkles className="h-5 w-5 text-[var(--sh-gold)]" />
              </span>
            </span>
            <span className="text-[11px] font-semibold text-[var(--sh-ink)] truncate w-full text-center">
              For you
            </span>
          </button>

          {/* Subject Story Filter Rings */}
          {availableSubjects.map((subj) => {
            const active = subjectKey(subjectFilter) === subjectKey(subj);
            const monogram = subj.slice(0, 3).toUpperCase();
            return (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(active ? "all" : subj)}
                className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
              >
                <span
                  className={`flex h-[62px] w-[62px] items-center justify-center rounded-full p-[2px] transition-transform duration-150 active:scale-95 ${
                    active
                      ? "bg-gradient-to-tr from-[var(--sh-gold)] via-amber-400 to-rose-400"
                      : "bg-[var(--sh-border)]"
                  }`}
                >
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-surface)] border-2 border-[var(--sh-canvas)] text-xs font-bold text-[var(--sh-ink)]">
                    {monogram}
                  </span>
                </span>
                <span className="text-[11px] font-medium text-[var(--sh-muted)] truncate w-full text-center">
                  {subj.split(" ")[0]}
                </span>
              </button>
            );
          })}

          {/* Story: Syllabus */}
          <Link
            href="/student/syllabus"
            className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
          >
            <span className="flex h-[62px] w-[62px] items-center justify-center rounded-full p-[2px] border border-dashed border-[var(--sh-gold)]">
              <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-surface)]">
                <Plus className="h-5 w-5 text-[var(--sh-gold)]" />
              </span>
            </span>
            <span className="text-[11px] font-medium text-[var(--sh-muted)] truncate w-full text-center">
              Syllabus
            </span>
          </Link>
        </div>
      </section>

      {/* ── BILINGUAL MIX & QUICK EDIT ROW ─────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "all", label: "Mixed (EN + HI)" },
              { id: "EN", label: "English" },
              { id: "HI", label: "Hindi / Hinglish" },
            ] as const
          ).map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLanguageFilter(l.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                languageFilter === l.id
                  ? "bg-[var(--sh-gold)] text-[#101114]"
                  : "border border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        {setup && !setup.hasSyllabus && (
          <FeedTopics
            setup={setup}
            classNumber={classNumber}
            onSaved={() => router.refresh()}
          />
        )}
      </div>

      {/* ── INSTAGRAM VERTICAL VIDEO FEED ──────────────────────────────────── */}
      {renderedEntries.length === 0 ? (
        <div className="ml-sh-card p-7 text-center space-y-3">
          <BookOpen className="h-7 w-7 mx-auto text-[var(--sh-gold)]" />
          <h2 className="text-base font-bold text-[var(--sh-ink)]">
            No matching study videos yet
          </h2>
          <p className="text-xs text-[var(--sh-muted)]">
            Add more chapters to your Syllabus or switch back to Mixed (EN + HI) to watch curated videos.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSubjectFilter("all");
                setLanguageFilter("all");
              }}
              className="ml-sh-gold-btn h-9 px-4 rounded-full text-xs font-bold"
            >
              Show All Curated Videos
            </button>
            <Link
              href="/student/syllabus"
              className="h-9 px-4 rounded-full border border-[var(--sh-border)] text-xs font-semibold text-[var(--sh-ink)] inline-flex items-center"
            >
              Manage Syllabus
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {renderedEntries.map((entry, idx) => {
            const suggestionsBlock =
              idx === 2 && suggestions.length > 0 ? (
                <SuggestionsForYouRow
                  key="suggestions-mid-feed"
                  suggestions={suggestions}
                  classNumber={classNumber}
                  onFollowTopic={handleFollowSuggestion}
                />
              ) : null;

            if (entry.study) {
              return (
                <React.Fragment key={entry.study.id}>
                  <SyllabusPost post={entry.study} />
                  {suggestionsBlock}
                </React.Fragment>
              );
            }

            const card = entry.lesson;
            const handle = `${card.subjectName.toLowerCase().replace(/\s+/g, ".")}`;
            const isQuizOpen = Boolean(openQuizIds[card.id]);
            const isCaptionExpanded = Boolean(expandedCaptions[card.id]);
            const selectedOpt = quizAnswers[card.id];
            const fb = quizFeedback[card.id];

            return (
              <React.Fragment key={card.id}>
                <article
                  data-feed-post=""
                  className="border-y sm:border border-[var(--sh-border)] bg-[var(--sh-surface)] sm:rounded-2xl overflow-hidden -mx-4 sm:mx-0"
                >
                  {/* Instagram Post Header */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full p-[1.5px] bg-gradient-to-tr from-[var(--sh-gold)] via-amber-400 to-rose-400">
                        <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-canvas)] text-[10px] font-bold text-[var(--sh-gold)]">
                          {card.subjectName.slice(0, 2).toUpperCase()}
                        </span>
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-[var(--sh-ink)] truncate">
                            {handle}
                          </span>
                          <span className="text-[11px] text-[var(--sh-muted)] shrink-0">
                            · {card.language === "HI" ? "Hindi" : card.language === "MIXED" ? "EN/HI" : "EN"}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--sh-muted)] truncate">
                          {card.channelTitle || card.matchReason}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/student/tutor?topic=${encodeURIComponent(`${card.subjectName}: ${card.title}`)}`}
                        className="rounded-lg border border-[var(--sh-border)] bg-[var(--sh-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sh-ink)] hover:border-[var(--sh-nav-active-border)] transition"
                      >
                        AI Tutor
                      </Link>
                      <button
                        type="button"
                        aria-label="Open concept check"
                        onClick={() =>
                          setOpenQuizIds((prev) => ({
                            ...prev,
                            [card.id]: !prev[card.id],
                          }))
                        }
                        className="p-1 text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Full-Bleed Instagram Media Player (Double-tap like + Viewport auto-pause) */}
                  <FeedLessonMedia
                    card={card}
                    edgeToEdge
                    onView={registerCardInteraction}
                    onDoubleTapLike={() => void handleToggleLike(card, true)}
                  />

                  {/* Instagram Action Bar */}
                  <div className="px-4 pt-3 pb-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4 text-[var(--sh-ink)]">
                        <button
                          type="button"
                          onClick={() => void handleToggleLike(card)}
                          aria-pressed={card.liked}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold transition-transform duration-150 active:scale-90"
                        >
                          <Heart
                            className={`h-5 w-5 ${
                              card.liked ? "fill-rose-500 text-rose-500" : ""
                            }`}
                          />
                          <span className="tabular-nums">{card.likesCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setCommentTarget({ id: card.id, title: card.title })}
                          aria-label="Open student comments"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:text-[var(--sh-gold)] transition-transform duration-150 active:scale-90"
                        >
                          <MessageCircle className="h-5 w-5" />
                          <span className="tabular-nums">{card.commentCount ?? 0}</span>
                        </button>

                        {card.quiz && (
                          <button
                            type="button"
                            onClick={() => {
                              registerCardInteraction(card);
                              setOpenQuizIds((prev) => ({
                                ...prev,
                                [card.id]: !prev[card.id],
                              }));
                            }}
                            className={`inline-flex items-center gap-1 text-xs font-semibold transition-transform duration-150 active:scale-90 ${
                              isQuizOpen ? "text-[var(--sh-gold)]" : ""
                            }`}
                          >
                            <Sparkles className="h-4 w-4 text-[var(--sh-gold)]" />
                            <span>Quiz</span>
                          </button>
                        )}

                        <Link
                          href={`/practice?subject=${encodeURIComponent(card.subjectName)}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--sh-gold)] transition"
                          title="Practice chapter"
                        >
                          <Repeat2 className="h-5 w-5" />
                        </Link>

                        <button
                          type="button"
                          onClick={() => void handleShare(card)}
                          aria-label="Share lesson"
                          className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--sh-gold)] transition-transform duration-150 active:scale-90"
                        >
                          <Send className="h-5 w-5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleToggleSave(card)}
                        aria-pressed={card.saved}
                        aria-label="Save to revision"
                        className="text-[var(--sh-ink)] transition-transform duration-150 active:scale-90"
                      >
                        <Bookmark
                          className={`h-5 w-5 ${
                            card.saved ? "fill-[var(--sh-gold)] text-[var(--sh-gold)]" : ""
                          }`}
                        />
                      </button>
                    </div>

                    {/* Instagram Caption */}
                    <div className="space-y-1">
                      <p className="text-xs sm:text-sm leading-relaxed text-[var(--sh-ink)]">
                        <strong className="mr-1.5">{handle}</strong>
                        {card.title}
                        {!isCaptionExpanded && (card.notesSummary || card.description) && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCaptions((prev) => ({
                                ...prev,
                                [card.id]: true,
                              }))
                            }
                            className="ml-1.5 text-xs font-semibold text-[var(--sh-muted)]"
                          >
                            ... more
                          </button>
                        )}
                      </p>

                      {isCaptionExpanded && (card.notesSummary || card.description) && (
                        <p className="text-xs leading-relaxed text-[var(--sh-muted)]">
                          {card.notesSummary || card.description}
                        </p>
                      )}

                      <p className="text-[11px] font-medium text-[var(--sh-gold)]">
                        #{card.subjectName.replace(/\s+/g, "")} · #{card.chapterName.replace(/\s+/g, "")} · Score {Math.round(card.totalScore)}%
                      </p>
                    </div>

                    {/* Inline Concept Check Drawer */}
                    {isQuizOpen && card.quiz && (
                      <div className="mt-2 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] p-3.5 space-y-2.5">
                        <p className="text-xs font-bold text-[var(--sh-ink)]">
                          {card.quiz.question}
                        </p>
                        <div className="space-y-1.5">
                          {card.quiz.options.map((opt) => {
                            const picked = selectedOpt === opt.id;
                            const show = Boolean(fb && picked);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => void handleQuizAnswer(card, opt.id)}
                                className={`w-full text-left rounded-lg border px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 transition ${
                                  show
                                    ? fb.isCorrect
                                      ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                                      : "border-rose-500/60 bg-rose-500/10 text-rose-300"
                                    : picked
                                      ? "border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-gold)]"
                                      : "border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-ink)] hover:border-[var(--sh-nav-active-border)]"
                                }`}
                              >
                                <span>
                                  <strong className="mr-2 text-[var(--sh-gold)]">{opt.id}.</strong>
                                  {opt.text}
                                </span>
                                {show &&
                                  (fb.isCorrect ? (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                                  ) : (
                                    <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                                  ))}
                              </button>
                            );
                          })}
                        </div>
                        {fb && (
                          <p className="text-xs text-[var(--sh-muted)] pt-1">
                            <strong className="text-[var(--sh-ink)]">
                              {fb.isCorrect ? "Spot on! " : "Hint: "}
                            </strong>
                            {fb.explanation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </article>
                {suggestionsBlock}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Fallback Suggestions carousel if stream < 3 posts */}
      {renderedEntries.length > 0 && renderedEntries.length < 3 && suggestions.length > 0 && (
        <SuggestionsForYouRow
          suggestions={suggestions}
          classNumber={classNumber}
          onFollowTopic={handleFollowSuggestion}
        />
      )}

      <div ref={sentinelRef} className="py-3 text-center">
        {visibleCount < stream.length && (
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 6)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sh-border)] bg-[var(--sh-surface)] px-4 py-2 text-xs font-semibold text-[var(--sh-muted)] hover:text-[var(--sh-ink)] transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--sh-gold)]" />
            <span>Load next study posts</span>
          </button>
        )}
      </div>

      <VideoCommentsDrawer
        contentId={commentTarget?.id ?? null}
        videoTitle={commentTarget?.title}
        open={Boolean(commentTarget)}
        onClose={() => setCommentTarget(null)}
        onCommentAdded={(cid) =>
          setStreamCards((prev) =>
            prev.map((c) =>
              c.id === cid ? { ...c, commentCount: (c.commentCount ?? 0) + 1 } : c,
            ),
          )
        }
      />

      {/* Available Examinations Drawer (from Exams Story Ring) */}
      {examsModalOpen && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setExamsModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Available examinations"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-sh-card ml-sh-modal-anim w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--sh-gold)]">
                    ICSE ASSESSMENTS
                  </p>
                  <h2 className="text-base font-bold text-[var(--sh-ink)]">
                    Available Examinations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setExamsModalOpen(false)}
                  className="rounded-full border border-[var(--sh-border)] p-1.5 text-[var(--sh-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {openExams.length === 0 ? (
                <div className="space-y-3 py-2 text-center">
                  <p className="text-xs text-[var(--sh-muted)]">
                    No examinations are currently open for Class {classNumber}. Practice with custom papers in Practice Studio anytime!
                  </p>
                  <Link
                    href="/practice"
                    className="ml-sh-gold-btn h-9 px-4 rounded-full text-xs font-bold inline-flex items-center"
                  >
                    Open Practice Studio →
                  </Link>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[55vh] overflow-y-auto">
                  {openExams.map((exam) => (
                    <div
                      key={exam.examId}
                      className="rounded-2xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] p-3.5 space-y-2"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--sh-gold)]">
                        {exam.subjectName} · {exam.durationMinutes} min · {exam.totalMarks} marks
                      </p>
                      <p className="text-sm font-bold text-[var(--sh-ink)]">{exam.title}</p>
                      {exam.isEligible === false ? (
                        <p className="text-xs text-amber-400">
                          {exam.ineligibilityReason || "Contact your teacher for exam eligibility."}
                        </p>
                      ) : (
                        <Link
                          href={`/student/exams/${exam.examId}`}
                          className="ml-sh-gold-btn h-9 px-4 rounded-full text-xs font-bold inline-flex items-center"
                        >
                          {exam.activeAttemptId ? "Resume exam →" : "Start examination →"}
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* ── RANDOM CHALLENGE QUIZ POPUP ─────────────────────────────────────── */}
      {challengeOpen && challengeCard?.quiz && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setChallengeOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-sh-card ml-sh-modal-anim w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--sh-gold)]">
                    Bonus Streak Check · Earn Trophies
                  </p>
                  <h2 className="text-base font-bold text-[var(--sh-ink)] mt-0.5">
                    Solve &amp; Level Up
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setChallengeOpen(false)}
                  className="rounded-full border border-[var(--sh-border)] p-1 text-[var(--sh-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-sm font-semibold text-[var(--sh-ink)]">
                {challengeCard.quiz.question}
              </p>

              <div className="space-y-1.5">
                {challengeCard.quiz.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChallengePick(opt.id)}
                    className={`w-full text-left rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      challengePick === opt.id
                        ? "border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-gold)]"
                        : "border-[var(--sh-border)] bg-[var(--sh-canvas)] text-[var(--sh-ink)]"
                    }`}
                  >
                    <strong className="mr-2 text-[var(--sh-gold)]">{opt.id}.</strong>
                    {opt.text}
                  </button>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChallengeOpen(false)}
                  className="h-9 px-3.5 rounded-full border border-[var(--sh-border)] text-xs font-semibold text-[var(--sh-muted)]"
                >
                  Keep scrolling
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!challengePick) return;
                    await handleQuizAnswer(challengeCard, challengePick);
                    setChallengeOpen(false);
                    setChallengePick(null);
                  }}
                  className="ml-sh-gold-btn h-9 px-4 rounded-full text-xs font-bold"
                >
                  Check &amp; Claim →
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}
