import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AdminMetricsDto } from "../../../../shared/contracts";
import { ClientsPanel } from "./ClientsPanel";
import { DemandHeatmap } from "./DemandHeatmap";
import {
  compactBucketLabel,
  formatAxisMoney,
  formatPeriodTitle,
  formatRange,
  fullBucketLabel,
  niceAxisMaxCents,
  shiftAnchorByPeriod,
  topRoundedBarPath,
} from "./metricsFormat";
import { MetricsPanelContent } from "./MetricsPanel";
import { RevenueExpensesChart } from "./RevenueExpensesChart";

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
      {
        clientId: "c-r1",
        clientName: "Luis Salazar",
        lastVisitAt: "2026-10-10T15:00:00.000Z",
        clientPhone: "+593 99-123-4567",
      },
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
        active: true,
      },
      {
        barberId: "b-2",
        barberName: "Barbero Dos",
        completedCount: 10,
        noShowCount: 1,
        revenueCents: 42_000,
        occupancyPercent: 52,
        active: true,
      },
      {
        barberId: "b-3",
        barberName: "Barbero Tres",
        completedCount: 6,
        noShowCount: 1,
        revenueCents: 25_000,
        occupancyPercent: 38,
        active: true,
      },
      {
        barberId: "b-4",
        barberName: "Barbero Histórico",
        completedCount: 2,
        noShowCount: 0,
        revenueCents: 8_000,
        occupancyPercent: 12,
        active: false,
      },
    ],
    series: [
      { label: "1–7", revenueCents: 30_000, expensesCents: 20_000, isFuture: false },
      { label: "8–14", revenueCents: 35_000, expensesCents: 10_000, isFuture: false },
      { label: "15–21", revenueCents: 28_000, expensesCents: 15_000, isFuture: false },
      { label: "22–28", revenueCents: 32_000, expensesCents: 0, isFuture: false },
      { label: "29–31", revenueCents: 0, expensesCents: 0, isFuture: true },
    ],
    pendingCloseCount: 2,
    pendingCloseRevenueCents: 3_500,
    isPartialPeriod: true,
    previousCompareLabel: "vs. 1–25 nov",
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
      onOpenAppointments={() => {}}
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
    expect(formatAxisMoney(1_250)).toContain("12,50");

    expect(formatRange("2026-12-01", "2026-12-31")).toContain("2026");
    expect(formatRange("2026-12-28", "2027-01-03")).toContain("2026");
    expect(formatRange("2026-12-28", "2027-01-03")).toContain("2027");

    const path = topRoundedBarPath(10, 20, 20, 80, 4);
    expect(path.startsWith("M 10 100")).toBe(true);
    expect(path.endsWith("L 30 100 Z")).toBe(true);
  });

  it("desplaza fechas con shiftAnchorByPeriod en semana (±7d), mes (clamping 31→28/29) y año (bisiesto 29 feb→28 feb)", () => {
    expect(shiftAnchorByPeriod("2026-12-25", "week", 1)).toBe("2027-01-01");
    expect(shiftAnchorByPeriod("2026-12-25", "week", -1)).toBe("2026-12-18");

    expect(shiftAnchorByPeriod("2026-01-31", "month", 1)).toBe("2026-02-28");
    expect(shiftAnchorByPeriod("2024-01-31", "month", 1)).toBe("2024-02-29");
    expect(shiftAnchorByPeriod("2026-03-31", "month", -1)).toBe("2026-02-28");

    expect(shiftAnchorByPeriod("2024-02-29", "year", 1)).toBe("2025-02-28");
    expect(shiftAnchorByPeriod("2024-02-29", "year", -1)).toBe("2023-02-28");
    expect(shiftAnchorByPeriod("2026-06-15", "year", 1)).toBe("2027-06-15");
  });

  it("genera títulos legibles por periodo (formatPeriodTitle) y etiquetas completas/compactas de tramo", () => {
    expect(formatPeriodTitle("week", "2026-12-21", "2026-12-27")).toBe(
      formatRange("2026-12-21", "2026-12-27"),
    );
    expect(formatPeriodTitle("month", "2026-12-01", "2026-12-31")).toBe("Diciembre 2026");
    expect(formatPeriodTitle("year", "2026-01-01", "2026-12-31")).toBe("2026");

    // Desambigua «Mar» entre anual («Marzo») y semanal («Martes»)
    expect(fullBucketLabel("Mar", true)).toBe("Marzo");
    expect(fullBucketLabel("Mar", false)).toBe("Martes");
    expect(fullBucketLabel("Mié", false)).toBe("Miércoles");
    expect(fullBucketLabel("Ene", true)).toBe("Enero");
    expect(fullBucketLabel("1–7", false)).toBe("1–7");

    // Iniciales compactas E..D solo en vista anual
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
    expect(months.map((m) => compactBucketLabel(m, true))).toEqual([
      "E",
      "F",
      "M",
      "A",
      "M",
      "J",
      "J",
      "A",
      "S",
      "O",
      "N",
      "D",
    ]);
    expect(compactBucketLabel("Lun", false)).toBe("Lun");
    expect(compactBucketLabel("1–7", false)).toBe("1–7");
  });
});

