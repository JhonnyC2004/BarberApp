import { describe, expect, it } from "vitest";
import { zonedDateTimeToUtc } from "../calendar/calendar.js";
import {
  AT_RISK_DAYS_MS,
  computeMetrics,
  isAtRiskClient,
  resolveMetricsRange,
  resolvePreviousComparisonRange,
} from "./metrics.js";

const TZ = "America/Guayaquil";
const BASE_HOURS = { openTime: "08:00", closeTime: "17:00" }; // 540 min/dia

describe("resolveMetricsRange (INC-17)", () => {
  it("calcula semana lunes–domingo en America/Guayaquil sin importar el dia ancla", () => {
    // 2026-12-16 es miercoles; lunes = 2026-12-14, domingo = 2026-12-20
    const mid = resolveMetricsRange("week", "2026-12-16", TZ);
    const mon = resolveMetricsRange("week", "2026-12-14", TZ);
    const sun = resolveMetricsRange("week", "2026-12-20", TZ);

    for (const range of [mid, mon, sun]) {
      expect(range.startDate).toBe("2026-12-14");
      expect(range.endDate).toBe("2026-12-20");
      expect(range.endDateExclusive).toBe("2026-12-21");
      // UTC-5: 00:00 local = 05:00Z
      expect(range.startsAt.toISOString()).toBe("2026-12-14T05:00:00.000Z");
      expect(range.endsAt.toISOString()).toBe("2026-12-21T05:00:00.000Z");
    }
  });

  it("calcula mes completo incluyendo febrero bisiesto y cambio de anio", () => {
    const dec = resolveMetricsRange("month", "2026-12-19", TZ);
    expect(dec.startDate).toBe("2026-12-01");
    expect(dec.endDate).toBe("2026-12-31");
    expect(dec.startsAt.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(dec.endsAt.toISOString()).toBe("2027-01-01T05:00:00.000Z");

    const leapFeb = resolveMetricsRange("month", "2028-02-10", TZ);
    expect(leapFeb.startDate).toBe("2028-02-01");
    expect(leapFeb.endDate).toBe("2028-02-29");
    expect(leapFeb.endDateExclusive).toBe("2028-03-01");
  });

  it("calcula anio completo en America/Guayaquil", () => {
    const year = resolveMetricsRange("year", "2026-07-04", TZ);
    expect(year.startDate).toBe("2026-01-01");
    expect(year.endDate).toBe("2026-12-31");
    expect(year.startsAt.toISOString()).toBe("2026-01-01T05:00:00.000Z");
    expect(year.endsAt.toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });
});

describe("computeMetrics (A6 / INC-17)", () => {
  it("calcula conteos, clientes distintos sin CANCELLED, recaudacion solo COMPLETED y ocupacion productiva", () => {
    const range = resolveMetricsRange("week", "2026-12-16", TZ);
    // 7 dias: 1 dia cerrado, 1 dia 09:00-13:00 (240 min), 5 dias base (540 min) = 2940 min/barbero
    // Con 2 barberos activos => 5880 min disponibles
    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [
        { date: "2026-12-20", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-19", closed: false, openTime: "09:00", closeTime: "13:00" },
      ],
      activeBarbersCount: 2,
      now: zonedDateTimeToUtc("2026-12-25", "12:00", TZ),
      appointments: [
        { clientId: "c1", status: "COMPLETED", durationMin: 30, priceCents: 1000 },
        { clientId: "c1", status: "COMPLETED", durationMin: 30, priceCents: 1250 },
        { clientId: "c2", status: "CONFIRMED", durationMin: 30, priceCents: 1500 },
        { clientId: "c3", status: "NO_SHOW", durationMin: 30, priceCents: 800 },
        { clientId: "c4", status: "CANCELLED", durationMin: 30, priceCents: 2000 },
      ],
    });

    expect(metrics.totalAppointments).toBe(5);
    expect(metrics.completedCount).toBe(2);
    expect(metrics.confirmedCount).toBe(1);
    expect(metrics.noShowCount).toBe(1);
    expect(metrics.cancelledCount).toBe(1);
    // c1 (duplicado), c2 y c3; c4 cancelada se excluye (A6)
    expect(metrics.distinctClients).toBe(3);
    // Solo COMPLETED suma recaudacion: 1000 + 1250
    expect(metrics.estimatedRevenueCents).toBe(2250);
    // F3: solo COMPLETED y CONFIRMED ocupan silla productiva (3 * 30 = 90 min; NO_SHOW y CANCELLED excluidos)
    expect(metrics.occupiedMinutes).toBe(90);
    expect(metrics.availableMinutes).toBe(5880);
    // round1(90 / 5880 * 100) = 1.5
    expect(metrics.occupancyPercent).toBe(1.5);
    expect(metrics.activeBarbersCount).toBe(2);
  });

  it("devuelve ocupacion 0 cuando no hay barberos activos y acota a 100% si los minutos exceden", () => {
    const range = resolveMetricsRange("week", "2026-12-16", TZ);
    const nowAfter = zonedDateTimeToUtc("2026-12-25", "12:00", TZ);

    const noBarbers = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 0,
      now: nowAfter,
      appointments: [{ clientId: "c1", status: "COMPLETED", durationMin: 30, priceCents: 800 }],
    });
    expect(noBarbers.availableMinutes).toBe(0);
    expect(noBarbers.occupancyPercent).toBe(0);

    // 6 dias cerrados, 1 dia con 1 hora (60 min) y 1 barbero => 60 min disponibles
    const capped = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [
        { date: "2026-12-14", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-15", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-16", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-17", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-18", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-19", closed: true, openTime: null, closeTime: null },
        { date: "2026-12-20", closed: false, openTime: "09:00", closeTime: "10:00" },
      ],
      activeBarbersCount: 1,
      now: nowAfter,
      appointments: [
        { clientId: "c1", status: "COMPLETED", durationMin: 60, priceCents: 1000 },
        { clientId: "c2", status: "CONFIRMED", durationMin: 30, priceCents: 1000 },
      ],
    });
    expect(capped.availableMinutes).toBe(60);
    expect(capped.occupiedMinutes).toBe(90);
    expect(capped.occupancyPercent).toBe(100);
  });

  it("desglosa appointment_services en topServices con fallback a service principal (DC-3 / P-03)", () => {
    const range = resolveMetricsRange("week", "2026-12-16", TZ);
    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      now: zonedDateTimeToUtc("2026-12-25", "12:00", TZ),
      appointments: [
        // Combo de dos servicios: ingreso total de la cita = 1300 (800 + 500)
        {
          clientId: "c1",
          serviceId: "svc-a",
          serviceName: "Corte",
          status: "COMPLETED",
          durationMin: 45,
          priceCents: 1300,
          items: [
            { serviceId: "svc-a", serviceName: "Corte", durationMin: 30, priceCents: 800 },
            { serviceId: "svc-b", serviceName: "Barba", durationMin: 15, priceCents: 500 },
          ],
        },
        // Cita heredada sin filas en appointment_services -> fallback a serviceId/priceCents
        {
          clientId: "c2",
          serviceId: "svc-a",
          serviceName: "Corte",
          status: "COMPLETED",
          durationMin: 30,
          priceCents: 1000,
          items: [],
        },
        // Cita cancelada con items no debe sumar en topServices
        {
          clientId: "c3",
          serviceId: "svc-b",
          serviceName: "Barba",
          status: "CANCELLED",
          durationMin: 15,
          priceCents: 500,
          items: [{ serviceId: "svc-b", serviceName: "Barba", durationMin: 15, priceCents: 500 }],
        },
      ],
    });

    expect(metrics.completedCount).toBe(2);
    expect(metrics.estimatedRevenueCents).toBe(2300);
    expect(metrics.topServices).toEqual([
      { serviceId: "svc-a", serviceName: "Corte", count: 2, revenueCents: 1800 },
      { serviceId: "svc-b", serviceName: "Barba", count: 1, revenueCents: 500 },
    ]);
  });
});

