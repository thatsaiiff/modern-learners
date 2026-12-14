"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, Search, Sparkles, Trophy, X } from "lucide-react";
import { TROPHY_COLLECTIONS, type TrophyCollectionCode, type TrophyTier } from "@/lib/achievements/catalog";
import type { EvaluatedTrophy, NewlyUnlockedTrophy } from "@/lib/services/achievement-engine.service";
import { dispatchTrophyUnlocks } from "./trophy-unlock-banner";

const TIER_STYLES: Record<TrophyTier, { pill: string; border: string }> = {
  Bronze: {
    pill: "bg-[#B88A65]/15 text-[#D4AC8B]",
    border: "border-[#B88A65]/45",
  },
  Silver: {
    pill: "bg-[#BFC5CE]/15 text-[#E1E6ED]",
    border: "border-[#BFC5CE]/45",
  },
  Gold: {
    pill: "bg-[#D9BC85]/15 text-[#D9BC85]",
    border: "border-[#D9BC85]/55",
  },
  Platinum: {
    pill: "bg-[#E3E6E9]/20 text-[#F4F7FA]",
    border: "border-[#E3E6E9]/55",
  },
  Crystal: {
    pill: "bg-[#D5D0EA]/20 text-[#ECE8FA]",
    border: "border-[#D5D0EA]/65",
  },
};

