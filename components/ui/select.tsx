import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CONTROL_BASE,
  CONTROL_ERROR,
  CONTROL_HELPER,
  CONTROL_LABEL,
  CONTROL_SIZES,
  CONTROL_VARIANTS,
  type ControlSize,
} from "@/components/ui/control-styles";

/**
 * Select — DESIGN.md section 9.
 *
 * A native `<select>` rather than a custom listbox. DESIGN.md section 10 says to
 * use the element that carries the meaning, and on the low-end Android devices
 * this product targets the native picker is faster, better with a stylus, and
 * screen-reader-correct for free. A custom combobox would be a large amount of
 * ARIA to reimplement badly.
 *
 * The chevron is decorative: it is `aria-hidden` and the control keeps its own
 * semantics, so assistive tech announces "combo box", not "graphic".
 */
/**
 * `size` is Omitted from the native attributes: on <select> the HTML `size`
 * attribute is the number of visible rows, which collides with the
 * design-system control size step. The contract's `size` wins.
 */
export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label?: React.ReactNode;
  error?: string;
  helperText?: React.ReactNode;
  size?: ControlSize;
  /** Shown as a disabled first option when true. */
  placeholder?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    { className, label, error, helperText, id, size = "md", disabled, placeholder, children, ...props },
    ref
  ) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;
    const messageId = `${selectId}-message`;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={selectId} className={CONTROL_LABEL}>
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || helperText ? messageId : undefined}
            style={{ WebkitAppearance: "none", appearance: "none", backgroundImage: "none" }}
            className={cn(
              CONTROL_BASE,
              CONTROL_SIZES[size],
              CONTROL_VARIANTS[error ? "error" : "default"],
              "appearance-none h-11 py-0 pr-10 leading-[42px] whitespace-nowrap overflow-hidden text-ellipsis",
              label && "mt-1.5",
              className
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {children}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500"
            aria-hidden="true"
          />
        </div>
        {error ? (
          <p id={messageId} role="alert" className={cn(CONTROL_ERROR, "mt-1.5")}>
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className={cn(CONTROL_HELPER, "mt-1.5")}>
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = "Select";