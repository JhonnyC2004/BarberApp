import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const ARROW_SVG_BASE =
  "ml-[0.35em] size-[0.65em] shrink-0 translate-y-1 opacity-0 transition-[transform,opacity] duration-200 ease-[var(--ease-out)] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:transition-none";

function ExternalArrow({ className }: { className?: string }) {
  return (
    <svg
      className={cn(ARROW_SVG_BASE, className)}
      fill="none"
      viewBox="0 0 10 10"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M1.004 9.166 9.337.833m0 0v8.333m0-8.333H1.004"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const UNDERLINE_SWEEP_LTR =
  "before:pointer-events-none before:absolute before:bottom-0 before:left-0 before:h-[0.11em] before:w-full before:bg-current before:content-[''] before:origin-right before:scale-x-0 before:transition-transform before:duration-200 before:ease-[var(--ease-out)] hover:before:origin-left hover:before:scale-x-100 focus-visible:before:origin-left focus-visible:before:scale-x-100 motion-reduce:before:transition-none";

const UNDERLINE_SWEEP_RTL =
  "before:pointer-events-none before:absolute before:bottom-0 before:left-0 before:h-[0.11em] before:w-full before:bg-current before:content-[''] before:origin-left before:scale-x-0 before:transition-transform before:duration-200 before:ease-[var(--ease-out)] hover:before:origin-right hover:before:scale-x-100 focus-visible:before:origin-right focus-visible:before:scale-x-100 motion-reduce:before:transition-none";

const UNDERLINE_SWEEP_CENTER =
  "before:pointer-events-none before:absolute before:bottom-0 before:left-0 before:h-[0.11em] before:w-full before:bg-current before:content-[''] before:origin-center before:scale-x-0 before:transition-transform before:duration-200 before:ease-[var(--ease-out)] hover:before:scale-x-100 focus-visible:before:scale-x-100 motion-reduce:before:transition-none";

export interface SkiperLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  children: ReactNode;
  href: string;
  className?: string;
}

export interface SkiperActionLinkProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  className?: string;
}

/** Enlace CSS con subrayado direccional izquierda→derecha (sin flecha). */
const Link000 = ({ children, href, className, ...rest }: SkiperLinkProps) => {
  return (
    <a
      href={href}
      className={cn(
        "group relative inline-flex items-center no-underline",
        UNDERLINE_SWEEP_LTR,
        className,
      )}
      {...rest}
    >
      {children}
    </a>
  );
};

/** Enlace externo (`target="_blank" rel="noopener noreferrer"`) con subrayado LTR + flecha diagonal. */
const Link001 = ({
  children,
  href,
  className,
  target = "_blank",
  rel = "noopener noreferrer",
  ...rest
}: SkiperLinkProps) => {
  return (
    <a
      href={href}
      target={target}
      rel={rel}
      className={cn(
        "group relative inline-flex items-center no-underline",
        UNDERLINE_SWEEP_LTR,
        className,
      )}
      {...rest}
    >
      {children}
      <ExternalArrow />
    </a>
  );
};

/** Enlace con subrayado derecha→izquierda + flecha diagonal. */
const Link002 = ({ children, href, className, ...rest }: SkiperLinkProps) => {
  return (
    <a
      href={href}
      className={cn(
        "group relative inline-flex items-center no-underline",
        UNDERLINE_SWEEP_RTL,
        className,
      )}
      {...rest}
    >
      {children}
      <ExternalArrow />
    </a>
  );
};

/** Enlace con subrayado desde el centro + flecha diagonal. */
const Link003 = ({ children, href, className, ...rest }: SkiperLinkProps) => {
  return (
    <a
      href={href}
      className={cn(
        "group relative inline-flex items-center no-underline",
        UNDERLINE_SWEEP_CENTER,
        className,
      )}
      {...rest}
    >
      {children}
      <ExternalArrow />
    </a>
  );
};