describe("Clarify F2 — paridad atRiskClients con ClientsPanel y teléfono para ADMIN", () => {
  it("isAtRiskClient exige ACTIVE + CLIENT + visita completada > 30d + sin cita futura", () => {
    const nowMs = Date.parse("2026-12-25T15:00:00.000Z");
    const oldMs = nowMs - AT_RISK_DAYS_MS - 60_000;
    const recentMs = nowMs - AT_RISK_DAYS_MS + 60_000;

    expect(
      isAtRiskClient({
        status: "ACTIVE",
        role: "CLIENT",
        hasCompleted: true,
        lastCompletedMs: oldMs,
        hasUpcoming: false,
        nowMs,
      }),
    ).toBe(true);

    expect(
      isAtRiskClient({
        status: "INACTIVE",
        role: "CLIENT",
        hasCompleted: true,
        lastCompletedMs: oldMs,
        hasUpcoming: false,
        nowMs,
      }),
    ).toBe(false);

    expect(
      isAtRiskClient({
        status: "ACTIVE",
        role: "BARBER",
        hasCompleted: true,
        lastCompletedMs: oldMs,
        hasUpcoming: false,
        nowMs,
      }),
    ).toBe(false);

    expect(
      isAtRiskClient({
        status: "ACTIVE",
        role: "CLIENT",
        hasCompleted: true,
        lastCompletedMs: oldMs,
        hasUpcoming: true,
        nowMs,
      }),
    ).toBe(false);

    expect(
      isAtRiskClient({
        status: "ACTIVE",
        role: "CLIENT",
        hasCompleted: true,
        lastCompletedMs: recentMs,
        hasUpcoming: false,
        nowMs,
      }),
    ).toBe(false);
  });

  it("filtra cuentas INACTIVE y roles no CLIENT en atRiskClients y expone clientPhone", () => {
    const range = resolveMetricsRange("month", "2026-12-25", TZ);
    const now = zonedDateTimeToUtc("2026-12-25", "12:00", TZ);
    const fortyDaysAgo = zonedDateTimeToUtc("2026-11-10", "10:00", TZ);
    const futureVisit = zonedDateTimeToUtc("2026-12-28", "10:00", TZ);

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now,
      timeZone: TZ,
      allClientHistory: [
        // Cliente activo elegible en riesgo (con teléfono)
        {
          clientId: "c-risk",
          clientName: "Luis Salazar",
          clientStatus: "ACTIVE",
          clientRole: "CLIENT",
          clientPhone: "+593991234567",
          status: "COMPLETED",
          startsAt: fortyDaysAgo,
        },
        // Cliente INACTIVE (no debe entrar en AT_RISK)
        {
          clientId: "c-inactive",
          clientName: "Ex Cliente",
          clientStatus: "INACTIVE",
          clientRole: "CLIENT",
          clientPhone: "+593990000001",
          status: "COMPLETED",
          startsAt: fortyDaysAgo,
        },
        // Barbero que reservó como cliente (rol BARBER no entra en ClientsPanel ni en AT_RISK)
        {
          clientId: "b-staff",
          clientName: "Barbero Interno",
          clientStatus: "ACTIVE",
          clientRole: "BARBER",
          clientPhone: "+593990000002",
          status: "COMPLETED",
          startsAt: fortyDaysAgo,
        },
        // Cliente con visita antigua pero con cita futura confirmada
        {
          clientId: "c-upcoming",
          clientName: "Con Reserva",
          clientStatus: "ACTIVE",
          clientRole: "CLIENT",
          clientPhone: "+593990000003",
          status: "COMPLETED",
          startsAt: fortyDaysAgo,
        },
        {
          clientId: "c-upcoming",
          clientName: "Con Reserva",
          clientStatus: "ACTIVE",
          clientRole: "CLIENT",
          clientPhone: "+593990000003",
          status: "CONFIRMED",
          startsAt: futureVisit,
        },
        // Fixture sin clientStatus/clientRole: asume ACTIVE/CLIENT para retrocompatibilidad
        {
          clientId: "c-legacy",
          clientName: "Legacy Sin Campos",
          status: "COMPLETED",
          startsAt: zonedDateTimeToUtc("2026-11-05", "10:00", TZ),
        },
      ],
    });

    expect(metrics.atRiskClientsCount).toBe(2);
    expect(metrics.atRiskClients).toEqual([
      {
        clientId: "c-legacy",
        clientName: "Legacy Sin Campos",
        lastVisitAt: zonedDateTimeToUtc("2026-11-05", "10:00", TZ).toISOString(),
        clientPhone: null,
      },
      {
        clientId: "c-risk",
        clientName: "Luis Salazar",
        lastVisitAt: fortyDaysAgo.toISOString(),
        clientPhone: "+593991234567",
      },
    ]);
  });
});

