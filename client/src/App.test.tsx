import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";

// Smoke de componente sin DOM: en SSR no corren los efectos, asi que se
// verifica el estado inicial y que el modulo renderiza sin tocar la API.
describe("App (smoke de componente)", () => {
  it("renderiza el estado inicial de carga sin ejecutar efectos", () => {
    const html = renderToString(<App />);

    expect(html).toContain("Cargando...");
  });
});
