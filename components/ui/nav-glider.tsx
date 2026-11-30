"use client";

import React, { useLayoutEffect, useRef, useState } from "react";

interface GliderRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface NavGliderProps {
  containerRef: React.RefObject<HTMLElement | null>;
  activeKey: string | null;
  surfaceId: string;
  className?: string;
}

/**
 * Hardware-accelerated iOS Liquid Glass sliding pill.
 * Measures the active `[aria-current="page"]` or `[data-glider-active="true"]` item
 * inside `containerRef` and smoothly glides across clicks & route changes,
 * persisting the last coordinates across layout boundaries via `sessionStorage`.
 */
export function NavGlider({
  containerRef,
  activeKey,
  surfaceId,
  className = "",
}: NavGliderProps) {
  const [rect, setRect] = useState<GliderRect | null>(null);
  const [animate, setAnimate] = useState(false);
  const mountedRef = useRef(false);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const storageKey = `ml_glider_${surfaceId}`;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const measure = (): GliderRect | null => {
      const target = container.querySelector<HTMLElement>(
        '[aria-current="page"], [data-glider-active="true"]'
      );
      if (!target || target.offsetWidth === 0 || target.offsetHeight === 0) return null;
      return {
        left: target.offsetLeft,
        top: target.offsetTop,
        width: target.offsetWidth,
        height: target.offsetHeight,
      };
    };

    const next = measure();
    if (!next) {
      setRect(null);
      return;
    }

    const persist = (r: GliderRect) => {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(r));
      } catch {
        // Ignore private browsing quota errors
      }
    };

    if (!mountedRef.current) {
      mountedRef.current = true;
      let prev: GliderRect | null = null;
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) prev = JSON.parse(raw) as GliderRect;
      } catch {
        prev = null;
      }

      if (
        prev &&
        !reduced &&
        (Math.abs(prev.left - next.left) > 1 || Math.abs(prev.top - next.top) > 1)
      ) {
        setAnimate(false);
        setRect(prev);
        const raf = requestAnimationFrame(() => {
          setAnimate(true);
          setRect(next);
          persist(next);
        });
        return () => cancelAnimationFrame(raf);
      }

      setAnimate(false);
      setRect(next);
      persist(next);
    } else {
      setAnimate(!reduced);
      setRect(next);
      persist(next);
    }

    const ro = new ResizeObserver(() => {
      const updated = measure();
      if (updated) {
        setAnimate(false);
        setRect(updated);
        persist(updated);
      }
    });
    ro.observe(container);

    return () => ro.disconnect();
  }, [containerRef, activeKey, surfaceId]);

  if (!rect) return null;

  return (
    <span
      aria-hidden="true"
      className={`ml-glass-glider ${animate ? "ml-glass-glider-animated" : ""} ${className}`}
      style={{
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
      }}
    />
  );
}
