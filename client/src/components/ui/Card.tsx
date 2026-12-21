import type { HTMLAttributes, ReactNode } from "react";

export type CardVariant = "default" | "dark" | "accent";
export type CardPadding = "sm" | "md" | "lg";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bg-brand-white border border-brand-border text-brand-ink shadow-xs",
  dark: "bg-brand-ink border border-brand-ink text-brand-white shadow-md ring-1 ring-brand-white/10",
  accent:
    "bg-brand-white border border-brand-border border-l-4 border-l-brand-blue text-brand-ink shadow-xs",
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  sm: "p-3",
  md: "p-4 sm:p-5",
  lg: "p-6",
};

export function Card({
  variant = "default",
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  const classes = ["rounded-xl", VARIANT_CLASSES[variant], PADDING_CLASSES[padding], className]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}
