import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminPanel } from "./AdminPanel";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { BlocksPanel } from "./BlocksPanel";
import { CalendarPanel } from "./CalendarPanel";
import { ClientsPanel } from "./ClientsPanel";
import { ExpensesPanel } from "./ExpensesPanel";
import { MetricsPanel } from "./MetricsPanel";
import { ServicesPanel } from "./ServicesPanel";
import { StaffPanel } from "./StaffPanel";

// Sin DOM (B2): en SSR no corren los efectos, así que se verifica el estado
// inicial del panel reorganizado (M10: Resumen, Agenda, Clientes, Staff, Gastos, Horarios).
describe("AdminPanel (smoke de componente, INC-14 / M10)", () => {
  it("muestra sidebar de escritorio, barra inferior móvil de 4 apartados y estado activo en azul sólido", () => {
    const html = renderToString(<AdminPanel adminId="admin-1" />);

    expect(html).toContain("Panel de administración");
    expect(html).toContain(">Resumen<");
    expect(html).toContain("lg:grid-cols-[240px_minmax(0,1fr)]");
    expect(html).toContain("Secciones de administración");
    expect(html).toContain("Navegación rápida de administración");
    expect(html).toContain(">Resumen<");
    expect(html).toContain(">Agenda<");
    expect(html).toContain(">Clientes<");
    expect(html).toContain(">Staff<");
    expect(html).toContain(">Gastos<");
    expect(html).toContain(">Horarios<");
    expect(html).toContain(">Más<");
    expect(html).toContain("bg-brand-blue");
    expect(html).toContain("text-brand-white");
    expect(html).not.toContain("Mi agenda");
    expect(html).not.toContain(">Reservar<");
  });

  it("renderiza cada sección del panel sin DOM (SSR)", () => {
    expect(renderToString(<StaffPanel adminId="admin-1" />)).toContain("Staff del local");
    const clientsHtml = renderToString(<ClientsPanel />);
    expect(clientsHtml).toContain("Clientes");
    expect(clientsHtml).toContain("Filtrar clientes por segmento");
    const expensesHtml = renderToString(<ExpensesPanel />);
    expect(expensesHtml).toContain("Registrar gasto");
    expect(expensesHtml).toContain("Duplicar mes anterior");
    expect(expensesHtml).toContain("Nómina/Comisiones");
    expect(renderToString(<ServicesPanel />)).toContain("Crear servicio");
    expect(renderToString(<CalendarPanel />)).toContain("Feriados y horarios especiales");
    const blocksHtml = renderToString(<BlocksPanel />);
    expect(blocksHtml).toContain("Bloqueos de barberos");
    expect(blocksHtml).toContain("No hay bloqueos para este día.");
    expect(renderToString(<AppointmentsPanel />)).toContain("No hay citas para este filtro.");
    const metricsHtml = renderToString(<MetricsPanel />);
    expect(metricsHtml).toContain("Resumen");
    expect(metricsHtml).toContain("Semana");
    expect(metricsHtml).toContain("Mes");
    expect(metricsHtml).toContain("Año");
    expect(metricsHtml).toContain("Periodo anterior");
    expect(metricsHtml).toContain("Periodo siguiente");
  });

  it("usa MoneyInput en USD en ServicesPanel y ExpensesPanel y respeta CSP/paleta clásica", () => {
    const servicesHtml = renderToString(<ServicesPanel />);
    expect(servicesHtml).toContain("Precio (USD)");
    expect(servicesHtml).toContain(`inputMode="decimal"`);
    expect(servicesHtml).toContain(`value="8.00"`);
    expect(servicesHtml).not.toContain("Precio (centavos)");

    const allHtml = [
      renderToString(<AdminPanel adminId="admin-1" />),
      renderToString(<StaffPanel adminId="admin-1" />),
      renderToString(<ClientsPanel />),
      renderToString(<ExpensesPanel />),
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
