import type { HTMLAttributes } from "react";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /**
   * Por defecto es decorativo (`aria-hidden="true"`) para usarse dentro de un
   * contenedor con `role="status"` y etiqueta accesible única.
   */
  decorative?: boolean;
}

export function Skeleton({ decorative = true, className = "", ...rest }: SkeletonProps) {
  const classes = ["skeleton-shimmer rounded-lg", className].filter(Boolean).join(" ");

  return <div aria-hidden={decorative || undefined} className={classes} {...rest} />;
}
