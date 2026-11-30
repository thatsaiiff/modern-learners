"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface LandingEnterLinkProps {
  href: string;
  className?: string;
  onBeforeNavigate?: () => void;
  tabIndex?: number;
  children: React.ReactNode;
}

export function LandingEnterLink({
  href,
  className,
  onBeforeNavigate,
  tabIndex,
  children,
}: LandingEnterLinkProps) {
  const router = useRouter();
  const [teleporting, setTeleporting] = useState(false);

  useEffect(() => {
    router.prefetch(href);
  }, [href, router]);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      onBeforeNavigate?.();
      return;
    }

    e.preventDefault();
    onBeforeNavigate?.();
    setTeleporting(true);

    const root = document.querySelector("[data-landing-root]");
    if (root instanceof HTMLElement) {
      root.dataset.teleporting = "true";
    }

    window.setTimeout(() => {
      router.push(href);
    }, 540);
  };

  return (
    <>
      <Link href={href} className={className} onClick={handleClick} tabIndex={tabIndex}>
        {children}
      </Link>
      {teleporting && (
        <div className="lg-teleport-overlay" aria-hidden="true">
          <div className="lg-teleport-vortex" />
          <div className="lg-teleport-ring lg-teleport-ring-1" />
          <div className="lg-teleport-ring lg-teleport-ring-2" />
          <div className="lg-teleport-ring lg-teleport-ring-3" />
          <div className="lg-teleport-core" />
        </div>
      )}
    </>
  );
}
