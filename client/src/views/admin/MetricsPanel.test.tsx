import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AdminMetricsDto } from "../../../../shared/contracts";
import { ClientsPanel } from "./ClientsPanel";
import {
  formatAxisMoney,
  formatRange,
  niceAxisMaxCents,
  stableBarberIndex,
  topRoundedBarPath,
} from "./metricsFormat";
import { MetricsPanelContent } from "./MetricsPanel";

function makeMetrics(overrides: Partial<AdminMetricsDto> = {}): AdminMetricsDto {
  return {
    period: "month",
    anchorDate: "2026-12-25",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    startsAt: "2026-12-01T05:00:00.000Z",
    endsAt: "2027-01-01T05:00:00.000Z",
    totalAppointments: 42,
    confirmedCount: 6,
    completedCount: 30,
    cancelledCount: 4,
    noShowCount: 2,
    distinctClients: 20,
    estimatedRevenueCents: 125_000,
    occupiedMinutes: 900,
    availableMinutes: 1800,
    occupancyPercent: 50,
    activeBarbersCount: 3,
    previousRevenueCents: 100_000,
    revenueDeltaPercent: 25,
    projectedRevenueCents: 4_800,
    totalExpensesCents: 45_000,
    netProfitCents: 80_000,
    profitMarginPercent: 64,
    averageTicketCents: 4_167,
    noShowRatePercent: 6.3,
    cancellationRatePercent: 9.5,
    newClientsCount: 5,
    returningClientsCount: 15,
    atRiskClientsCount: 7,
    atRiskClients: [
      { clientId: "c-r1", clientName: "Luis Salazar", lastVisitAt: "2026-10-10T15:00:00.000Z" },
      { clientId: "c-r2", clientName: "Jorge Torres", lastVisitAt: "2026-10-15T15:00:00.000Z" },
      { clientId: "c-r3", clientName: "Diego Paredes", lastVisitAt: "2026-10-20T15:00:00.000Z" },
      { clientId: "c-r4", clientName: "Mateo Vera", lastVisitAt: "2026-10-22T15:00:00.000Z" },
      { clientId: "c-r5", clientName: "Sebastián Ríos", lastVisitAt: "2026-10-25T15:00:00.000Z" },
    ],
    topClients: [
      { clientId: "c-1", clientName: "Carlos Mendoza", visitsCount: 5, totalSpentCents: 12_000 },
      { clientId: "c-2", clientName: "Mateo Vera", visitsCount: 4, totalSpentCents: 9_500 },
      { clientId: "c-3", clientName: "Diego Paredes", visitsCount: 3, totalSpentCents: 7_200 },
      { clientId: "c-4", clientName: "Luis Salazar", visitsCount: 2, totalSpentCents: 5_000 },
      { clientId: "c-5", clientName: "Jorge Torres", visitsCount: 1, totalSpentCents: 2_500 },
    ],
    expensesByCategory: [
      { category: "RENT", amountCents: 30_000 },
      { category: "PAYROLL", amountCents: 15_000 },
    ],
    topServices: [
      {
        serviceId: "s-1",
        serviceName: "Corte clásico + barba completa",
        count: 18,
        revenueCents: 75_000,
      },
      { serviceId: "s-2", serviceName: "Fade clásico", count: 12, revenueCents: 50_000 },
    ],
    barberPerformance: [
      {
        barberId: "b-1",
        barberName: "Barbero Uno",
        completedCount: 12,
        noShowCount: 0,
        revenueCents: 50_000,
        occupancyPercent: 60,
      },
      {
        barberId: "b-2",
        barberName: "Barbero Dos",
        completedCount: 10,
        noShowCount: 1,
        revenueCents: 42_000,
        occupancyPercent: 52,
      },
      {
        barberId: "b-3",
        barberName: "Barbero Tres",
        completedCount: 6,
        noShowCount: 1,
        revenueCents: 25_000,
        occupancyPercent: 38,
      },
      {
        barberId: "b-4",
        barberName: "Barbero Histórico",
        completedCount: 2,
        noShowCount: 0,
        revenueCents: 8_000,
        occupancyPercent: 12,
      },
    ],
    series: [
      { label: "Sem 1", revenueCents: 30_000, expensesCents: 20_000 },
      { label: "Sem 2", revenueCents: 35_000, expensesCents: 10_000 },
      { label: "Sem 3", revenueCents: 28_000, expensesCents: 15_000 },
      { label: "Sem 4", revenueCents: 32_000, expensesCents: 0 },
    ],
    ...overrides,
  };
}

