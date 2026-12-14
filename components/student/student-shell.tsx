"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ClipboardList,
  Heart,
  Home,
  ListChecks,
  Lock,
  LogOut,
  NotebookPen,
  PlaySquare,
  Printer,
  Search,
  Send,
  Sparkles,
  Trophy,
  User,
  Wallet,
  X,
} from "lucide-react";
import type { StudentSessionPayload } from "@/lib/auth/types";
import {
  STUDENT_NAV,
  STUDENT_PROFILE_HREF,
  isNavActive,
  navForSurface,
  resolveActiveNavKey,
  resolvePortalZone,
  type NavItem,
} from "@/components/navigation/manifest";
import { useToast } from "@/components/ui/toast";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ProfilePhoto } from "./profile-photo";
import { StudentSearchModal } from "./student-search-modal";
import { StudyTelemetryTracker } from "@/components/analytics/study-telemetry-tracker";
import { TrophyUnlockReveal } from "./trophy-unlock-banner";

interface StudentShellProps {
  session: StudentSessionPayload;
  pendingHomeworkCount?: number;
  children: React.ReactNode;
}

type MobileSheetKey = "menu" | null;

const SHEET_DESCRIPTIONS: Record<string, string> = {
  practice: "Create or import self-paced papers",
  syllabus: "Track topics and revision notes",
  tutor: "Socratic hints and step-by-step explanations",
  learn: "Continuous syllabus-matched Shorts & quizzes",
  attendance: "Mark present & view attendance register",
  performance: "Subject mastery and score history",
  results: "Review graded answer sheets & feedback",
  leaderboard: "BSC rankings, awards & achievements badges",
  fees: "Fee cycles, UPI payment & receipts",
  "report-card": "Printable official academic summary",
};

const SHEET_ICONS: Record<string, React.ReactNode> = {
  practice: <NotebookPen className="h-4 w-4 text-[var(--sh-gold)]" />,
  syllabus: <ListChecks className="h-4 w-4 text-[var(--sh-gold)]" />,
  tutor: <Sparkles className="h-4 w-4 text-[var(--sh-gold)]" />,
  learn: <PlaySquare className="h-4 w-4 text-[var(--sh-gold)]" />,
  attendance: <CalendarCheck2 className="h-4 w-4 text-[var(--sh-gold)]" />,
  performance: <BarChart3 className="h-4 w-4 text-[var(--sh-gold)]" />,
  results: <Award className="h-4 w-4 text-[var(--sh-gold)]" />,
  leaderboard: <Trophy className="h-4 w-4 text-[var(--sh-gold)]" />,
  fees: <Wallet className="h-4 w-4 text-[var(--sh-gold)]" />,
  "report-card": <Printer className="h-4 w-4 text-[var(--sh-gold)]" />,
};

