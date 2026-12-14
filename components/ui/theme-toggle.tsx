"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme-provider";
import { playSoothingChime } from "@/lib/ui-sound";

export function ThemeToggle({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => {
        playSoothingChime("toggle");
        toggleTheme();
      }}
      className={`theme-switch ${className}`}
    >
      <span className="theme-track" aria-hidden="true">
        <span>{dark ? <Moon size={12} /> : <Sun size={12} />}</span>
      </span>
      {!compact && <span>{dark ? "Dark" : "Light"}</span>}
    </button>
  );
}
