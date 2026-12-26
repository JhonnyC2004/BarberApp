import { describe, expect, it } from "vitest";
import { computeMetrics, resolveMetricsRange } from "./metrics.js";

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
  it("calcula conteos, clientes distintos sin CANCELLED, recaudacion solo COMPLETED y ocupacion", () => {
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
    // c1 (duplicado), c2 y c3; c4 cancelada se excluye
    expect(metrics.distinctClients).toBe(3);
    // Solo COMPLETED suma recaudacion: 1000 + 1250
    expect(metrics.estimatedRevenueCents).toBe(2250);
    // 4 citas no canceladas * 30 min = 120 min
    expect(metrics.occupiedMinutes).toBe(120);
    expect(metrics.availableMinutes).toBe(5880);
    // round1(120 / 5880 * 100) = 2.0
    expect(metrics.occupancyPercent).toBe(2);
    expect(metrics.activeBarbersCount).toBe(2);
  });

  it("devuelve ocupacion 0 cuando no hay barberos activos y acota a 100% si los minutos exceden", () => {
    const range = resolveMetricsRange("week", "2026-12-16", TZ);

    const noBarbers = computeMetrics({
      range,
      businessHours: BASE_HOURS,
      exceptions: [],
      activeBarbersCount: 0,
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
