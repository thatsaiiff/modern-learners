"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Renders fixed modal/drawer overlays directly on document.body so scrolled parent animations never trap fixed positioning. */
export function ViewportPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === "undefined") {
    return null;
  }

  return createPortal(children, document.body);
}
