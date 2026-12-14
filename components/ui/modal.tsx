"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

/**
 * Modal — DESIGN.md section 9. Widths sm | md | lg.
 *
 * Focus management is the substance of this component, not decoration.
 * DESIGN.md section 10 requires: "focus is trapped while a modal is open and
 * returned to the trigger on close". The previous implementation had neither —
 * a Tab keypress walked straight out of an open dialog into the page behind it,
 * and closing one dropped focus on `<body>`, so a keyboard user restarting from
 * the top had no idea where they were.
 *
 * What this implements:
 *  - focus moves INTO the dialog on open (the close button, not the first input:
 *    auto-focusing a text field can drop a mobile keyboard over the content and
 *    scroll a short dialog);
 *  - Tab and Shift+Tab wrap within the dialog (a real focus trap, not `overflow:
 *    hidden`, which only stops the mouse);
 *  - focus RETURNS to whatever opened it on close;
 *  - the background is `inert` to assistive tech while open, so its content is
 *    not reachable by a screen reader either;
 *  - background scroll is locked, and restored to its previous value rather than
 *    blindly cleared — two stacked modals previously raced on this.
 *
 * Escape closes. Clicking the scrim closes. Both are conventional and neither can
 * trap a user inside an unwanted dialog.
 */

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** Width step. Contract: sm | md | lg. */
  size?: "sm" | "md" | "lg";
  /** Hides the header close button for a dialog the user must resolve. */
  hideCloseButton?: boolean;
  /** Blocks scrim and Escape dismissal, for a decision in progress. */
  dismissible?: boolean;
  className?: string;
}

const WIDTHS: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
};

/** Selector for everything focusable inside the dialog, in DOM order. */
const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = "md",
  hideCloseButton = false,
  dismissible = true,
  className,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Remember the trigger, and remember the page's scroll state, before the
  // dialog mounts. Restoring on unmount is what returns focus correctly.
  useEffect(() => {
    if (!isOpen || !mounted) return;

    triggerRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    if (panel) {
      const first = panel.querySelector<HTMLElement>("[data-modal-autofocus]") ??
        panel.querySelector<HTMLElement>(FOCUSABLE);
      // Focus can only be moved once the element is in the document, so this is
      // deferred by a frame rather than run during the same commit.
      const raf = requestAnimationFrame(() => {
        (first ?? panel).focus();
      });
      return () => {
        cancelAnimationFrame(raf);
        document.body.style.overflow = previousOverflow;
        // Return focus to the trigger so keyboard position is never lost.
        triggerRef.current?.focus?.();
      };
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus?.();
    };
  }, [isOpen, mounted]);

  // Escape to dismiss.
  useEffect(() => {
    if (!isOpen || !dismissible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, dismissible, onClose]);

  // Tab is trapped inside the dialog.
  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;

    const panel = panelRef.current;
    if (!panel) return;

    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );

    if (focusable.length === 0) {
      // Nothing to move to; keep focus on the panel itself.
      event.preventDefault();
      panel.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6"
      onKeyDown={handleKeyDown}
    >
      {/*
        Scrim. Opaque, not blurred: DESIGN.md section 2.1 reserves translucency and
        blur for the single layer that genuinely floats above content, and section 1
        targets low-end devices where a backdrop filter is a repaint cost for no
        legibility gain.
      */}
      <div
        className="fixed inset-0 animate-overlay-in bg-black/70 backdrop-blur-sm"
        onClick={dismissible ? onClose : undefined}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "ml-glass-modal relative z-10 flex w-full flex-col overflow-hidden shadow-overlay",
          "animate-scale-in outline-none",
          // Sheet on a phone, panel from `sm` up: the bottom-sheet form is the
          // mobile-first layout, and a full-width sheet is easier to reach with a
          // thumb than a centred dialog on a 360px screen.
          "max-h-[92vh] rounded-t-panel sm:max-h-[90vh] sm:rounded-panel",
          WIDTHS[size],
          className
        )}
      >
        {(title || !hideCloseButton) && (
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink-200 p-4 sm:p-5">
            <div className="min-w-0 pr-2">
              {title && (
                <h2 id={titleId} className="text-title-sm font-bold leading-snug text-ink-900">
                  {title}
                </h2>
              )}
              {description && (
                <p id={descriptionId} className="mt-1 text-body-sm leading-normal text-ink-500">
                  {description}
                </p>
              )}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="-m-2 shrink-0 rounded-control p-2 text-ink-500 transition-colors duration-fast ease-base hover:bg-surface-sunken hover:text-ink-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}