describe("Clarify F3 — ocupación honesta (tiempo transcurrido, bloqueos, sin NO_SHOW y barberos activos)", () => {
  it("acota availableMinutes a los días transcurridos, descuenta bloqueos y siembra barberos activos con 0 citas", () => {
    // Mes 2026-12 (31 días), pero hoy es 2026-12-02 => solo 2 días transcurridos (1 y 2 dic = 1080 min/barbero)
    const range = resolveMetricsRange("month", "2026-12-02", TZ);
    const now = zonedDateTimeToUtc("2026-12-02", "15:00", TZ);

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS, // 540 min/día
      exceptions: [],
      activeBarbersCount: 2,
      activeBarbers: [
        { id: "b1", name: "Mateo" },
        { id: "b2", name: "Sofía" },
      ],
      barberBlocks: [
        // Bloqueo de 120 min para b1 el 2026-12-01 (10:00–12:00)
        {
          barberId: "b1",
          startsAt: zonedDateTimeToUtc("2026-12-01", "10:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-01", "12:00", TZ),
        },
        // Bloqueo solapado 11:00–13:00 para b1 => fusión total 10:00–13:00 = 180 min
        {
          barberId: "b1",
          startsAt: zonedDateTimeToUtc("2026-12-01", "11:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-01", "13:00", TZ),
        },
        // Bloqueo futuro el 2026-12-10 (fuera de effectiveEndsAt) => 0 min descontados
        {
          barberId: "b2",
          startsAt: zonedDateTimeToUtc("2026-12-10", "09:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-10", "17:00", TZ),
        },
        // Bloqueo de un barbero histórico inactivo => no reduce availableMinutes del local
        {
          barberId: "b-old",
          startsAt: zonedDateTimeToUtc("2026-12-01", "08:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-01", "17:00", TZ),
        },
      ],
      appointments: [
        // b1: 180 min productivos (COMPLETED) + 60 min NO_SHOW (excluido de occupiedMinutes)
        {
          clientId: "c1",
          barberId: "b1",
          barberName: "Mateo",
          status: "COMPLETED",
          durationMin: 180,
          priceCents: 3000,
          startsAt: zonedDateTimeToUtc("2026-12-01", "08:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-01", "11:00", TZ),
        },
        {
          clientId: "c2",
          barberId: "b1",
          barberName: "Mateo",
          status: "NO_SHOW",
          durationMin: 60,
          priceCents: 1000,
          startsAt: zonedDateTimeToUtc("2026-12-02", "09:00", TZ),
        },
        // b-old (histórico inactivo): 90 min COMPLETED
        {
          clientId: "c3",
          barberId: "b-old",
          barberName: "Barbero Antiguo",
          status: "COMPLETED",
          durationMin: 90,
          priceCents: 1500,
          startsAt: zonedDateTimeToUtc("2026-12-02", "10:00", TZ),
        },
      ],
      now,
      timeZone: TZ,
    });

    // 2 días * 540 = 1080 min/barbero.
    // b1 disponible = 1080 - 180 = 900; b2 disponible = 1080 => total local = 1980.
    expect(metrics.availableMinutes).toBe(1980);
    // Productivos: 180 (b1) + 90 (b-old) = 270 (NO_SHOW excluido)
    expect(metrics.occupiedMinutes).toBe(270);
    // distinctClients sigue incluyendo NO_SHOW (c1, c2, c3)
    expect(metrics.distinctClients).toBe(3);
    expect(metrics.occupancyPercent).toBe(13.6); // round1(270 / 1980 * 100)

    // Todos los activos (incluida Sofía con 0 citas) y el histórico con active: false
    expect(metrics.barberPerformance).toEqual([
      {
        barberId: "b1",
        barberName: "Mateo",
        completedCount: 1,
        noShowCount: 1,
        revenueCents: 3000,
        occupancyPercent: 20, // 180 / 900
        active: true,
      },
      {
        barberId: "b-old",
        barberName: "Barbero Antiguo",
        completedCount: 1,
        noShowCount: 0,
        revenueCents: 1500,
        occupancyPercent: 16.7, // 90 / (1080 - 540) = 90 / 540 = 16.7%
        active: false,
      },
      {
        barberId: "b2",
        barberName: "Sofía",
        completedCount: 0,
        noShowCount: 0,
        revenueCents: 0,
        occupancyPercent: 0,
        active: true,
      },
    ]);
  });
});

