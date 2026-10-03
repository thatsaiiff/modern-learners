import React from "react";
import { Loader2, AlertTriangle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * B4 — table state rows.
 *
 * WHY A SHARED COMPONENT RATHER THAN THE `LoadingState` / `ErrorState` /
 * `EmptyState` PRIMITIVES
 *
 * Those primitives render a `<div>`. Inside a `<tbody>` that is invalid markup,
 * and the browser's parser will hoist the div out of the table — producing a
 * broken layout that no amount of styling fixes. An admin table therefore cannot
 * use them for its loading, error or empty state.
 *
 * The correct markup is a single `<tr>` whose `<td>` spans the table. This
 * component is that markup, in one place, so three admin tables express their
 * states identically instead of each hand-rolling a slightly different row.
 *
 * It renders NOTHING but the row, and takes `colSpan` explicitly — a table with a
 * different column count must not inherit this one's.
 *
 * Accessibility: the row carries `role="status"` (or `role="alert"` for an error,
 * which must interrupt) so a screen reader announces the change, and the empty
 * state's decorative glyph is hidden from assistive tech because the text beside
 * it already says everything.
 */
export interface TableStateRowProps {
  /** Number of columns to span. Pass the real column count. */
  colSpan: number;
  variant: "loading" | "error" | "empty";
  /** Sentence shown to the user. Never a code. */
  title: string;
  /** Optional second line explaining the state or what to do. */
  description?: string;
  onRetry?: () => void;
}

export function TableStateRow({
  colSpan,
  variant,
  title,
  description,
  onRetry,
}: TableStateRowProps) {
  const Icon = variant === "loading" ? Loader2 : variant === "error" ? AlertTriangle : Inbox;

  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center">
        <div
          className="flex flex-col items-center justify-center gap-1.5"
          // `alert` interrupts; `status` waits for a pause. An error the admin
          // cannot see is the failure this whole component exists to prevent.
          role={variant === "error" ? "alert" : "status"}
        >
          <Icon
            className={`h-6 w-6 ${
              variant === "error" ? "text-danger-fg" : "text-ink-300"
            } ${variant === "loading" ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <p
            className={`text-body font-semibold ${
              variant === "error" ? "text-danger-fg" : "text-ink-700"
            }`}
          >
            {title}
          </p>
          {description && <p className="text-body-sm text-ink-500">{description}</p>}
          {onRetry && variant === "error" && (
            <Button variant="outline" size="sm" className="mt-1.5" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}