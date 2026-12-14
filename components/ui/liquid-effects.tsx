"use client";

import { useEffect, useState } from "react";

/**
 * Global Liquid Glass & Kinetic Motion Engine (120fps-safe):
 * - 06 Hyperspace tunnel depth pulse on primary CTA click
 * - 09 Colour flood transition when Dark/Light theme shifts
 *
 * Intentionally avoids root-level pointermove CSS variable writes or subtree
 * MutationObservers so scrolling & hover stay locked at 60-120fps on low-end GPUs.
 */
export function LiquidEffectsOverlay() {
  const [floodMode, setFloodMode] = useState<"theme" | "zone" | null>(null);
  const [tunnelActive, setTunnelActive] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const anchor = target.closest<HTMLElement>("a.lg-cta-primary, button.ml-by-btn");
      if (anchor) {
        setTunnelActive(true);
        window.setTimeout(() => setTunnelActive(false), 360);
      }
    };

    const htmlObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === "data-theme") {
          setFloodMode("theme");
          window.setTimeout(() => setFloodMode(null), 420);
        }
      }
    });

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      htmlObserver.disconnect();
    };
  }, []);

  return (
    <>
      {floodMode && (
        <div
          aria-hidden="true"
          className={`ml-color-flood ${floodMode === "zone" ? "ml-color-flood-zone" : ""}`}
        />
      )}
      {tunnelActive && <div aria-hidden="true" className="ml-hyperspace-tunnel" />}
    </>
  );
}
