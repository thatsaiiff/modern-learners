"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { ViewportPortal } from "@/components/ui/viewport-portal";

export function AdminPageHeader({
  title,
  subtitle,
  primaryAction,
  secondaryAction,
  backHref,
  backLabel,
}: {
  title: string;
  subtitle?: string;
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        {backHref && backLabel && (
          <a
            href={backHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--adm-muted)] hover:text-[var(--adm-gold)] mb-1"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{backLabel}</span>
          </a>
        )}
        <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-[var(--adm-ink)] leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[13px] text-[var(--adm-muted)] max-w-2xl leading-snug">
            {subtitle}
          </p>
        )}
      </div>

      {(primaryAction || secondaryAction) && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 w-full sm:w-auto">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export interface AdminKpiItem {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  accent?: "gold" | "success" | "danger" | "default";
}

export function AdminKpiGrid({
  items,
  columns = 4,
}: {
  items: AdminKpiItem[];
  columns?: 2 | 4;
}) {
  const gridCols =
    columns === 2
      ? "grid-cols-2"
      : "grid-cols-2 lg:grid-cols-4";

  return (
    <div className={`grid ${gridCols} gap-3`}>
      {items.map((kpi) => {
        const valueColor =
          kpi.accent === "gold"
            ? "text-[var(--adm-gold)]"
            : kpi.accent === "success"
              ? "text-[var(--adm-success-fg)]"
              : kpi.accent === "danger"
                ? "text-[var(--adm-danger-fg)]"
                : "text-[var(--adm-ink)]";

        return (
          <div
            key={kpi.label}
            className="ml-adm-card px-4 py-3.5 flex flex-col justify-between gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--adm-muted)] leading-snug">
                {kpi.label}
              </span>
              {kpi.icon && (
                <span className="text-[var(--adm-muted)] shrink-0 opacity-80" aria-hidden="true">
                  {kpi.icon}
                </span>
              )}
            </div>
            <div>
              <p className={`text-[22px] sm:text-[26px] font-bold tracking-tight tabular-nums leading-none ${valueColor}`}>
                {kpi.value}
              </p>
              {kpi.sublabel && (
                <p className="text-[11px] text-[var(--adm-muted)] mt-1.5 truncate tabular-nums">
                  {kpi.sublabel}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface AdminTabItem {
  id: string;
  label: string;
  count?: number;
}

export function AdminTabs({
  tabs,
  activeId,
  onChange,
}: {
  tabs: AdminTabItem[];
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-6 border-b border-[var(--adm-border)] overflow-x-auto no-scrollbar"
    >
      {tabs.map((tab) => {
        const selected = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.id)}
            className="ml-adm-tab shrink-0 min-h-[44px] px-0.5 text-[13px] font-semibold inline-flex items-center gap-1.5"
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" && (
              <span className="tabular-nums text-[12px] text-[var(--adm-muted)]">
                ({tab.count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface AdminFilterSelectConfig {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}

export function AdminFilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  selects = [],
  onReset,
  summaryText,
  extraRight,
}: {
  searchValue?: string;
  onSearchChange?: (v: string) => void;
  searchPlaceholder?: string;
  selects?: AdminFilterSelectConfig[];
  onReset?: () => void;
  summaryText?: string;
  extraRight?: React.ReactNode;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});

  const openSheet = () => {
    const initial: Record<string, string> = {};
    for (const s of selects) {
      initial[s.id] = s.value;
    }
    setDraftValues(initial);
    setSheetOpen(true);
  };

  const applySheet = () => {
    for (const s of selects) {
      if (draftValues[s.id] !== undefined && draftValues[s.id] !== s.value) {
        s.onChange(draftValues[s.id]);
      }
    }
    setSheetOpen(false);
  };

  const resetSheet = () => {
    if (onReset) {
      onReset();
    } else {
      for (const s of selects) {
        const fallback = s.options[0]?.value ?? "all";
        s.onChange(fallback);
      }
      onSearchChange?.("");
    }
    setSheetOpen(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2.5">
        {onSearchChange !== undefined && (
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--adm-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchValue ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder || "Search..."}
              className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] pl-10 pr-8 text-[13px] text-[var(--adm-ink)] placeholder:text-[var(--adm-muted)] focus:border-[var(--adm-gold)] focus:outline-none"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-[var(--adm-muted)] hover:text-[var(--adm-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Desktop selects */}
        {selects.length > 0 && (
          <div className="hidden md:flex items-center gap-2 shrink-0 flex-wrap">
            {selects.map((s) => (
              <select
                key={s.id}
                aria-label={s.label}
                value={s.value}
                onChange={(e) => s.onChange(e.target.value)}
                className="h-11 rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3 text-[13px] font-medium text-[var(--adm-ink)] focus:border-[var(--adm-gold)] focus:outline-none"
              >
                {s.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}

        {extraRight && <div className="hidden md:flex items-center shrink-0">{extraRight}</div>}

        {/* Mobile 44px Filter Sheet Trigger */}
        {(selects.length > 0 || extraRight) && (
          <button
            type="button"
            onClick={openSheet}
            aria-label="Open filters"
            className="md:hidden ml-adm-btn-secondary flex h-11 w-11 shrink-0 items-center justify-center"
          >
            <SlidersHorizontal className="h-4 w-4 text-[var(--adm-gold)]" aria-hidden="true" />
          </button>
        )}
      </div>

      {summaryText && (
        <p className="md:hidden text-[12px] text-[var(--adm-muted)] px-0.5">
          {summaryText}
        </p>
      )}

      {/* Mobile Bottom Filter Sheet (Figma V3 node 3-362) */}
      {sheetOpen && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] md:hidden flex flex-col justify-end bg-black/65 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Filters"
            onClick={() => setSheetOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-adm-card ml-adm-sheet-in rounded-b-none rounded-t-[20px] border-x-0 border-b-0 px-5 pt-3 pb-6 space-y-4 max-h-[82vh] overflow-y-auto"
              style={{ background: "var(--adm-surface)", borderColor: "var(--adm-border)" }}
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-[var(--adm-border)]" />

              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--adm-ink)]">Filters</h2>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  aria-label="Close filters"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--adm-muted)] hover:text-[var(--adm-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3">
                {selects.map((s) => (
                  <label key={s.id} className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--adm-muted)]">
                      {s.label}
                    </span>
                    <select
                      value={draftValues[s.id] ?? s.value}
                      onChange={(e) =>
                        setDraftValues((prev) => ({ ...prev, [s.id]: e.target.value }))
                      }
                      className="h-11 w-full rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-3 text-[13px] font-medium text-[var(--adm-ink)]"
                    >
                      {s.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {extraRight && <div className="pt-1">{extraRight}</div>}
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={applySheet}
                  className="ml-adm-btn-primary h-11 w-full text-[13px]"
                >
                  Apply filters
                </button>
                <button
                  type="button"
                  onClick={resetSheet}
                  className="ml-adm-btn-secondary h-11 w-full text-[13px]"
                >
                  Reset filters
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}

export interface RecordActionItem {
  id: string;
  label: string;
  href?: string;
  onClick?: () => void;
  destructive?: boolean;
  confirmLabel?: string;
}

export function AdminRecordActionMenu({
  contextTitle,
  contextSubtitle,
  actions,
}: {
  contextTitle: string;
  contextSubtitle?: string;
  actions: RecordActionItem[];
}) {
  const [open, setOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setConfirmId(null);
      return;
    }
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleActionClick = (action: RecordActionItem) => {
    if (action.destructive && confirmId !== action.id) {
      setConfirmId(action.id);
      return;
    }
    setOpen(false);
    action.onClick?.();
  };

  return (
    <div ref={containerRef} className="relative inline-flex justify-end">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Actions for ${contextTitle}`}
        aria-expanded={open}
        className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] text-[var(--adm-muted)] hover:bg-[var(--adm-elevated)] hover:text-[var(--adm-ink)]"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* Desktop contextual popover */}
      {open && (
        <div
          className="hidden md:block absolute right-0 top-11 z-40 w-52 rounded-[12px] border border-[var(--adm-border)] bg-[var(--adm-surface)] p-1.5 ml-adm-popover-in shadow-xl"
          role="menu"
        >
          {actions.map((action) =>
            action.href ? (
              <a
                key={action.id}
                href={action.href}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center rounded-[8px] px-3 text-left text-[13px] font-medium text-[var(--adm-ink)] hover:bg-[var(--adm-elevated)]"
              >
                {action.label}
              </a>
            ) : (
              <button
                key={action.id}
                type="button"
                onClick={() => handleActionClick(action)}
                className={`flex min-h-[44px] w-full items-center rounded-[8px] px-3 text-left text-[13px] font-medium ${
                  action.destructive
                    ? "text-[var(--adm-danger-fg)] hover:bg-[var(--adm-danger-bg)]"
                    : "text-[var(--adm-ink)] hover:bg-[var(--adm-elevated)]"
                }`}
              >
                {action.destructive && confirmId === action.id
                  ? action.confirmLabel || `Confirm ${action.label}`
                  : action.label}
              </button>
            ),
          )}
        </div>
      )}

      {/* Mobile bottom record-action sheet (Figma V3 node 3-385) */}
      {open && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[70] md:hidden flex flex-col justify-end bg-black/65 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Record actions"
            onClick={() => setOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ml-adm-card ml-adm-sheet-in rounded-b-none rounded-t-[20px] border-x-0 border-b-0 px-5 pt-3 pb-6 space-y-3"
              style={{ background: "var(--adm-surface)", borderColor: "var(--adm-border)" }}
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-[var(--adm-border)]" />
              <h3 className="text-base font-bold text-[var(--adm-ink)]">Record actions</h3>

              <div className="rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] px-3.5 py-2.5">
                {contextSubtitle && (
                  <p className="text-[11px] font-medium text-[var(--adm-muted)]">{contextSubtitle}</p>
                )}
                <p className="text-[13px] font-semibold text-[var(--adm-ink)] truncate">
                  {contextTitle}
                </p>
              </div>

              <div className="space-y-2">
                {actions.map((action) =>
                  action.href ? (
                    <a
                      key={action.id}
                      href={action.href}
                      onClick={() => setOpen(false)}
                      className="flex min-h-[44px] w-full items-center rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3.5 text-[13px] font-semibold text-[var(--adm-ink)]"
                    >
                      {action.label}
                    </a>
                  ) : (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => handleActionClick(action)}
                      className={`flex min-h-[44px] w-full items-center rounded-[10px] border px-3.5 text-left text-[13px] font-semibold ${
                        action.destructive
                          ? "ml-adm-btn-danger"
                          : "border-[var(--adm-border)] bg-[var(--adm-surface)] text-[var(--adm-ink)]"
                      }`}
                    >
                      {action.destructive && confirmId === action.id
                        ? action.confirmLabel || `Tap again to confirm: ${action.label}`
                        : action.label}
                    </button>
                  ),
                )}
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="ml-adm-btn-secondary h-11 w-full text-[13px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}

export function AdminStatusPill({
  tone = "neutral",
  children,
}: {
  tone?: "success" | "warning" | "danger" | "gold" | "neutral";
  children: React.ReactNode;
}) {
  const styles =
    tone === "success"
      ? "bg-[var(--adm-success-bg)] text-[var(--adm-success-fg)] border-transparent"
      : tone === "danger"
        ? "bg-[var(--adm-danger-bg)] text-[var(--adm-danger-fg)] border-transparent"
        : tone === "warning" || tone === "gold"
          ? "bg-[var(--adm-warning-bg)] text-[var(--adm-warning-fg)] border-transparent"
          : "bg-[var(--adm-elevated)] text-[var(--adm-muted)] border-[var(--adm-border)]";

  return (
    <span
      className={`inline-flex items-center rounded-[8px] border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${styles}`}
    >
      {children}
    </span>
  );
}

export function AdminPaginationFooter({
  page,
  totalPages,
  totalItems,
  limit = 20,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  limit?: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalItems === 0) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(totalItems, page * limit);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-[var(--adm-divider)] px-4 py-3 text-[12px] text-[var(--adm-muted)]">
      <span className="tabular-nums">
        Showing {start}–{end} of {totalItems}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
          className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] text-[var(--adm-ink)] disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="inline-flex h-11 min-w-[44px] items-center justify-center rounded-[10px] border border-[var(--adm-gold-border)] bg-[var(--adm-gold-soft)] px-3 font-bold text-[var(--adm-gold)] tabular-nums">
          {page}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
          className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--adm-border)] bg-[var(--adm-elevated)] text-[var(--adm-ink)] disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