describe("MetricsPanelContent (SSR de estados completos)", () => {
  it("renderiza el tablero cargado normal con Atención hoy, En curso, navegación, picker adaptativo y top 5 clientes", () => {
    const html = renderContent();

    // Cabecera minimalista + navegación ‹/› fija + picker mensual + etiqueta parcial
    expect(html).toContain('aria-label="Periodo anterior"');
    expect(html).toContain('aria-label="Periodo siguiente"');
    expect(html).toContain('type="month"');
    expect(html).toContain('aria-label="Mes de referencia"');
    expect(html).toContain("vs. 1–25 nov");
    expect(html).not.toContain("En curso");
    expect(html).not.toContain("Actualizar métricas");

    // Bloque Atención hoy con citas vencidas sin cerrar Y clientes en riesgo
    expect(html).toContain("Atención hoy");
    expect(html).toContain("Estado actual (hoy)");
    expect(html).toContain("2 citas vencidas sin cerrar");
    expect(html).toContain("$35,00");
    expect(html).toContain("Cerrar en Agenda");
    expect(html).toContain('href="https://wa.me/593991234567"');
    expect(html).toContain(">Ficha</button>");
    expect(html).toContain("Ver 2 más");

    // KPIs y top 5 clientes del backend (D3)
    expect(html).toContain("Utilidad neta");
    expect(html).toContain("25%");
    expect(html).toContain("más que el periodo anterior");
    expect(html).toContain("en citas futuras");
    expect(html).toContain("Carlos Mendoza");
    expect(html).toContain("Luis Salazar");
    expect(html).toContain("Jorge Torres");

    // Región persistente aria-live (F16)
    expect(html).toContain('role="status" aria-live="polite"');
    expect(html).toContain("Métricas actualizadas para");

    // Sin colisiones de clases en Card
    expect(html).not.toContain("rounded-xl rounded-2xl");
    expect(html).not.toContain("shadow-xs shadow-[var(--shadow-card)]");

    // Divulgación progresiva Fase 2: colapsadas en móvil (`< sm`) y siempre abiertas en `sm+`
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("hidden space-y-4 sm:block");
    expect(html).toContain("2 categorías · $450,00");
    expect(html).toContain("75% recurrentes · 20 clientes");
  });

  it("renderiza Cierre de hoy y comisiones con acceso a Registrar en nómina (Fase B)", () => {
    const html = renderContent({
      onPrefillPayrollExpense: () => {},
      metrics: makeMetrics({
        todayClosing: {
          date: "2026-12-25",
          collectedCents: 4_500,
          completedCount: 3,
          pendingCloseCount: 1,
          pendingCloseCents: 1_200,
          upcomingCount: 2,
          upcomingCents: 2_800,
          noShowCount: 1,
          noShowCents: 1_000,
        },
        barberPerformance: [
          {
            barberId: "b-1",
            barberName: "Barbero Uno",
            completedCount: 12,
            noShowCount: 0,
            revenueCents: 50_000,
            occupancyPercent: 60,
            active: true,
            commissionPercent: 45,
            estimatedCommissionCents: 22_500,
          },
        ],
      }),
    });

    expect(html).toContain("Cierre de hoy");
    expect(html).toContain("Cobrado hoy");
    expect(html).toContain("$45,00");
    expect(html).toContain("Por cerrar");
    expect(html).toContain("Por atender");
    expect(html).toContain("No-show hoy");
    expect(html).toContain("Comisión (45%)");
    expect(html).toContain("$225,00");
    expect(html).toContain("Registrar en nómina");
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/orange|amber/i);
  });

  it("renderiza el mapa de horas pico y huecos muertos sin estilos inline ni naranja (Fase C)", () => {
    const html = renderContent({
      metrics: makeMetrics({
        demandHeatmap: {
          days: [1, 2, 3, 4, 5, 6],
          hours: [8, 9, 10],
          maxCount: 4,
          cells: [
            { dayOfWeek: 1, hour: 8, count: 0 },
            { dayOfWeek: 2, hour: 8, count: 1 },
            { dayOfWeek: 3, hour: 8, count: 2 },
            { dayOfWeek: 4, hour: 8, count: 0 },
            { dayOfWeek: 5, hour: 8, count: 3 },
            { dayOfWeek: 6, hour: 8, count: 4 },
            { dayOfWeek: 1, hour: 9, count: 0 },
            { dayOfWeek: 2, hour: 9, count: 1 },
            { dayOfWeek: 3, hour: 9, count: 1 },
            { dayOfWeek: 4, hour: 9, count: 2 },
            { dayOfWeek: 5, hour: 9, count: 2 },
            { dayOfWeek: 6, hour: 9, count: 3 },
            { dayOfWeek: 1, hour: 10, count: 0 },
            { dayOfWeek: 2, hour: 10, count: 0 },
            { dayOfWeek: 3, hour: 10, count: 1 },
            { dayOfWeek: 4, hour: 10, count: 1 },
            { dayOfWeek: 5, hour: 10, count: 2 },
            { dayOfWeek: 6, hour: 10, count: 4 },
          ],
          peakCell: { dayOfWeek: 6, hour: 8, count: 4 },
          quietCell: { dayOfWeek: 1, hour: 8, count: 0 },
        },
      }),
    });

    expect(html).toContain("Horas pico y huecos muertos");
    expect(html).toContain("Hora pico");
    expect(html).toContain("Hueco para promo");
    expect(html).toContain("Sáb 08:00");
    expect(html).toContain("Lun 08:00");
    expect(html).toContain("Mapa de demanda por día y hora");
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/orange|amber/i);
  });

  it("adapta el selector de referencia a type=date en semana, type=month en mes y <select> en año", () => {
    const weekHtml = renderContent({
      period: "week",
      anchorDate: "2026-12-23",
      metrics: makeMetrics({
        period: "week",
        anchorDate: "2026-12-23",
        startDate: "2026-12-21",
        endDate: "2026-12-27",
        isPartialPeriod: false,
        previousCompareLabel: undefined,
      }),
    });
    expect(weekHtml).toContain('type="date"');
    expect(weekHtml).toContain('aria-label="Fecha de referencia"');
    expect(weekHtml).not.toContain("En curso");

    const yearHtml = renderContent({
      period: "year",
      anchorDate: "2026-01-01",
      metrics: makeMetrics({
        period: "year",
        anchorDate: "2026-01-01",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      }),
    });
    expect(yearHtml).toContain('aria-label="Año de referencia"');
    expect(yearHtml).toContain('<option value="2026"');
  });

  it("muestra pérdida con una sola píldora roja, cifra en blanco, punto de equilibrio y acceso a gastos", () => {
    const html = renderContent({
      metrics: makeMetrics({
        netProfitCents: -12_500,
        profitMarginPercent: -25,
        projectedRevenueCents: 4_800,
      }),
    });

    expect(html.match(/Pérdida/g)?.length).toBe(1);
    expect(html).toContain("bg-brand-red");
    expect(html).toContain("text-brand-white");
    expect(html).toContain("Faltan $125,00 para equilibrar gastos");
    expect(html).toContain("Revisar gastos");
  });

  it("distingue variación 0% (neutra) y variación negativa (roja) con etiqueta de periodo anterior", () => {
    const zeroHtml = renderContent({
      period: "week",
      metrics: makeMetrics({
        period: "week",
        revenueDeltaPercent: 0,
        isPartialPeriod: false,
        previousCompareLabel: undefined,
      }),
    });
    expect(zeroHtml).toContain("0%");
    expect(zeroHtml).toContain("sin cambio respecto al periodo anterior");
    expect(zeroHtml).toContain("vs. sem. ant.");
    expect(zeroHtml).not.toContain("más que el periodo anterior");
    expect(zeroHtml).not.toContain("menos que el periodo anterior");

    const negHtml = renderContent({
      period: "month",
      metrics: makeMetrics({
        period: "month",
        revenueDeltaPercent: -14.5,
        isPartialPeriod: false,
        previousCompareLabel: undefined,
      }),
    });
    expect(negHtml).toContain("14,5%");
    expect(negHtml).toContain("menos que el periodo anterior");
    expect(negHtml).toContain("vs. mes ant.");
    expect(negHtml).toContain("text-brand-red-dark");
  });

  it("muestra top 4 categorías en En qué se gasta y colapsa las restantes en <details> si hay más de 4", () => {
    const manyCategoriesHtml = renderContent({
      metrics: makeMetrics({
        expensesByCategory: [
          { category: "RENT", amountCents: 30_000 },
          { category: "PAYROLL", amountCents: 20_000 },
          { category: "UTILITIES", amountCents: 10_000 },
          { category: "SUPPLIES", amountCents: 8_000 },
          { category: "INTERNET", amountCents: 5_000 },
          { category: "MARKETING", amountCents: 3_000 },
        ],
      }),
    });
    expect(manyCategoriesHtml).toContain("<details");
    expect(manyCategoriesHtml).toContain("Ver 2 categorías más");
    expect(manyCategoriesHtml).toContain("$80,00");

    const fourCategoriesHtml = renderContent({
      metrics: makeMetrics({
        expensesByCategory: [
          { category: "RENT", amountCents: 30_000 },
          { category: "PAYROLL", amountCents: 20_000 },
          { category: "UTILITIES", amountCents: 10_000 },
          { category: "SUPPLIES", amountCents: 8_000 },
        ],
      }),
    });
    expect(fourCategoriesHtml).not.toContain("<details");
  });

  it("renderiza Nuevos vs. Recurrentes con separador blanco solo cuando ambos grupos son mayores que cero", () => {
    const bothHtml = renderContent({
      metrics: makeMetrics({ returningClientsCount: 15, newClientsCount: 5 }),
    });
    expect(bothHtml).toContain("Recurrentes");
    expect(bothHtml).toContain("Primera visita");
    expect(bothHtml).toContain('<rect x="74" y="0" width="2" height="10" class="fill-brand-white"');

    const onlyReturningHtml = renderContent({
      metrics: makeMetrics({ returningClientsCount: 10, newClientsCount: 0 }),
    });
    expect(onlyReturningHtml).toContain("Recurrentes");
    expect(onlyReturningHtml).toContain("Primera visita");
    expect(onlyReturningHtml).not.toContain('class="fill-brand-white"');
  });

  it("muestra Ocupación global, badge Inactivo para barberos históricos y soporta 1, 3 y 4 barberos sin md:divide-x", () => {
    const allBarbers = makeMetrics().barberPerformance;

    const fullHtml = renderContent({
      metrics: makeMetrics({ barberPerformance: allBarbers }),
    });
    expect(fullHtml).toContain("Ocupación global 50%");
    expect(fullHtml).toContain("Barbero Histórico");
    expect(fullHtml).toContain(">Inactivo<");

    const onlyActiveHtml = renderContent({
      metrics: makeMetrics({ barberPerformance: allBarbers.slice(0, 3) }),
    });
    expect(onlyActiveHtml).not.toContain(">Inactivo<");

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

  it("renderiza RevenueExpensesChart con figcaption, rejilla 2×2, eje X contrastado, tramo futuro y vista anual sin scroll horizontal", () => {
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
    const annualSeries = months.map((label, idx) => ({
      label,
      revenueCents: idx < 11 ? (idx + 1) * 10_000 : 0,
      expensesCents: idx < 11 ? 5_000 : 0,
      isFuture: idx === 11,
    }));

    const annualHtml = renderContent({
      period: "year",
      metrics: makeMetrics({
        period: "year",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        isPartialPeriod: false,
        previousCompareLabel: undefined,
        series: annualSeries,
      }),
    });

    // Estructura semántica, SVG único con eje Y integrado y línea base contrastada
    expect(annualHtml).toContain("<figcaption");
    expect(annualHtml).toContain("grid-cols-[10%_minmax(0,1fr)]");
    expect(annualHtml).toContain("stroke-brand-ink/40");
    expect(annualHtml).toContain("<path ");
    expect(annualHtml).toContain("$0");
    expect(annualHtml).toContain("Seleccionar tramo del periodo");
    expect(annualHtml).toContain("Ingresos y gastos por tramo del periodo, en USD");

    // Vista anual sin scroll horizontal ni preserveAspectRatio="none" (F5, F6)
    expect(annualHtml).not.toContain("min-w-[432px]");
    expect(annualHtml).not.toContain("overflow-x-auto");
    expect(annualHtml).toContain("chart-delay-10");
    expect(annualHtml).toContain("vs. año ant.");
    expect(annualHtml).toContain(">Ene</span>");
    expect(annualHtml).toContain(">Dic</span>");
    expect(annualHtml).toContain("min-h-11");
    expect(annualHtml).toContain('dominant-baseline="middle"');

    // aria-label con nombre completo, balance y marca de tramo futuro
    expect(annualHtml).toContain(
      'aria-label="Enero: ingresos $100,00, gastos $50,00, balance $50,00"',
    );
    expect(annualHtml).toContain(
      'aria-label="Diciembre: ingresos $0,00, gastos $0,00, balance $0,00 (tramo futuro)"',
    );
    expect(annualHtml).toContain("text-brand-ink/55");

    // Año cerrado con 12 meses con barras aplica stagger hasta chart-delay-11
    const fullYearSeries = months.map((label, idx) => ({
      label,
      revenueCents: (idx + 1) * 10_000,
      expensesCents: 5_000,
      isFuture: false,
    }));
    const chartDirectHtml = renderToString(<RevenueExpensesChart series={fullYearSeries} />);
    expect(chartDirectHtml).toContain("chart-delay-11");
    expect(chartDirectHtml).toContain("chart-bar-y");
    expect(chartDirectHtml).not.toContain('preserveAspectRatio="none"');
    expect(chartDirectHtml).not.toMatch(/chart-bar-y[^"]*opacity-70/);

    // Contrato interactivo del gráfico: opacity-70 en <g> (WCAG 1.4.11) y botón Limpiar
    const chartSource = readFileSync(
      new URL("./RevenueExpensesChart.tsx", import.meta.url),
      "utf8",
    );
    expect(chartSource).toContain('isDimmed ? "opacity-70" : ""');
    expect(chartSource).toContain("Limpiar");
    expect(chartSource).not.toContain("opacity-55");
    expect(chartSource).not.toMatch(/chart-bar-y[^`"]*opacity-70/);
  });

  it("mantiene la región role=status aria-live=polite en carga, datos cargados y error (F16)", () => {
    const loadingHtml = renderContent({ loading: true, metrics: null });
    expect(loadingHtml).toContain('role="status" aria-live="polite"');
    expect(loadingHtml).toContain("Actualizando métricas del negocio...");

    const loadedHtml = renderContent();
    expect(loadedHtml).toContain('role="status" aria-live="polite"');
    expect(loadedHtml).toContain("Métricas actualizadas para");

    const errorHtml = renderContent({
      loading: false,
      metrics: null,
      notice: { kind: "error", text: "Error de red" },
    });
    expect(errorHtml).toContain('role="status" aria-live="polite"');
  });

  it("mantiene Ir a hoy oculto visualmente (sin salto de layout) en el rango actual y visible en rangos pasados", () => {
    const sameDay = renderContent({
      anchorDate: "2026-12-25",
      today: "2026-12-25",
      metrics: makeMetrics({ startDate: "2026-12-01", endDate: "2026-12-31" }),
    });
    expect(sameDay).toContain("pointer-events-none invisible");

    const sameMonthOtherDay = renderContent({
      anchorDate: "2026-12-05",
      today: "2026-12-25",
      metrics: makeMetrics({ startDate: "2026-12-01", endDate: "2026-12-31" }),
    });
    expect(sameMonthOtherDay).toContain("pointer-events-none invisible");

    const pastMonth = renderContent({
      anchorDate: "2026-11-10",
      today: "2026-12-25",
      metrics: makeMetrics({
        anchorDate: "2026-11-10",
        startDate: "2026-11-01",
        endDate: "2026-11-30",
      }),
    });
    expect(pastMonth).toContain(">Ir a hoy</button>");
    expect(pastMonth).not.toContain("pointer-events-none invisible");

    const staleAfterFailedPastFetch = renderContent({
      anchorDate: "2026-11-10",
      today: "2026-12-25",
      metrics: makeMetrics({ startDate: "2026-12-01", endDate: "2026-12-31" }),
      notice: { kind: "error", text: "No se pudieron cargar las métricas" },
    });
    expect(staleAfterFailedPastFetch).toContain(">Ir a hoy</button>");
    expect(staleAfterFailedPastFetch).not.toContain("pointer-events-none invisible");
    expect(staleAfterFailedPastFetch).toContain("Mostrando todavía el rango anterior");
  });

  it("muestra estados vacíos consistentes sin Atención hoy ni enlaces duplicados", () => {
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
        pendingCloseCount: 0,
        pendingCloseRevenueCents: 0,
        atRiskClientsCount: 0,
        atRiskClients: [],
        topClients: [],
        expensesByCategory: [],
        topServices: [],
        barberPerformance: [],
        series: [{ label: "1–7", revenueCents: 0, expensesCents: 0 }],
      }),
    });

    expect(html).not.toContain("Atención hoy");
    expect(html).toContain("Sin ingresos futuros proyectados");
    expect(html).toContain("—");
    expect(html).toContain("Registrar gasto");
    expect(html).toContain("Ver clientes");
    expect(html).not.toContain("Ver todos");
    expect(html).toContain("Sin clientes con citas en este periodo.");
  });

  it("maneja error inicial sin tarjeta fallback duplicada y error con periodo desactualizado", () => {
    const initialErr = renderContent({
      metrics: null,
      loading: false,
      notice: { kind: "error", text: "Error 500 del servidor" },
    });
    expect(initialErr).toContain("Error 500 del servidor");
    expect(initialErr).toContain("Reintentar");
    expect(initialErr).not.toContain("Sin datos de métricas disponibles.");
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

  it("DemandHeatmap muestra los clientes de la franja seleccionada y mensaje vacío en huecos libres (Fase C)", () => {
    const heatmap = {
      days: [1, 2, 3, 4, 5, 6],
      hours: [9, 10],
      maxCount: 3,
      cells: [
        { dayOfWeek: 1, hour: 9, count: 0 },
        {
          dayOfWeek: 6,
          hour: 10,
          count: 3,
          totalClientsCount: 2,
          clients: [
            {
              clientId: "c-1",
              clientName: "Carlos Vera",
              visitsCount: 2,
              lastStartsAt: "2026-12-19T15:15:00.000Z",
              lastServiceName: "Corte + Barba",
              lastBarberName: "Mateo",
            },
            {
              clientId: "c-2",
              clientName: "Luis Paredes",
              visitsCount: 1,
              lastStartsAt: "2026-12-12T15:30:00.000Z",
              lastServiceName: "Fade",
              lastBarberName: "Diego",
            },
          ],
        },
      ],
      peakCell: { dayOfWeek: 6, hour: 10, count: 3 },
      quietCell: { dayOfWeek: 1, hour: 9, count: 0 },
    };

    const selectedHtml = renderToString(
      <DemandHeatmap
        heatmap={heatmap}
        rangeStartDate="2026-12-14"
        rangeEndDate="2026-12-20"
        today="2026-12-16"
        globalPeriod="month"
        mode="week"
        onModeChange={() => {}}
        onShiftWeek={() => {}}
        onGoToCurrentWeek={() => {}}
        initialSelectedKey="6-10"
        onSelectClient={() => {}}
      />,
    );
    expect(selectedHtml).toContain("Semana · 14 dic – 20 dic 2026");
    expect(selectedHtml).toContain('aria-label="Semana anterior"');
    expect(selectedHtml).toContain('aria-label="Semana siguiente"');
    expect(selectedHtml).toContain("Por semana");
    expect(selectedHtml).toContain("Todo el mes");
    expect(selectedHtml).toContain("09–10");
    expect(selectedHtml).toContain("10–11");
    expect(selectedHtml).toContain("Horario 09:00 – 11:00");
    expect(selectedHtml).toContain("Clientes en esta franja");
    expect(selectedHtml).toContain("Carlos Vera");
    expect(selectedHtml).toContain("Corte + Barba · Mateo");
    expect(selectedHtml).toContain("2 visitas");
    expect(selectedHtml).toContain("Luis Paredes");
    expect(selectedHtml).toContain('aria-label="Ver ficha de Carlos Vera"');
    expect(selectedHtml).not.toMatch(/\sstyle=/i);
    expect(selectedHtml).not.toMatch(/orange|amber/i);

    const emptySlotHtml = renderToString(
      <DemandHeatmap heatmap={heatmap} initialSelectedKey="1-9" />,
    );
    expect(emptySlotHtml).toContain("Sin clientes registrados en esta franja");
    expect(emptySlotHtml).not.toMatch(/\sstyle=/i);

    const emptyWeekHtml = renderToString(
      <DemandHeatmap
        heatmap={{ ...heatmap, maxCount: 0, peakCell: null, quietCell: null, cells: [] }}
        rangeStartDate="2027-01-04"
        rangeEndDate="2027-01-10"
        today="2026-12-31"
        globalPeriod="week"
        mode="week"
        onShiftWeek={() => {}}
        onGoToCurrentWeek={() => {}}
      />,
    );
    expect(emptyWeekHtml).toContain("Semana · 4 ene – 10 ene 2027");
    expect(emptyWeekHtml).toContain('aria-label="Semana anterior"');
    expect(emptyWeekHtml).toContain("Esta semana");
    expect(emptyWeekHtml).toContain("Sin citas confirmadas o completadas en este rango");
    expect(emptyWeekHtml).not.toMatch(/\sstyle=/i);
  });

  it("ClientsPanel muestra barra permanente de segmentos y activa AT_RISK con initialTag (F17 + F10)", () => {
    const defaultHtml = renderToString(<ClientsPanel />);
    expect(defaultHtml).toContain('aria-label="Filtrar clientes por segmento"');
    for (const label of ["Todos", "En riesgo", "VIP", "Frecuentes", "Nuevos", "Regulares"]) {
      expect(defaultHtml).toContain(`>${label}</button>`);
    }
    expect(defaultHtml).not.toContain("Segmento activo:");

    const atRiskHtml = renderToString(<ClientsPanel initialTag="AT_RISK" />);
    expect(atRiskHtml).toContain('aria-pressed="true"');
    expect(atRiskHtml).toContain("Segmento activo:");
    expect(atRiskHtml).toContain("En riesgo");
    expect(atRiskHtml).toContain("Ver todos los segmentos");
    expect(atRiskHtml).not.toMatch(/\sstyle=/i);
    expect(atRiskHtml).not.toMatch(/orange|amber/i);
  });

  it("cumple CSP (sin style= inline) y paleta clásica (sin orange/amber) en todos los estados", () => {
    const statesHtml = [
      renderContent(),
      renderContent({ loading: true, metrics: null }),
      renderContent({ metrics: makeMetrics({ netProfitCents: -5_000, revenueDeltaPercent: -10 }) }),
      renderContent({ metrics: makeMetrics({ revenueDeltaPercent: 0 }) }),
      renderContent({
        period: "year",
        metrics: makeMetrics({
          period: "year",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          series: Array.from({ length: 12 }, (_, idx) => ({
            label: [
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
            ][idx]!,
            revenueCents: (idx + 1) * 5_000,
            expensesCents: 2_500,
            isFuture: idx === 11,
          })),
        }),
      }),
      renderContent({
        metrics: makeMetrics({
          completedCount: 0,
          projectedRevenueCents: 0,
          pendingCloseCount: 0,
          pendingCloseRevenueCents: 0,
          expensesByCategory: [],
          topClients: [],
          topServices: [],
          barberPerformance: [],
          atRiskClientsCount: 0,
          atRiskClients: [],
          series: [{ label: "1–7", revenueCents: 0, expensesCents: 0 }],
        }),
      }),
      renderContent({ metrics: null, loading: false, notice: { kind: "error", text: "Error" } }),
      renderContent({
        anchorDate: "2026-11-10",
        metrics: makeMetrics({ startDate: "2026-12-01", endDate: "2026-12-31" }),
        notice: { kind: "error", text: "Error temporal" },
      }),
      renderToString(<ClientsPanel />),
      renderToString(<ClientsPanel initialTag="AT_RISK" />),
    ].join("\n");

    expect(statesHtml).not.toMatch(/\sstyle=/i);
    expect(statesHtml).not.toMatch(/orange|amber/i);
  });
});