describe("Clarify F5 — citas pendientes de cierre (CONFIRMED vencidas)", () => {
  it("contabiliza pendingCloseCount y pendingCloseRevenueCents solo para CONFIRMED con endsAt <= now", () => {
    const range = resolveMetricsRange("week", "2026-12-16", TZ);
    const now = zonedDateTimeToUtc("2026-12-16", "11:00", TZ);

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      now,
      timeZone: TZ,
      appointments: [
        // Ya terminó (09:00–09:30 <= 11:00) -> pendiente de cierre
        {
          clientId: "c1",
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 1200,
          startsAt: zonedDateTimeToUtc("2026-12-16", "09:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-16", "09:30", TZ),
        },
        // Termina exactamente en now (10:30–11:00 <= 11:00) -> pendiente de cierre
        {
          clientId: "c2",
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 800,
          startsAt: zonedDateTimeToUtc("2026-12-16", "10:30", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-16", "11:00", TZ),
        },
        // En curso (10:45–11:15, endsAt > now) -> NO pendiente todavía
        {
          clientId: "c3",
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 1500,
          startsAt: zonedDateTimeToUtc("2026-12-16", "10:45", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-16", "11:15", TZ),
        },
        // Futura (14:00–14:30) -> projectedRevenueCents, NO pendingClose
        {
          clientId: "c4",
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 2000,
          startsAt: zonedDateTimeToUtc("2026-12-16", "14:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-16", "14:30", TZ),
        },
        // Ya cerrada (COMPLETED) en el pasado -> NO pendingClose
        {
          clientId: "c5",
          status: "COMPLETED",
          durationMin: 30,
          priceCents: 1000,
          startsAt: zonedDateTimeToUtc("2026-12-15", "09:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-15", "09:30", TZ),
        },
      ],
    });

    expect(metrics.pendingCloseCount).toBe(2);
    expect(metrics.pendingCloseRevenueCents).toBe(2000);
    expect(metrics.projectedRevenueCents).toBe(2000);
    expect(metrics.estimatedRevenueCents).toBe(1000);
  });
});

