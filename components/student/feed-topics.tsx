"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  CheckSquare,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  getSubjectsForClass,
  subjectKey,
  topicKey,
  type FeedSetup,
  type StudyPost,
} from "@/lib/services/feed-curation";
import { DistractionFreeVideoPlayer } from "./distraction-free-video-player";
import { VideoCommentsDrawer } from "./video-comments-drawer";

export interface SuggestedTopicItem {
  subject: string;
  title: string;
  key: string;
}

export function FeedTopics({
  setup,
  classNumber = 9,
  onSaved,
}: {
  setup: FeedSetup;
  classNumber?: number;
  onSaved: () => void;
}) {
  const gradeSubjects = useMemo(() => getSubjectsForClass(classNumber), [classNumber]);
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(gradeSubjects);
  const [selected, setSelected] = useState<string[]>(setup.selected);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const allSubjectsSelected = selectedSubjects.length === gradeSubjects.length;

  const matchingChapters = useMemo(() => {
    const pickedKeys = new Set(selectedSubjects.map(subjectKey));
    return setup.choices.filter((c) => pickedKeys.has(subjectKey(c.subject)));
  }, [setup.choices, selectedSubjects]);

  const allChaptersSelected =
    matchingChapters.length > 0 &&
    matchingChapters.every((c) => selected.includes(topicKey(c)));

  if (setup.hasSyllabus) return null;

  if (!setup.needsTopics && !editing) {
    return (
      <div className="flex items-center justify-between gap-2 px-1 py-1 text-xs">
        <span className="text-[var(--sh-muted)]">
          Curated for <strong className="text-[var(--sh-ink)]">{selected.length}</strong> exam chapters
        </span>
        <button
          type="button"
          onClick={() => {
            setStep(1);
            setEditing(true);
          }}
          className="font-semibold text-[var(--sh-gold)] hover:underline"
        >
          Edit exam chapters
        </button>
      </div>
    );
  }

  function toggleSubject(subj: string) {
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj],
    );
  }

  function toggleAllSubjects() {
    setSelectedSubjects(allSubjectsSelected ? [] : [...gradeSubjects]);
  }

  function toggleAllChapters() {
    if (allChaptersSelected) {
      const visibleSet = new Set(matchingChapters.map(topicKey));
      setSelected((prev) => prev.filter((k) => !visibleSet.has(k)));
    } else {
      const merged = new Set([...selected, ...matchingChapters.map(topicKey)]);
      setSelected([...merged]);
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/student/learn/feed", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topics: selected }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Chapters could not be saved. Try again.");
      }
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chapters could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Curate your exam study feed"
      className="ml-sh-card p-5 sm:p-7 space-y-5 ml-sh-modal-anim"
    >
      {step === 1 ? (
        <>
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--sh-gold)]">
              STEP 1 OF 2 · CLASS {classNumber} ICSE
            </p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--sh-ink)]">
              Choose the subjects you study
            </h2>
            <p className="text-xs sm:text-sm text-[var(--sh-muted)]">
              Pick your Class {classNumber} subjects below so we can shortlist probable upcoming exam chapters for your video feed.
            </p>
          </div>

          <button
            type="button"
            onClick={toggleAllSubjects}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] px-3.5 py-2 text-xs font-bold text-[var(--sh-ink)] hover:border-[var(--sh-nav-active-border)] transition"
          >
            {allSubjectsSelected ? (
              <CheckSquare className="h-4 w-4 text-[var(--sh-gold)]" />
            ) : (
              <Square className="h-4 w-4 text-[var(--sh-muted)]" />
            )}
            <span>Select All Subjects</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {gradeSubjects.map((subj) => {
              const checked = selectedSubjects.includes(subj);
              return (
                <button
                  key={subj}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggleSubject(subj)}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-all active:scale-[0.98] ${
                    checked
                      ? "border-[var(--sh-gold)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-ink)]"
                      : "border-[var(--sh-border)] bg-[var(--sh-canvas)] text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  <div>
                    <span className="block text-sm font-bold text-[var(--sh-ink)]">
                      {subj}
                    </span>
                    <span className="text-[11px] text-[var(--sh-muted)]">
                      ICSE Class {classNumber} curriculum
                    </span>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      checked
                        ? "border-[var(--sh-gold)] bg-[var(--sh-gold)] text-[#101114]"
                        : "border-[var(--sh-border)] text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--sh-divider)]">
            <button
              type="button"
              disabled={selectedSubjects.length === 0}
              onClick={() => setStep(2)}
              className="ml-sh-gold-btn h-11 px-6 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <span>Next: Probable exam chapters</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <Link
              href="/student/syllabus"
              className="text-xs font-semibold text-[var(--sh-muted)] hover:text-[var(--sh-gold)] text-center"
            >
              Or upload full school syllabus →
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to subjects
              </button>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--sh-gold)]">
                STEP 2 OF 2
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--sh-ink)]">
              Choose chapters coming in your exam
            </h2>
            <p className="text-xs sm:text-sm text-[var(--sh-muted)]">
              Select at least 3 probable ICSE Class {classNumber} exam chapters — your feed will auto-curate and mix YouTube &amp; Instagram study videos for them.
            </p>
          </div>

          <button
            type="button"
            onClick={toggleAllChapters}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] px-3.5 py-2 text-xs font-bold text-[var(--sh-ink)] hover:border-[var(--sh-nav-active-border)] transition"
          >
            {allChaptersSelected ? (
              <CheckSquare className="h-4 w-4 text-[var(--sh-gold)]" />
            ) : (
              <Square className="h-4 w-4 text-[var(--sh-muted)]" />
            )}
            <span>Select All Probable Exam Chapters ({matchingChapters.length})</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[44vh] overflow-y-auto pr-1">
            {matchingChapters.map((t) => {
              const key = topicKey(t);
              const isPicked = selected.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  aria-pressed={isPicked}
                  onClick={() =>
                    setSelected((prev) =>
                      isPicked ? prev.filter((v) => v !== key) : [...prev, key],
                    )
                  }
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all active:scale-[0.98] ${
                    isPicked
                      ? "border-[var(--sh-gold)] bg-[var(--sh-nav-active-bg)] text-[var(--sh-ink)]"
                      : "border-[var(--sh-border)] bg-[var(--sh-canvas)] text-[var(--sh-ink)] hover:border-[var(--sh-nav-active-border)]"
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--sh-gold)]">
                      {t.subject}
                    </span>
                    <span className="mt-0.5 block text-xs sm:text-sm font-semibold leading-snug line-clamp-2">
                      {t.title}
                    </span>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      isPicked
                        ? "border-[var(--sh-gold)] bg-[var(--sh-gold)] text-[#101114]"
                        : "border-[var(--sh-border)] text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                </button>
              );
            })}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-400">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--sh-divider)]">
            <button
              type="button"
              className="ml-sh-gold-btn h-11 px-6 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-45"
              disabled={selected.length < 3 || busy}
              onClick={save}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? "Curating exam feed…"
                  : `Curate my feed · ${selected.length} selected`}
              </span>
            </button>

            <span className="text-[11px] text-[var(--sh-muted)] text-center">
              Pick {Math.max(0, 3 - selected.length)} more if under 3
            </span>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Instagram-style "Suggestions for you" horizontal swipe carousel (matches Screenshot 4).
 */
