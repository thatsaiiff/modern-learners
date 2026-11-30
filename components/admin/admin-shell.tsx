"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  FileText,
  Upload,
  BookOpen,
  Award,
  BarChart3,
  CalendarCheck2,
  Trophy,
  FileSpreadsheet,
  FileBarChart,
  Settings,
  HelpCircle,
  ClipboardList,
  ClipboardCheck,
  ListChecks,
  RotateCcw,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { AdminSessionPayload } from "@/lib/auth/types";
import {
  ADMIN_NAV,
  resolveActiveNavKey,
  type NavItem,
} from "@/components/navigation/manifest";
import { useToast } from "@/components/ui/toast";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { NavGlider } from "@/components/ui/nav-glider";

interface AdminShellProps {
  session: AdminSessionPayload;
  children: React.ReactNode;
}

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
  FileText,
  Upload,
  BookOpen,
  Award,
  BarChart3,
  CalendarCheck2,
  Trophy,
  FileSpreadsheet,
  FileBarChart,
  Settings,
  HelpCircle,
  ClipboardList,
  ClipboardCheck,
  ListChecks,
  RotateCcw,
};

/**
 * Admin chrome — DESIGN.md section 11.
 *
 * The sidebar and the mobile drawer are TWO PRESENTATIONS of `ADMIN_NAV`, and both
 * compare against ONE `resolveActiveNavKey` result. The previous implementation
 * copied its active predicate character-for-character onto two lines, so a fix to
 * one silently failed to apply to the other.
 *
 * That duplication had a live consequence: the predicate was the bare
 * `pathname.startsWith(href)` form, and `/admin/exams` and `/admin/exams/import`
 * are both in the list — so on the import page BOTH rendered as active. Segment
 * matching makes that unrepresentable.
 *
 * COLOUR — settled, recorded here because it was a deliberate change.
 *
 * This shell was originally near-black: `slate-900`/`slate-800` chrome with
 * slate-300/400 text, indigo-400/600 accents and a rose-400 logout. Expressing
 * that faithfully needs six or more colours DESIGN.md does not define, and the
 * contract's stated direction is neutral ink surfaces, with `surface-inverse`
 * reserved for "the single layer that genuinely floats above content" — an open
 * overlay, not a permanent sidebar. The chrome is therefore light, matching the
 * student shell and using contract tokens only.
 */

