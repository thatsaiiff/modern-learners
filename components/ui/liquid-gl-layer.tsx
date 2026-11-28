"use client";

/**
 * Deprecated JS-canvas wrapper kept as a safe no-op export.
 * Liquid Glass effects are implemented purely in CSS (`backdrop-filter`,
 * specular rim highlights, and ambient mesh gradients) so touch/click events
 * on iPadOS, iOS, and desktop are never intercepted by WebGL/html2canvas overlays.
 */
export function LiquidGlGlobal() {
  return null;
}
