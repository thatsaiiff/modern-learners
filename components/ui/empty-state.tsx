import React from "react";
import { cn } from "@/lib/utils";

/**
 * EmptyState — DESIGN.md section 9.1.
 *
 * "The single presentation for 'no data'. Names what is absent and, where a user
 * can act, offers that action."
 *
 * `title` is what is absent, in the user's terms — "No practice papers yet", not
 * "Empty". `description` explains why, in one sentence, only when the reason is
 * not self-evident from the title.
 *
 * `action` is a ReactNode rather than a callback so this stays a server-safe
 * component: the caller decides whether that is a link, a router push, or a
 * client-side handler, and the component never needs "use client".
 */
export interface EmptyStateProps {
  title: string;
  description?: React.ReactNode;
  /** The action a user can take, when there is one. */
  action?: React.ReactNode;
  /**
   * An illustrative glyph. Purely decorative and never the only signal, so it is
   * hidden from assistive tech.
   */
  icon?: React.ReactNode;
  /** Renders inline (no block padding) inside a table body. */
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 px-4 py-8" : "gap-3 px-6 py-14",
        className
      )}
    >
      {icon && (
        <div
          aria-hidden="true"
          className={cn(
            "flex items-center justify-center rounded-pill bg-surface-sunken text-ink-400",
            compact ? "h-10 w-10" : "h-12 w-12"
          )}
        >
          {icon}
        </div>
      )}
      <div className="max-w-sm space-y-1">
        <p className={cn("font-semibold text-ink-700", compact ? "text-body" : "text-title-sm")}>
          {title}
        </p>
        {description && <p className="text-body-sm leading-relaxed text-ink-500">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}