"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme-provider";
import { SymbioteToggle } from "./symbiote-toggle";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

/**
 * Dual Light/Dark theme switch powered by the Symbiote organic tendril switch.
 * Clicking or tapping anywhere inside the outer glass pill toggles the theme immediately.
 */
export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const isDark = theme === "dark";

  const handlePillClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.tagName === "INPUT" || target?.closest("symbiote-switch")) {
      return;
    }
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <div
      onClick={handlePillClick}
      className={cn(
        "ml-theme-pill cursor-pointer inline-flex min-h-[44px] items-center gap-2 rounded-pill px-3 py-1 border select-none transition-[border-color,box-shadow,transform] duration-fast ease-base hover:border-brand-500/45 active:scale-[0.98]",
        className
      )}
    >
      <Sun
        className={cn(
          "pointer-events-none h-3.5 w-3.5 shrink-0 transition-opacity duration-fast",
          isDark ? "opacity-45 text-amber-300" : "opacity-100 text-amber-500"
        )}
        aria-hidden="true"
      />
      <div className="flex items-center justify-center shrink-0">
        <SymbioteToggle
          checked={isDark}
          width="2.85rem"
          ariaLabel="Switch between dark mode and light mode"
          onChange={(checked) => setTheme(checked ? "dark" : "light")}
        />
      </div>
      <Moon
        className={cn(
          "pointer-events-none h-3.5 w-3.5 shrink-0 transition-opacity duration-fast",
          isDark ? "opacity-100 text-indigo-300" : "opacity-45 text-slate-500"
        )}
        aria-hidden="true"
      />
      {!compact && (
        <span className="pointer-events-none text-label font-bold tracking-wide">
          {isDark ? "Dark" : "Light"}
        </span>
      )}
    </div>
  );
}
