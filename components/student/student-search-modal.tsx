"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  ClipboardList,
  Compass,
  ListChecks,
  NotebookPen,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { StudentSearchItem } from "@/app/api/student/search/route";

interface StudentSearchModalProps {
  open: boolean;
  onClose: () => void;
}

const FALLBACK_QUICK_ACCESS: StudentSearchItem[] = [
  {
    id: "quick-homework",
    title: "Homework",
    subtitle: "Pending & completed assignments",
    category: "Homework",
    icon: "homework",
    href: "/student/homework",
    keywords: "homework assignments due",
    priority: 1,
  },
  {
    id: "quick-tutor",
    title: "AI Tutor",
    subtitle: "Learning tools",
    category: "Learning tools",
    icon: "tutor",
    href: "/student/tutor",
    keywords: "ai tutor socratic doubt",
    priority: 2,
  },
  {
    id: "quick-syllabus",
    title: "Syllabus",
    subtitle: "Learning tools · Topic tracker",
    category: "Syllabus",
    icon: "syllabus",
    href: "/student/syllabus",
    keywords: "syllabus topics chapters",
    priority: 3,
  },
  {
    id: "quick-practice",
    title: "Practice Studio",
    subtitle: "Learning tools · Create or import paper",
    category: "Practice",
    icon: "practice",
    href: "/practice",
    keywords: "practice papers icse",
    priority: 4,
  },
  {
    id: "quick-results",
    title: "Results",
    subtitle: "Marks & graded evaluations",
    category: "Results",
    icon: "result",
    href: "/student/results",
    keywords: "results marks score",
    priority: 5,
  },
];

function renderItemIcon(icon: StudentSearchItem["icon"]) {
  const cls = "h-4 w-4 text-[var(--sh-gold)]";
  switch (icon) {
    case "result":
      return <BarChart3 className={cls} aria-hidden="true" />;
    case "homework":
      return <ClipboardList className={cls} aria-hidden="true" />;
    case "syllabus":
      return <ListChecks className={cls} aria-hidden="true" />;
    case "practice":
      return <NotebookPen className={cls} aria-hidden="true" />;
    case "exam":
      return <BookOpen className={cls} aria-hidden="true" />;
    case "tutor":
      return <Sparkles className={cls} aria-hidden="true" />;
    default:
      return <Compass className={cls} aria-hidden="true" />;
  }
}

export function StudentSearchModal({ open, onClose }: StudentSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<StudentSearchItem[]>(FALLBACK_QUICK_ACCESS);
  const [loaded, setLoaded] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);

    if (!loaded) {
      fetch("/api/student/search", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (Array.isArray(data?.items) && data.items.length > 0) {
            setItems(data.items);
          }
          setLoaded(true);
        })
        .catch(() => setLoaded(true));
    }

    return () => window.clearTimeout(timer);
  }, [open, loaded]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return items.slice(0, 6);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return items
      .filter((item) => {
        const haystack = `${item.title} ${item.subtitle} ${item.category} ${item.keywords}`.toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      })
      .slice(0, 10);
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const navigateTo = (href: string) => {
    onClose();
    router.push(href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filteredItems.length > 0
          ? (prev - 1 + filteredItems.length) % filteredItems.length
          : 0,
      );
    } else if (e.key === "Enter" && filteredItems[selectedIndex]) {
      e.preventDefault();
      navigateTo(filteredItems[selectedIndex].href);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-16 sm:pt-24 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Search Mindora"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ml-sh-card ml-sh-modal-anim w-full max-w-xl overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="text-sm font-bold text-[var(--sh-ink)]">
            Search Mindora
          </h2>
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[var(--sh-gold)]" aria-hidden="true" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="rounded-lg p-1 text-[var(--sh-muted)] hover:text-[var(--sh-ink)] transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="px-5 pb-4">
          <div className="ml-sh-input flex items-center gap-2.5 rounded-[12px] px-3.5 py-2.5">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try Physics, Maths, homework..."
              aria-label="Search lessons, exams, homework, and tools"
              className="w-full bg-transparent text-sm text-[var(--sh-ink)] placeholder:text-[var(--sh-muted)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-xs font-medium text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Results List */}
        <div className="px-5 pb-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--sh-muted)]">
            {query.trim() ? "MATCHING RESULTS" : "QUICK ACCESS"}
          </p>
        </div>

        <div className="max-h-[340px] overflow-y-auto px-3 pb-4 divide-y divide-[var(--sh-divider)]">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-8 text-center space-y-1">
              <p className="text-sm font-semibold text-[var(--sh-ink)]">
                No matches for &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-[var(--sh-muted)]">
                Try searching for Homework, Syllabus, Practice, Physics, or Fees.
              </p>
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => navigateTo(item.href)}
                  className={`w-full flex items-center justify-between gap-3 rounded-[12px] px-3 py-3 text-left transition-colors ${
                    isSelected
                      ? "bg-[var(--sh-nav-active-bg)]"
                      : "hover:bg-[var(--sh-surface-hover)]"
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="h-9 w-9 shrink-0 rounded-[10px] border border-[var(--sh-border)] bg-[var(--sh-pill-bg)] inline-flex items-center justify-center">
                      {renderItemIcon(item.icon)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--sh-ink)]">
                        {item.title}
                      </p>
                      <p className="truncate text-xs text-[var(--sh-muted)]">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className={`h-4 w-4 shrink-0 transition ${
                      isSelected ? "text-[var(--sh-gold)]" : "text-[var(--sh-muted)] opacity-50"
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between border-t border-[var(--sh-divider)] px-5 py-2.5 text-[11px] text-[var(--sh-muted)]">
          <span>↑↓ to navigate · Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
