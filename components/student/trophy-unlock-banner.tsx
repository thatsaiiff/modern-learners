"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, Trophy, X } from "lucide-react";
import type { NewlyUnlockedTrophy } from "@/lib/services/achievement-engine.service";

export function dispatchTrophyUnlocks(items?: NewlyUnlockedTrophy[]) {
  if (typeof window === "undefined" || !items || items.length === 0) return;
  window.dispatchEvent(new CustomEvent("ml-trophy-unlocked", { detail: items }));
}

export function TrophyUnlockReveal({
  initialQueue = [],
}: {
  initialQueue?: NewlyUnlockedTrophy[];
}) {
  const [queue, setQueue] = useState<NewlyUnlockedTrophy[]>(initialQueue);

  useEffect(() => {
    const onUnlock = (ev: Event) => {
      const items = (ev as CustomEvent<NewlyUnlockedTrophy[]>).detail ?? [];
      if (items.length === 0) return;
      setQueue((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const novel = items.filter((i) => !seen.has(i.id));
        return [...prev, ...novel];
      });
    };
    window.addEventListener("ml-trophy-unlocked", onUnlock);
    return () => window.removeEventListener("ml-trophy-unlocked", onUnlock);
  }, []);

  const current = queue[0];
  if (!current) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-20 left-1/2 z-50 w-[min(92vw,410px)] -translate-x-1/2 ml-trophy-reveal"
    >
      <div className="ml-sh-card ml-trophy-shimmer relative overflow-hidden rounded-2xl border border-[var(--sh-gold)] bg-[var(--sh-surface)] p-4 shadow-2xl">
        <div className="flex items-center gap-3.5">
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
            <img
              src={current.assetPath}
              alt={current.name}
              className="h-14 w-14 object-contain"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--sh-gold)]">
              <Sparkles className="h-3 w-3" />
              Achievement Unlocked · {current.tier} Trophy
            </p>
            <h3 className="text-sm font-bold text-[var(--sh-ink)] truncate">
              You have earned Trophy: {current.name}
            </h3>
            <p className="text-[11px] text-[var(--sh-muted)] line-clamp-1">
              {current.criterion}
            </p>
            <Link
              href="/student/leaderboard#achievements"
              onClick={() => setQueue((prev) => prev.slice(1))}
              className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-[var(--sh-gold)] hover:underline"
            >
              <Trophy className="h-3 w-3" />
              Open Hall of Achievements →
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setQueue((prev) => prev.slice(1))}
            aria-label="Dismiss trophy notification"
            className="self-start rounded-full border border-[var(--sh-border)] p-1 text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
