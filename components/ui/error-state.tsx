"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * ErrorState — DESIGN.md section 9.1.
 *
 * "The single presentation for a failed load or action. States what failed and
 * offers a retry where retrying is meaningful."
 *
 * DESIGN.md section 2.5 is explicit that a screen that fails silently is a
 * defect: "If a fetch fails and the user is told nothing, the error state is
 * missing, not the data." A failed request must render this, never a console
 * message and never `alert()`.
 *
 * `role="alert"` + `aria-live="assertive"` so the failure is announced the moment
 * it happens, rather than only being visible to someone who is already looking
 * at that part of the page.
 *
 * `onRetry` is optional because retrying is only meaningful where the failure is
 * plausibly transient. For a 403 or a validation failure there is nothing to
 * retry, so the state omits the button instead of offering a useless one.
 *
 * Client component because `onRetry` is a function prop.
 */
export interface ErrorStateProps {
  /** What failed, in the user's terms. */
  title?: string;
  /** The specific reason, when it is safe and useful to show. */
  description?: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
  /** Renders inline (no block padding) inside a table body. */
  compact?: boolean;
}

export function ErrorState({
  title = "Something went wrong",
  description = "We could not load this. Please try again.",
  onRetry,
  retryLabel = "Try again",
  className,
  compact = false,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 px-4 py-8" : "gap-3 px-6 py-12",
        className
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "flex items-center justify-center rounded-pill bg-danger-bg text-danger-fg",
          compact ? "h-10 w-10" : "h-12 w-12"
        )}
      >
        <AlertCircle className={compact ? "h-5 w-5" : "h-6 w-6"} />
      </div>
      <div className="max-w-sm space-y-1">
        <p className={cn("font-semibold text-ink-900", compact ? "text-body" : "text-title-sm")}>
          {title}
        </p>
        <p className="text-body-sm leading-relaxed text-ink-500">{description}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-1">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}