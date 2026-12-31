import { useRef } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CSP_SAFE_CLEAR_PROPS,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  scrollToTopSafe,
  useEditorialMotion,
  useSmoothScroll,
} from "./motion";

function DemoMotionCard() {
  const scopeRef = useRef<HTMLDivElement | null>(null);
  useSmoothScroll();

  useEditorialMotion(
    (gsap) => {
      gsap.from("[data-motion-item]", {
        y: 12,
        opacity: 0,
        duration: MOTION_DURATION.base,
        ease: MOTION_EASE.editorial,
        stagger: MOTION_STAGGER.list,
        clearProps: CSP_SAFE_CLEAR_PROPS,
      });
    },
    { scope: scopeRef },
  );

  return (
    <div ref={scopeRef}>
      <p data-motion-item="">Barbería editorial</p>
    </div>
  );
}

describe("motion (capa GSAP SSR/CSP-safe)", () => {
  it("renderiza en SSR sin errores ni atributos style inline", () => {
    const html = renderToString(<DemoMotionCard />);

    expect(html).toContain("Barbería editorial");
    expect(html).not.toMatch(/\sstyle=/i);
  });

  it("usa clearProps seguro para CSP estricta (nunca 'all')", () => {
    expect(CSP_SAFE_CLEAR_PROPS).toBe("transform,opacity");
    expect(CSP_SAFE_CLEAR_PROPS).not.toContain("all");
  });

  it("scrollToTopSafe no falla en entorno Node SSR", () => {
    expect(() => scrollToTopSafe()).not.toThrow();
  });
});
