import React from "react";
import { cn } from "@/lib/utils";
import {
  CONTROL_BASE,
  CONTROL_ERROR,
  CONTROL_HELPER,
  CONTROL_LABEL,
  CONTROL_VARIANTS,
  type ControlSize,
} from "@/components/ui/control-styles";

/**
 * Textarea — DESIGN.md section 9.
 *
 * Shares the Input appearance exactly (same variant rules, same error and
 * announcement behaviour). Only the sizing differs: a textarea is intrinsically
 * multi-line, so it is given a minimum height and vertical resize rather than a
 * fixed height, and it is exempt from the 44px minimum-target rule in globals.css
 * because it is never an icon-sized control.
 */
/**
 * `size` is Omitted from the native attributes: on <textarea> the HTML `size`
 * attribute is the visible column count, which collides with the design-system
 * control size step. The contract's `size` wins.
 */
export interface TextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "size"> {
  label?: React.ReactNode;
  error?: string;
  helperText?: React.ReactNode;
  size?: ControlSize;
}

const ROWS: Record<ControlSize, string> = {
  sm: "min-h-16 px-2.5 py-1.5 text-body-sm",
  md: "min-h-24 px-3.5 py-2 text-body",
  lg: "min-h-32 px-4 py-2.5 text-body-md",
};

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helperText, id, size = "md", disabled, rows, ...props }, ref) => {
    const generatedId = React.useId();
    const textareaId = id ?? generatedId;
    const messageId = `${textareaId}-message`;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={textareaId} className={CONTROL_LABEL}>
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? messageId : undefined}
          className={cn(
            CONTROL_BASE,
            ROWS[size],
            CONTROL_VARIANTS[error ? "error" : "default"],
            "resize-y",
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

Textarea.displayName = "Textarea";