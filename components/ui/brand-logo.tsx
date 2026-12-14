import React from "react";

interface BrandLogoMarkProps {
  className?: string;
}

/**
 * Geometric interlocking Mindora Weave monogram mark matching Mindora-Weave-60fps.
 * Uses clean architectural ribbon geometry for crisp rendering from 16px icons
 * up to Hero Drop preloader emblems.
 */
export function BrandLogoMark({ className = "h-5 w-5" }: BrandLogoMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* Upper-left sweeping S-ribbon */}
      <path
        d="M30 10C18.5 9.2 10 17.5 11.2 28.5C12.1 36.2 20.6 39.2 28.2 44.8"
        stroke="currentColor"
        strokeWidth="6.2"
        strokeLinecap="round"
      />
      {/* Upper-right interlocking weave ribbon */}
      <path
        d="M25.5 24.5C31.5 14 40 9.5 48.2 12.8C55.4 15.8 55.8 25.5 52 31.8"
        stroke="currentColor"
        strokeWidth="6.2"
        strokeLinecap="round"
      />
      {/* Lower-right diagonal return */}
      <path
        d="M34 19.2C41.6 24.8 50.1 27.8 51.2 35.5C52.6 46.5 44.1 54.8 32.8 54"
        stroke="currentColor"
        strokeWidth="6.2"
        strokeLinecap="round"
      />
      {/* Lower-left interlocking weave return */}
      <path
        d="M12 32.2C8.2 38.5 8.6 48.2 15.8 51.2C24 54.5 32.5 50 38.5 39.5"
        stroke="currentColor"
        strokeWidth="6.2"
        strokeLinecap="round"
      />
      {/* Subtle Champagne Gold woven pivot dot */}
      <circle cx="48.5" cy="14" r="3" fill="#D9BC85" />
    </svg>
  );
}

/**
 * Portal brand emblem with obsidian surface sheen and crisp Mindora Weave geometry,
 * cleanly inverted in Light Mode.
 */
export function PortalBrandEmblem({ className = "" }: { className?: string }) {
  return (
    <div
      className={`ml-brand-emblem relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-control shadow-lifted border ${className}`}
      aria-hidden="true"
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 opacity-30"
        style={{
          background: "linear-gradient(180deg, rgba(255,255,255,0.45) 0%, transparent 100%)",
        }}
      />
      <BrandLogoMark className="relative z-10 h-5 w-5" />
    </div>
  );
}
