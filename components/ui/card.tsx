import React from "react";
import { cn } from "@/lib/utils";

/**
 * Card — DESIGN.md section 9.
 *
 * Contract: variants raised | flat | interactive.
 *
 *  - `raised`  — a card sitting on the page. The default.
 *  - `flat`    — no shadow. For a card already inside a raised surface, where a
 *                second shadow would invent depth (DESIGN.md section 6).
 *  - `interactive` — the ONLY card that responds to hover, and only when the
 *                whole card is a single target. Rendered as a real link or
 *                button by the caller so it is reachable by keyboard.
 */
export type CardVariant = "raised" | "flat" | "interactive";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
}

const VARIANTS: Record<CardVariant, string> = {
  raised:
    "bg-white/85 backdrop-blur-xl border border-white/70 ring-1 ring-ink-200/70 " +
    "shadow-[0_10px_30px_-10px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)]",
  flat: "bg-white/75 backdrop-blur-md border border-ink-200/80 shadow-flat",
  interactive:
    "bg-white/85 backdrop-blur-xl border border-white/70 ring-1 ring-ink-200/70 " +
    "shadow-[0_10px_30px_-10px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] " +
    "hover:border-brand-200 hover:bg-white/95 hover:shadow-lifted " +
    "transition-[background-color,border-color,box-shadow] duration-fast ease-base",
};

export function Card({ className, variant = "raised", ...props }: CardProps) {
  return (
    <div
      className={cn("rounded-panel text-ink-900", VARIANTS[variant], className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-4 sm:p-5", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-title-sm font-bold leading-tight text-ink-900", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-body-sm leading-normal text-ink-500", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4 pt-0 sm:p-5 sm:pt-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-center border-t border-ink-200 p-4 sm:p-5 sm:pt-4", className)}
      {...props}
    />
  );
}