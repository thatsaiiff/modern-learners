"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { AlertCircle, CheckCircle2, Info, X, XCircle } from "lucide-react";

/**
 * Toast — DESIGN.md section 9.1.
 *
 * "The single presentation for the transient result of a completed action.
 * Auto-dismisses; never the only channel for an error."
 *
 * That last clause is the important one and is a caller rule, not a component
 * behaviour: raising an error toast is never sufficient on its own. A failure the
 * user must act on (a failed fetch, a rejected save, a validation error) still
 * has to render `ErrorState` or a visible inline message, because a toast
 * disappears and a student on a shared device may never see it. `toast.error` is
 * for telling a user something that *did* succeed or fail at a level that does
 * not need a persistent surface — "Saved", "Copied", "Signed out".
 *
 * Deliberate non-behaviour: a toast never takes focus. Moving focus would yank a
 * student out of whatever they were typing into, which on an answer form is
 * destructive. It is announced instead, via a live region.
 */
export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** Milliseconds before auto-dismiss. Errors default to longer than successes. */
  duration?: number;
}

interface ToastRecord extends ToastOptions {
  id: number;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION: Record<ToastVariant, number> = {
  // A failure deserves more reading time than a confirmation, and is the variant
  // most likely to be the only thing a user sees, so it lingers longest.
  success: 4000,
  info: 4500,
  warning: 6000,
  error: 7000,
};

const MAX_VISIBLE = 3;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, variant = "info", duration }: ToastOptions) => {
      const id = nextId.current++;
      const ms = duration ?? DEFAULT_DURATION[variant];

      setToasts((current) => {
        // Cap the stack: a retry loop that fires repeatedly must not paper over
        // the page. The oldest is dropped, so the newest state is always visible.
        const next = [...current, { id, title, description, variant }];
        return next.slice(-MAX_VISIBLE);
      });

      if (ms > 0) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), ms)
        );
      }
    },
    [dismiss]
  );

  // Clear pending timers on unmount so a dismissed provider cannot set state on a
  // gone tree, and so no timer outlives the session that scheduled it.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      dismiss,
      success: (title, description) => toast({ title, description, variant: "success" }),
      error: (title, description) => toast({ title, description, variant: "error" }),
      info: (title, description) => toast({ title, description, variant: "info" }),
      warning: (title, description) => toast({ title, description, variant: "warning" }),
    }),
    [toast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

const VARIANT_STYLES: Record<ToastVariant, { wrapper: string; icon: React.ReactNode }> = {
  success: {
    wrapper: "bg-success-bg border-success-border text-success-fg",
    icon: <CheckCircle2 className="h-5 w-5" />,
  },
  error: {
    wrapper: "bg-danger-bg border-danger-border text-danger-fg",
    icon: <XCircle className="h-5 w-5" />,
  },
  warning: {
    wrapper: "bg-warning-bg border-warning-border text-warning-fg",
    icon: <AlertCircle className="h-5 w-5" />,
  },
  info: {
    wrapper: "bg-info-bg border-info-border text-info-fg",
    icon: <Info className="h-5 w-5" />,
  },
};

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastRecord[];
  onDismiss: (id: number) => void;
}) {
  return (
    /*
     * Two live regions, split by urgency, because a single region cannot serve
     * both: a confirmation that interrupts is hostile, and a failure that waits
     * for a polite gap may be missed.
     *
     * The regions are always mounted and empty when idle. A live region that is
     * inserted into the DOM at the same moment as its content is frequently not
     * announced at all, which is the classic mistake.
     */
    <>
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 no-print sm:inset-x-auto sm:right-0 sm:items-end"
      >
        {toasts
          .filter((t) => t.variant !== "error")
          .map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
          ))}
      </div>
      <div
        aria-live="assertive"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 no-print sm:inset-x-auto sm:right-0 sm:items-end"
      >
        {toasts
          .filter((t) => t.variant === "error")
          .map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
          ))}
      </div>
    </>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastRecord; onDismiss: (id: number) => void }) {
  const style = VARIANT_STYLES[toast.variant];

  return (
    <div
      className={cn(
        // pointer-events-none on the container, re-enabled here, so the stack never
        // blocks the page behind it.
        "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-panel border p-3.5 shadow-overlay",
        "animate-scale-in",
        style.wrapper
      )}
    >
      <span aria-hidden="true" className="mt-0.5 shrink-0">
        {style.icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body font-semibold">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 text-body-sm leading-snug opacity-90">{toast.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={`Dismiss: ${toast.title}`}
        className="-m-1 shrink-0 rounded-control p-1 opacity-70 transition-opacity duration-fast ease-base hover:opacity-100"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Access to the toast channel.
 *
 * Throws outside a `ToastProvider`, because a missing provider means a message
 * is silently swallowed — the exact silent-failure the contract forbids — and a
 * loud error at development time is far cheaper than a support ticket about a
 * button that "did nothing".
 */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a <ToastProvider>.");
  }
  return context;
}