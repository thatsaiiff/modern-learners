"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  BrainCircuit,
  Flag,
  Heart,
  MessageCircle,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import type { LearnFeedCard } from "@/lib/services/learn-feed.service";
import { useToast } from "@/components/ui/toast";
import { LoadingState } from "@/components/ui/loading-state";
import { ViewportPortal } from "@/components/ui/viewport-portal";
import { ACHIEVEMENT_CATALOG, LEGACY_BADGE_MAP } from "@/lib/achievements/catalog";
import { FeedLessonMedia } from "./feed-lesson-media";
import { trackStudyEvent } from "@/components/analytics/study-telemetry-tracker";
import { VideoCommentsDrawer } from "./video-comments-drawer";
import { dispatchTrophyUnlocks } from "./trophy-unlock-banner";

interface LearnBadgeView {
  id: string;
  badgeKey: string;
  title: string;
  description: string;
  earnedAt: string;
}

interface UnlockQuizItem {
  contentId: string;
  title: string;
  quiz: {
    question: string;
    options: Array<{ id: "A" | "B" | "C" | "D"; text: string; isCorrect: boolean }>;
    explanation: string;
  };
}

import { FeedTopics } from "./feed-topics";
import type { FeedSetup } from "@/lib/services/feed-curation";

const TROPHY_ASSET_BY_SLUG = new Map(ACHIEVEMENT_CATALOG.map((a) => [a.id, a.assetPath]));
const TROPHY_ASSET_BY_TITLE = new Map(
  ACHIEVEMENT_CATALOG.map((a) => [a.name.toLowerCase(), a.assetPath]),
);

function resolveTrophyAsset(badgeKey: string, title: string): string {
  const mappedSlug = LEGACY_BADGE_MAP[badgeKey];
  if (mappedSlug && TROPHY_ASSET_BY_SLUG.has(mappedSlug)) {
    return TROPHY_ASSET_BY_SLUG.get(mappedSlug)!;
  }
  return (
    TROPHY_ASSET_BY_SLUG.get(badgeKey) ||
    TROPHY_ASSET_BY_TITLE.get(title.toLowerCase()) ||
    "/achievements/v1/first_steps.svg"
  );
}

