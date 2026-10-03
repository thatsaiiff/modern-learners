import React from "react";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

/**
 * LoadingState — DESIGN.md section 9.1.
 *
 * "The single presentation for pending data. Never a bare spinner with no
 * context; it states what is loading."
 *
 * `label` is therefore required, not optional. A screen that renders this
 * component without saying what it is fetching has produced exactly the
 * defect the contract exists to prevent.
 *
 * Announced to assistive tech via `role="status"` + `aria-live="polite"`, so a
 * screen-reader user learns that content is arriving rather than meeting a
 * silent empty region. The spinner glyph itself is `aria-hidden`, so it is not
 * announced twice.
 */
export interface LoadingStateProps {
  /** What is loading. Required: a bare spinner is not an acceptable state. */
  label: string;
  className?: string;
  /** Renders inline (no block padding) inside a table row or a toolbar. */
  compact?: boolean;
}

export function LoadingState({ label, className, compact = false }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center justify-center gap-2.5 text-ink-500",
        compact ? "py-4" : "py-12",
        className
      )}
    >
      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" aria-hidden="true" />
      <span className={compact ? "text-body-sm" : "text-body"}>{label}</span>
    </div>
  );
}

/**
 * Skeleton placeholder for a list that is about to arrive.
 *
 * Uses `aria-hidden` deliberately: the surrounding region should carry the
 * LoadingState's live status, and a screen reader must not announce N blocks of
 * meaningless text. Purely visual, and `motion-safe` guards the pulse under
 * prefers-reduced-motion.
 */
export function SkeletonList({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("space-y-2", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 rounded-base bg-surface-sunken motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}