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
    "bg-[#0f1428]/70 backdrop-blur-2xl border border-white/15 " +
    "shadow-[0_18px_46px_-18px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.16)]",
  flat:
    "bg-[#0d1224]/55 backdrop-blur-xl border border-white/10 " +
    "shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
  interactive:
    "bg-[#0f1428]/70 backdrop-blur-2xl border border-white/15 " +
    "shadow-[0_18px_46px_-18px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.16)] " +
    "hover:-translate-y-0.5 hover:border-indigo-400/40 hover:bg-[#141b36]/80 " +
    "hover:shadow-[0_24px_54px_-16px_rgba(99,102,241,0.28),inset_0_1px_0_rgba(255,255,255,0.24)] " +
    "transition-[transform,background-color,border-color,box-shadow] duration-base ease-base",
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