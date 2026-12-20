import type { HTMLAttributes, ReactNode } from "react";

export type BadgeVariant = "neutral" | "blue" | "red" | "dark";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-brand-surface text-brand-ink border border-brand-border",
  blue: "bg-brand-blue/10 text-brand-blue-dark border border-brand-blue/30",
  red: "bg-brand-red/10 text-brand-red-dark border border-brand-red/30",
  dark: "bg-brand-ink text-brand-white border border-brand-ink",
};

export function Badge({ variant = "neutral", className = "", children, ...rest }: BadgeProps) {
  const classes = [
    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide",
    VARIANT_CLASSES[variant],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} {...rest}>
      {children}
    </span>
  );
}
