import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SpotlightShape = "circle" | "beam";

export interface SpotlightCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "style"> {
  children?: ReactNode;
  spotlightColor?: string;
  intensity?: number;
  spotlightSize?: number;
  softness?: number;
  shape?: SpotlightShape;
  borderGlow?: number;
  proximity?: number;
  smoothing?: number;
  theme?: "dark" | "light";
}

interface Settings {
  shape: SpotlightShape;
  fill: string;
  edge: string;
  size: number;
  intensity: number;
  borderGlow: number;
  proximity: number;
  smoothing: number;
}

const THEME_CLASSES: Record<"dark" | "light", string> = {
  dark: "bg-brand-ink text-brand-white border border-brand-white/10 shadow-[var(--shadow-ink-card)]",
  light: "bg-brand-white text-brand-ink border border-brand-border shadow-[var(--shadow-card)]",
};

const THEME_LIGHT_COLOR: Record<"dark" | "light", { color: string; fill: number; edge: number }> = {
  dark: { color: "#ffffff", fill: 1, edge: 1 },
  light: { color: "#1d4ed8", fill: 0.16, edge: 0.45 },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const falloff = (color: string, softness: number) => {
  const soft = clamp(softness, 0, 1);
  const core = (1 - soft) ** 1.5 * 0.85;
  const stop = (alpha: number, at: number) =>
    `color-mix(in srgb, ${color} ${(alpha * 100).toFixed(2)}%, transparent) ${(at * 100).toFixed(2)}%`;
  const list = [stop(1, 0)];
  for (let i = 0; i <= 10; i += 1) {
    const t = core + ((1 - core) * i) / 10;
    const g = (t - core) / (1 - core);
    const smooth = 1 - g * g * (3 - 2 * g);
    const glow = Math.exp(-4.6 * g * g) * (1 - g ** 6);
    list.push(stop(smooth + (glow - smooth) * soft, t));
  }
  return list.join(", ");
};

/**
 * React Bits `SpotlightCard` adaptado para BarberApp:
 * - CSP estricta (`style-src 'self'`): cero atributos `style=` en SSR/JSX.
 * - Solo activo en punteros finos (`(hover: hover) and (pointer: fine)`).
 * - Respeta `prefers-reduced-motion: reduce` desactivando el seguimiento del puntero.
 */
export function SpotlightCard({
  children,
  className = "",
  spotlightColor,
  intensity = 0.09,
  spotlightSize = 300,
  softness = 0.78,
  shape = "circle",
  borderGlow = 0.32,
  proximity = 72,
  smoothing = 0.28,
  theme = "dark",
  ...rest
}: SpotlightCardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLSpanElement>(null);
  const edgeRef = useRef<HTMLSpanElement>(null);

  const palette = THEME_LIGHT_COLOR[theme];
  const color = spotlightColor ?? palette.color;
  const settings: Settings = {
    shape,
    fill: falloff(color, softness),
    edge: falloff(color, 1),
    size: Math.max(40, spotlightSize),
    intensity: clamp(intensity, 0, 1) * palette.fill,
    borderGlow: clamp(borderGlow, 0, 1) * palette.edge,
    proximity: Math.max(0, proximity),
    smoothing: clamp(smoothing, 0, 1),
  };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const root = rootRef.current;
    const light = lightRef.current;
    const edge = edgeRef.current;
    if (!root || !light || !edge || typeof window === "undefined") {
      return undefined;
    }

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const finePointer = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
    if (reduce || !finePointer) {
      return undefined;
    }

    const state = { x: 0, y: 0, presence: 0 };
    const pointer = { x: 0, y: 0, active: false };
    const drawn = { light: "", edge: "" };
    let raf = 0;
    let last = 0;
    let alive = true;

    const gradient = (s: Settings, size: number, x: number, y: number, stops: string) => {
      if (s.shape === "beam") {
        const reach = Math.max(size * 0.6, y + size * 0.55);
        return `radial-gradient(${(size * 0.55).toFixed(1)}px ${reach.toFixed(1)}px at ${x.toFixed(1)}px 0px, ${stops})`;
      }
      return `radial-gradient(circle ${size.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, ${stops})`;
    };

    const paint = (s: Settings) => {
      const fill = gradient(s, s.size, state.x, state.y, s.fill);
      const rim = gradient(s, s.size * 0.65, state.x, s.shape === "beam" ? 0 : state.y, s.edge);
      if (fill !== drawn.light) {
        drawn.light = fill;
        light.style.background = fill;
      }
      if (rim !== drawn.edge) {
        drawn.edge = rim;
        edge.style.background = rim;
      }
      light.style.opacity = String(Math.min(1, state.presence * s.intensity));
      edge.style.opacity = String(Math.min(1, state.presence * s.borderGlow));
    };

    const tick = (now: number) => {
      raf = 0;
      if (!alive) {
        return;
      }
      const s = settingsRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const rect = root.getBoundingClientRect();
      let tx = state.x;
      let ty = state.y;
      let target = 0;

      if (pointer.active) {
        tx = pointer.x - rect.left;
        ty = pointer.y - rect.top;
        const gap = Math.hypot(
          Math.max(0, -tx, tx - rect.width),
          Math.max(0, -ty, ty - rect.height),
        );
        if (gap === 0) {
          target = 1;
        } else if (s.proximity > 0) {
          target = Math.max(0, 1 - gap / s.proximity) ** 2;
        }
      }

      if (state.presence < 0.02 && target > 0) {
        state.x = tx;
        state.y = ty;
      }

      const follow = s.smoothing === 0 ? 1 : 1 - Math.exp(-dt / (0.015 + s.smoothing * 0.22));
      state.x += (tx - state.x) * follow;
      state.y += (ty - state.y) * follow;
      const fade = 1 - Math.exp(-dt / (target > state.presence ? 0.1 : 0.28));
      state.presence += (target - state.presence) * fade;
      if (Math.abs(target - state.presence) < 0.002) {
        state.presence = target;
      }

      paint(s);

      const moving = Math.abs(tx - state.x) > 0.1 || Math.abs(ty - state.y) > 0.1;
      if (moving || state.presence !== target) {
        raf = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (raf || !alive) {
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
      if (
        state.presence > 0 ||
        settingsRef.current.proximity > 0 ||
        root.contains(event.target as Node | null)
      ) {
        wake();
      }
    };

    const onOut = (event: PointerEvent) => {
      if (event.relatedTarget) {
        return;
      }
      pointer.active = false;
      wake();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onOut);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      light.style.removeProperty("background");
      light.style.removeProperty("opacity");
      edge.style.removeProperty("background");
      edge.style.removeProperty("opacity");
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative isolate overflow-hidden rounded-3xl",
        THEME_CLASSES[theme],
        className,
      )}
      {...rest}
    >
      <span
        ref={lightRef}
        className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] opacity-0"
        aria-hidden="true"
      />
      {children}
      <span
        ref={edgeRef}
        className="pointer-events-none absolute inset-0 z-[1] rounded-[inherit] p-px opacity-0 [-webkit-mask:linear-gradient(#000_0_0)_content-box,linear-gradient(#000_0_0)] [-webkit-mask-composite:xor] [mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)]"
        aria-hidden="true"
      />
    </div>
  );
}

export default SpotlightCard;
