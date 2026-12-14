"use client";

import { useEffect, useState } from "react";

export const MINDORA_WEAVE_THEMES = [
  { src: "/brand/mindora/01-platinum.webp", label: "Platinum Chrome" },
  { src: "/brand/mindora/16-spun-gold.webp", label: "Spun Gold" },
  { src: "/brand/mindora/12-prism.webp", label: "Spectral Prism" },
  { src: "/brand/mindora/13-neon-traces.webp", label: "Neon Traces" },
  { src: "/brand/mindora/05-liquid-amber.webp", label: "Liquid Amber" },
  { src: "/brand/mindora/08-stardust.webp", label: "Stardust" },
  { src: "/brand/mindora/06-peek.webp", label: "Curious Companions" },
  { src: "/brand/mindora/02-paper-garden.webp", label: "Paper Garden" },
  { src: "/brand/mindora/03-pixel-pulse.webp", label: "Pixel Pulse" },
  { src: "/brand/mindora/04-play-clay.webp", label: "Play Clay" },
  { src: "/brand/mindora/07-slipstream.webp", label: "Slipstream" },
  { src: "/brand/mindora/09-bauhaus.webp", label: "Bauhaus Geometry" },
  { src: "/brand/mindora/10-bubblegum.webp", label: "Chromatic Spheres" },
  { src: "/brand/mindora/11-riptide.webp", label: "Riptide" },
  { src: "/brand/mindora/14-orrery.webp", label: "Celestial Orrery" },
  { src: "/brand/mindora/15-marble.webp", label: "Marble Veins" },
] as const;

/**
 * Giant outline-free morphing Mindora Weave centerpiece.
 * Cycles smoothly across all 16 transparent 360px animated WebP loops extracted
 * from Mindora-Weave.zip so the interwoven mark blends seamlessly onto both
 * Obsidian dark stages and Warm Porcelain light surfaces with zero black box.
 */
export function MindoraMorphLogo() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setIndex((prev) => (prev + 1) % MINDORA_WEAVE_THEMES.length);
    }, 2400);

    return () => window.clearInterval(timer);
  }, []);

  // Quietly preload upcoming two transparent loops for stutter-free swaps
  useEffect(() => {
    const nextA = new Image();
    nextA.src = MINDORA_WEAVE_THEMES[(index + 1) % MINDORA_WEAVE_THEMES.length].src;
    const nextB = new Image();
    nextB.src = MINDORA_WEAVE_THEMES[(index + 2) % MINDORA_WEAVE_THEMES.length].src;
  }, [index]);

  const prevIdx = (index - 1 + MINDORA_WEAVE_THEMES.length) % MINDORA_WEAVE_THEMES.length;
  const active = MINDORA_WEAVE_THEMES[index];

  return (
    <button
      type="button"
      data-liquid-reveal="true"
      onClick={(e) => {
        e.stopPropagation();
        setIndex((i) => (i + 1) % MINDORA_WEAVE_THEMES.length);
      }}
      className="lg-hero-ml-stage"
      aria-label={`Mindora emblem (${active.label}) — click to cycle motif`}
      title={`Mindora · ${active.label} (click to switch)`}
    >
      <img
        src={MINDORA_WEAVE_THEMES[prevIdx].src}
        alt=""
        aria-hidden="true"
        className="lg-hero-ml-img lg-hero-ml-img-prev"
        draggable={false}
      />
      <img
        key={active.src}
        src={active.src}
        alt={`Mindora animated emblem — ${active.label}`}
        className="lg-hero-ml-img lg-hero-ml-img-active"
        draggable={false}
      />
    </button>
  );
}

/** Backwards-compatible export alias */
export const MlMorphLogo = MindoraMorphLogo;
