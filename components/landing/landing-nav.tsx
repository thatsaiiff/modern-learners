"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PUBLIC_AUTH_NAV, PUBLIC_NAV, isNavItemActive } from "@/components/navigation/manifest";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { LandingEnterLink } from "@/components/landing/landing-enter-link";
import { BrandLogoMark } from "@/components/ui/brand-logo";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function LandingNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollY = useRef(0);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (open) return;

    const onScroll = () => {
      const next = window.scrollY > 24;
      setScrolled((prev) => (prev === next ? prev : next));
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    scrollY.current = window.scrollY;

    const body = document.body;
    const previous = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY.current}px`;
    body.style.width = "100%";

    closeRef.current?.focus();

    return () => {
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      window.scrollTo(0, scrollY.current);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) return;
    triggerRef.current?.focus({ preventScroll: true });
  }, [open]);

  const sections = PUBLIC_NAV;
  const studentLogin = PUBLIC_AUTH_NAV.find((i) => i.key === "student-login")!;

  return (
    <>
      <header
        className="lg-header lg-header-drop"
        data-scrolled={scrolled ? "true" : "false"}
        aria-hidden={open || undefined}
        inert={open}
      >
        <div className="lg-container">
          <div className="lg-header-inner lg-header-inner-centered">
            <div className="lg-header-left">
              <button
                ref={triggerRef}
                type="button"
                className="lg-menu-trigger"
                aria-expanded={open}
                aria-controls="landing-menu"
                onClick={() => setOpen((v) => !v)}
              >
                <span className="lg-burger" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="lg-menu-trigger-label">{open ? "Close" : "Menu"}</span>
              </button>
            </div>

            <Link href="/" className="lg-brand lg-brand-centered">
              <span className="lg-brand-mark" aria-hidden="true">
                <BrandLogoMark className="h-5 w-5" />
              </span>
              <span className="lg-brand-name">Mindora</span>
            </Link>

            <div className="lg-header-actions">
              <Link href="/enroll" className="lg-header-link lg-header-enroll">
                Enroll
              </Link>
              <ThemeToggle compact />
              <LandingEnterLink href={studentLogin.href} className="lg-cta lg-cta-primary lg-header-cta">
                {studentLogin.label}
              </LandingEnterLink>
            </div>
          </div>
        </div>
      </header>

      <div
        id="landing-menu"
        ref={panelRef}
        className="lg-menu"
        data-open={open ? "true" : "false"}
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        /*
         * `inert` is a BOOLEAN attribute (never spread `inert: ""`), so React 19
         * toggles keyboard/assistive-tech reachability cleanly when closed.
         */
        inert={!open}
      >
        <div className="lg-container">
          <div className="lg-menu-top">
            <Link href="/" className="lg-brand" onClick={close} tabIndex={open ? 0 : -1}>
              <span className="lg-brand-mark" aria-hidden="true">
                <BrandLogoMark className="h-5 w-5" />
              </span>
              <span className="lg-brand-name">Mindora</span>
            </Link>

            <button ref={closeRef} type="button" className="lg-menu-close" onClick={close}>
              Close
            </button>
          </div>

          <nav aria-label="Site sections">
            <ul className="lg-menu-list">
              {sections.map((item, index) => {
                const active = isNavItemActive(pathname, item.href);
                return (
                  <li
                    key={item.key}
                    className="lg-menu-item"
                    style={{ ["--lg-stagger" as string]: index }}
                  >
                    <Link
                      href={item.href}
                      className="lg-menu-link"
                      onClick={close}
                      tabIndex={open ? 0 : -1}
                      {...(active ? { "aria-current": "page" as const } : {})}
                    >
                      <span className="lg-menu-index" aria-hidden="true">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="lg-menu-foot">
            <ThemeToggle />
            <span className="lg-menu-foot-actions">
              <Link href="/enroll" className="lg-menu-cta" onClick={close} tabIndex={open ? 0 : -1}>
                Enroll
              </Link>
              <LandingEnterLink
                href={studentLogin.href}
                className="lg-menu-cta"
                onBeforeNavigate={close}
                tabIndex={open ? 0 : -1}
              >
                {studentLogin.label}
              </LandingEnterLink>
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