describe("Clarify F6 — clientes recurrentes en periodos anuales/largos", () => {
  it("clasifica como recurrente a quien vino >=2 veces dentro del periodo aunque su primera visita fuera en el mismo año", () => {
    const range = resolveMetricsRange("year", "2026-07-01", TZ);
    const now = zonedDateTimeToUtc("2026-12-31", "20:00", TZ);

    const history = [
      // c-repeat-same-year: primera visita en enero 2026 y regresó en marzo 2026 => recurrente
      {
        clientId: "c-repeat-same-year",
        clientName: "Ana",
        status: "COMPLETED" as const,
        startsAt: zonedDateTimeToUtc("2026-01-10", "10:00", TZ),
      },
      {
        clientId: "c-repeat-same-year",
        clientName: "Ana",
        status: "COMPLETED" as const,
        startsAt: zonedDateTimeToUtc("2026-03-15", "10:00", TZ),
      },
      // c-new-once: primera visita en 2026 (y otra cancelada no cuenta) => nuevo
      {
        clientId: "c-new-once",
        clientName: "Beto",
        status: "COMPLETED" as const,
        startsAt: zonedDateTimeToUtc("2026-05-01", "10:00", TZ),
      },
      {
        clientId: "c-new-once",
        clientName: "Beto",
        status: "CANCELLED" as const,
        startsAt: zonedDateTimeToUtc("2026-06-01", "10:00", TZ),
      },
      // c-prior-year: vino en 2025 y una vez en 2026 => recurrente
      {
        clientId: "c-prior-year",
        clientName: "Carlos",
        status: "COMPLETED" as const,
        startsAt: zonedDateTimeToUtc("2025-11-20", "10:00", TZ),
      },
      {
        clientId: "c-prior-year",
        clientName: "Carlos",
        status: "COMPLETED" as const,
        startsAt: zonedDateTimeToUtc("2026-02-14", "10:00", TZ),
      },
    ];

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      now,
      timeZone: TZ,
      appointments: [
        { clientId: "c-repeat-same-year", status: "COMPLETED", durationMin: 30, priceCents: 1000 },
        { clientId: "c-repeat-same-year", status: "COMPLETED", durationMin: 30, priceCents: 1000 },
        { clientId: "c-new-once", status: "COMPLETED", durationMin: 30, priceCents: 1000 },
        { clientId: "c-new-once", status: "CANCELLED", durationMin: 30, priceCents: 1000 },
        { clientId: "c-prior-year", status: "COMPLETED", durationMin: 30, priceCents: 1000 },
      ],
      allClientHistory: history,
    });

    expect(metrics.distinctClients).toBe(3);
    expect(metrics.newClientsCount).toBe(1);
    expect(metrics.returningClientsCount).toBe(2);
  });
});

describe("Clarify F7 — comparación justa en periodos parciales", () => {
  it("recorta la ventana del periodo anterior y genera etiqueta concisa en mes, semana y año en curso", () => {
    // Mes parcial: 25 dic 2026 -> compara contra 1–25 nov 2026
    const decRange = resolveMetricsRange("month", "2026-12-25", TZ);
    const decComp = resolvePreviousComparisonRange(
      decRange,
      zonedDateTimeToUtc("2026-12-25", "10:00", TZ),
      TZ,
    );
    expect(decComp.isPartialPeriod).toBe(true);
    expect(decComp.startDate).toBe("2026-11-01");
    expect(decComp.endDate).toBe("2026-11-25");
    expect(decComp.endDateExclusive).toBe("2026-11-26");
    expect(decComp.compareLabel).toBe("vs. 1–25 nov");

    // Acote contra mes anterior más corto: 30 mar 2026 -> febrero 2026 solo tiene 28 días
    const marRange = resolveMetricsRange("month", "2026-03-30", TZ);
    const marComp = resolvePreviousComparisonRange(
      marRange,
      zonedDateTimeToUtc("2026-03-30", "10:00", TZ),
      TZ,
    );
    expect(marComp.isPartialPeriod).toBe(true);
    expect(marComp.startDate).toBe("2026-02-01");
    expect(marComp.endDate).toBe("2026-02-28");
    expect(marComp.endDateExclusive).toBe("2026-03-01");
    expect(marComp.compareLabel).toBe("vs. 1–28 feb");

    // Semana cruzando mes: semana del 2026-12-07..13, hoy miércoles 2026-12-09 (3 días)
    // Semana anterior: 2026-11-30..2026-12-06 -> 3 días = 30 nov – 2 dic
    const weekRange = resolveMetricsRange("week", "2026-12-09", TZ);
    const weekComp = resolvePreviousComparisonRange(
      weekRange,
      zonedDateTimeToUtc("2026-12-09", "10:00", TZ),
      TZ,
    );
    expect(weekComp.isPartialPeriod).toBe(true);
    expect(weekComp.startDate).toBe("2026-11-30");
    expect(weekComp.endDate).toBe("2026-12-02");
    expect(weekComp.compareLabel).toBe("vs. 30 nov–2 dic");

    // Año parcial: 2026-04-15 -> 1 ene – 15 abr 2025
    const yearRange = resolveMetricsRange("year", "2026-04-15", TZ);
    const yearComp = resolvePreviousComparisonRange(
      yearRange,
      zonedDateTimeToUtc("2026-04-15", "10:00", TZ),
      TZ,
    );
    expect(yearComp.isPartialPeriod).toBe(true);
    expect(yearComp.startDate).toBe("2025-01-01");
    expect(yearComp.endDate).toBe("2025-04-15");
    expect(yearComp.compareLabel).toBe("vs. 1 ene–15 abr 2025");

    // Periodo cerrado (hoy en el último día o posterior) -> isPartialPeriod: false y sin compareLabel
    const closedComp = resolvePreviousComparisonRange(
      decRange,
      zonedDateTimeToUtc("2026-12-31", "10:00", TZ),
      TZ,
    );
    expect(closedComp.isPartialPeriod).toBe(false);
    expect(closedComp.compareLabel).toBeUndefined();

    // Propagación en computeMetrics
    const partialMetrics = computeMetrics({
      range: decRange,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2026-12-25", "10:00", TZ),
      timeZone: TZ,
    });
    expect(partialMetrics.isPartialPeriod).toBe(true);
    expect(partialMetrics.previousCompareLabel).toBe("vs. 1–25 nov");
  });
});

