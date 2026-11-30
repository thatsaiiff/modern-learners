import React from "react";

interface BrandLogoMarkProps {
  className?: string;
}

/**
 * Geometric interlocking "ML" (Modern Learners) monogram mark.
 */
export function BrandLogoMark({ className = "h-5 w-5" }: BrandLogoMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* Interlocking M */}
      <path
        d="M3.25 18.25V5.75L8.25 12.75L13.25 5.75V18.25"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Architectural L */}
      <path
        d="M16.5 5.75V18.25H21.25"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Signature spark dot */}
      <circle cx="20.75" cy="6.25" r="1.4" fill="#fbbf24" />
    </svg>
  );
}

/**
 * Portal brand emblem with Liquid Glass sheen and "ML" monogram.
 */
export function PortalBrandEmblem({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-control bg-brand-600 text-white shadow-lifted border border-white/30 ${className}`}
      style={{
        background: "linear-gradient(145deg, #6366f1 0%, #4f46e5 55%, #3730a3 100%)",
      }}
      aria-hidden="true"
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 opacity-40"
        style={{
          background: "linear-gradient(180deg, rgba(255,255,255,0.65) 0%, transparent 100%)",
        }}
      />
      <BrandLogoMark className="relative z-10 h-5 w-5" />
    </div>
  );
}
