import React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "gold" | "danger";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonProps) {
  const variants: Record<string, string> = {
    primary: "bg-forest-green text-white hover:bg-forest-green-deep shadow-xs",
    secondary: "bg-muted-terracotta text-white hover:bg-muted-terracotta-dark shadow-xs",
    gold: "bg-warm-gold text-main-text hover:bg-warm-gold-light shadow-xs",
    outline: "border border-forest-green text-forest-green hover:bg-forest-green hover:text-white bg-white",
    ghost: "text-forest-green hover:bg-soft-sage/70",
    danger: "bg-red-700 text-white hover:bg-red-800",
  };
  const sizes: Record<string, string> = {
    sm: "min-h-9 px-3 py-1.5 text-xs",
    md: "min-h-10 px-4 py-2 text-sm",
    lg: "min-h-11 px-5 py-2.5 text-sm sm:text-base",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("bg-white rounded-xl border border-border shadow-2xs", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({
  variant = "default",
  className,
  children,
}: {
  variant?: "default" | "success" | "warning" | "danger" | "info" | "neutral" | "gold";
  className?: string;
  children: React.ReactNode;
}) {
  const variants: Record<string, string> = {
    default: "bg-soft-sage text-forest-green border-soft-sage-dark/50",
    success: "bg-emerald-100 text-emerald-900 border-emerald-200",
    warning: "bg-amber-100 text-amber-900 border-amber-200",
    danger: "bg-red-100 text-red-900 border-red-200",
    info: "bg-sky-100 text-sky-900 border-sky-200",
    neutral: "bg-surface-muted text-secondary-text border-border",
    gold: "bg-warm-gold/25 text-main-text border-warm-gold/40",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        variants[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string; helperText?: string }
>(({ label, error, helperText, className, id, ...props }, ref) => {
  const inputId = id || label?.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <div className="space-y-1 w-full">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-semibold text-main-text">
          {label}
          {props.required && <span className="text-red-700 ml-0.5">*</span>}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          "w-full min-h-10 px-3 py-2 rounded-lg border border-border bg-white text-sm text-main-text",
          "focus:outline-none focus:ring-2 focus:ring-forest-green focus:border-transparent",
          "disabled:bg-surface-muted disabled:cursor-not-allowed",
          error && "border-red-600",
          className
        )}
        {...props}
      />
      {error && <p className="text-xs text-red-700 font-medium">{error}</p>}
      {helperText && !error && <p className="text-xs text-secondary-text">{helperText}</p>}
    </div>
  );
});
Input.displayName = "Input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & {
    label?: string;
    options: { value: string; label: string }[];
  }
>(({ label, options, className, id, ...props }, ref) => {
  const selectId = id || label?.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <div className="space-y-1 w-full">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-semibold text-main-text">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        className={cn(
          "w-full min-h-10 px-3 py-2 rounded-lg border border-border bg-white text-sm text-main-text",
          "focus:outline-none focus:ring-2 focus:ring-forest-green focus:border-transparent",
          className
        )}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
});
Select.displayName = "Select";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-surface-muted border border-border rounded-xl p-8 text-center max-w-xl mx-auto">
      <h3 className="text-base font-bold text-main-text mb-1">{title}</h3>
      <p className="text-sm text-secondary-text mb-4">{description}</p>
      {action}
    </div>
  );
}

export function AttendanceStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: "success" | "danger" | "warning" | "info" | "neutral" | "default" }> = {
    present: { label: "Present", variant: "success" },
    absent: { label: "Absent", variant: "danger" },
    late: { label: "Late", variant: "warning" },
    authorised_leave: { label: "Authorised Leave", variant: "info" },
    excused: { label: "Excused", variant: "default" },
    not_applicable: { label: "Not Applicable", variant: "neutral" },
    unmarked: { label: "Unmarked", variant: "neutral" },
  };
  const cfg = map[status] || { label: status, variant: "neutral" };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function SessionStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: "neutral" | "info" | "warning" | "default" | "success" }> = {
    draft: { label: "Draft", variant: "neutral" },
    open: { label: "Open", variant: "info" },
    submitted: { label: "Submitted", variant: "warning" },
    reviewed: { label: "Reviewed", variant: "default" },
    finalised: { label: "Finalised", variant: "success" },
  };
  const cfg = map[status] || { label: status, variant: "neutral" };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