export function SuggestionsForYouRow({
  suggestions,
  classNumber,
  onFollowTopic,
}: {
  suggestions: SuggestedTopicItem[];
  classNumber: number;
  onFollowTopic: (topicKey: string) => Promise<void>;
}) {
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});
  const [following, setFollowing] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const visible = suggestions.filter((s) => !dismissed[s.key]);
  if (visible.length === 0) return null;

  return (
    <section
      aria-label="Suggestions for you"
      className="border-y sm:border border-[var(--sh-border)] bg-[var(--sh-surface)] sm:rounded-2xl py-4 space-y-3 -mx-4 sm:mx-0"
    >
      <div className="flex items-center justify-between px-4">
        <h3 className="text-sm font-bold text-[var(--sh-ink)]">Suggestions for you</h3>
        <Link
          href="/student/syllabus"
          className="text-xs font-semibold text-[var(--sh-gold)] hover:underline"
        >
          See all
        </Link>
      </div>

      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 pb-1 snap-x snap-mandatory">
        {visible.map((item) => {
          const isFollowed = Boolean(following[item.key]);
          const monogram = item.subject.slice(0, 2).toUpperCase();

          return (
            <div
              key={item.key}
              className="snap-start relative flex w-[164px] shrink-0 flex-col items-center rounded-2xl border border-[var(--sh-border)] bg-[var(--sh-canvas)] p-3.5 text-center"
            >
              <button
                type="button"
                aria-label={`Dismiss ${item.title}`}
                onClick={() => setDismissed((prev) => ({ ...prev, [item.key]: true }))}
                className="absolute top-2 right-2 rounded-full p-1 text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>

              <div className="mb-2.5 flex h-14 w-14 items-center justify-center rounded-full p-[2px] bg-gradient-to-tr from-[var(--sh-gold)] via-amber-400 to-rose-400">
                <div className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-surface)] text-sm font-bold text-[var(--sh-gold)]">
                  {monogram}
                </div>
              </div>

              <p className="text-xs font-bold text-[var(--sh-ink)] line-clamp-2 min-h-[2rem]">
                {item.title}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--sh-muted)] truncate w-full">
                {item.subject} · Class {classNumber}
              </p>

              <button
                type="button"
                disabled={busyKey === item.key || isFollowed}
                onClick={async () => {
                  setBusyKey(item.key);
                  try {
                    await onFollowTopic(item.key);
                    setFollowing((prev) => ({ ...prev, [item.key]: true }));
                  } finally {
                    setBusyKey(null);
                  }
                }}
                className={`mt-3 w-full rounded-xl py-1.5 text-xs font-bold transition active:scale-95 ${
                  isFollowed
                    ? "border border-[var(--sh-border)] bg-[var(--sh-surface)] text-[var(--sh-muted)]"
                    : "ml-sh-gold-btn"
                }`}
              >
                {isFollowed ? "Added ✓" : busyKey === item.key ? "Adding…" : "Study +"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Instagram-native Curated Video Study Post (auto-plays >= 50% viewport, ZERO seekbar, live comments).
 */
export function SyllabusPost({ post }: { post: StudyPost }) {
  const ref = useRef<HTMLElement>(null);
  const [video, setVideo] = useState(post.video);
  const [inView, setInView] = useState(false);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let requested = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.intersectionRatio >= 0.5);
        if (!entry.isIntersecting || requested) return;
        requested = true;
        const params = new URLSearchParams({
          query: post.title,
          subject: post.subject,
        });
        fetch("/api/student/study-videos?" + params, {
          signal: controller.signal,
        })
          .then(async (response) => {
            if (!response.ok) return;
            const data = await response.json();
            if (controller.signal.aborted) return;
            const found = (data.videos ?? []).filter((v: { embedUrl?: string }) =>
              v.embedUrl?.startsWith("https://www.youtube-nocookie.com/embed/"),
            );
            if (found.length) {
              setVideo(found[0]);
            }
          })
          .catch(() => {});
      },
      { rootMargin: "-10% 0px -10% 0px", threshold: [0, 0.25, 0.5, 0.75] },
    );
    if (ref.current) observer.observe(ref.current);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [post.subject, post.title]);

  if (!video?.embedUrl) {
    return null;
  }

  const handle = `${post.subject.toLowerCase().replace(/\s+/g, ".")}`;

  return (
    <article
      ref={ref}
      className="border-y sm:border border-[var(--sh-border)] bg-[var(--sh-surface)] sm:rounded-2xl overflow-hidden -mx-4 sm:mx-0"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full p-[1.5px] bg-gradient-to-tr from-[var(--sh-gold)] via-amber-400 to-rose-400">
            <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--sh-canvas)] text-[10px] font-bold text-[var(--sh-gold)]">
              {post.subject.slice(0, 2).toUpperCase()}
            </span>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--sh-ink)] truncate">{handle}</p>
            <p className="text-[11px] text-[var(--sh-muted)] truncate">
              Exam Topic · {post.title}
            </p>
          </div>
        </div>
        <Link
          href={`/student/tutor?topic=${encodeURIComponent(`${post.subject}: ${post.title}`)}`}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--sh-nav-active-border)] bg-[var(--sh-nav-active-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sh-gold)]"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
          <span>AI Tutor</span>
        </Link>
      </div>

      <DistractionFreeVideoPlayer
        title={video.title}
        sourceType="YOUTUBE_SHORT"
        embedUrl={video.embedUrl}
        aspectRatio="16:9"
        edgeToEdge
        activeInViewport={inView}
        onDoubleTapLike={() => setLiked(true)}
      />

      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4 text-[var(--sh-ink)]">
            <button
              type="button"
              onClick={() => setLiked((p) => !p)}
              className="inline-flex items-center gap-1 text-xs font-semibold transition-transform active:scale-90"
            >
              <Heart className={`h-5 w-5 ${liked ? "fill-rose-500 text-rose-500" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              aria-label="Open comments"
              className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--sh-gold)]"
            >
              <MessageCircle className="h-5 w-5" />
            </button>
            <Link
              href={`/practice?subject=${encodeURIComponent(post.subject)}`}
              className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--sh-gold)]"
              title="Practice chapter"
            >
              <Repeat2 className="h-5 w-5" />
            </Link>
            <Link
              href={`/student/tutor?topic=${encodeURIComponent(`${post.subject}: ${post.title}`)}`}
              className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--sh-gold)]"
              title="Ask AI Tutor"
            >
              <Send className="h-5 w-5" />
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setSaved((p) => !p)}
            aria-label="Bookmark topic"
            className="text-[var(--sh-ink)] transition-transform active:scale-90"
          >
            <Bookmark className={`h-5 w-5 ${saved ? "fill-[var(--sh-gold)] text-[var(--sh-gold)]" : ""}`} />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--sh-ink)]">
          <strong className="mr-1.5">{handle}</strong>
          {video.title}
        </p>
      </div>

      <VideoCommentsDrawer
        contentId={post.id}
        videoTitle={video.title}
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
      />
    </article>
  );
}