function renderContent(overrides: Partial<Parameters<typeof MetricsPanelContent>[0]> = {}): string {
  return renderToString(
    <MetricsPanelContent
      period="month"
      anchorDate="2026-12-25"
      today="2026-12-25"
      metrics={makeMetrics()}
      loading={false}
      notice={null}
      onPeriodChange={() => {}}
      onAnchorDateChange={() => {}}
      onSelectToday={() => {}}
      onRefresh={() => {}}
      onOpenClients={() => {}}
      onOpenExpenses={() => {}}
      {...overrides}
    />,
  );
}

describe("metricsFormat (helpers puros)", () => {
  it("redondea el eje Y, formatea rangos con y sin cambio de año y genera path plano en base", () => {
    expect(niceAxisMaxCents(0)).toBe(1000);
    expect(niceAxisMaxCents(4_700)).toBe(5_000);
    expect(niceAxisMaxCents(34_000)).toBe(50_000);
    expect(formatAxisMoney(0)).toBe("$0");
    expect(formatAxisMoney(25_000)).toContain("250");

    expect(formatRange("2026-12-01", "2026-12-31")).toContain("2026");
    expect(formatRange("2026-12-28", "2027-01-03")).toContain("2026");
    expect(formatRange("2026-12-28", "2027-01-03")).toContain("2027");

    const path = topRoundedBarPath(10, 20, 20, 80, 4);
    expect(path.startsWith("M 10 100")).toBe(true);
    expect(path.endsWith("L 30 100 Z")).toBe(true);

    expect(stableBarberIndex("barber-a")).toBe(stableBarberIndex("barber-a"));
    expect(stableBarberIndex("barber-a")).toBeGreaterThanOrEqual(0);
    expect(stableBarberIndex("barber-a")).toBeLessThan(3);
  });
});

