import React from "react";
import { cn } from "@/lib/utils";

/**
 * Table — DESIGN.md section 9.
 *
 * Contract: variants striped | bordered | compact, sizes sm | md.
 *
 * Built because 15 hand-built `<table>` elements across 14 files had drifted
 * apart: two of them had lost the header's `font-semibold` and hard-coded
 * `font-bold` instead, and eight had each re-invented the same empty-state row.
 * This is the single definition.
 *
 * Data tables are the documented exception to the centred-readable-width rule
 * (DESIGN.md section 7): they are allowed to use the full width, so there is no
 * max-width here. They are also the one intentionally DENSE surface — that is a
 * deliberate choice for this component, not an accident.
 *
 * Responsiveness: a results or leaderboard table on a 360px phone is the hardest
 * layout in the product. Rather than squeeze columns illegibly, `Table` scrolls
 * horizontally inside its own container and the scroll region is focusable and
 * labelled, so a keyboard user can actually pan it.
 */

export type TableVariant = "striped" | "bordered" | "compact";
export type TableSize = "sm" | "md";

const CELL_PAD: Record<TableSize, string> = {
  sm: "px-3 py-2",
  md: "px-4 py-3",
};

const CELL_TEXT: Record<TableSize, string> = {
  sm: "text-body-sm",
  md: "text-body",
};

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  variant?: TableVariant;
  size?: TableSize;
  /**
   * Names the table for assistive tech and labels its scroll container. Required
   * in practice: an unlabelled data table gives a screen-reader user no idea what
   * the figures belong to.
   */
  caption: string;
  /** Rendered inside the scroll container when there are no rows. */
  emptyState?: React.ReactNode;
  className?: string;
}

export function Table({
  variant = "striped",
  size = "md",
  caption,
  emptyState,
  className,
  children,
  ...props
}: TableProps) {
  // `striped` and `bordered` differ in whether row separators come from the
  // shared `divide-y` on the body or from a border on every cell, so a bordered
  // table reads as a grid rather than a zebra.
  const bodyClass = variant === "bordered" ? "" : "divide-y divide-ink-200";

  return (
    /*
     * tabIndex + role: a horizontally scrollable region must be reachable by
     * keyboard, otherwise content scrolled off-screen is unreachable for anyone
     * not using a pointer.
     */
    <div
      tabIndex={0}
      role="region"
      aria-label={caption}
      className="w-full overflow-x-auto rounded-panel border border-ink-200 bg-surface-raised"
    >
      <table className={cn("w-full border-collapse text-left", CELL_TEXT[size], className)} {...props}>
        {/*
          A real <caption> carries the table's accessible name and is the correct
          element for it. `sr-only` because the visual page already shows a heading
          and a duplicate visible caption is noise.
        */}
        <caption className="sr-only">{caption}</caption>
        {/*
          `emptyState` is a row, not a node: a state that is not a `<tr>` inside a
          `<tbody>` is invalid table markup. Callers pass TableStateRow.
        */}
        {emptyState && (
          <tbody className={cn(bodyClass)}>
            {emptyState}
          </tbody>
        )}
        {children}
      </table>
    </div>
  );
}

export function TableHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-surface-sunken", className)} {...props} />;
}

export function TableBody({
  className,
  bordered = false,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement> & { bordered?: boolean }) {
  return (
    <tbody className={cn(bordered ? "" : "divide-y divide-ink-200", className)} {...props} />
  );
}

/** A cell that draws its own separator, for the `bordered` table variant. */
export function TableCellBordered({
  className,
  size,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & { size?: TableSize }) {
  return <TableCell className={cn("border-l border-ink-200 first:border-l-0", className)} size={size} {...props} />;
}

export function TableRow({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn(
        "transition-colors duration-fast ease-base hover:bg-surface-sunken",
        className
      )}
      {...props}
    />
  );
}

export function TableHead({
  className,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-ink-200 text-label font-semibold uppercase tracking-[0.02em] text-ink-500",
        className
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  size,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & { size?: TableSize }) {
  return (
    <td
      className={cn(
        "align-middle text-ink-700",
        CELL_PAD[size ?? "md"],
        // DESIGN.md section 4: any figure compared against another figure is set
        // in the numeric face with tabular figures, so digits align in a column.
        "tabular-nums",
        className
      )}
      {...props}
    />
  );
}

/**
 * A full-width row carrying a state, for use as `Table`'s `emptyState`.
 *
 * `colSpan` is required rather than guessed: a wrong value silently breaks the
 * column layout, and this component has no way to know how many columns the
 * caller rendered.
 */
export function TableStateRow({
  colSpan,
  children,
}: {
  colSpan: number;
  children: React.ReactNode;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="p-0 align-top">
        {children}
      </td>
    </tr>
  );
}