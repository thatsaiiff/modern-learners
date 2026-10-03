import React from "react";
import { cn } from "@/lib/utils";

/**
 * Badge — DESIGN.md section 9.
 *
 * Contract: variants default | success | warning | danger | info | outline
 *           sizes    sm | md
 *
 * Every status variant is the family's own bg/fg/border triple, so the text
 * contrast is guaranteed by construction rather than per screen, and status is
 * never signalled by hue alone: the label always states the state in words.
 * (DESIGN.md section 10, "no colour-only status communication".)
 */
export type BadgeVariant = "default" | "success" | "warning" | "danger" | "info" | "outline";
export type BadgeSize = "sm" | "md";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
}

const VARIANTS: Record<BadgeVariant, string> = {
  default: "bg-surface-sunken text-ink-700 border-ink-200",
  success: "bg-success-bg text-success-fg border-success-border",
  warning: "bg-warning-bg text-warning-fg border-warning-border",
  danger: "bg-danger-bg text-danger-fg border-danger-border",
  info: "bg-info-bg text-info-fg border-info-border",
  outline: "bg-transparent text-ink-700 border-ink-300",
};

const SIZES: Record<BadgeSize, string> = {
  sm: "text-label px-2 py-0.5",
  md: "text-body-sm px-2.5 py-1",
};

export function Badge({ className, variant = "default", size = "md", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-control border font-semibold leading-none",
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    />
  );
}