export function AchievementsShowcase({
  initialTrophies,
  initialStudyMinutes,
}: {
  initialTrophies?: EvaluatedTrophy[];
  initialStudyMinutes?: number;
}) {
  const [trophies, setTrophies] = useState<EvaluatedTrophy[]>(initialTrophies ?? []);
  const [studyMinutes, setStudyMinutes] = useState<number>(initialStudyMinutes ?? 0);
  const [earnedCount, setEarnedCount] = useState<number>(0);
  const [eligibleCount, setEligibleCount] = useState<number>(100);
  const [loading, setLoading] = useState<boolean>(!initialTrophies);

  const [searchQuery, setSearchQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | "earned" | "in_progress" | "locked" | "not_applicable">("all");
  const [collectionFilter, setCollectionFilter] = useState<"ALL" | TrophyCollectionCode>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (initialTrophies) return;
    let active = true;
    fetch("/api/student/achievements", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const rows: EvaluatedTrophy[] = data.trophies || data.badges || [];
        setTrophies(rows);
        setEarnedCount(data.earnedCount ?? rows.filter((r) => r.earned).length);
        setEligibleCount(data.eligibleCount ?? 100);
        setStudyMinutes(data.studyMinutesTotal ?? 0);
        const unlocks: NewlyUnlockedTrophy[] = data.newlyUnlocked || [];
        if (unlocks.length > 0) {
          dispatchTrophyUnlocks(unlocks);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialTrophies]);

  useEffect(() => {
    if (!selectedId) return;
    const onOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-trophy-cloud]") || target?.closest("[data-trophy-trigger]")) {
        return;
      }
      setSelectedId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedId(null);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [selectedId]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trophies.filter((t) => {
      if (stateFilter !== "all" && t.state !== stateFilter) return false;
      if (collectionFilter !== "ALL" && t.collection !== collectionFilter) return false;
      if (q) {
        const hay = `${t.name} ${t.criterion} ${t.collectionName} ${t.tier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [trophies, searchQuery, stateFilter, collectionFilter]);

  const groupedCollections = useMemo(() => {
    const groups = new Map<TrophyCollectionCode, EvaluatedTrophy[]>();
    for (const item of filtered) {
      const arr = groups.get(item.collection) ?? [];
      arr.push(item);
      groups.set(item.collection, arr);
    }
    return [...groups.entries()];
  }, [filtered]);

  const earnedTrophies = useMemo(() => trophies.filter((t) => t.earned), [trophies]);
  const selectedTrophy = useMemo(
    () => trophies.find((t) => t.id === selectedId) ?? null,
    [trophies, selectedId],
  );

  return (
    <section id="achievements" className="relative space-y-5 pt-4 scroll-mt-20">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] ml-lb-gold">
            100 CANONICAL TROPHIES · COLLECTIONS A–J
          </p>
          <h2 className="text-[22px] sm:text-[26px] font-bold tracking-tight mt-0.5">
            Hall of Achievements
          </h2>
          <p className="text-[12px] text-[var(--lb-muted)] mt-0.5 tabular-nums">
            Every step forward deserves recognition · {earnedCount} of {eligibleCount} eligible trophies earned · {studyMinutes} study mins
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--lb-line)] bg-[var(--lb-surface)] px-3.5 py-1.5 text-xs font-semibold">
          <Trophy className="h-3.5 w-3.5 ml-lb-gold" />
          <span className="tabular-nums">
            {earnedCount} / {trophies.length || 100} Trophies
          </span>
        </div>
      </div>

      {/* Earned Trophies Spotlight Strip */}
      <div className="ml-lb-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 ml-lb-gold" />
            <h3 className="text-sm font-bold tracking-tight">Trophies Earned</h3>
          </div>
          <span className="text-[11px] font-semibold ml-lb-gold tabular-nums">
            {earnedTrophies.length} unlocked
          </span>
        </div>

        {earnedTrophies.length === 0 ? (
          <p className="text-xs text-[var(--lb-muted)] py-1">
            Complete a homework assignment, quiz, or curated lesson to unlock your first Bronze trophy.
          </p>
        ) : (
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1">
            {earnedTrophies.map((t) => (
              <button
                key={`earned-${t.id}`}
                type="button"
                data-trophy-trigger
                onClick={() => setSelectedId((prev) => (prev === t.id ? null : t.id))}
                className={`flex shrink-0 items-center gap-2.5 rounded-2xl border bg-[var(--sh-canvas)] px-3 py-2 text-left transition-transform duration-150 hover:-translate-y-0.5 ${TIER_STYLES[t.tier].border}`}
              >
                <img src={t.assetPath} alt={t.name} className="h-9 w-9 shrink-0 object-contain" />
                <div>
                  <span className="block text-xs font-bold leading-tight">{t.name}</span>
                  <span className="block text-[10px] font-semibold text-[var(--sh-gold)]">
                    {t.tier} Trophy
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--lb-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search trophies, streaks, subjects..."
            aria-label="Search trophies"
            className="h-9 w-full rounded-full border border-[var(--lb-line)] bg-[var(--lb-surface)] pl-8 pr-3 text-xs text-[var(--lb-text)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "earned", label: "Earned" },
              { id: "in_progress", label: "In progress" },
              { id: "locked", label: "Locked" },
              { id: "not_applicable", label: "N/A" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStateFilter(f.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                stateFilter === f.id
                  ? "bg-[var(--sh-gold)] text-[#101114]"
                  : "border border-[var(--lb-line)] bg-[var(--lb-surface)] text-[var(--lb-muted)]"
              }`}
            >
              {f.label}
            </button>
          ))}

          <select
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value as "ALL" | TrophyCollectionCode)}
            aria-label="Filter collection"
            className="h-8 rounded-full border border-[var(--lb-line)] bg-[var(--lb-surface)] px-2.5 text-[11px] font-semibold text-[var(--lb-text)]"
          >
            <option value="ALL">All Collections (A–J)</option>
            {(Object.keys(TROPHY_COLLECTIONS) as TrophyCollectionCode[]).map((code) => (
              <option key={code} value={code}>
                {code}: {TROPHY_COLLECTIONS[code].name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Floating Speech Cloud Tooltip / Detail Panel */}
      {selectedTrophy && (
        <div
          data-trophy-cloud
          role="dialog"
          aria-label={selectedTrophy.name}
          className="fixed bottom-24 left-1/2 z-50 w-[min(92vw,390px)] -translate-x-1/2 md:static md:translate-x-0 md:w-full md:max-w-lg rounded-3xl border border-[var(--sh-gold)] bg-[var(--sh-surface)] px-5 py-4 shadow-2xl ml-sh-modal-anim"
        >
          <div className="flex items-start gap-3.5">
            <img
              src={selectedTrophy.assetPath}
              alt={selectedTrophy.name}
              className={`h-16 w-16 shrink-0 object-contain ${
                selectedTrophy.earned ? "" : "grayscale opacity-55"
              }`}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${TIER_STYLES[selectedTrophy.tier].pill}`}
                >
                  {selectedTrophy.tier} · Collection {selectedTrophy.collection}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-full p-1 text-[var(--sh-muted)]"
                  aria-label="Close trophy details"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <h3 className="text-sm font-bold text-[var(--sh-ink)]">
                {selectedTrophy.name}
              </h3>
              <p className="text-xs leading-relaxed text-[var(--sh-muted)]">
                {selectedTrophy.criterion}
              </p>

              {selectedTrophy.earned ? (
                <p className="pt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Trophy Earned{" "}
                  {selectedTrophy.earnedAt
                    ? `· ${new Date(selectedTrophy.earnedAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}`
                    : ""}
                </p>
              ) : selectedTrophy.state === "not_applicable" ? (
                <p className="pt-1 text-[11px] text-[var(--sh-muted)]">
                  Not offered in your current syllabus yet.
                </p>
              ) : (
                <div className="pt-1.5 space-y-1.5">
                  {selectedTrophy.currentValue !== null && selectedTrophy.targetValue !== null && (
                    <p className="text-[11px] font-semibold text-[var(--sh-gold)] tabular-nums">
                      Progress: {selectedTrophy.currentValue} of {selectedTrophy.targetValue} {selectedTrophy.unit ?? ""}
                    </p>
                  )}
                  <Link
                    href={selectedTrophy.actionHref}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--sh-gold)] hover:underline"
                  >
                    Go earn this trophy <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 100 Trophies Grouped by Collection A-J */}
      {loading ? (
        <div className="ml-lb-card p-6 text-center text-xs text-[var(--lb-muted)]">
          Evaluating your verified trophies across Collections A–J...
        </div>
      ) : groupedCollections.length === 0 ? (
        <div className="ml-lb-card p-6 text-center text-xs text-[var(--lb-muted)]">
          No trophies match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedCollections.map(([colCode, colItems]) => {
            const colMeta = TROPHY_COLLECTIONS[colCode];
            const colEarned = colItems.filter((i) => i.earned).length;
            return (
              <div key={colCode} className="ml-lb-card p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold tracking-tight">
                      {colCode}. {colMeta.name}
                    </h3>
                    <p className="text-[11px] text-[var(--lb-muted)]">{colMeta.subtitle}</p>
                  </div>
                  <span className="text-[11px] font-bold ml-lb-gold tabular-nums">
                    {colEarned}/{colItems.length} earned
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                  {colItems.map((t) => {
                    const isEarned = t.earned;
                    const isNa = t.state === "not_applicable";
                    const isSelected = selectedId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        data-trophy-trigger
                        onClick={() => setSelectedId((prev) => (prev === t.id ? null : t.id))}
                        className={`relative flex flex-col items-center text-center rounded-2xl border p-3 transition-all duration-150 ${
                          isEarned
                            ? `bg-[var(--sh-canvas)] hover:-translate-y-0.5 ${TIER_STYLES[t.tier].border}`
                            : isNa
                              ? "border-[var(--lb-line)] bg-[var(--lb-surface)] opacity-30 grayscale"
                              : "border-[var(--lb-line)] bg-[var(--lb-surface)] opacity-60 grayscale hover:opacity-85"
                        } ${isSelected ? "ring-2 ring-[var(--sh-gold)]" : ""}`}
                      >
                        {!isEarned && (
                          <Lock
                            aria-hidden="true"
                            className="absolute top-2 right-2 h-3 w-3 text-[var(--lb-muted)]"
                          />
                        )}
                        <img
                          src={t.assetPath}
                          alt=""
                          aria-hidden="true"
                          className="h-12 w-12 mb-2 object-contain"
                        />
                        <span className="text-[11px] font-bold leading-tight line-clamp-2 min-h-[2rem]">
                          {t.name}
                        </span>
                        <span className="mt-1 text-[10px] text-[var(--lb-muted)] tabular-nums">
                          {isEarned
                            ? t.tier
                            : isNa
                              ? "N/A"
                              : t.currentValue !== null && t.targetValue !== null
                                ? `${t.currentValue}/${t.targetValue}`
                                : "Locked"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
