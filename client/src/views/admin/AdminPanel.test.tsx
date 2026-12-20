import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminPanel } from "./AdminPanel";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { BlocksPanel } from "./BlocksPanel";
import { CalendarPanel } from "./CalendarPanel";
import { MetricsPanel } from "./MetricsPanel";
import { ServicesPanel } from "./ServicesPanel";
import { StaffPanel } from "./StaffPanel";

// Sin DOM (B2): en SSR no corren los efectos, así que se verifica el estado
// inicial del panel y que las cinco secciones estan alcance del ADMIN.
describe("AdminPanel (smoke de componente, INC-14)", () => {
  it("muestra el panel de staff por defecto y las pestañas de administración", () => {
    const html = renderToString(<AdminPanel adminId="admin-1" />);

    expect(html).toContain("Panel de administración");
    expect(html).toContain("Usuarios y staff");
    expect(html).toContain(">Staff<");
    expect(html).toContain(">Servicios<");
    expect(html).toContain(">Calendario<");
    expect(html).toContain(">Bloqueos<");
    expect(html).toContain(">Agenda<");
    expect(html).toContain(">Métricas<");
    expect(html).not.toContain("Mi agenda");
    expect(html).not.toContain(">Reservar<");
  });

  it("renderiza cada sección del panel sin DOM (SSR)", () => {
    expect(renderToString(<StaffPanel adminId="admin-1" />)).toContain("Usuarios y staff");
    expect(renderToString(<ServicesPanel />)).toContain("Crear servicio");
    expect(renderToString(<CalendarPanel />)).toContain("Feriados y horarios especiales");
    const blocksHtml = renderToString(<BlocksPanel />);
    expect(blocksHtml).toContain("Bloqueos de barberos");
    expect(blocksHtml).toContain("No hay bloqueos para este día.");
    expect(renderToString(<AppointmentsPanel />)).toContain("No hay citas para este filtro.");
    const metricsHtml = renderToString(<MetricsPanel />);
    expect(metricsHtml).toContain("Métricas del negocio");
    expect(metricsHtml).toContain("Semana");
    expect(metricsHtml).toContain("Mes");
    expect(metricsHtml).toContain("Año");
  });

  it("usa MoneyInput en USD en ServicesPanel y respeta CSP/paleta clásica (INC-20)", () => {
    const servicesHtml = renderToString(<ServicesPanel />);
    expect(servicesHtml).toContain("Precio (USD)");
    expect(servicesHtml).toContain(`inputMode="decimal"`);
    expect(servicesHtml).toContain(`value="8.00"`);
    expect(servicesHtml).not.toContain("Precio (centavos)");

    const allHtml = [
      renderToString(<AdminPanel adminId="admin-1" />),
      renderToString(<StaffPanel adminId="admin-1" />),
      servicesHtml,
      renderToString(<CalendarPanel />),
      renderToString(<BlocksPanel />),
      renderToString(<AppointmentsPanel />),
      renderToString(<MetricsPanel />),
    ].join("\n");

    expect(allHtml).not.toMatch(/\sstyle=/i);
    expect(allHtml).not.toMatch(/orange|amber/i);
  });
});
