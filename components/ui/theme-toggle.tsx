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
 */
export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div
      className={cn(
        "ml-theme-pill inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 border select-none",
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
      <div className="scale-[0.74] -mx-1.5 origin-center">
        <SymbioteToggle
          checked={isDark}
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
        <span className="text-label font-bold tracking-wide">
          {isDark ? "Dark" : "Light"}
        </span>
      )}
    </div>
  );
}
