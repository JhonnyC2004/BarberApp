import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg" | "icon";
export type ButtonShape = "default" | "xl";
export type ButtonAlign = "center" | "between";
export type ButtonWeight = "semibold" | "extrabold";
export type ButtonElevation = "default" | "cta" | "none";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
  align?: ButtonAlign;
  weight?: ButtonWeight;
  elevation?: ButtonElevation;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border border-brand-blue bg-brand-blue text-brand-white hover:bg-brand-blue-dark hover:border-brand-blue-dark",
  secondary:
    "border border-brand-control-border bg-brand-white text-brand-ink hover:border-brand-ink/60 hover:bg-brand-surface",
  danger:
    "border border-brand-red bg-brand-red text-brand-white hover:bg-brand-red-dark hover:border-brand-red-dark",
  ghost: "border border-transparent bg-transparent text-brand-ink hover:bg-brand-surface",
};

const ELEVATION_CLASSES: Record<ButtonVariant, Record<ButtonElevation, string>> = {
  primary: {
    default: "shadow-xs hover:shadow-sm",
    cta: "shadow-[var(--shadow-cta)] hover:shadow-[var(--shadow-cta)]",
    none: "",
  },
  secondary: {
    default: "shadow-2xs",
    cta: "shadow-[var(--shadow-card)]",
    none: "",
  },
  danger: {
    default: "shadow-xs hover:shadow-sm",
    cta: "shadow-sm",
    none: "",
  },
  ghost: {
    default: "",
    cta: "",
    none: "",
  },
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-3 text-base",
  icon: "size-11 shrink-0 p-0 text-base",
};

const SHAPE_CLASSES: Record<ButtonShape, string> = {
  default: "rounded-lg",
  xl: "rounded-xl",
};

const ALIGN_CLASSES: Record<ButtonAlign, string> = {
  center: "justify-center",
  between: "justify-between",
};

const WEIGHT_CLASSES: Record<ButtonWeight, string> = {
  semibold: "font-semibold",
  extrabold: "font-extrabold",
};

export function Button({
  variant = "primary",
  size = "md",
  shape = "default",
  align = "center",
  weight = "semibold",
  elevation = "default",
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
    "tactile-press inline-flex items-center gap-2 cursor-pointer select-none",
    ALIGN_CLASSES[align],
    SHAPE_CLASSES[shape],
    WEIGHT_CLASSES[weight],
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue",
    "disabled:opacity-55 disabled:cursor-not-allowed disabled:shadow-none",
    VARIANT_CLASSES[variant],
    ELEVATION_CLASSES[variant][elevation],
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
