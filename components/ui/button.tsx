import React from "react";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

/**
 * Button — DESIGN.md section 9.
 *
 * Contract: variants primary | secondary | outline | ghost | danger | link
 *           sizes    sm 36 | md 44 | lg 52 | icon 44
 *
 * Design decisions encoded here:
 *  - Exactly one `primary` is visible per region. That is a composition rule a
 *    component cannot enforce, so it is documented rather than coded.
 *  - `danger` is only for genuinely destructive, hard-to-reverse actions.
 *  - The accent appears on primary actions, focus rings, and active navigation
 *    and nowhere else, so only `primary` is coloured.
 *  - A variant is a fixed appearance. `className` is accepted for LAYOUT only;
 *    application code must not use it to override colour, padding, radius, or
 *    shadow. If a screen needs a different look, that is a missing variant.
 *  - `active:scale-*` is deliberately absent: it is a transform, so it survives
 *    into prefers-reduced-motion as an instant jump. Pressed state is carried by
 *    colour instead (see `lifted`), which is a permitted animated property.
 */
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "link";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  /** Announced to assistive tech while `isLoading`; does not change the label. */
  loadingLabel?: string;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-600 text-white shadow-lifted hover:bg-brand-700 active:bg-brand-700 " +
    "disabled:bg-ink-200 disabled:text-ink-500 disabled:shadow-flat",
  secondary:
    "bg-surface-sunken text-ink-900 border border-ink-200 hover:bg-ink-200 " +
    "active:bg-ink-300 disabled:text-ink-400 disabled:bg-surface-sunken",
  outline:
    "bg-surface-raised text-ink-700 border border-ink-300 hover:bg-surface-sunken " +
    "hover:border-ink-400 active:bg-ink-200 disabled:text-ink-400 disabled:bg-surface-raised",
  ghost:
    "bg-transparent text-ink-700 hover:bg-surface-sunken active:bg-ink-200 " +
    "disabled:text-ink-400",
  danger:
    "bg-danger-bg text-danger-fg border border-danger-border hover:bg-danger-border " +
    "active:bg-danger-border disabled:text-ink-400 disabled:bg-surface-sunken " +
    "disabled:border-ink-200",
  // A link is navigation-adjacent and must not carry a control's box metrics, so
  // it opts out of the 44px floor while keeping the 44px line box for hit area.
  link:
    "inline-btn min-h-0 h-auto p-0 bg-transparent text-brand-600 underline-offset-4 " +
    "hover:underline active:text-brand-700 disabled:text-ink-400 disabled:no-underline",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-label gap-1.5",
  md: "h-11 px-4 text-body gap-2",
  lg: "h-13 px-6 text-body-md gap-2",
  icon: "h-11 w-11 p-0",
};

/**
 * B5 — the button's class list, for use on a LINK.
 *
 * A `<button>` nested inside an `<a>` is invalid HTML (an anchor must not contain
 * interactive content) and, worse, it puts two stops in the tab order for one
 * apparent control, so a keyboard user reaches the "button" and then the "link"
 * that already contains it. The obvious fixes are both bad: an `onClick` router
 * push destroys open-in-new-tab and makes navigation JS-dependent, and repeating
 * the class strings in application code forks the design system (DESIGN.md
 * section 9 forbids exactly that).
 *
 * So the composition is exposed instead of the markup: a `<Link>` styled with
 * these classes is one anchor, looks identical, and keeps native link
 * affordances. `Button` itself is unchanged.
 */
export function buttonClasses(options: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}): string {
  const { variant = "primary", size = "md", className } = options;
  return cn(
    "liquid-gl-btn relative overflow-hidden inline-flex select-none items-center justify-center whitespace-nowrap rounded-control",
    "font-semibold text-body",
    "transition-[background-color,border-color,color,box-shadow] duration-fast ease-base",
    "disabled:cursor-not-allowed",
    VARIANTS[variant],
    variant === "link" ? null : SIZES[size],
    className
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "primary", size = "md", isLoading, loadingLabel, children, disabled, type, ...props },
    ref
  ) => (
    <button
      ref={ref}
      // A <button> inside a <form> defaults to submit. Defaulting to "button"
      // means an action button cannot submit a form by accident; forms that DO
      // want submission pass type="submit" explicitly.
      type={type ?? "button"}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      data-liquid-gl={variant === "link" ? undefined : "button"}
      className={cn(
        "liquid-gl-btn relative overflow-hidden inline-flex select-none items-center justify-center whitespace-nowrap rounded-control",
        "font-semibold text-body",
        // Colour and opacity only: DESIGN.md section 8 permits no layout or paint
        // properties in a transition.
        "transition-[background-color,border-color,color,box-shadow] duration-fast ease-base",
        "disabled:cursor-not-allowed",
        VARIANTS[variant],
        // A link is not a control: it carries no box metrics, so the size step does
        // not apply to it.
        variant === "link" ? null : SIZES[size],
        className
      )}
      {...props}
    >
      {isLoading && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
      {isLoading && loadingLabel ? <span>{loadingLabel}</span> : children}
    </button>
  )
);

Button.displayName = "Button";