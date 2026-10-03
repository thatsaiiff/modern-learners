import React from "react";
import { cn } from "@/lib/utils";
import {
  CONTROL_BASE,
  CONTROL_ERROR,
  CONTROL_HELPER,
  CONTROL_LABEL,
  CONTROL_SIZES,
  CONTROL_VARIANTS,
  CONTROL_VARIANT_BY_ERROR,
  type ControlSize,
} from "@/components/ui/control-styles";

/**
 * Input — DESIGN.md section 9.
 *
 * Public API preserved from the previous primitive (`label`, `error`,
 * `helperText`) so the ~40 existing screens that already pass them keep working.
 *
 * Accessibility, per DESIGN.md section 10:
 *  - the `<label>` is genuinely bound to the control via `htmlFor`, and a generated
 *    id means that binding works even when the caller omits one;
 *  - an error sets `aria-invalid` AND is wired through `aria-describedby`, so it
 *    is announced when the field receives focus rather than only being visible;
 *  - the error text carries `role="alert"` so a failure produced by a user action
 *    is announced immediately, not only on the next focus change.
 */
/**
 * `size` is Omitted from the native attributes: on <input> the HTML `size`
 * attribute is the number of visible characters, which collides with the
 * design-system control size step. The contract's `size` wins.
 */
export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: React.ReactNode;
  error?: string;
  helperText?: React.ReactNode;
  size?: ControlSize;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, label, error, helperText, id, size = "md", disabled, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const messageId = `${inputId}-message`;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className={CONTROL_LABEL}>
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          type={type}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? messageId : undefined}
          className={cn(
            CONTROL_BASE,
            CONTROL_SIZES[size],
            CONTROL_VARIANTS[CONTROL_VARIANT_BY_ERROR[error ? "error" : "default"]],
            label && "mt-1.5",
            className
          )}
          {...props}
        />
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

Input.displayName = "Input";