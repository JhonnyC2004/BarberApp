import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export type AnimatedContentStaggerFrom = "start" | "end" | "center" | "edges" | "random";

export interface AnimatedContentProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "onAnimationStart" | "style"
> {
  children?: ReactNode;
  distance?: number;
  direction?: "vertical" | "horizontal";
  reverse?: boolean;
  duration?: number;
  ease?: string;
  initialOpacity?: number;
  animateOpacity?: boolean;
  scale?: number;
  delay?: number;
  stagger?: number;
  staggerFrom?: AnimatedContentStaggerFrom;
  trigger?: "scroll" | "mount";
  once?: boolean;
  onStart?: () => void;
  onComplete?: () => void;
  className?: string;
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * React Bits `AnimatedContent` adaptado para:
 * - CSP estricta (`style-src 'self'`): cero `style=` en SSR y limpieza con `clearProps: "transform,opacity"`.
 * - Vitest SSR (`environment: "node"`): nunca oculta el DOM inicial ni ejecuta GSAP en servidor.
 * - Accesibilidad: degrada suavemente a fundido corto bajo `prefers-reduced-motion: reduce`.
 */
export function AnimatedContent({
  children,
  distance = 14,
  direction = "vertical",
  reverse = false,
  duration = 0.28,
  ease = "power3.out",
  initialOpacity = 0,
  animateOpacity = true,
  scale = 1,
  delay = 0,
  stagger = 0,
  staggerFrom = "start",
  trigger = "mount",
  once = true,
  onStart,
  onComplete,
  className = "",
  ...props
}: AnimatedContentProps) {
  const ref = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onStart, onComplete });
  callbacksRef.current = { onStart, onComplete };

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") {
      return undefined;
    }

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    const ctx = gsap.context(() => {
      const targets: Element[] = stagger > 0 && el.children.length ? Array.from(el.children) : [el];

      if (reduce) {
        gsap.from(el, {
          opacity: 0,
          duration: 0.14,
          ease: "power2.out",
          overwrite: "auto",
          clearProps: "opacity",
          onComplete: () => callbacksRef.current.onComplete?.(),
        });
        return;
      }

      const axis = direction === "horizontal" ? "x" : "y";
      const sign = reverse ? -1 : 1;

      const tweenVars: gsap.TweenVars = {
        [axis]: distance * sign,
        scale,
        opacity: animateOpacity ? initialOpacity : 1,
        duration,
        delay: Math.max(delay, 0),
        ease,
        overwrite: "auto",
        clearProps: "transform,opacity",
        onStart: () => callbacksRef.current.onStart?.(),
        onComplete: () => callbacksRef.current.onComplete?.(),
      };

      if (stagger > 0) {
        tweenVars.stagger = { each: stagger, from: staggerFrom, ease: "power2.out" };
      }

      if (trigger === "mount") {
        gsap.from(targets, tweenVars);
        return;
      }

      const tween = gsap.from(targets, { ...tweenVars, paused: true });
      ScrollTrigger.create({
        trigger: el,
        start: "top 90%",
        once,
        onEnter: () => tween.play(),
      });
    }, el);

    return () => ctx.revert();
  }, [
    distance,
    direction,
    reverse,
    duration,
    ease,
    initialOpacity,
    animateOpacity,
    scale,
    delay,
    stagger,
    staggerFrom,
    trigger,
    once,
  ]);

  return (
    <div ref={ref} className={cn(className)} {...props}>
      {children}
    </div>
  );
}

export default AnimatedContent;
