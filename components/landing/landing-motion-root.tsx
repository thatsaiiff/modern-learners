"use client";

import { type ReactNode } from "react";
import { useLandingReveal } from "./use-landing-reveal";

/**
 * The landing page's single client boundary for scroll behaviour.
 *
 * WHY A WRAPPER EXISTS INSTEAD OF MARKING THE PAGE "use client"
 *
 * The hero, the storytelling sections and the footer are static content and are
 * useful as server-rendered HTML: they need no interactivity, they cost no
 * client JavaScript, and they are in the initial document. Marking the whole page
 * as a client component would ship every one of those sections to the browser as
 * component code for no benefit.
 *
 * So the page stays a server component and this tiny client wrapper exists purely
 * to host the observer. It renders no markup of its own beyond its children, so
 * it adds no DOM and no layout.
 *
 * It also keeps the reveal hook from being called conditionally or from being
 * duplicated across sections: one observer for the page, owned in one place.
 */
export function LandingMotionRoot({ children }: { children: ReactNode }) {
  useLandingReveal();
  return <>{children}</>;
}
