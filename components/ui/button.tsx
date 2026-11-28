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
    "bg-gradient-to-b from-indigo-400/90 via-indigo-500/85 to-indigo-600/90 backdrop-blur-2xl text-white " +
    "border border-white/35 " +
    "shadow-[inset_0_1px_1px_rgba(255,255,255,0.52),inset_0_-1px_1px_rgba(15,23,42,0.28),0_10px_28px_-6px_rgba(99,102,241,0.65)] " +
    "hover:from-indigo-400 hover:via-indigo-500 hover:to-indigo-600 active:from-indigo-600 active:to-indigo-700 " +
    "disabled:from-slate-700/70 disabled:to-slate-800/70 disabled:text-slate-400 disabled:border-white/10 disabled:shadow-flat",
  secondary:
    "bg-white/[0.14] backdrop-blur-2xl text-white border border-white/25 " +
    "shadow-[inset_0_1px_1px_rgba(255,255,255,0.38),inset_0_-1px_0_rgba(255,255,255,0.08),0_6px_20px_-6px_rgba(0,0,0,0.45)] " +
    "hover:bg-white/[0.20] hover:border-white/35 active:bg-white/[0.26] disabled:text-slate-400 disabled:bg-white/5",
  outline:
    "bg-white/[0.09] backdrop-blur-2xl text-white border border-white/25 " +
    "shadow-[inset_0_1px_1px_rgba(255,255,255,0.30),inset_0_-1px_0_rgba(255,255,255,0.06),0_6px_18px_-6px_rgba(0,0,0,0.4)] " +
    "hover:bg-white/[0.16] hover:border-white/40 active:bg-white/[0.22] disabled:text-slate-400 disabled:bg-white/5",
  ghost:
    "bg-transparent text-slate-100 hover:bg-white/[0.12] hover:text-white active:bg-white/[0.18] " +
    "disabled:text-slate-500",
  danger:
    "bg-rose-500/25 backdrop-blur-2xl text-rose-100 border border-rose-300/40 " +
    "shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_6px_18px_-6px_rgba(244,63,94,0.35)] " +
    "hover:bg-rose-500/35 hover:border-rose-300/55 active:bg-rose-500/45 disabled:text-slate-400 disabled:bg-white/5 " +
    "disabled:border-white/10",
  // A link is navigation-adjacent and must not carry a control's box metrics, so
  // it opts out of the 44px floor while keeping the 44px line box for hit area.
  link:
    "inline-btn min-h-0 h-auto p-0 bg-transparent text-indigo-300 underline-offset-4 " +
    "hover:underline active:text-indigo-200 disabled:text-slate-500 disabled:no-underline",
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