export function StudentShell({ session, pendingHomeworkCount = 0, children }: StudentShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();

  const activeKey = resolveActiveNavKey(pathname, STUDENT_NAV);
  const portalZone = resolvePortalZone(pathname);

  const [examLocked, setExamLocked] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetKey>(null);

  const desktopNav = useMemo(() => navForSurface(STUDENT_NAV, "desktop"), []);
  const navByKey = useMemo(() => {
    const map: Record<string, NavItem> = {};
    for (const item of desktopNav) {
      map[item.key] = item;
    }
    return map;
  }, [desktopNav]);

  const homeItem = navByKey.home ?? STUDENT_NAV[0];
  const learnItem = navByKey.learn ?? STUDENT_NAV[5];
  const homeworkItem = navByKey.homework ?? STUDENT_NAV[1];
  const isProfileActive = isNavActive(pathname, {
    href: STUDENT_PROFILE_HREF,
    match: "prefix",
  });
  const isExamAttempt =
    pathname ? pathname.includes("/student/exams") : false;

  useEffect(() => {
    const sync = () => {
      setExamLocked(document.documentElement.dataset.examLock === "true");
    };
    sync();
    const onLockEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ locked?: boolean }>).detail;
      if (typeof detail?.locked === "boolean") {
        setExamLocked(detail.locked);
      } else {
        sync();
      }
    };
    window.addEventListener("ml-exam-lock", onLockEvent);
    return () => window.removeEventListener("ml-exam-lock", onLockEvent);
  }, [pathname]);

  // Close mobile sheets and search modal cleanly on navigation
  useEffect(() => {
    setMobileSheet(null);
    setSearchOpen(false);
  }, [pathname]);

  // Global Cmd+K / Ctrl+K shortcut for Intelligent Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (examLocked) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [examLocked]);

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

  const pickItems = (keys: string[]): NavItem[] =>
    keys.map((k) => navByKey[k]).filter((v): v is NavItem => Boolean(v));

  const sidebarGroups = [
    {
      label: "LEARN",
      items: [
        ...pickItems(["home", "homework"]),
        {
          key: "examinations",
          label: "Examinations",
          href: `${homeItem.href}#open-exams`,
          icon: "BookOpen",
        } satisfies NavItem,
        ...pickItems(["practice", "syllabus", "tutor", "learn"]),
      ],
    },
    {
      label: "TRACK",
      items: pickItems(["attendance", "performance", "results", "leaderboard"]),
    },
    {
      label: "ACCOUNT",
      items: [
        ...pickItems(["report-card", "fees"]),
        {
          key: "profile",
          label: "Profile & settings",
          href: STUDENT_PROFILE_HREF,
          icon: "User",
        } satisfies NavItem,
      ],
    },
  ];

  const isMenuActive =
    mobileSheet === "menu" ||
    ["practice", "syllabus", "tutor", "attendance", "performance", "results", "leaderboard", "fees", "report-card"].includes(
      activeKey ?? "",
    ) ||
    isExamAttempt ||
    isProfileActive;

  const sheetData: Record<
    Exclude<MobileSheetKey, null>,
    {
      title: string;
      subtitle: string;
      links: Array<{
        label: string;
        description: string;
        href: string;
        icon: React.ReactNode;
      }>;
    }
  > = {
    menu: {
      title: `${session.name}`,
      subtitle: `Class ${session.classNumber} · Roll ${session.rollNumber}`,
      links: [
        ...pickItems([
          "syllabus",
          "practice",
          "tutor",
          "attendance",
          "performance",
          "results",
          "leaderboard",
          "fees",
          "report-card",
        ]).map((item) => ({
          label:
            item.key === "practice"
              ? "Practice Studio"
              : item.key === "fees"
                ? "Monthly Fees"
                : item.label,
          description: SHEET_DESCRIPTIONS[item.key] ?? item.label,
          href: item.href,
          icon: SHEET_ICONS[item.key] ?? (
            <BookOpen className="h-4 w-4 text-[var(--sh-gold)]" />
          ),
        })),
        {
          label: "Open Examinations",
          description: "Assigned timed class tests",
          href: `${homeItem.href}#open-exams`,
          icon: <BookOpen className="h-4 w-4 text-[var(--sh-gold)]" />,
        },
        {
          label: "Achievements Vault",
          description: "Unlocked trophies & locked badge challenges",
          href: `${navByKey.leaderboard?.href ?? homeItem.href}#achievements`,
          icon: <Trophy className="h-4 w-4 text-[var(--sh-gold)]" />,
        },
        {
          label: "Profile & Settings",
          description: "Photo, PIN change, phone and email",
          href: STUDENT_PROFILE_HREF,
          icon: <User className="h-4 w-4 text-[var(--sh-gold)]" />,
        },
      ],
    },
  };

  const isOnHome = activeKey === homeItem.key;
  const isOnShorts = activeKey === learnItem.key;
  const isOnHomework = activeKey === homeworkItem.key;

  const activeMobileSlot =
    mobileSheet === "menu"
      ? 4
      : searchOpen
        ? 3
        : isOnShorts
          ? 1
          : isOnHomework
            ? 2
            : isOnHome
              ? 0
              : 4;

  return (
    <div
      data-portal-zone={portalZone}
      className="ml-sh flex min-h-screen bg-[var(--sh-canvas)] text-[var(--sh-ink)]"
    >
      <StudyTelemetryTracker />
      <TrophyUnlockReveal />
      {/* ── DESKTOP SIDEBAR (hidden on mobile and during locked exams) ──────── */}
      {!examLocked && (
        <aside
          aria-label="Student workspace navigation"
          className="ml-sh-sidebar hidden md:flex md:w-[236px] lg:w-[252px] shrink-0 flex-col border-r sticky top-0 h-screen"
        >
          <div className="px-5 pt-6 pb-5">
            <Link href={homeItem.href} className="block group">
              <span className="block text-[18px] font-bold tracking-tight text-[var(--sh-ink)] group-hover:text-[var(--sh-gold)] transition-colors">
                mindora.
              </span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--sh-muted)]">
                STUDENT WORKSPACE
              </span>
            </Link>
          </div>

          <nav
            aria-label="Student"
            className="flex-1 overflow-y-auto px-3 pb-4 space-y-5 no-scrollbar"
          >
            {sidebarGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--sh-muted)]">
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const isActive =
                    item.key === "examinations"
                      ? isExamAttempt
                      : item.key === "profile"
                        ? isProfileActive
                        : item.key === activeKey;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={`block rounded-[10px] px-3 py-2 text-[13.5px] font-medium ${
                        isActive
                          ? "ml-sh-nav-active font-semibold"
                          : "ml-sh-nav-item"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="border-t border-[var(--sh-border)] px-4 py-3.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--sh-muted)] truncate">
              Mindora · Student portal
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-[var(--sh-muted)] hover:text-rose-400 transition shrink-0"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}

      {/* ── MAIN WORKSPACE COLUMN ──────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(4.4rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Desktop Top Bar */}
        <header className="ml-sh-topbar hidden md:flex sticky top-0 z-30 h-16 items-center justify-between gap-4 border-b px-6 lg:px-8">
          {examLocked ? (
            <div className="flex w-full items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <ProfilePhoto fallbackSeed={session.name} />
                <div>
                  <p className="text-sm font-semibold text-[var(--sh-ink)]">
                    {session.name}
                  </p>
                  <p className="text-xs text-[var(--sh-muted)] tabular-nums">
                    Class {session.classNumber} · Roll {session.rollNumber}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-300">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exam Session Locked — Submit paper to exit</span>
              </span>
            </div>
          ) : (
            <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="hidden lg:inline text-xs font-medium text-[var(--sh-muted)] truncate">
                  Class {session.classNumber} · Roll {session.rollNumber}
                </span>
              </div>

              {/* Centered Home | For you switcher */}
              <nav aria-label="Feed mode" className="flex items-center justify-center gap-7">
                <Link
                  href={homeItem.href}
                  aria-current={isOnHome ? "page" : undefined}
                  className={`relative py-1 text-sm font-semibold transition-colors ${
                    isOnHome
                      ? "text-[var(--sh-ink)]"
                      : "text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  Home
                  {isOnHome && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-[var(--sh-gold)]"
                    />
                  )}
                </Link>
                <Link
                  href={learnItem.href}
                  aria-current={isOnShorts ? "page" : undefined}
                  className={`relative py-1 text-sm font-semibold transition-colors ${
                    isOnShorts
                      ? "text-[var(--sh-ink)]"
                      : "text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  For you
                  {isOnShorts && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-[var(--sh-gold)]"
                    />
                  )}
                </Link>
              </nav>

              <div className="flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border-0 bg-transparent text-[var(--sh-muted)] hover:text-[var(--sh-ink)] transition-colors"
                  aria-label="Open intelligent search (Command+K or Ctrl+K)"
                >
                  <Search className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>

                <ThemeToggle compact />

                <Link
                  href={STUDENT_PROFILE_HREF}
                  title="Open Profile & Settings"
                  aria-label="Open Profile and Settings"
                  className="flex items-center gap-2 rounded-full py-0.5 pl-1 pr-0.5 hover:opacity-90 transition-opacity"
                >
                  <ProfilePhoto fallbackSeed={session.name} />
                </Link>
              </div>
            </div>
          )}
        </header>

        {/* Mobile Single Compact Header (No second sticky overflow nav bar) */}
        <header className="ml-sh-topbar md:hidden sticky top-0 z-30 border-b px-4">
          {examLocked ? (
            <div className="flex h-14 items-center justify-between gap-2">
              <span className="truncate text-sm font-semibold text-[var(--sh-ink)]">
                {session.name}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 shrink-0">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>Exam Locked</span>
              </span>
            </div>
          ) : (
            <div className="grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Link
                href={homeItem.href}
                className="text-[17px] font-bold tracking-tight text-[var(--sh-ink)] truncate"
              >
                mindora
              </Link>

              <nav aria-label="Feed mode" className="flex items-center justify-center gap-5">
                <Link
                  href={homeItem.href}
                  aria-current={isOnHome ? "page" : undefined}
                  className={`relative py-1 text-[13.5px] font-semibold transition-colors ${
                    isOnHome
                      ? "text-[var(--sh-ink)]"
                      : "text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  Home
                  {isOnHome && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-[var(--sh-gold)]"
                    />
                  )}
                </Link>
                <Link
                  href={learnItem.href}
                  aria-current={isOnShorts ? "page" : undefined}
                  className={`relative py-1 text-[13.5px] font-semibold transition-colors ${
                    isOnShorts
                      ? "text-[var(--sh-ink)]"
                      : "text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
                  }`}
                >
                  Shorts
                  {isOnShorts && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-[var(--sh-gold)]"
                    />
                  )}
                </Link>
              </nav>

              <div className="flex items-center justify-end gap-1.5">
                <Link
                  href={`${navByKey.leaderboard?.href ?? homeItem.href}#achievements`}
                  aria-label="Achievements and badges"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--sh-ink)] hover:text-[var(--sh-gold)] transition-colors"
                >
                  <Heart className="h-[19px] w-[19px]" />
                </Link>
                <ThemeToggle compact />
              </div>
            </div>
          )}
        </header>

        {/* Page Content */}
        <main
          data-area={
            activeKey === "practice"
              ? "practice"
              : pathname.split("/")[2] ?? "dashboard"
          }
          className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-5 sm:px-6 lg:px-8 sm:py-7"
        >
          <div key={pathname} className="ml-ios-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* ── INSTAGRAM FLOATING LIQUID GLASS 5-ICON PILL BAR (60fps GPU Spring) ── */}
      {!examLocked && (
        <nav
          aria-label="Mobile navigation"
          className="ml-ig-pill-nav md:hidden fixed left-1/2 bottom-[max(14px,env(safe-area-inset-bottom))] z-40 grid w-[min(92vw,392px)] h-[60px] -translate-x-1/2 grid-cols-5 items-center rounded-full p-1.5"
        >
          {/* Hardware-accelerated 60fps Sliding Liquid Glass Capsule Indicator */}
          <span
            aria-hidden="true"
            className="ml-ig-pill-indicator pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 rounded-full"
            style={{
              width: "calc((100% - 12px) / 5)",
              transform: `translate3d(${activeMobileSlot * 100}%, 0, 0)`,
            }}
          />

          <Link
            href={homeItem.href}
            aria-label="Home"
            aria-current={isOnHome && !mobileSheet ? "page" : undefined}
            className={`relative z-10 flex h-full items-center justify-center rounded-full transition-transform duration-150 active:scale-90 ${
              isOnHome && !mobileSheet ? "text-[var(--sh-ink)]" : "text-[var(--sh-muted)]"
            }`}
          >
            <Home
              className={`h-[22px] w-[22px] ${isOnHome && !mobileSheet ? "fill-current" : ""}`}
              aria-hidden="true"
            />
          </Link>

          <Link
            href={learnItem.href}
            aria-label="Shorts"
            aria-current={isOnShorts && !mobileSheet ? "page" : undefined}
            className={`relative z-10 flex h-full items-center justify-center rounded-full transition-transform duration-150 active:scale-90 ${
              isOnShorts && !mobileSheet ? "text-[var(--sh-ink)]" : "text-[var(--sh-muted)]"
            }`}
          >
            <PlaySquare className="h-[22px] w-[22px]" aria-hidden="true" />
          </Link>

          <Link
            href={homeworkItem.href}
            aria-label="Homework"
            aria-current={isOnHomework && !mobileSheet ? "page" : undefined}
            className={`relative z-10 flex h-full items-center justify-center rounded-full transition-transform duration-150 active:scale-90 ${
              isOnHomework && !mobileSheet ? "text-[var(--sh-ink)]" : "text-[var(--sh-muted)]"
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <Send className="h-[21px] w-[21px]" aria-hidden="true" />
              {pendingHomeworkCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-0.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[#16171c]"
                />
              )}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => {
              setMobileSheet(null);
              setSearchOpen(true);
            }}
            aria-label="Search"
            aria-expanded={searchOpen}
            className={`relative z-10 flex h-full items-center justify-center rounded-full transition-transform duration-150 active:scale-90 ${
              searchOpen ? "text-[var(--sh-ink)]" : "text-[var(--sh-muted)]"
            }`}
          >
            <Search className="h-[22px] w-[22px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() =>
              setMobileSheet((prev) => (prev === "menu" ? null : "menu"))
            }
            data-selected={isMenuActive}
            aria-label="Profile and workspace menu"
            aria-expanded={mobileSheet === "menu"}
            className="relative z-10 flex h-full items-center justify-center rounded-full transition-transform duration-150 active:scale-90"
          >
            <span className="relative inline-flex items-center justify-center">
              <span
                className={`inline-flex rounded-full p-[1.5px] ${
                  isMenuActive ? "ring-2 ring-[var(--sh-gold)]" : ""
                }`}
              >
                <ProfilePhoto fallbackSeed={session.name} size="sm" />
              </span>
              <span
                aria-hidden="true"
                className="absolute right-0 bottom-0 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[#16171c]"
              />
            </span>
          </button>
        </nav>
      )}

      {/* ── MOBILE BOTTOM SHEET DRAWER (Learn / Progress / More) ───────────── */}
      {!examLocked && mobileSheet && (
        <div
          className="fixed inset-0 z-40 md:hidden flex flex-col justify-end bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`${sheetData[mobileSheet].title} menu`}
          onClick={() => setMobileSheet(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ml-sh-card ml-sh-sheet-anim rounded-b-none rounded-t-[22px] border-x-0 border-b-0 px-5 pt-3 pb-[calc(5.2rem+env(safe-area-inset-bottom))] space-y-4"
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-[var(--sh-border)]" />

            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--sh-ink)]">
                  {sheetData[mobileSheet].title}
                </h2>
                <p className="text-xs text-[var(--sh-muted)]">
                  {sheetData[mobileSheet].subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="Close menu"
                className="rounded-full border border-[var(--sh-border)] p-1.5 text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[54vh] overflow-y-auto divide-y divide-[var(--sh-divider)]">
              {sheetData[mobileSheet].links.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileSheet(null)}
                  className="flex items-center justify-between gap-3 py-3 text-left hover:opacity-90 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 shrink-0 rounded-[10px] border border-[var(--sh-border)] bg-[var(--sh-pill-bg)] inline-flex items-center justify-center">
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--sh-ink)] truncate">
                        {item.label}
                      </p>
                      <p className="text-xs text-[var(--sh-muted)] truncate">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[var(--sh-muted)] shrink-0" />
                </Link>
              ))}
            </div>

            {mobileSheet === "menu" && (
              <div className="pt-2 border-t border-[var(--sh-divider)] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheet(null);
                    setSearchOpen(true);
                  }}
                  className="ml-sh-outline-btn inline-flex items-center gap-2 rounded-[10px] px-3.5 py-2 text-xs font-semibold"
                >
                  <Search className="h-3.5 w-3.5 text-[var(--sh-gold)]" />
                  <span>Quick search</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── GLOBAL INTELLIGENT SEARCH MODAL (⌘K / Ctrl+K) ──────────────────── */}
      {!examLocked && (
        <StudentSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      )}
    </div>
  );
}
