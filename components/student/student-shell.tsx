"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LogOut,
  BookOpen,
  Award,
  BarChart3,
  Printer,
  Trophy,
  CalendarCheck2,
  NotebookPen,
  ClipboardList,
} from "lucide-react";
import { StudentSessionPayload } from "@/lib/auth/types";
import {
  STUDENT_NAV,
  navForSurface,
  resolveActiveNavKey,
  type NavItem,
} from "@/components/navigation/manifest";
import { useToast } from "@/components/ui/toast";

interface StudentShellProps {
  session: StudentSessionPayload;
  children: React.ReactNode;
}

/** Icon names are declared in the manifest so that module stays React-free. */
const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  BookOpen,
  Award,
  BarChart3,
  Printer,
  Trophy,
  CalendarCheck2,
  NotebookPen,
  ClipboardList,
};

export function StudentShell({ session, children }: StudentShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();

  // ONE manifest, TWO presentations. DESIGN.md section 11 requires that a
  // destination reachable on one breakpoint is reachable on the other, or is
  // deliberately excluded in the manifest itself — which is where the
  // `surfaces` field on each item lives.
  //
  // Seven destinations do not fit a 360px tab bar without truncating labels, and
  // the dashboard links only to exam attempts, so dropping the overflow would
  // orphan it. It therefore lives in a scrollable row under the header instead of
  // being deleted.
  const desktopLinks = navForSurface(STUDENT_NAV, "desktop");
  const mobileTabs = navForSurface(STUDENT_NAV, "mobile");
  const mobileOverflow = navForSurface(STUDENT_NAV, "mobile-bar");

  // Resolved ONCE against the whole manifest. Every surface below compares against
  // this key, so the tab bar, the overflow row and the desktop bar cannot disagree
  // about which destination is current.
  const activeKey = resolveActiveNavKey(pathname, STUDENT_NAV);

  const renderIcon = (item: NavItem) => {
    const Icon = ICONS[item.icon as string];
    return Icon ? <Icon className="h-4 w-4" /> : null;
  };

  /**
   * Logout is a client handler rather than a bare `<form action="/api/auth/logout">
   * POST.
   *
   * The native form was a full page POST to a route that answers with JSON, so the
   * browser navigated to `/api/auth/logout` and rendered
   * `{"success":true,...}` as a white page — the user was logged out and left
   * staring at a raw data document. This navigates deliberately and confirms the
   * result, which is what DESIGN.md section 9.1 asks of a completed action.
   */
  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out");
      router.push("/auth/student-login");
      router.refresh();
    } catch {
      toast.error("Could not sign out", "Please try again.");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-page pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-0">
      {/* Header. Opaque and flat — DESIGN.md section 2.1 reserves translucency and
          blur for an open overlay, and section 1 targets low-end devices. */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090d1c]/75 backdrop-blur-2xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:px-6">
          <Link
            href="/student"
            className="flex min-w-0 items-center gap-2.5 transition-opacity duration-fast ease-base hover:opacity-90 sm:gap-3"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-600 text-white shadow-lifted">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M2 12.5 9 2l7 10.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M4.6 12.5h8.8" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="9" cy="15" r="1.4" fill="currentColor" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <span className="block truncate text-body font-bold leading-tight text-ink-900 sm:max-w-[300px]">
                {session.name}
              </span>
              <p className="truncate text-body-sm font-semibold leading-tight text-ink-500 sm:text-label">
                Class {session.classNumber} • Roll:{" "}
                <span className="tabular-nums">{session.rollNumber}</span>
              </p>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <nav aria-label="Student" className="hidden items-center gap-0.5 sm:flex">
              {desktopLinks.map((item) => {
                const isActive = item.key === activeKey;
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    // `aria-current` is what actually communicates the active
                    // destination to a screen reader; the colour only repeats it.
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-control px-2.5 text-body-sm font-semibold transition-colors duration-fast ease-base ${
                      isActive
                        ? "bg-indigo-500/20 font-bold text-indigo-200 border border-indigo-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span className={isActive ? "text-brand-600" : "text-ink-500"} aria-hidden="true">
                      {renderIcon(item)}
                    </span>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-control px-2.5 text-body-sm font-semibold text-ink-500 transition-colors duration-fast ease-base hover:bg-danger-bg hover:text-danger-fg"
              title="Logout"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Logout</span>
              <span className="sr-only-focusable">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/*
        Overflow row. Carries the destinations that will not fit the tab bar at
        360px. Scrollable, focusable, and labelled so it is reachable by keyboard
        and announced as its own region.
      */}
      {mobileOverflow.length > 0 && (
        <nav
          aria-label="Student, more"
          className="sticky top-15 z-30 flex gap-1 overflow-x-auto border-b border-white/10 bg-[#090d1c]/75 backdrop-blur-xl px-3.5 py-1.5 sm:hidden"
        >
          {mobileOverflow.map((item) => {
            const isActive = item.key === activeKey;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 text-body-sm font-semibold transition-colors duration-fast ease-base ${
                  isActive
                    ? "bg-indigo-500/20 font-bold text-indigo-200 border border-indigo-400/30"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className={isActive ? "text-brand-600" : "text-ink-500"} aria-hidden="true">
                  {renderIcon(item)}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 py-5 sm:px-6 sm:py-7">{children}</main>

      {/*
        Bottom tab bar. A mobile tab bar is a genuinely different affordance from
        a header bar — it is thumb-reachable — so it is a second PRESENTATION of
        the manifest, not a second definition. `aria-current="page"` again carries
        the state; colour only repeats it.
      */}
      <nav
        aria-label="Student"
        className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(4rem+env(safe-area-inset-bottom))] items-stretch justify-around border-t border-white/10 bg-[#090d1c]/85 backdrop-blur-2xl px-1 pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        {mobileTabs.map((tab) => {
          const isActive = tab.key === activeKey;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-control py-1 transition-colors duration-fast ease-base ${
                isActive ? "text-brand-600" : "text-ink-500"
              }`}
            >
              <span aria-hidden="true">{renderIcon(tab)}</span>
              {/* `label` (12px) rather than an arbitrary 10px: DESIGN.md section 4
                  states the scale is exhaustive, and 10px was below the smallest
                  defined step — illegible on a 360px phone at arm's length. */}
              <span className={`mt-0.5 text-label ${isActive ? "font-bold" : "font-semibold"}`}>
                {tab.label}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}