export function AdminShell({ session, children }: AdminShellProps) {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();

  // Resolved ONCE, so the sidebar and the drawer cannot disagree.
  const activeKey = resolveActiveNavKey(pathname, ADMIN_NAV);

  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const sidebarNavRef = useRef<HTMLElement>(null);

  const renderIcon = (item: NavItem) => {
    const Icon = ICONS[item.icon as string];
    return Icon ? <Icon className="h-4 w-4 shrink-0" /> : null;
  };

  // Close the drawer on navigation: following a link on a phone should reveal the
  // destination, not leave a panel covering it.
  useEffect(() => {
    setIsMobileDrawerOpen(false);
  }, [pathname]);

  // Escape closes the drawer, and focus returns to the control that opened it.
  // Without the return, dismissing a drawer left focus on <body> and a keyboard
  // user restarted from the top of the document.
  useEffect(() => {
    if (!isMobileDrawerOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMobileDrawerOpen(false);
        toggleRef.current?.focus();
        return;
      }

      /*
       * Focus trap.
       *
       * `aria-modal="true"` alone is a promise the DOM does not keep: Tab from
       * the last drawer link walks straight into the page behind it, which is
       * still visible through the scrim and still focusable. A keyboard user then
       * navigates a dialog they cannot see. So Tab and Shift+Tab are wrapped at
       * the drawer's own boundaries.
       */
      if (event.key !== "Tab" || !drawerRef.current) return;

      const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || active === drawerRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    // Move focus into the drawer so the next Tab stays inside it.
    const raf = requestAnimationFrame(() => drawerRef.current?.focus());

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      cancelAnimationFrame(raf);
    };
  }, [isMobileDrawerOpen]);

  /**
   * Logout handled client-side rather than by a bare `<form action=...>` POST.
   *
   * The native form navigated the browser to a JSON endpoint and rendered
   * `{"success":true,...}` as a full-page document. This navigates deliberately and
   * confirms the outcome.
   */
  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out");
      router.push("/auth/admin-login");
      router.refresh();
    } catch {
      toast.error("Could not sign out", "Please try again.");
    }
  };

  const navLinkClasses = (isActive: boolean) =>
    `flex min-h-[44px] items-center gap-3 rounded-control px-3.5 text-body-sm font-semibold transition-colors duration-fast ease-base ${
      isActive ? "ml-nav-active" : "ml-nav-link"
    }`;

  const brandMark = (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-600 text-white shadow-lifted">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M2 12.5 9 2l7 10.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M4.6 12.5h8.8" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="9" cy="15" r="1.4" fill="currentColor" />
      </svg>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Mobile app bar */}
      <header className="ml-glass-shell sticky top-0 z-40 flex h-15 items-center justify-between border-b px-4 md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          {brandMark}
          <div className="min-w-0">
            <h1 className="truncate text-body font-extrabold leading-none text-ink-900">
              Modern Learners
            </h1>
            <span className="text-label font-semibold uppercase tracking-wider text-brand-600">
              Saif Classes
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <ThemeToggle compact />
          <button
          ref={toggleRef}
          type="button"
          onClick={() => setIsMobileDrawerOpen((open) => !open)}
          // DESIGN.md section 10: an expandable navigation exposes its state and
          // identifies what it controls.
          aria-expanded={isMobileDrawerOpen}
          aria-controls="admin-mobile-drawer"
          aria-label={isMobileDrawerOpen ? "Close navigation menu" : "Open navigation menu"}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-control text-ink-700 transition-colors duration-fast ease-base hover:bg-surface-sunken"
        >
          {isMobileDrawerOpen ? (
            <X className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Menu className="h-6 w-6" aria-hidden="true" />
          )}
        </button>
        </div>
      </header>

      {/* Mobile drawer */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 animate-overlay-in bg-surface-inverse/50"
            onClick={() => {
              setIsMobileDrawerOpen(false);
              toggleRef.current?.focus();
            }}
            aria-hidden="true"
          />

          <aside
            id="admin-mobile-drawer"
            ref={drawerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="ml-glass-shell relative z-10 flex max-h-full w-72 max-w-[85vw] animate-drawer-in flex-col justify-between border-r p-4 shadow-overlay outline-none"
          >
            <div>
              <div className="mb-3 flex items-center justify-between border-b border-ink-200 pb-4">
                <div className="flex items-center gap-2.5">
                  {brandMark}
                  <div>
                    <h2 className="text-body font-bold leading-tight text-ink-900">Modern Learners</h2>
                    <p className="text-label font-semibold uppercase text-brand-600">Admin Portal</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    toggleRef.current?.focus();
                  }}
                  aria-label="Close navigation menu"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-control text-ink-500 transition-colors duration-fast ease-base hover:bg-surface-sunken hover:text-ink-900"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <nav aria-label="Admin" className="max-h-[calc(100vh-12rem)] space-y-1 overflow-y-auto pr-1">
                {ADMIN_NAV.map((item) => {
                  const isActive = item.key === activeKey;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={navLinkClasses(isActive)}
                    >
                      <span className={isActive ? "text-brand-600" : "text-ink-500"} aria-hidden="true">
                        {renderIcon(item)}
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center justify-between border-t border-ink-200 pt-3">
              <div className="mr-2 min-w-0 text-body-sm">
                <p className="truncate font-bold text-ink-900">{session.name}</p>
                <p className="text-label font-semibold uppercase text-ink-500">{session.role}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-control text-ink-500 transition-colors duration-fast ease-base hover:bg-danger-bg hover:text-danger-fg"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
                <span className="sr-only-focusable">Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="ml-glass-shell hidden shrink-0 flex-col justify-between border-r md:flex md:w-64">
        <div>
          <div className="flex items-center gap-3 border-b border-ink-200 p-5">
            {brandMark}
            <div className="min-w-0">
              <h1 className="truncate text-body font-extrabold leading-tight text-ink-900">
                Modern Learners
              </h1>
              <p className="text-label font-semibold uppercase tracking-wide text-brand-600">
                Saif Classes Admin
              </p>
            </div>
          </div>

          <nav ref={sidebarNavRef} aria-label="Admin" className="ml-glider-host relative space-y-1 p-3">
            <NavGlider
              containerRef={sidebarNavRef}
              activeKey={activeKey}
              surfaceId="admin-sidebar"
            />
            {ADMIN_NAV.map((item) => {
              const isActive = item.key === activeKey;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  /*
                   * The 44px floor previously existed only in globals.css and only
                   * below 640px, so this desktop sidebar link rendered at ~34px —
                   * a sub-target control on a desktop pointer interface.
                   */
                  className={`relative z-10 ${navLinkClasses(isActive)}`}
                >
                  <span className={isActive ? "text-brand-600" : "text-ink-500"} aria-hidden="true">
                    {renderIcon(item)}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-ink-200 p-4">
          <ThemeToggle className="w-full justify-between" />
          <div className="flex items-center justify-between">
            <div className="mr-2 min-w-0 text-body-sm">
              <p className="truncate font-bold text-ink-900">{session.name}</p>
              <p className="text-label font-semibold uppercase text-ink-500">{session.role}</p>
            </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-control text-ink-500 transition-colors duration-fast ease-base hover:bg-danger-bg hover:text-danger-fg"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
            <span className="sr-only-focusable">Logout</span>
          </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/*
          Wider than the student shell's measure on purpose. DESIGN.md section 7
          makes data tables "the exception" that may use the full width, and this
          is a control centre whose primary task is scanning rows. `max-w-6xl`
          forced the attendance, results and students tables to either shrink or
          scroll horizontally at 1440.
        */}
        <main className="mx-auto w-full max-w-[100rem] flex-1 p-4 sm:p-6 lg:p-8">
          <div key={pathname} className="ml-ios-page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}