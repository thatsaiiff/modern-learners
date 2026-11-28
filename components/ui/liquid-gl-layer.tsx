"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import type { LiquidGLInstance, LiquidGLOptions } from "liquid-gl";

type LiquidGLFn = (options: LiquidGLOptions) => LiquidGLInstance | LiquidGLInstance[] | undefined;

function destroyResult(res: LiquidGLInstance | LiquidGLInstance[] | undefined) {
  if (!res) return;
  if (Array.isArray(res)) {
    for (const item of res) item?.destroy?.();
  } else {
    res.destroy?.();
  }
}

/**
 * Global client-side LiquidGL initializer (`naughtyduk/liquidGL`).
 *
 * Dynamically imports `liquid-gl` on the client so SSR is untouched,
 * tears down and re-initializes lenses cleanly across App Router navigations,
 * and respects `prefers-reduced-motion: reduce`.
 */
export function LiquidGlGlobal() {
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    const instances: Array<ReturnType<LiquidGLFn>> = [];

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const timer = window.setTimeout(async () => {
      try {
        const mod = await import("liquid-gl");
        if (cancelled) return;
        const liquidGL = mod.default ?? (window as unknown as { liquidGL?: LiquidGLFn }).liquidGL;
        if (typeof liquidGL !== "function") return;

        const isLanding = pathname === "/";

        const initTarget = (selector: string, options: Omit<LiquidGLOptions, "target">) => {
          if (document.querySelectorAll(selector).length === 0) return;
          try {
            const inst = liquidGL({
              engine: "auto",
              snapshot: "body",
              resolution: 1.5,
              reveal: "none",
              target: selector,
              ...options,
            });
            instances.push(inst);
          } catch {
            // Fall back silently to CSS styling if WebGPU/WebGL context is unavailable.
          }
        };

        if (isLanding) {
          initTarget(".lg-header", {
            refraction: 0.012,
            bevelDepth: 0.06,
            bevelWidth: 0.12,
            frost: 2,
            shadow: false,
            specular: !reducedMotion,
            tint: "rgba(10, 12, 18, 0.35)",
          });

          initTarget(".lg-cta, .lg-menu-trigger", {
            refraction: 0.016,
            bevelDepth: 0.08,
            bevelWidth: 0.15,
            frost: 1.5,
            shadow: true,
            specular: !reducedMotion,
            tilt: !reducedMotion,
            tiltFactor: 3,
            interaction: reducedMotion ? "none" : "fluid",
            interactionStrength: 0.4,
          });

          initTarget(".lg-step", {
            refraction: 0.012,
            bevelDepth: 0.07,
            bevelWidth: 0.12,
            frost: 2,
            shadow: true,
            specular: !reducedMotion,
            tint: "rgba(16, 18, 26, 0.28)",
          });
        }

        initTarget('[data-liquid-gl="button"]', {
          refraction: 0.01,
          bevelDepth: 0.05,
          bevelWidth: 0.1,
          frost: 1,
          shadow: false,
          specular: !reducedMotion,
          tilt: false,
          interaction: reducedMotion ? "none" : "fluid",
          interactionStrength: 0.3,
        });
      } catch {
        // Non-fatal: CSS fallback remains active.
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      for (const inst of instances) {
        try {
          destroyResult(inst);
        } catch {
          // Ignore cleanup errors on unmount.
        }
      }
    };
  }, [pathname]);

  return null;
}