export function ModernLearnFeedView({ studentClass }: { studentClass: number }) {
  const toast = useToast();
  const [setup, setSetup] = useState<FeedSetup | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(12);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef(0);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<"for_you" | "my_syllabus" | "revision">("for_you");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [languageFilter, setLanguageFilter] = useState<"all" | "EN" | "HI">("all");

  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [feed, setFeed] = useState<LearnFeedCard[]>([]);
  const [discoveryFeed, setDiscoveryFeed] = useState<LearnFeedCard[]>([]);
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([]);
  const [badges, setBadges] = useState<LearnBadgeView[]>([]);
  const [unlockQuiz, setUnlockQuiz] = useState<UnlockQuizItem[]>([]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [mobileQuizOpen, setMobileQuizOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [commentTarget, setCommentTarget] = useState<{ id: string; title: string } | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("Off-syllabus or inaccurate explanation");

  // Periodic challenge quiz popup modal (pops randomly every 4-5 shorts watched)
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockSelections, setUnlockSelections] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [unlockSubmitting, setUnlockSubmitting] = useState(false);
  const [popupTriggerCount, setPopupTriggerCount] = useState<number>(0);

  // Per-card local quiz selection state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [quizFeedback, setQuizFeedback] = useState<
    Record<string, { isCorrect: boolean; explanation: string }>
  >({});

  const viewedSetRef = useRef<Set<string>>(new Set());

  const loadFeed = useCallback(async () => {
    const request=++latest.current;
    try {
      setLoading(true);
      setLoadError(false);
      const params = new URLSearchParams({
        tab,
        subject: subjectFilter,
        language: languageFilter,
      });
      const res = await fetch(`/api/student/learn/feed?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load Shorts.");

      if (request !== latest.current) return;
      setSetup(data.setup);
      setVisibleLimit(12);
      setEnabled(data.enabled !== false);
      setFeed(data.feed || []);
      setDiscoveryFeed(data.discoveryFeed || []);
      setAvailableSubjects(data.availableSubjects || []);
      setBadges(data.badges || []);
      setUnlockQuiz(data.unlockQuiz || []);
      setActiveIndex(0);
    } catch {
      if (request === latest.current) setLoadError(true);
    } finally {
      if(request===latest.current)setLoading(false);
    }
  }, [tab, subjectFilter, languageFilter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);


  // Always curate vertical 9:16 YouTube Shorts in Shorts section (even before syllabus setup, fallback/explore vertical Shorts stream automatically)
  const verticalShortsPool = useMemo(() => {
    if (tab === "revision") {
      return [...feed].sort(
        (a, b) => Number(b.aspectRatio === "9:16") - Number(a.aspectRatio === "9:16"),
      );
    }
    const primaryVertical = feed.filter((c) => c.aspectRatio === "9:16");
    const discoveryVertical = discoveryFeed.filter((c) => c.aspectRatio === "9:16");
    const seen = new Set<string>();
    const combined: LearnFeedCard[] = [];
    for (const c of [...primaryVertical, ...discoveryVertical]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        combined.push(c);
      }
    }
    return combined;
  }, [tab, feed, discoveryFeed]);

  // Continuous infinite scroll list (appends cycled passes if scrolled past 100+ distinct Shorts)
  const renderedShorts = useMemo(() => {
    if (verticalShortsPool.length === 0) return [];
    const out: Array<{ card: LearnFeedCard; index: number; renderKey: string }> = [];
    for (let i = 0; i < visibleLimit; i += 1) {
      const len = verticalShortsPool.length;
      const cycle = Math.floor(i / len);
      // Offset later cycles so consecutive cards never look identical back-to-back
      const idx = cycle === 0 ? i : (i + cycle * 7) % len;
      const card = verticalShortsPool[idx];
      out.push({ card, index: idx, renderKey: `${card.id}::cycle-${cycle}-${i}` });
    }
    return out;
  }, [verticalShortsPool, visibleLimit]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || verticalShortsPool.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((prev) => prev + 12);
        }
      },
      { rootMargin: "800px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [verticalShortsPool.length]);

  const activeCard = useMemo(
    () => verticalShortsPool[activeIndex] ?? null,
    [verticalShortsPool, activeIndex],
  );

  const notifyBadges = useCallback(
    (earned?: Array<{ badgeKey: string; title: string; description: string }>) => {
      if (!earned || earned.length === 0) return;
      for (const b of earned) {
        toast.success(`You have earned Trophy: ${b.title}!`);
      }
    },
    [toast],
  );

  // Track view + fire GTM/Neon REEL event + trigger random Challenge Quiz every 4-5 Shorts watched
  const recordView = useCallback((activeCard: LearnFeedCard) => {

    if (viewedSetRef.current.has(activeCard.id)) return;
    viewedSetRef.current.add(activeCard.id);

    trackStudyEvent("shorts_view", {
      route: "/student/learn",
      section: "Shorts",
      contentId: activeCard.id,
      subjectName: activeCard.subjectName,
      aspectRatio: activeCard.aspectRatio,
      language: activeCard.language,
    });

    fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "view", contentId: activeCard.id }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!res) return;
        const viewedNow: number = res.cardsViewedToday ?? 0;
        notifyBadges(res.newlyEarnedBadges);

        // Pop Challenge Quiz randomly every 4 or 5 shorts watched to earn badges
        if (
          viewedNow > 0 &&
          viewedNow !== popupTriggerCount &&
          (viewedNow % 5 === 0 || (viewedNow % 4 === 0 && viewedNow >= 4)) &&
          unlockQuiz.length > 0
        ) {
          setPopupTriggerCount(viewedNow);
          setUnlockOpen(true);
        }
      })
      .catch(() => {});
  }, [notifyBadges, popupTriggerCount, unlockQuiz.length]);

  const handleToggleLike = async (card: LearnFeedCard) => {
    setFeed((prev) =>
      prev.map((item) =>
        item.id === card.id
          ? {
              ...item,
              liked: !item.liked,
              likesCount: Math.max(0, item.likesCount + (item.liked ? -1 : 1)),
            }
          : item,
      ),
    );
    const res = await fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "like", contentId: card.id }),
    });
    if (!res.ok) {
      toast.error("Could not update like.");
    }
  };

  const handleToggleSave = async (card: LearnFeedCard) => {
    setFeed((prev) =>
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
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(!card.saved ? "Saved to Revision vault" : "Removed from saved");
      notifyBadges(data.newlyEarnedBadges);
    }
  };

  const handleShare = async (card: LearnFeedCard) => {
    const shareUrl = `${window.location.origin}/student/learn?subject=${encodeURIComponent(card.subjectName)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Shorts · ${card.title}`,
          text: `${card.chapterName} (${card.subjectName}) — Class ${card.classNumber}`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success("Lesson link copied to share inside Mindora");
      }
    } catch {
      // Cancelled share
    }
  };

  const handleAnswerCardQuiz = async (card: LearnFeedCard, optionId: "A" | "B" | "C" | "D") => {
    setQuizAnswers((prev) => ({ ...prev, [card.id]: optionId }));
    const res = await fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "quiz", contentId: card.id, optionId }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setQuizFeedback((prev) => ({
        ...prev,
        [card.id]: { isCorrect: Boolean(data.isCorrect), explanation: data.explanation || "" },
      }));
      trackStudyEvent("shorts_quiz_answer", {
        route: "/student/learn",
        section: "Shorts",
        contentId: card.id,
        correct: Boolean(data.isCorrect),
        subject: card.subjectName,
      });
      if (data.newlyUnlocked?.length) {
        dispatchTrophyUnlocks(data.newlyUnlocked);
      } else {
        notifyBadges(data.newlyEarnedBadges);
      }
    }
  };

  const handleUnlockSubmit = async () => {
    if (unlockQuiz.length === 0) return;
    const answers = unlockQuiz
      .filter((q) => unlockSelections[q.contentId])
      .map((q) => ({ contentId: q.contentId, optionId: unlockSelections[q.contentId] }));

    if (answers.length < unlockQuiz.length) {
      toast.error("Answer all quick concept questions to claim your challenge badge.");
      return;
    }

    try {
      setUnlockSubmitting(true);
      const res = await fetch("/api/student/learn/interact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock_batch", unlockAnswers: answers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not verify challenge quiz.");

      trackStudyEvent("shorts_challenge_quiz", {
        route: "/student/learn",
        section: "Shorts",
        challengePopup: true,
        passed: Boolean(data.passed),
        correctCount: data.correctCount,
      });

      if (data.passed) {
        toast.success(`Challenge cleared (${data.correctCount}/${data.totalCount})!`);
        setUnlockOpen(false);
        setUnlockSelections({});
        notifyBadges(data.newlyEarnedBadges);
      } else {
        toast.error(
          `Scored ${data.correctCount}/${data.totalCount}. Review the concept hints and retry!`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Challenge check failed.");
    } finally {
      setUnlockSubmitting(false);
    }
  };

  const handleReportSubmit = async () => {
    if (!reportTargetId) return;
    const res = await fetch("/api/student/learn/interact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "report",
        contentId: reportTargetId,
        reason: reportReason,
      }),
    });
    if (res.ok) {
      toast.success("Reported to teachers for review.");
      setReportTargetId(null);
    }
  };

  if (loading) {
    return <LoadingState label="Curating your ICSE Shorts & lessons..." />;
  }

  if (loadError) return <section className="feed-setup"><h2>Your feed could not load</h2><button className="feed-adjust" onClick={loadFeed}>Try again</button></section>;

  if (!enabled) {
    return (
      <div className="ml-sh-card p-8 text-center space-y-3 max-w-lg mx-auto my-8">
        <h1 className="text-xl font-bold text-[var(--sh-ink)]">Shorts Paused</h1>
        <p className="text-sm text-[var(--sh-muted)]">
          Your teacher has currently restricted Shorts feed access for your account. Focus on Syllabus, Homework, and AI Tutor, or check in with your mentor.
        </p>
        <Link
          href="/student/syllabus"
          className="ml-sh-gold-btn inline-flex h-10 items-center justify-center rounded-[10px] px-4 text-xs font-bold"
        >
          Open Study Planner →
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[540px] w-full space-y-4 pb-28 md:pb-10">
      {setup && !setup.hasSyllabus && (
        setup.needsTopics ? (
          <details className="ml-sh-card px-4 py-3 text-xs">
            <summary className="cursor-pointer font-semibold text-[var(--sh-gold)]">
              Personalize Shorts by choosing your subjects &amp; exam chapters →
            </summary>
            <div className="pt-3">
              <FeedTopics setup={setup} classNumber={studentClass} onSaved={loadFeed} />
            </div>
          </details>
        ) : (
          <FeedTopics setup={setup} classNumber={studentClass} onSaved={loadFeed} />
        )
      )}
      {/* ── TOP HEADER & PILLS ───────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--sh-gold)]">
              Class {studentClass} · ICSE · 9:16 Vertical
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--sh-ink)] leading-tight mt-0.5">
              Shorts
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadFeed()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--sh-border)] bg-[var(--sh-surface)] px-3 text-xs font-semibold text-[var(--sh-muted)] hover:text-[var(--sh-ink)] transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setBadgesOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--sh-border)] bg-[var(--sh-surface)] px-3 text-xs font-semibold text-[var(--sh-ink)] hover:border-[var(--sh-nav-active-border)] transition"
            >
              <Trophy className="h-3.5 w-3.5 text-[var(--sh-gold)]" />
              <span className="tabular-nums">{badges.length}</span> Trophies
            </button>
            <Link
              href="/student/leaderboard#achievements"
              className="inline-flex h-9 items-center gap-1 rounded-full border border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] px-3 text-xs font-semibold text-[var(--sh-gold)] hover:opacity-90 transition"
            >
              Showcase →
            </Link>
          </div>
        </div>

        {/* Mode underline tabs + Language pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sh-border)] pb-2">
          <div className="flex items-center gap-5">
            {(
              [
                { id: "for_you", label: "For you" },
                { id: "my_syllabus", label: "My syllabus" },
                { id: "revision", label: "Saved" },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative pb-1.5 text-sm font-semibold transition-colors ${
                    active ? "text-[var(--sh-ink)]" : "text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  {t.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-2 h-0.5 rounded-full bg-[var(--sh-gold)]" />
                  )}
                </button>
              );
            })}
          </div>

        </div>
        <details className="feed-filters">
          <summary>{subjectFilter === "all" && languageFilter === "all" ? "Filter lessons" : [subjectFilter !== "all" && subjectFilter, languageFilter !== "all" && (languageFilter === "EN" ? "English" : "Hindi / Hinglish")].filter(Boolean).join(" · ")}</summary>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: "All (EN + HI)" },
                { id: "EN", label: "English" },
                { id: "HI", label: "Hindi / Hinglish" },
              ] as const
            ).map((lang) => {
              const active = languageFilter === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguageFilter(lang.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "bg-[var(--sh-gold)] text-[#101114]"
                      : "border border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>

        {/* Subject chips */}
        {availableSubjects.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setSubjectFilter("all")}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                subjectFilter === "all"
                  ? "border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-gold)]"
                  : "border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
              }`}
            >
              All subjects
            </button>
            {availableSubjects.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubjectFilter(sub)}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  subjectFilter === sub
                    ? "border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-gold)]"
                    : "border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}
        </details>
      </div>

      {/* ── MAIN FEED ────────────────────────────────────────────────────────── */}
      {renderedShorts.length === 0 ? (
        <div className="ml-sh-card p-8 max-w-xl mx-auto text-center space-y-3">
          <Sparkles className="h-7 w-7 mx-auto text-[var(--sh-gold)]" />
          <h2 className="text-xl font-bold text-[var(--sh-ink)]">
            {tab === "revision" ? "Your Revision Vault Is Empty" : "No Matching Shorts Found"}
          </h2>
          <p className="text-sm text-[var(--sh-muted)]">
            {tab === "revision"
              ? "Tap Save on any lesson or Short while scrolling so it stays here for quick board revision."
              : "Switch back to All subjects or All (EN + HI) to unlock the full curriculum stream."}
          </p>
          <button
            type="button"
            onClick={() => {
              setTab("for_you");
              setSubjectFilter("all");
              setLanguageFilter("all");
            }}
            className="ml-sh-gold-btn h-10 px-5 rounded-[10px] text-xs font-bold"
          >
            Explore All Shorts →
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {renderedShorts.map(({ card, index, renderKey }) => {
            const handle = `${card.subjectName.toLowerCase().replace(/\s+/g, ".")}`;
            return (
              <article
                key={renderKey}
                data-feed-post=""
                className="border-y sm:border border-[var(--sh-border)] bg-[var(--sh-surface)] sm:rounded-2xl overflow-hidden -mx-4 sm:mx-0"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full p-[1.5px] bg-gradient-to-tr from-[var(--sh-gold)] via-amber-400 to-rose-400">
                      <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-canvas)] text-[10px] font-bold text-[var(--sh-gold)]">
                        {card.subjectName.slice(0, 2).toUpperCase()}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--sh-ink)] truncate">
                        {handle}
                      </p>
                      <p className="text-[11px] text-[var(--sh-muted)] truncate">
                        {card.chapterName} · {card.language === "HI" ? "Hindi" : card.language === "MIXED" ? "EN/HI" : "EN"}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/student/tutor?topic=${encodeURIComponent(card.subjectName + " " + card.title)}`}
                    className="rounded-lg border border-[var(--sh-border)] bg-[var(--sh-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sh-ink)]"
                  >
                    AI Tutor
                  </Link>
                </div>

                <div className="px-2 sm:px-4 bg-black/95 py-1">
                  <FeedLessonMedia
                    card={card}
                    portraitFull={card.aspectRatio === "9:16"}
                    edgeToEdge={card.aspectRatio !== "9:16"}
                    onView={recordView}
                    onDoubleTapLike={() => {
                      if (!card.liked) void handleToggleLike(card);
                    }}
                  />
                </div>

                <div className="px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 text-[var(--sh-ink)]">
                      <button
                        type="button"
                        aria-label="Like lesson"
                        aria-pressed={card.liked}
                        onClick={() => void handleToggleLike(card)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold transition-transform active:scale-90"
                      >
                        <Heart className={`h-5 w-5 ${card.liked ? "fill-rose-500 text-rose-500" : ""}`} />
                        <span className="tabular-nums">{card.likesCount}</span>
                      </button>

                      {card.quiz && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(index);
                            setMobileQuizOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold transition-transform active:scale-90"
                        >
                          <BrainCircuit className="h-5 w-5 text-[var(--sh-gold)]" />
                          <span>Quiz</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setCommentTarget({ id: card.id, title: card.title })}
                        aria-label="Open comments"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold transition-transform active:scale-90"
                      >
                        <MessageCircle className="h-5 w-5" />
                        <span className="tabular-nums">{card.commentCount ?? 0}</span>
                      </button>

                      <button
                        type="button"
                        aria-label="Share lesson"
                        onClick={() => void handleShare(card)}
                        className="inline-flex items-center gap-1 text-xs font-semibold transition-transform active:scale-90"
                      >
                        <Share2 className="h-5 w-5" />
                      </button>

                      <button
                        type="button"
                        aria-label="Report lesson"
                        onClick={() => setReportTargetId(card.id)}
                        className="inline-flex items-center text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                      >
                        <Flag className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label="Save lesson"
                      aria-pressed={card.saved}
                      onClick={() => void handleToggleSave(card)}
                      className="transition-transform active:scale-90"
                    >
                      <Bookmark className={`h-5 w-5 ${card.saved ? "fill-[var(--sh-gold)] text-[var(--sh-gold)]" : ""}`} />
                    </button>
                  </div>

                  <p className="text-xs sm:text-sm font-medium text-[var(--sh-ink)] leading-snug">
                    <strong className="mr-1.5">{handle}</strong>
                    {card.title}
                  </p>

                  <details className="text-xs text-[var(--sh-muted)]">
                    <summary className="cursor-pointer font-semibold text-[var(--sh-gold)] py-1">
                      Notes &amp; Practice links
                    </summary>
                    <p className="pt-1 leading-relaxed">{card.notesSummary || card.description}</p>
                    <div className="flex flex-wrap gap-3 pt-2 font-semibold text-[var(--sh-gold)]">
                      <Link href={`/student/tutor?topic=${encodeURIComponent(card.subjectName + " " + card.title)}`}>
                        Ask AI Tutor
                      </Link>
                      <Link href={`/practice?subject=${encodeURIComponent(card.subjectName)}&topic=${encodeURIComponent(card.chapterName)}`}>
                        Practice chapter
                      </Link>
                      <Link href="/student/syllabus">Open syllabus</Link>
                    </div>
                  </details>
                </div>
              </article>
            );
          })}
          <div ref={sentinelRef} className="py-5 text-center text-xs text-[var(--sh-muted)]">
            Streaming more curated 9:16 Shorts ({verticalShortsPool.length} ready)...
          </div>
        </div>
      )}

      {/* Shared Student Comments Drawer */}
      <VideoCommentsDrawer
        contentId={commentTarget?.id ?? null}
        videoTitle={commentTarget?.title}
        open={Boolean(commentTarget)}
        onClose={() => setCommentTarget(null)}
        onCommentAdded={(cid) =>
          setFeed((prev) =>
            prev.map((c) =>
              c.id === cid ? { ...c, commentCount: (c.commentCount ?? 0) + 1 } : c,
            ),
          )
        }
      />

      {/* ── MOBILE QUICK QUIZ SHEET ──────────────────────────────────────────── */}
      {mobileQuizOpen && activeCard?.quiz && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] flex items-end bg-black/75 backdrop-blur-sm justify-center"
            onClick={() => setMobileQuizOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-sh-card ml-sh-sheet-anim w-full max-w-xl rounded-t-[22px] rounded-b-none p-5 pb-8 space-y-4 max-h-[82vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BrainCircuit className="h-4 w-4 text-[var(--sh-gold)]" />
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--sh-gold)]">
                    Quick Concept Check
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileQuizOpen(false)}
                  className="rounded-full border border-[var(--sh-border)] p-1.5 text-[var(--sh-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm font-bold text-[var(--sh-ink)]">{activeCard.quiz.question}</p>
              <div className="space-y-2">
                {activeCard.quiz.options.map((opt) => {
                  const selected = quizAnswers[activeCard.id] === opt.id;
                  const fb = quizFeedback[activeCard.id];
                  const showState = Boolean(fb && selected);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void handleAnswerCardQuiz(activeCard, opt.id)}
                      className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        showState
                          ? fb.isCorrect
                            ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                            : "border-rose-500/60 bg-rose-500/10 text-rose-300"
                          : selected
                            ? "border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-gold)]"
                            : "border-[var(--sh-border)] bg-[var(--sh-canvas)] text-[var(--sh-ink)]"
                      }`}
                    >
                      <strong className="mr-2 text-[var(--sh-gold)]">{opt.id}.</strong>
                      {opt.text}
                    </button>
                  );
                })}
              </div>
              {quizFeedback[activeCard.id] && (
                <p className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] p-3 text-xs text-[var(--sh-muted)]">
                  {quizFeedback[activeCard.id].explanation}
                </p>
              )}
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* ── PERIODIC CHALLENGE QUIZ POPUP ("Solve Quiz & Earn Trophy") ──────── */}
      {unlockOpen && unlockQuiz.length > 0 && (
        <ViewportPortal>
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="ml-sh-card ml-sh-modal-anim w-full max-w-lg max-h-[85vh] overflow-y-auto p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--sh-gold)]">
                    Streak Checkpoint · Earn Portal Breaker Trophy
                  </p>
                  <h2 className="text-lg font-bold text-[var(--sh-ink)] mt-1">
                    Quick Mastery Check
                  </h2>
                  <p className="text-xs text-[var(--sh-muted)] mt-0.5">
                    Solve this mini-quiz to lock in what you just watched and earn Trophies.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUnlockOpen(false)}
                  className="rounded-full border border-[var(--sh-border)] p-1.5 text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4">
                {unlockQuiz.map((uq, idx) => (
                  <div
                    key={uq.contentId}
                    className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] p-4 space-y-2.5"
                  >
                    <p className="text-xs font-bold text-[var(--sh-ink)]">
                      {idx + 1}. {uq.quiz.question}
                    </p>
                    <div className="space-y-1.5">
                      {uq.quiz.options.map((opt) => {
                        const picked = unlockSelections[uq.contentId] === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setUnlockSelections((prev) => ({ ...prev, [uq.contentId]: opt.id }))
                            }
                            className={`w-full text-left rounded-lg border px-3 py-2 text-xs font-medium transition ${
                              picked
                                ? "border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-gold)]"
                                : "border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-ink)]"
                            }`}
                          >
                            <strong className="mr-2 text-[var(--sh-gold)]">{opt.id}.</strong>
                            {opt.text}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockOpen(false)}
                  className="h-10 px-4 rounded-[10px] border border-[var(--sh-border)] text-xs font-semibold text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                >
                  Keep watching
                </button>
                <button
                  type="button"
                  disabled={unlockSubmitting}
                  onClick={() => void handleUnlockSubmit()}
                  className="ml-sh-gold-btn h-10 px-5 rounded-[10px] text-xs font-bold"
                >
                  {unlockSubmitting ? "Verifying..." : "Submit & Claim Trophy →"}
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* ── EARNED TROPHIES VIEWPORT MODAL ──────────────────────────────────── */}
      {badgesOpen && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setBadgesOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Your Trophies"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-sh-card ml-sh-modal-anim w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-[var(--sh-gold)]" />
                  <h2 className="text-base font-bold text-[var(--sh-ink)]">Your Trophies</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setBadgesOpen(false)}
                  aria-label="Close trophies"
                  className="rounded-full border border-[var(--sh-border)] p-1 text-[var(--sh-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {badges.length === 0 ? (
                <p className="text-sm text-[var(--sh-muted)]">
                  Watch syllabus Shorts, save key lessons, and solve quick checks to unlock collectible Trophies!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
                  {badges.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center gap-3 rounded-xl border border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] p-3"
                    >
                      <img
                        src={resolveTrophyAsset(b.badgeKey, b.title)}
                        alt={b.title}
                        className="h-10 w-10 shrink-0 object-contain"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-[var(--sh-gold)] truncate">{b.title}</p>
                        <p className="text-xs text-[var(--sh-ink)]">{b.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-1 flex justify-end">
                <Link
                  href="/student/leaderboard#achievements"
                  onClick={() => setBadgesOpen(false)}
                  className="ml-sh-gold-btn h-9 px-4 rounded-[10px] text-xs font-bold inline-flex items-center"
                >
                  Open Hall of Trophies →
                </Link>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* ── REPORT MODAL ─────────────────────────────────────────────────────── */}
      {reportTargetId && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setReportTargetId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-sh-card ml-sh-modal-anim w-full max-w-md p-6 space-y-4"
            >
              <h2 className="text-base font-bold text-[var(--sh-ink)]">
                Report Short to Teachers
              </h2>
              <p className="text-xs text-[var(--sh-muted)]">
                Helps Mindora faculty &amp; AI keep your ICSE syllabus feed accurate and distraction-free.
              </p>
              <textarea
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] p-3 text-xs text-[var(--sh-ink)] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportTargetId(null)}
                  className="h-9 px-3.5 rounded-[10px] border border-[var(--sh-border)] text-xs font-semibold text-[var(--sh-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleReportSubmit()}
                  className="ml-sh-gold-btn h-9 px-4 rounded-[10px] text-xs font-bold"
                >
                  Submit Report
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}