describe("Clarify F11 — rangos reales de días en serie mensual y marca isFuture", () => {
  it("etiqueta tramos reales en meses de 31, 30, 29 (bisiesto) y 28 días y marca buckets futuros", () => {
    // Diciembre (31 días), hoy es 2026-12-25 => bucket 29–31 es futuro
    const decMetrics = computeMetrics({
      range: resolveMetricsRange("month", "2026-12-25", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2026-12-25", "12:00", TZ),
      timeZone: TZ,
    });
    expect(decMetrics.series.map((s) => ({ label: s.label, isFuture: s.isFuture }))).toEqual([
      { label: "1–7", isFuture: false },
      { label: "8–14", isFuture: false },
      { label: "15–21", isFuture: false },
      { label: "22–28", isFuture: false },
      { label: "29–31", isFuture: true },
    ]);

    // Noviembre (30 días), en pasado => ninguno futuro
    const novMetrics = computeMetrics({
      range: resolveMetricsRange("month", "2026-11-10", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2026-12-25", "12:00", TZ),
      timeZone: TZ,
    });
    expect(novMetrics.series.map((s) => s.label)).toEqual([
      "1–7",
      "8–14",
      "15–21",
      "22–28",
      "29–30",
    ]);
    expect(novMetrics.series.every((s) => s.isFuture === false)).toBe(true);

    // Febrero bisiesto 2028 (29 días) => quinto bucket "29"
    const leapFeb = computeMetrics({
      range: resolveMetricsRange("month", "2028-02-10", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2028-03-01", "12:00", TZ),
      timeZone: TZ,
    });
    expect(leapFeb.series.map((s) => s.label)).toEqual(["1–7", "8–14", "15–21", "22–28", "29"]);

    // Febrero no bisiesto 2026 (28 días) => 4 buckets
    const regularFeb = computeMetrics({
      range: resolveMetricsRange("month", "2026-02-10", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2026-03-01", "12:00", TZ),
      timeZone: TZ,
    });
    expect(regularFeb.series.map((s) => s.label)).toEqual(["1–7", "8–14", "15–21", "22–28"]);
  });

  it("marca isFuture correctamente en vista semanal y anual", () => {
    // Semana 2026-12-14 (Lun) a 2026-12-20 (Dom), hoy miércoles 2026-12-16
    const weekMetrics = computeMetrics({
      range: resolveMetricsRange("week", "2026-12-16", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2026-12-16", "10:00", TZ),
      timeZone: TZ,
    });
    expect(weekMetrics.series.map((s) => s.isFuture)).toEqual([
      false, // Lun 14
      false, // Mar 15
      false, // Mié 16 (hoy)
      true, // Jue 17
      true, // Vie 18
      true, // Sáb 19
      true, // Dom 20
    ]);

    // Año 2026, hoy 2026-04-10 => Ene..Abr false, May..Dic true
    const yearMetrics = computeMetrics({
      range: resolveMetricsRange("year", "2026-04-10", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now: zonedDateTimeToUtc("2026-04-10", "10:00", TZ),
      timeZone: TZ,
    });
    expect(yearMetrics.series.map((s) => s.isFuture)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });
});

describe("Fase B — Cierre de hoy y comisiones reales de barberos", () => {
  it("calcula todayClosing cuando hoy está dentro del rango y calcula comisiones por barbero", () => {
    const range = resolveMetricsRange("month", "2026-12-25", TZ);
    const now = zonedDateTimeToUtc("2026-12-25", "13:00", TZ);

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 2,
      activeBarbers: [
        { id: "b-1", name: "Barbero Uno" },
        { id: "b-2", name: "Barbero Dos" },
      ],
      barberCommissions: {
        "b-1": 50,
        "b-2": null,
      },
      appointments: [
        // Hoy: completada (cobrada)
        {
          clientId: "c-1",
          barberId: "b-1",
          barberName: "Barbero Uno",
          startsAt: zonedDateTimeToUtc("2026-12-25", "09:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-25", "09:30", TZ),
          status: "COMPLETED",
          durationMin: 30,
          priceCents: 1_500,
        },
        // Hoy: confirmada vencida (por cerrar)
        {
          clientId: "c-2",
          barberId: "b-1",
          barberName: "Barbero Uno",
          startsAt: zonedDateTimeToUtc("2026-12-25", "11:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-25", "11:30", TZ),
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 1_200,
        },
        // Hoy: confirmada futura (por atender)
        {
          clientId: "c-3",
          barberId: "b-2",
          barberName: "Barbero Dos",
          startsAt: zonedDateTimeToUtc("2026-12-25", "15:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-25", "15:30", TZ),
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 1_000,
        },
        // Hoy: no-show
        {
          clientId: "c-4",
          barberId: "b-1",
          barberName: "Barbero Uno",
          startsAt: zonedDateTimeToUtc("2026-12-25", "10:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-25", "10:30", TZ),
          status: "NO_SHOW",
          durationMin: 30,
          priceCents: 800,
        },
        // Otro día del mes (no entra en todayClosing, sí en comisión mensual)
        {
          clientId: "c-5",
          barberId: "b-1",
          barberName: "Barbero Uno",
          startsAt: zonedDateTimeToUtc("2026-12-10", "10:00", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-10", "10:30", TZ),
          status: "COMPLETED",
          durationMin: 30,
          priceCents: 2_500,
        },
      ],
      now,
      timeZone: TZ,
    });

    expect(metrics.todayClosing).toEqual({
      date: "2026-12-25",
      collectedCents: 1_500,
      completedCount: 1,
      pendingCloseCount: 1,
      pendingCloseCents: 1_200,
      upcomingCount: 1,
      upcomingCents: 1_000,
      noShowCount: 1,
      noShowCents: 800,
    });

    const b1 = metrics.barberPerformance.find((b) => b.barberId === "b-1");
    const b2 = metrics.barberPerformance.find((b) => b.barberId === "b-2");
    expect(b1?.revenueCents).toBe(4_000);
    expect(b1?.commissionPercent).toBe(50);
    expect(b1?.estimatedCommissionCents).toBe(2_000);
    expect(b2?.commissionPercent).toBeNull();
    expect(b2?.estimatedCommissionCents).toBeNull();

    // Rango pasado no debe emitir todayClosing
    const pastMetrics = computeMetrics({
      range: resolveMetricsRange("month", "2026-11-15", TZ),
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 1,
      appointments: [],
      now,
      timeZone: TZ,
    });
    expect(pastMetrics.todayClosing).toBeUndefined();
  });
});

describe("Fase C — Mapa de horas pico y huecos muertos (demandHeatmap)", () => {
  it("agrupa citas COMPLETED y CONFIRMED por día y hora en America/Guayaquil, detalla clientes por franja e ignora CANCELLED/NO_SHOW", () => {
    const range = resolveMetricsRange("month", "2026-12-25", TZ);
    const now = zonedDateTimeToUtc("2026-12-25", "13:00", TZ);

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS, // 08:00..17:00 => horas 8..16
      exceptions: [],
      activeBarbersCount: 2,
      appointments: [
        // Sábado 2026-12-12 a las 10:00 EC y Sábado 2026-12-19 a las 10:15 EC (mismo cliente: 2 visitas)
        {
          clientId: "c-1",
          clientName: "Carlos Vera",
          barberName: "Mateo",
          serviceName: "Corte clásico",
          startsAt: zonedDateTimeToUtc("2026-12-12", "10:00", TZ),
          status: "COMPLETED",
          durationMin: 30,
          priceCents: 1_000,
        },
        {
          clientId: "c-1",
          clientName: "Carlos Vera",
          barberName: "Mateo",
          items: [
            { serviceId: "s-1", serviceName: "Corte", durationMin: 30, priceCents: 1_000 },
            { serviceId: "s-2", serviceName: "Barba", durationMin: 20, priceCents: 700 },
          ],
          startsAt: zonedDateTimeToUtc("2026-12-19", "10:15", TZ),
          status: "COMPLETED",
          durationMin: 50,
          priceCents: 1_700,
        },
        // Sábado 2026-12-12 a las 10:30 EC (otro cliente en la misma franja -> 3 citas totales)
        {
          clientId: "c-2",
          clientName: "Luis Paredes",
          barberName: "Diego",
          serviceName: "Fade",
          startsAt: zonedDateTimeToUtc("2026-12-12", "10:30", TZ),
          status: "CONFIRMED",
          durationMin: 30,
          priceCents: 1_000,
        },
        // Martes 2026-12-15 a las 09:00 EC (1 cita)
        {
          clientId: "c-3",
          clientName: "Ana Ruiz",
          barberName: "Mateo",
          serviceName: "Corte clásico",
          startsAt: zonedDateTimeToUtc("2026-12-15", "09:00", TZ),
          status: "COMPLETED",
          durationMin: 30,
          priceCents: 1_000,
        },
        // Cancelada y no-show en lunes 08:00 EC (no deben sumar demanda ni aparecer en clientes)
        {
          clientId: "c-4",
          clientName: "Cancelado",
          startsAt: zonedDateTimeToUtc("2026-12-14", "08:00", TZ),
          status: "CANCELLED",
          durationMin: 30,
          priceCents: 1_000,
        },
        {
          clientId: "c-5",
          clientName: "No Show",
          startsAt: zonedDateTimeToUtc("2026-12-14", "08:30", TZ),
          status: "NO_SHOW",
          durationMin: 30,
          priceCents: 1_000,
        },
      ],
      now,
      timeZone: TZ,
    });

    const heatmap = metrics.demandHeatmap!;
    expect(heatmap.days).toEqual([1, 2, 3, 4, 5, 6]);
    expect(heatmap.hours).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(heatmap.maxCount).toBe(3);
    expect(heatmap.peakCell).toEqual({
      dayOfWeek: 6,
      hour: 10,
      count: 3,
      totalClientsCount: 2,
      clients: [
        {
          clientId: "c-1",
          clientName: "Carlos Vera",
          visitsCount: 2,
          lastStartsAt: zonedDateTimeToUtc("2026-12-19", "10:15", TZ).toISOString(),
          lastServiceName: "Corte + Barba",
          lastBarberName: "Mateo",
        },
        {
          clientId: "c-2",
          clientName: "Luis Paredes",
          visitsCount: 1,
          lastStartsAt: zonedDateTimeToUtc("2026-12-12", "10:30", TZ).toISOString(),
          lastServiceName: "Fade",
          lastBarberName: "Diego",
        },
      ],
    });
    expect(heatmap.quietCell).toEqual({ dayOfWeek: 1, hour: 8, count: 0 });
    expect(heatmap.cells.find((c) => c.dayOfWeek === 2 && c.hour === 9)?.clients).toEqual([
      {
        clientId: "c-3",
        clientName: "Ana Ruiz",
        visitsCount: 1,
        lastStartsAt: zonedDateTimeToUtc("2026-12-15", "09:00", TZ).toISOString(),
        lastServiceName: "Corte clásico",
        lastBarberName: "Mateo",
      },
    ]);
    expect(heatmap.cells.find((c) => c.dayOfWeek === 1 && c.hour === 8)?.clients).toBeUndefined();
  });

  it("expande el rango horario para incluir excepciones de calendario y citas después del cierre base", () => {
    const range = resolveMetricsRange("week", "2026-12-16", TZ);
    const now = zonedDateTimeToUtc("2026-12-16", "13:00", TZ);

    const metrics = computeMetrics({
      range,
      businessHours: BASE_HOURS, // 08:00..17:00
      exceptions: [
        // Jueves con horario extendido hasta las 19:00
        { date: "2026-12-17", closed: false, openTime: "08:00", closeTime: "19:00" },
      ],
      activeBarbersCount: 1,
      appointments: [
        // Cita nocturna el viernes a las 19:30–20:15 (debe incluir 19 y 20, sin descartarse)
        {
          clientId: "c-late",
          clientName: "Pedro Nocturno",
          barberName: "Mateo",
          serviceName: "Corte clásico",
          startsAt: zonedDateTimeToUtc("2026-12-18", "19:30", TZ),
          endsAt: zonedDateTimeToUtc("2026-12-18", "20:15", TZ),
          status: "CONFIRMED",
          durationMin: 45,
          priceCents: 1_200,
        },
      ],
      now,
      timeZone: TZ,
    });

    const heatmap = metrics.demandHeatmap!;
    // Cubre desde 08:00 hasta las 21:00 (horas 8..20)
    expect(heatmap.hours[0]).toBe(8);
    expect(heatmap.hours[heatmap.hours.length - 1]).toBe(20);
    const friday19 = heatmap.cells.find((c) => c.dayOfWeek === 5 && c.hour === 19);
    expect(friday19?.count).toBe(1);
    expect(friday19?.clients?.[0]?.clientName).toBe("Pedro Nocturno");
  });
});
