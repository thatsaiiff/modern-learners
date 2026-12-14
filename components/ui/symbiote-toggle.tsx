"use client";

import React, { useId } from "react";

export interface SymbioteToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  name?: string;
  disabled?: boolean;
  ariaLabel?: string;
  width?: string;
  className?: string;
}

/**
 * Quiet-Luxury animated pill switch.
 * Replaces the earlier Venom/gooey toggle while keeping the exported symbol
 * and native checkbox accessibility contract intact across student & admin screens.
 */
export function SymbioteToggle({
  checked,
  onChange,
  id,
  name,
  disabled = false,
  ariaLabel,
  className = "",
}: SymbioteToggleProps) {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <label
      htmlFor={inputId}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-all duration-200 ease-out active:scale-[0.98] focus-within:outline-none focus-within:ring-2 focus-within:ring-[#D9BC85]/60 ${
        checked
          ? "border-[#D9BC85]/70 bg-[#D9BC85]"
          : "border-[#303137] bg-[#191A1F]"
      } ${disabled ? "cursor-not-allowed opacity-50" : ""} ${className}`}
    >
      <input
        id={inputId}
        name={name}
        type="checkbox"
        role="switch"
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-5 w-5 rounded-full transition-transform duration-200 ease-out ${
          checked
            ? "translate-x-5 bg-[#101114]"
            : "translate-x-0 bg-[#A5A3A1]"
        }`}
      />
    </label>
  );
}
