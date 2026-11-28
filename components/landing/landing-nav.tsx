"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PUBLIC_AUTH_NAV, PUBLIC_NAV, isNavItemActive } from "@/components/navigation/manifest";
import { usePathname } from "next/navigation";

/**
 * Public landing navigation: a transparent header over the hero, plus a
 * FULLSCREEN overlay menu.
 *
 * WHY THE MENU IS AN OVERLAY AND NOT A DROPDOWN
 *
 * A dropdown is the shape of a utility navigation. This is the entrance to the
 * product, and the reference design language treats its navigation as a
 * full-bleed moment — the panel is a complete screen with its own grain, its own
 * type scale and its own close affordance. It also means the menu target can be
 * large and thumb-reachable on a phone instead of being crammed into a 32px icon.
 *
 * ACCESSIBILITY CONTRACT
 *
 * This is a modal dialog and is treated as one:
 *
 *   role="dialog" + aria-modal  — assistive tech confines navigation to the panel
 *   aria-expanded / aria-controls — the trigger describes the panel it owns
 *   focus trap                  — Tab cannot leave the panel while it is open
 *   focus restore               — closing returns focus to the TRIGGER, not to
 *                                 <body>, so keyboard users do not lose their place
 *   Escape                      — closes from anywhere in the panel
 *   inert-ish guard             — the page behind is not reachable by Tab
 *   scroll lock + restore       — the page cannot move behind the panel, and
 *                                 returns to exactly where it was, including on
 *                                 iOS where `overflow:hidden` alone does not
 *                                 stop the rubber-band
 *
 * SCROLL LOCK DETAIL
 *
 * Setting `overflow:hidden` on <body> is the usual approach and it is not
 * sufficient on its own on iOS Safari: the document can still be dragged, and the
 * scroll position is lost. So the position is measured and restored explicitly,
 * and `overscroll-behavior` on the panel stops the gesture chaining into the page
 * behind it.
 */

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

  /* ── Header scrim ────────────────────────────────────────────────────────
     Only meaningful while the header is transparent (it is `position:absolute`
     over the hero at the top of the page). Once scrolled the header is already
     opaque, so the listener is torn down rather than left running. */
  useEffect(() => {
    if (open) return;

    const onScroll = () => {
      const next = window.scrollY > 24;
      // `setState` is guarded by a value comparison inside React, but the early
      // return avoids scheduling a re-render on every one of the ~60 scroll
      // events a second a trackpad or phone fling produces.
      setScrolled((prev) => (prev === next ? prev : next));
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [open]);

  /* ── Open: lock scroll, move focus in ───────────────────────────────────── */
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

    /*
     * `position: fixed` with a negative top is what actually pins the page on
     * iOS. `overflow: hidden` alone leaves the document draggable, and restoring
     * `overflow` afterwards silently resets scroll to the top on some iOS
     * versions — which is why the offset is captured and reapplied.
     */
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY.current}px`;
    body.style.width = "100%";

    // The close button, not the first link: it is the guaranteed-exit control
    // and focusing it means a keyboard user is never trapped inside a list.
    closeRef.current?.focus();

    return () => {
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      window.scrollTo(0, scrollY.current);
    };
  }, [open]);

  /* ── Open: Escape, focus trap, and the "no JS-driven close" guard ───────── */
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

      /*
       * Wrap in BOTH directions. Handling only the forward case lets Shift+Tab
       * from the first element escape the panel onto the page behind, which is the
       * most common way a hand-rolled focus trap leaks.
       */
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

  /* ── Close: return focus to the trigger ────────────────────────────────────
     Restoring focus is what makes the Escape key usable in a keyboard flow. If
     focus is not returned, it falls back to <body> and the user's next Tab
     starts from the top of the document. */
  useEffect(() => {
    if (open) return;
    triggerRef.current?.focus({ preventScroll: true });
  }, [open]);

  /* ── A resize past the desktop breakpoint should not strand an open panel ── */
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      if (mq.matches) setOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [open]);

  const sections = PUBLIC_NAV;
  const studentLogin = PUBLIC_AUTH_NAV.find((i) => i.key === "student-login")!;
  const staffLogin = PUBLIC_AUTH_NAV.find((i) => i.key === "staff-login")!;

  return (
    <>
      <header
        className="lg-header"
        data-scrolled={scrolled ? "true" : "false"}
        aria-hidden={open || undefined}
        inert={open}
      >
        <div className="lg-container">
          <div className="lg-header-inner">
            <Link href="/" className="lg-brand">
              <span className="lg-brand-mark" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M2 12.5 9 2l7 10.5" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M4.6 12.5h8.8" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="9" cy="15" r="1.4" fill="currentColor" />
                </svg>
              </span>
              <span>
                <span className="lg-brand-name">Modern Learners</span>
                <span className="lg-brand-sub">Saif Classes</span>
              </span>
            </Link>

            <nav className="lg-header-nav" aria-label="Platform sections">
              {sections.slice(0, 4).map((item) => {
                const active = isNavItemActive(pathname, item.href);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    className="lg-header-link"
                    {...(active ? { "aria-current": "page" as const } : {})}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="lg-header-actions">
              <Link href={studentLogin.href} className="lg-cta lg-cta-primary lg-header-cta">
                {studentLogin.label}
              </Link>

              <button
                ref={triggerRef}
                type="button"
                className="lg-menu-trigger"
                aria-expanded={open}
                aria-controls="landing-menu"
                onClick={() => setOpen((v) => !v)}
              >
                <span className="lg-menu-trigger-label">{open ? "Close" : "Menu"}</span>
                <span className="lg-burger" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/*
        Rendered unconditionally and toggled with data-open + visibility, rather
        than conditionally mounted. Conditionally mounting would drop the panel's
        DOM the instant it closes, which ends any exit transition mid-way and —
        more importantly — makes the CSS-only "closed" state untestable and the
        focus-restore timing dependent on React's commit order.
      */}
      <div
        id="landing-menu"
        ref={panelRef}
        className="lg-menu"
        data-open={open ? "true" : "false"}
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        /*
         * `inert` is a BOOLEAN attribute. It was previously spread in as
         * `inert: ""`, and React omitted it entirely — verified by probing the live
         * DOM, where `hasAttribute("inert")` was false on the closed panel. The
         * panel is still unreachable while closed because `visibility: hidden`
         * removes its contents from the tab order, so this was a latent gap rather
         * than an active one; but relying on `visibility` alone means the moment
         * that property is animated or overridden, the closed panel becomes
         * focusable again. Stated as a boolean, it cannot silently not apply.
         */
        inert={!open}
      >
        <div className="lg-container">
          <div className="lg-menu-top">
            <Link href="/" className="lg-brand" onClick={close} tabIndex={open ? 0 : -1}>
              <span className="lg-brand-mark" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M2 12.5 9 2l7 10.5" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M4.6 12.5h8.8" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="9" cy="15" r="1.4" fill="currentColor" />
                </svg>
              </span>
              <span>
                <span className="lg-brand-name">Modern Learners</span>
                <span className="lg-brand-sub">Saif Classes</span>
              </span>
            </Link>

            <button ref={closeRef} type="button" className="lg-menu-close" onClick={close}>
              Close
            </button>
          </div>

          <nav aria-label="Site sections">
            <ul className="lg-menu-list">
              {sections.map((item, index) => (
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
                  >
                    <span className="lg-menu-index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="lg-menu-foot">
            <span>Classes 6–10 · Mathematics, Physics, Chemistry, Biology, Computer Applications</span>
            <span style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <Link
                href={studentLogin.href}
                className="lg-menu-cta"
                onClick={close}
                tabIndex={open ? 0 : -1}
              >
                {studentLogin.label}
              </Link>
              <Link
                href={staffLogin.href}
                className="lg-menu-cta"
                onClick={close}
                tabIndex={open ? 0 : -1}
              >
                {staffLogin.label}
              </Link>
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
