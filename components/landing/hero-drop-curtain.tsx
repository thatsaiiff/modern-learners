"use client";

import { useEffect, useState } from "react";
import { BrandLogoMark } from "@/components/ui/brand-logo";

type DropPhase = "idle" | "preloading" | "dropping" | "done";

const SESSION_KEY = "mindora_hero_drop_seen";

/**
 * Hero Drop preloader curtain inspired by herodrop.mov:
 * - Zero SSR flash/blanking: page renders complete without JS.
 * - On initial session visit (when motion is allowed), stages a crisp
 *   Champagne Gold curtain with the centered Mindora weave emblem that lifts
 *   into the centered navbar while the rounded-corner hero drops into place.
 */
export function HeroDropCurtain() {
  const [phase, setPhase] = useState<DropPhase>("idle");

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPhase("done");
      return;
    }

    try {
      if (window.sessionStorage.getItem(SESSION_KEY) === "1") {
        setPhase("done");
        return;
      }
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Ignore storage failures in private browsing contexts
    }

    setPhase("preloading");
    const dropTimer = window.setTimeout(() => setPhase("dropping"), 480);
    const doneTimer = window.setTimeout(() => setPhase("done"), 1380);

    return () => {
      window.clearTimeout(dropTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "idle" || phase === "done") return null;

  return (
    <div
      className="lg-hero-drop-curtain"
      data-phase={phase}
      aria-hidden="true"
    >
      <div className="lg-hero-drop-curtain-badge">
        <span className="lg-hero-drop-curtain-mark">
          <BrandLogoMark className="lg-hero-drop-curtain-svg" />
        </span>
        <span className="lg-hero-drop-curtain-word">MINDORA</span>
      </div>
    </div>
  );
}
