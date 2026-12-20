import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BarberAgenda } from "./BarberAgenda";

// Smoke de componente sin DOM: en SSR no corren los efectos, asi que solo se
// verifica el render inicial (dia de negocio, navegacion y filtro).
describe("BarberAgenda (smoke SSR)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 15:00Z = 10:00 en America/Guayaquil: misma fecha de negocio.
    vi.setSystemTime(new Date("2026-12-12T15:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("arranca en el día de negocio actual con navegación por día y filtro", () => {
    const html = renderToString(<BarberAgenda />);

    expect(html).toContain("Mi agenda");
    expect(html).toContain(`value="2026-12-12"`);
    expect(html).toContain("Día anterior");
    expect(html).toContain("Día siguiente");
    expect(html).toContain("Hoy");
    expect(html).toContain("Solo pendientes de cierre");
    expect(html).toContain("No hay citas para este día.");
  });

  it("no expone acciones de administración ni de catálogo", () => {
    const html = renderToString(<BarberAgenda />);

    for (const forbidden of [
      "Usuarios",
      "Reasignar",
      "Cancelar",
      "Bloqueos",
      "Feriados",
      "Crear servicio",
      "Cerrar sesión",
    ]) {
      expect(html).not.toContain(forbidden);
    }
  });

  it("respeta la paleta clásica sin estilos inline ni naranja (INC-20)", () => {
    const html = renderToString(<BarberAgenda />);

    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/orange|amber/i);
  });
});
