import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import Lenis from "lenis";
import { useEffect, type DependencyList, type RefObject } from "react";

/**
 * Capa de movimiento GSAP segura para:
 * - Vitest SSR (`environment: "node"`): nunca ejecuta GSAP fuera del navegador.
 * - CSP estricta (`style-src 'self'`): solo propiedades compositadas numéricas
 *   (`x`, `y`, `scale`, `scaleX`, `scaleY`, `rotation`, `opacity`) y limpieza con
 *   `clearProps: "transform,opacity"` (nunca `clearProps: "all"` / `true`, que
 *   escriben `style.cssText`).
 * - Accesibilidad: `gsap.matchMedia()` omite animaciones si el usuario activa
 *   `prefers-reduced-motion: reduce`.
 */
if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP);
}

export const MOTION_EASE = {
  /** Desaceleración firme y precisa para entradas editoriales. */
  editorial: "power3.out",
  /** Respuesta rápida para pasos y cambios de vista. */
  snappy: "power2.out",
  /** Énfasis táctil sutil para sellos de confirmación y checks. */
  pop: "back.out(1.6)",
} as const;

export const MOTION_DURATION = {
  fast: 0.18,
  base: 0.24,
  hero: 0.28,
} as const;

export const MOTION_STAGGER = {
  tight: 0.03,
  list: 0.04,
} as const;

/** Limpieza segura bajo CSP estricta (`style.removeProperty`, sin `style.cssText`). */
export const CSP_SAFE_CLEAR_PROPS = "transform,opacity";

export interface EditorialMotionContext {
  reduceMotion: boolean;
}

export interface UseEditorialMotionOptions {
  /** Contenedor raíz para acotar selectores CSS dentro del componente. */
  scope: RefObject<HTMLElement | null>;
  /** Dependencias que re-disparan la coreografía (p. ej. paso o tab activo). */
  dependencies?: DependencyList;
  /** Cuando es `false`, no corre la animación (útil para vistas `hidden` o en carga). */
  enabled?: boolean;
  /** Revierte tweens previos antes de re-ejecutar al cambiar dependencias. */
  revertOnUpdate?: boolean;
}

/**
 * Envuelve `useGSAP` + `gsap.matchMedia()` garantizando scope estricto,
 * limpieza automática en unmount y degradación suave bajo `prefers-reduced-motion`
 * (sin desplazamientos ni escalado; solo fundido opcional o estado inmediato).
 */
export function useEditorialMotion(
  setup: (engine: typeof gsap, context: EditorialMotionContext) => void,
  { scope, dependencies = [], enabled = true, revertOnUpdate = true }: UseEditorialMotionOptions,
): void {
  useGSAP(
    () => {
      if (!enabled || typeof window === "undefined" || !scope.current) {
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          allowMotion: "(prefers-reduced-motion: no-preference)",
          reduceMotion: "(prefers-reduced-motion: reduce)",
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          if (reduceMotion) {
            // Emil Kowalski §7: en movimiento reducido, conservar comprensión con fade sutil sin traslación.
            gsap.from(scope.current, {
              opacity: 0,
              duration: 0.14,
              ease: "power2.out",
              overwrite: "auto",
              clearProps: "opacity",
            });
            return;
          }
          setup(gsap, { reduceMotion });
        },
        scope,
      );

      return () => {
        mm.revert();
      };
    },
    {
      scope,
      dependencies: [enabled, ...dependencies],
      revertOnUpdate,
    },
  );
}

let activeLenis: Lenis | null = null;

/**
 * Sube al inicio de la página de forma segura para SSR y sincronizada con Lenis
 * cuando el scroll suave está activo.
 */
export function scrollToTopSafe(): void {
  if (activeLenis) {
    activeLenis.scrollTo(0, { immediate: true });
    return;
  }
  if (typeof window !== "undefined") {
    window.scrollTo({ top: 0 });
  }
}

/**
 * Scroll suave con Lenis sincronizado al ticker de GSAP:
 * - Solo cliente (seguro para Vitest SSR).
 * - Se desactiva automáticamente cuando `prefers-reduced-motion: reduce` está activo.
 * - Mantiene scroll táctil nativo en móviles (`syncTouch: false`).
 * - No intercepta ruedas sobre `<dialog open>` ni contenedores `[data-lenis-prevent]`.
 */
export function useSmoothScroll(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | null = null;
    let rafCallback: ((time: number) => void) | null = null;

    function stop() {
      if (rafCallback) {
        gsap.ticker.remove(rafCallback);
        rafCallback = null;
      }
      if (lenis) {
        lenis.destroy();
        if (activeLenis === lenis) {
          activeLenis = null;
        }
        lenis = null;
      }
    }

    function start() {
      if (mediaQuery.matches || lenis) {
        return;
      }
      const instance = new Lenis({
        lerp: 0.14,
        smoothWheel: true,
        syncTouch: false,
        prevent: (node) =>
          Boolean(document.querySelector("dialog[open]")) ||
          Boolean(node.closest("[data-lenis-prevent]")),
      });
      const tick = (time: number) => {
        instance.raf(time * 1000);
      };
      lenis = instance;
      activeLenis = instance;
      rafCallback = tick;
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    function handleMotionPreferenceChange(event: MediaQueryListEvent) {
      if (event.matches) {
        stop();
      } else {
        start();
      }
    }

    start();
    mediaQuery.addEventListener("change", handleMotionPreferenceChange);

    return () => {
      mediaQuery.removeEventListener("change", handleMotionPreferenceChange);
      stop();
    };
  }, [enabled]);
}