describe("MetricsPanelContent (SSR de estados completos)", () => {
  it("renderiza el tablero cargado normal con 5 top clientes, variación positiva, gráfico SVG y sin colisiones de Card", () => {
    const html = renderContent();

    expect(html).toContain("Utilidad neta");
    expect(html).toContain("25%");
    expect(html).toContain("más que el periodo anterior");
    expect(html).toContain("vs. mes ant.");
    expect(html).toContain("en citas futuras");
    expect(html).toContain("Estado actual (hoy)");
    expect(html).toContain("Ver 2 más");
    // Muestra los 5 top clientes del backend (D3)
    expect(html).toContain("Carlos Mendoza");
    expect(html).toContain("Luis Salazar");
    expect(html).toContain("Jorge Torres");
    // Gráfico con barras planas SVG (<path>) + eje Y + selección táctil + tabla sr-only
    expect(html).toContain("<path ");
    expect(html).toContain("$0");
    expect(html).toContain("Seleccionar tramo del periodo");
    expect(html).toContain("Ingresos y gastos por tramo del periodo, en USD");
    // Sin choque rounded-xl + rounded-2xl ni shadow-xs + shadow-card en Card
    expect(html).not.toContain("rounded-xl rounded-2xl");
    expect(html).not.toContain("shadow-xs shadow-[var(--shadow-card)]");
  });

  it("muestra pérdida con badge rojo de alto contraste y cifra en blanco", () => {
    const html = renderContent({
      metrics: makeMetrics({ netProfitCents: -12_500, profitMarginPercent: -25 }),
    });

    expect(html).toContain("Pérdida");
    expect(html).toContain("bg-brand-red");
    expect(html).toContain("text-brand-white");
  });

  it("distingue variación 0% (neutra) y variación negativa (roja) con etiqueta visible", () => {
    const zeroHtml = renderContent({
      period: "week",
      metrics: makeMetrics({ period: "week", revenueDeltaPercent: 0 }),
    });
    expect(zeroHtml).toContain("0%");
    expect(zeroHtml).toContain("sin cambio respecto al periodo anterior");
    expect(zeroHtml).toContain("vs. sem. ant.");
    expect(zeroHtml).not.toContain("más que el periodo anterior");
    expect(zeroHtml).not.toContain("menos que el periodo anterior");

    const negHtml = renderContent({
      period: "month",
      metrics: makeMetrics({ period: "month", revenueDeltaPercent: -14.5 }),
    });
    expect(negHtml).toContain("14,5%");
    expect(negHtml).toContain("menos que el periodo anterior");
    expect(negHtml).toContain("vs. mes ant.");
    expect(negHtml).toContain("text-brand-red-dark");
  });

  it("soporta 1, 3 y 4 barberos sin divisores verticales rotos", () => {
    const allBarbers = makeMetrics().barberPerformance;

    for (const count of [1, 3, 4]) {
      const html = renderContent({
        metrics: makeMetrics({ barberPerformance: allBarbers.slice(0, count) }),
      });
      expect(html).toContain("Rendimiento por barbero");
      expect(html).toContain(allBarbers[count - 1]?.barberName ?? "");
      expect(html).not.toContain("md:divide-x");
    }
  });

  it("ajusta el enlace de clientes en riesgo cuando todos caben en la vista previa", () => {
    const html = renderContent({
      metrics: makeMetrics({
        atRiskClientsCount: 2,
        atRiskClients: makeMetrics().atRiskClients.slice(0, 2),
      }),
    });

    expect(html).toContain("Estado actual (hoy)");
    expect(html).toContain("Ver en Clientes");
    expect(html).not.toContain("Ver 0 más");
  });

  it("activa scroll horizontal y stagger de 12 barras en vista anual", () => {
    const months = [
      "Ene",
      "Feb",
      "Mar",
      "Abr",
      "May",
      "Jun",
      "Jul",
      "Ago",
      "Sep",
      "Oct",
      "Nov",
      "Dic",
    ];
    const html = renderContent({
      period: "year",
      metrics: makeMetrics({
        period: "year",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        series: months.map((label, idx) => ({
          label,
          revenueCents: (idx + 1) * 10_000,
          expensesCents: 5_000,
        })),
      }),
    });

    expect(html).toContain("min-w-[440px]");
    expect(html).toContain("chart-delay-11");
    expect(html).toContain("vs. año ant.");
    expect(html).toContain("Desliza para ver los 12 meses");
    expect(html).toContain('aria-label="Ene: ingresos');
  });

  it("muestra estados vacíos consistentes sin ingresos futuros ni ver todos duplicado", () => {
    const html = renderContent({
      metrics: makeMetrics({
        completedCount: 0,
        estimatedRevenueCents: 0,
        projectedRevenueCents: 0,
        totalExpensesCents: 0,
        netProfitCents: 0,
        profitMarginPercent: null,
        revenueDeltaPercent: null,
        averageTicketCents: 0,
        newClientsCount: 0,
        returningClientsCount: 0,
        atRiskClientsCount: 0,
        atRiskClients: [],
        topClients: [],
        expensesByCategory: [],
        topServices: [],
        barberPerformance: [],
        series: [{ label: "Sem 1", revenueCents: 0, expensesCents: 0 }],
      }),
    });

    expect(html).toContain("Sin ingresos futuros proyectados");
    expect(html).toContain("—");
    expect(html).toContain("Registrar gasto");
    expect(html).toContain("Ver clientes");
    expect(html).not.toContain("Ver todos");
    expect(html).toContain("Sin clientes con citas en este periodo.");
  });

  it("maneja error inicial sin doble mensaje y error con periodo desactualizado", () => {
    const initialErr = renderContent({
      metrics: null,
      loading: false,
      notice: { kind: "error", text: "Error 500 del servidor" },
    });
    expect(initialErr).toContain("Error 500 del servidor");
    expect(initialErr).toContain("Reintentar");
    expect(initialErr).not.toContain("Revisa la conexión");

    const staleErr = renderContent({
      period: "year",
      metrics: makeMetrics({ period: "month" }),
      loading: false,
      notice: { kind: "error", text: "No se pudieron cargar las métricas" },
    });
    expect(staleErr).toContain("Mostrando todavía el rango anterior");
    expect(staleErr).toContain("Reintentar");
  });

  it("deshabilita Hoy si today ya está en el rango activo y lo habilita fuera del rango o en error desactualizado (M12)", () => {
    const sameMonthOtherDay = renderContent({
      anchorDate: "2026-12-05",
      today: "2026-12-25",
      metrics: makeMetrics({ startDate: "2026-12-01", endDate: "2026-12-31" }),
    });
    expect(sameMonthOtherDay).toMatch(/disabled=""[^>]*>Hoy<\/button>/);

    const pastMonth = renderContent({
      anchorDate: "2026-11-10",
      today: "2026-12-25",
      metrics: makeMetrics({
        anchorDate: "2026-11-10",
        startDate: "2026-11-01",
        endDate: "2026-11-30",
      }),
    });
    expect(pastMonth).not.toMatch(/disabled=""[^>]*>Hoy<\/button>/);

    const staleAfterFailedPastFetch = renderContent({
      anchorDate: "2026-11-10",
      today: "2026-12-25",
      metrics: makeMetrics({ startDate: "2026-12-01", endDate: "2026-12-31" }),
      notice: { kind: "error", text: "No se pudieron cargar las métricas" },
    });
    expect(staleAfterFailedPastFetch).not.toMatch(/disabled=""[^>]*>Hoy<\/button>/);
    expect(staleAfterFailedPastFetch).toContain("Mostrando todavía el rango anterior");
  });

  it("cumple CSP (sin style= inline) y paleta clásica (sin orange/amber) en todos los estados", () => {
    const statesHtml = [
      renderContent(),
      renderContent({ loading: true, metrics: null }),
      renderContent({ metrics: makeMetrics({ netProfitCents: -5_000, revenueDeltaPercent: -10 }) }),
      renderContent({ metrics: makeMetrics({ revenueDeltaPercent: 0 }) }),
      renderContent({
        metrics: makeMetrics({
          completedCount: 0,
          projectedRevenueCents: 0,
          expensesByCategory: [],
          topClients: [],
          topServices: [],
          barberPerformance: [],
          atRiskClientsCount: 0,
          atRiskClients: [],
          series: [{ label: "Sem 1", revenueCents: 0, expensesCents: 0 }],
        }),
      }),
      renderContent({ metrics: null, loading: false, notice: { kind: "error", text: "Error" } }),
      renderToString(<ClientsPanel initialTag="AT_RISK" />),
    ].join("\n");

    expect(statesHtml).not.toMatch(/\sstyle=/i);
    expect(statesHtml).not.toMatch(/orange|amber/i);
  });

  it("ClientsPanel muestra el segmento activo cuando recibe initialTag AT_RISK", () => {
    const html = renderToString(<ClientsPanel initialTag="AT_RISK" />);

    expect(html).toContain("Segmento activo:");
    expect(html).toContain("En riesgo");
    expect(html).toContain("Ver todos los segmentos");
  });
});
