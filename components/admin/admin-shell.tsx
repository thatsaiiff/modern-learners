"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  FileText,
  Upload,
  BookOpen,
  Film,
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
  Scale,
  Wallet,
  IndianRupee,
  Receipt,
  NotebookPen,
  LogOut,
  Menu,
  Search,
  X,
} from "lucide-react";
import { AdminSessionPayload } from "@/lib/auth/types";
import {
  ADMIN_NAV,
  resolveActiveNavKey,
  resolvePortalZone,
  type NavItem,
} from "@/components/navigation/manifest";
import { useToast } from "@/components/ui/toast";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ViewportPortal } from "@/components/ui/viewport-portal";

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
  Film,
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
  Scale,
  Wallet,
  IndianRupee,
  Receipt,
  NotebookPen,
};

const GROUP_LABEL_AT_KEY: Record<string, string> = {
  dashboard: "Overview",
  syllabus: "Learning",
  papers: "Assessment",
  leaderboard: "Operations",
};

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AdminShell({ session, children }: AdminShellProps) {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();

  const activeKey = resolveActiveNavKey(pathname, ADMIN_NAV);
  const portalZone = resolvePortalZone(pathname);

  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const sidebarNavRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeNavItem = useMemo(
    () => ADMIN_NAV.find((i) => i.key === activeKey) ?? null,
    [activeKey],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ADMIN_NAV;
    return ADMIN_NAV.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const renderIcon = (item: NavItem) => {
    const Icon = ICONS[item.icon as string];
    return Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null;
  };

  useEffect(() => {
    setIsMobileDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    setIsSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
      if (event.key === "Escape" && isSearchOpen) {
        setIsSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSearchOpen]);

  useEffect(() => {
    if (isSearchOpen) {
      setSearchQuery("");
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isMobileDrawerOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMobileDrawerOpen(false);
        toggleRef.current?.focus();
        return;
      }

      if (event.key !== "Tab" || !drawerRef.current) return;

      const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
    const raf = requestAnimationFrame(() => drawerRef.current?.focus());

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      cancelAnimationFrame(raf);
    };
  }, [isMobileDrawerOpen]);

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
    `flex min-h-[44px] items-center gap-2.5 rounded-[10px] px-3 text-[13px] font-medium transition-colors ${
      isActive ? "ml-adm-nav-active font-semibold" : "ml-adm-nav-item"
    }`;

  const adminInitials = initialsFromName(session.name);

  return (
    <div
      data-portal-zone={portalZone}
      className="ml-admin flex min-h-screen flex-col md:flex-row"
    >
      {/* Mobile Top Bar (Figma V3 390px) */}
      <header className="ml-adm-topbar sticky top-0 z-40 flex h-14 items-center justify-between border-b px-3.5 md:hidden">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setIsMobileDrawerOpen((open) => !open)}
            aria-expanded={isMobileDrawerOpen}
            aria-controls="admin-mobile-drawer"
            aria-label={isMobileDrawerOpen ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] text-[var(--adm-ink)] hover:bg-[var(--adm-elevated)]"
          >
            {isMobileDrawerOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          <span className="truncate text-[14px] font-bold tracking-tight text-[var(--adm-ink)]">
            mindora<span className="text-[var(--adm-gold)]">.</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label="Search modules"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] text-[var(--adm-muted)] hover:text-[var(--adm-ink)]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <ThemeToggle compact />
          <span
            aria-label={session.name}
            className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]"
          >
            {adminInitials}
          </span>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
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
            className="ml-glass-shell relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between border-r p-4 outline-none"
          >
            <div className="min-h-0 flex-1 flex flex-col">
              <div className="mb-3 flex items-center justify-between border-b border-[var(--adm-divider)] pb-3.5">
                <div>
                  <span className="block text-[15px] font-bold text-[var(--adm-ink)] leading-tight">
                    mindora<span className="text-[var(--adm-gold)]">.</span>
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--adm-muted)]">
                    Mindora · Admin
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    toggleRef.current?.focus();
                  }}
                  aria-label="Close navigation menu"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] text-[var(--adm-muted)] hover:text-[var(--adm-ink)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <nav aria-label="Admin" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
                {ADMIN_NAV.map((item) => {
                  const isActive = item.key === activeKey;
                  const groupHeading = GROUP_LABEL_AT_KEY[item.key];
                  return (
                    <React.Fragment key={item.key}>
                      {groupHeading && (
                        <p className="px-3 pt-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--adm-muted)] first:pt-0">
                          {groupHeading}
                        </p>
                      )}
                      <Link
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={navLinkClasses(isActive)}
                      >
                        <span className={isActive ? "text-[var(--adm-gold)]" : "text-[var(--adm-muted)]"}>
                          {renderIcon(item)}
                        </span>
                        <span>{item.label}</span>
                      </Link>
                    </React.Fragment>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--adm-divider)] pt-3 mt-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]">
                  {adminInitials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-[var(--adm-ink)]">
                    {session.name}
                  </p>
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--adm-muted)]">
                    {session.role}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] text-[var(--adm-muted)] hover:bg-[var(--adm-danger-bg)] hover:text-[var(--adm-danger-fg)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only-focusable">Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Fixed-Height Grouped Sidebar (~232px) */}
      <aside className="ml-glass-shell sticky top-0 hidden h-screen shrink-0 flex-col border-r md:flex md:w-[232px]">
        <div className="shrink-0 border-b border-[var(--adm-divider)] px-4 py-4">
          <p className="truncate text-[15px] font-bold leading-tight text-[var(--adm-ink)]">
            mindora<span className="text-[var(--adm-gold)]">.</span>
          </p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--adm-muted)]">
            Mindora · Admin
          </p>
        </div>

        <nav
          ref={sidebarNavRef}
          aria-label="Admin"
          className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-3 py-3.5"
        >
          {ADMIN_NAV.map((item) => {
            const isActive = item.key === activeKey;
            const groupHeading = GROUP_LABEL_AT_KEY[item.key];
            return (
              <React.Fragment key={item.key}>
                {groupHeading && (
                  <p className="px-3 pt-3.5 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--adm-muted)] first:pt-0">
                    {groupHeading}
                  </p>
                )}
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={navLinkClasses(isActive)}
                >
                  <span className={isActive ? "text-[var(--adm-gold)]" : "text-[var(--adm-muted)]"}>
                    {renderIcon(item)}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              </React.Fragment>
            );
          })}
        </nav>

        <div
          className="shrink-0 space-y-3 border-t border-ink-200 p-4"
          style={{ borderColor: "var(--adm-divider)" }}
        >
          <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-2.5 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]">
                {adminInitials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12px] font-semibold text-[var(--adm-ink)]">
                  {session.name}
                </p>
                <p className="text-[10px] text-[var(--adm-muted)] capitalize">
                  {session.role.toLowerCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--adm-muted)] hover:bg-[var(--adm-danger-bg)] hover:text-[var(--adm-danger-fg)]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop Breadcrumb & Utility Bar */}
        <header className="ml-adm-topbar sticky top-0 z-30 hidden h-13 items-center justify-between border-b px-6 md:flex">
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-[var(--adm-muted)]">Workspace</span>
            <span className="text-[var(--adm-muted)]">/</span>
            <span className="font-semibold text-[var(--adm-ink)]">
              {activeNavItem?.label ?? "Admin"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              aria-label="Quick search workspace"
              className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3 text-[12px] text-[var(--adm-muted)] hover:border-[var(--adm-gold-border)] hover:text-[var(--adm-ink)]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Jump</span>
              <kbd className="rounded border border-[var(--adm-border)] px-1.5 text-[10px] font-mono">
                ⌘K
              </kbd>
            </button>
            <ThemeToggle compact />
            <span
              aria-label={session.name}
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] text-[11px] font-bold text-[var(--adm-gold)]"
            >
              {adminInitials}
            </span>
          </div>
        </header>

        <main
          data-area={pathname.split("/")[2] ?? "dashboard"}
          className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 sm:px-6 lg:px-8 sm:py-6"
        >
          <div key={pathname} className="ml-ios-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Quick-Jump Search Modal (150ms spec) */}
      {isSearchOpen && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] flex items-start justify-center bg-black/65 px-4 pt-16 sm:pt-24 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Quick jump search"
            onClick={() => setIsSearchOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-adm-card ml-adm-popover-in w-full max-w-md overflow-hidden"
              style={{ background: "var(--adm-surface)", borderColor: "var(--adm-border)" }}
            >
              <div className="flex items-center gap-2 border-b border-[var(--adm-divider)] px-3.5 py-2.5">
                <Search className="h-4 w-4 text-[var(--adm-gold)] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to admin module (e.g. Fees, Syllabus, Results)..."
                  className="h-9 flex-1 bg-transparent text-[13px] text-[var(--adm-ink)] placeholder:text-[var(--adm-muted)] focus:outline-none border-0"
                />
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(false)}
                  aria-label="Close search"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--adm-muted)] hover:text-[var(--adm-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[55vh] overflow-y-auto divide-y divide-[var(--adm-divider)] p-1.5">
                {searchResults.length === 0 ? (
                  <p className="py-6 text-center text-[12px] text-[var(--adm-muted)]">
                    No matching workspace modules
                  </p>
                ) : (
                  searchResults.map((item) => (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => setIsSearchOpen(false)}
                      className="flex min-h-[44px] items-center gap-3 rounded-[8px] px-3 text-[13px] font-medium text-[var(--adm-ink)] hover:bg-[var(--adm-elevated)]"
                    >
                      <span className="text-[var(--adm-gold)]">{renderIcon(item)}</span>
                      <span>{item.label}</span>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}
