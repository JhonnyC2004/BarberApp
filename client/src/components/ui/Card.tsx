import type { HTMLAttributes, ReactNode } from "react";

export type CardVariant = "default" | "dark" | "accent";
export type CardPadding = "none" | "sm" | "md" | "lg";
export type CardRadius = "xl" | "2xl" | "3xl";
export type CardElevation = "default" | "card" | "none";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  radius?: CardRadius;
  elevation?: CardElevation;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bg-brand-white border border-brand-border text-brand-ink",
  dark: "bg-brand-ink border border-brand-ink text-brand-white ring-1 ring-brand-white/10",
  accent: "bg-brand-white border border-brand-border border-l-4 border-l-brand-blue text-brand-ink",
};

const ELEVATION_CLASSES: Record<CardVariant, Record<CardElevation, string>> = {
  default: {
    default: "shadow-xs",
    card: "shadow-[var(--shadow-card)]",
    none: "",
  },
  dark: {
    default: "shadow-md",
    card: "shadow-[var(--shadow-card)]",
    none: "",
  },
  accent: {
    default: "shadow-xs",
    card: "shadow-[var(--shadow-card)]",
    none: "",
  },
};

const RADIUS_CLASSES: Record<CardRadius, string> = {
  xl: "rounded-xl",
  "2xl": "rounded-2xl",
  "3xl": "rounded-3xl",
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4 sm:p-5",
  lg: "p-6",
};

export function Card({
  variant = "default",
  padding = "md",
  radius = "xl",
  elevation = "default",
  className = "",
  children,
  ...rest
}: CardProps) {
  const classes = [
    RADIUS_CLASSES[radius],
    VARIANT_CLASSES[variant],
    ELEVATION_CLASSES[variant][elevation],
    PADDING_CLASSES[padding],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}