/** Enlace con barrido vertical invertido + rotación de flecha. */
const Link004 = ({ children, href, className, ...rest }: SkiperLinkProps) => {
  return (
    <a
      href={href}
      className={cn(
        "group relative inline-flex items-center px-2 no-underline",
        "before:pointer-events-none before:absolute before:bottom-0 before:left-0 before:z-1 before:h-0 before:w-full before:bg-white before:mix-blend-difference before:content-[''] before:transition-[height] before:duration-200 before:ease-[var(--ease-out)] hover:before:h-[1.4em] motion-reduce:before:transition-none",
        className,
      )}
      {...rest}
    >
      {children}
      <ExternalArrow className="z-0 ml-[0.5em] group-hover:rotate-45" />
    </a>
  );
};

/** Enlace con barrido horizontal invertido + flecha deslizable. */
const Link005 = ({ children, href, className, ...rest }: SkiperLinkProps) => {
  return (
    <a
      href={href}
      className={cn(
        "group relative inline-flex items-center px-2 no-underline",
        "before:pointer-events-none before:absolute before:left-0 before:top-0 before:z-1 before:h-full before:w-full before:origin-left before:scale-x-0 before:bg-white before:mix-blend-difference before:content-[''] before:transition-transform before:duration-200 before:ease-[var(--ease-out)] hover:before:scale-x-100 motion-reduce:before:transition-none",
        className,
      )}
      {...rest}
    >
      {children}
      <ExternalArrow className="z-0 ml-[0.5em] -translate-x-1 translate-y-0 rotate-45 group-hover:translate-x-0" />
    </a>
  );
};

/**
 * Variante semántica `<button type="button">` de `Link000` (subrayado LTR)
 * para acciones inline de navegación interna dentro de la SPA.
 */
const ActionLink000 = ({
  children,
  className,
  type = "button",
  ...rest
}: SkiperActionLinkProps) => {
  const hasBg = Boolean(className?.includes("bg-"));
  return (
    <button
      type={type}
      className={cn(
        "group inline-flex cursor-pointer items-center border-0",
        !hasBg && "bg-transparent",
        className,
      )}
      {...rest}
    >
      <span className={cn("relative inline-flex items-center gap-1.5 py-0.5", UNDERLINE_SWEEP_LTR)}>
        {children}
      </span>
    </button>
  );
};

/**
 * Variante semántica `<button type="button">` de `Link003` (subrayado desde el centro)
 * para CTA textuales internos (ej. «Ver mis citas», «Reservar una cita»).
 */
const ActionLink003 = ({
  children,
  className,
  type = "button",
  ...rest
}: SkiperActionLinkProps) => {
  const hasBg = Boolean(className?.includes("bg-"));
  return (
    <button
      type={type}
      className={cn(
        "group inline-flex cursor-pointer items-center border-0",
        !hasBg && "bg-transparent",
        className,
      )}
      {...rest}
    >
      <span
        className={cn("relative inline-flex items-center gap-1.5 py-0.5", UNDERLINE_SWEEP_CENTER)}
      >
        {children}
      </span>
    </button>
  );
};

const Skiper40 = () => {
  return (
    <section className="h-full snap-y snap-mandatory overflow-y-scroll">
      <div className="relative flex h-full w-full flex-col items-center justify-center gap-5">
        <Link001 href="mailto:hi@skiper-ui.com">hi@skiper-ui.com</Link001>
        <Link002 href="mailto:hi@skiper-ui.com">hi@skiper-ui.com</Link002>
        <Link003 href="mailto:hi@skiper-ui.com">hi@skiper-ui.com</Link003>
        <Link004 href="mailto:hi@skiper-ui.com">hi@skiper-ui.com</Link004>
        <Link005 href="mailto:hi@skiper-ui.com">hi@skiper-ui.com</Link005>
      </div>
    </section>
  );
};

export {
  ActionLink000,
  ActionLink003,
  Link000,
  Link001,
  Link002,
  Link003,
  Link004,
  Link005,
  Skiper40,
};

/**
 * Skiper 40 Animated Link — React (adaptado a Vite SPA + CSP estricta)
 * Inspired by and adapted from https://cursor.com/?from=home
 * We respect the original creators. This is an inspired rebuild with our own taste and does not claim any ownership.
 * These animations aren’t associated with the cursor.com . They’re independent recreations meant to study interaction design
 *
 * License & Usage:
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 *
 * Feedback and contributions are welcome.
 *
 * Author: @gurvinder-singh02
 * Website: https://gxuri.me
 * Twitter: https://x.com/gxuri__
 */
