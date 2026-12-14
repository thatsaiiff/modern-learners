"use client";

import React, { useState } from "react";

interface FlipCardProps {
  front: React.ReactNode;
  back: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}

/**
 * Interactive 3D Product Flip card (Effect 07) built on `.ml-3d-flip-wrap`.
 * Keyboard accessible (Enter/Space) and respects prefers-reduced-motion.
 */
export function FlipCard({ front, back, className = "", ariaLabel }: FlipCardProps) {
  const [flipped, setFlipped] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      aria-label={ariaLabel || "Flip card to inspect details"}
      onClick={(e) => {
        if ((e.target as HTMLElement)?.closest("a, button")) return;
        setFlipped((prev) => !prev);
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement)?.closest("a, button")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setFlipped((prev) => !prev);
        }
      }}
      className={`ml-3d-flip-wrap cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-control ${className}`}
    >
      <div className={`ml-3d-flip-inner h-full ${flipped ? "is-flipped" : ""}`}>
        <div className="ml-3d-flip-face h-full">{front}</div>
        <div className="ml-3d-flip-face ml-3d-flip-back h-full">{back}</div>
      </div>
    </div>
  );
}
