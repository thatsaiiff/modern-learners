"use client";

import React from "react";

/**
 * SymbioteAnswerFx — Organic glossy-black tendril spread overlay for student
 * answer options (MCQ, Multiple Correct, True/False).
 *
 * Purely decorative (`aria-hidden="true"`, `pointer-events-none`). Animates
 * via GPU-composited `transform` and `opacity` in `globals.css` and collapses
 * cleanly under `prefers-reduced-motion: reduce`.
 */
export function SymbioteAnswerFx({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-selected={selected ? "true" : "false"}
      className="symbiote-answer-fx"
    >
      <svg
        viewBox="0 0 400 80"
        preserveAspectRatio="none"
        className="symbiote-answer-wave"
      >
        <path
          d="M0,0 H340 C355,14 335,28 360,40 C382,51 352,65 372,80 H0 Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}
