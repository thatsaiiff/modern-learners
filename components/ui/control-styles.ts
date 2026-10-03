/**
 * Shared control styling for Input / Select / Textarea.
 *
 * DESIGN.md section 9 gives all three the same contract — variants default |
 * error | disabled, sizes sm | md | lg — so the appearance is defined ONCE here
 * rather than three times. A control that looked right in a text field but wrong
 * in a textarea is exactly the drift this prevents.
 *
 * Radius is `base` (8px): these are inline controls, one step tighter than the
 * buttons that sit beside them.
 */
export type ControlVariant = "default" | "error";
export type ControlSize = "sm" | "md" | "lg";

export const CONTROL_SIZES: Record<ControlSize, string> = {
  sm: "min-h-9 px-2.5 py-1.5 text-body-sm",
  md: "min-h-11 px-3.5 py-2 text-body",
  lg: "min-h-13 px-4 py-2.5 text-body-md",
};

/**
 * The base appearance. `focus:` carries the ring here so a control's focus state
 * is visible even where a screen overrides the global `:focus-visible` outline,
 * and `aria-[invalid=true]` ties the error appearance to the announced state
 * rather than to a class a caller might forget.
 */
export const CONTROL_BASE =
  "block w-full rounded-base border bg-surface-raised text-ink-900 " +
  "placeholder:text-ink-400 " +
  "transition-[background-color,border-color,box-shadow] duration-fast ease-base " +
  "disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-400 disabled:border-ink-200";

export const CONTROL_VARIANTS: Record<ControlVariant, string> = {
  default:
    "border-ink-300 hover:border-ink-400 focus:border-brand-600 " +
    "focus:ring-2 focus:ring-brand-500/25 focus:outline-none",
  error:
    "border-danger-border hover:border-danger-fg focus:border-danger-fg " +
    "focus:ring-2 focus:ring-danger-fg/20 focus:outline-none",
};

export const CONTROL_VARIANT_BY_ERROR: Record<"default" | "error", ControlVariant> = {
  default: "default",
  error: "error",
};

/**
 * Field chrome shared by all three controls: the label (type step `label`,
 * semibold — weight does the work size cannot), and the message row.
 */
export const CONTROL_LABEL =
  "block text-label font-semibold text-ink-700 tracking-[0.02em]";

export const CONTROL_HELPER = "text-body-sm text-ink-500";

export const CONTROL_ERROR = "text-body-sm font-semibold text-danger-fg";