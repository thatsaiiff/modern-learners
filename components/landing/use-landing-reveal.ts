"use client";

import { useEffect } from "react";

/**
 * Scroll reveal — the landing page's only scroll-driven behaviour.
 *
 * WHY THIS EXISTS RATHER THAN A CSS-ONLY APPROACH
 *
 * Revealing on scroll needs to know when an element enters the viewport. That is
 * IntersectionObserver's whole job, and it is the same technique the reference
 * design language uses (an element starts translated and opaque, and gains a
 * `.visible` class). Doing it in CSS alone would need `animation-timeline:
 * view()`, which is not yet dependable across Safari and Firefox, so the fallback
 * would be either no animation or a JS polyfill heavier than the effect.
 *
 * WHY NO OBSERVER = NO HIDDEN CONTENT
 *
 * The critical property is that nothing is hidden unless this hook runs.
 * `landing.css` gates every hidden state behind `.lg-root[data-motion="on"]`, and
 * `data-motion` is set HERE, from JavaScript. Therefore:
 *
 *   - JavaScript disabled, blocked, or erroring -> the attribute is never set ->
 *     every element renders at its final, visible state. The page is complete.
 *   - The hero never depends on this at all (it uses a CSS entrance animation),
 *     so the first screen is never blank.
 *
 * The inverse — hidden by default, revealed by JS — is how a landing page ships
 * as an empty document.
 *
 * PERFORMANCE
 *
 * One observer for the whole page, not one per element. It disconnects after the
 * last target resolves and stops observing entirely once everything has been
 * revealed, so scrolling back up re-triggers nothing and costs nothing.
 * Animations are opacity and transform only, both composited, so they never
 * trigger layout.
 */

interface RevealOptions {
  /** Re-run when any of these change (e.g. a layout-affecting state change). */
  deps?: unknown[];
}

export function useLandingReveal({ deps = [] }: RevealOptions = {}) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-landing-root]");
    if (!root) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (targets.length === 0) return;

    /*
     * Reduced motion is a supported mode, not a degraded one: if the user has
     * asked for less motion we do not merely shorten the transition, we skip the
     * whole mechanism. The elements are already visible (the CSS gate keeps them
     * visible under this media query), so there is nothing to reveal.
     */
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    if (reduced.matches) {
      for (const el of targets) el.dataset.revealed = "true";
      return;
    }

    // Opt in only now, which is what allows the CSS to hide anything at all.
    root.dataset.motion = "on";

    if (typeof IntersectionObserver === "undefined") {
      // No observer support: publish the final state and disable the gate.
      for (const el of targets) el.dataset.revealed = "true";
      root.dataset.motion = "off";
      return;
    }

    let remaining = targets.length;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.revealed = "true";
          observer.unobserve(entry.target);
          remaining -= 1;
        }
        if (remaining <= 0) observer.disconnect();
      },
      {
        /*
         * `rootMargin` bottom negative means an element must be ~12% inside the
         * viewport before it reveals, so a section does not start animating while
         * it is still off the bottom edge and the user is mid-scroll through it.
         * A small positive bottom gives slightly early reveals, which feels more
         * responsive than late ones.
         */
        rootMargin: "0px 0px -12% 0px",
        threshold: 0.01,
      }
    );

    for (const el of targets) observer.observe(el);

    /*
     * A user can flip the OS motion preference while the page is open. When they
     * turn motion OFF we resolve every remaining target immediately rather than
     * leaving sections stranded at opacity 0.
     */
    const onChange = () => {
      if (!reduced.matches) return;
      for (const el of targets) el.dataset.revealed = "true";
      observer.disconnect();
    };
    reduced.addEventListener("change", onChange);

    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
