import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border border-brand-blue bg-brand-blue text-brand-white shadow-xs hover:bg-brand-blue-dark hover:border-brand-blue-dark hover:shadow-sm",
  secondary:
    "border border-brand-border bg-brand-white text-brand-ink shadow-2xs hover:border-brand-ink/25 hover:bg-brand-surface",
  danger:
    "border border-brand-red bg-brand-red text-brand-white shadow-xs hover:bg-brand-red-dark hover:border-brand-red-dark hover:shadow-sm",
  ghost: "border border-transparent bg-transparent text-brand-ink hover:bg-brand-surface",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-3 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  disabled = false,
  type = "button",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const classes = [
    "tactile-press inline-flex items-center justify-center gap-2 rounded-lg font-semibold cursor-pointer select-none",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue",
    "disabled:opacity-55 disabled:cursor-not-allowed disabled:shadow-none",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {loading && <Spinner size="sm" decorative />}
      {children}
    </button>
  );
}
