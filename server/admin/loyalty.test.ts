import { describe, expect, it } from "vitest";
import { buildClientLoyaltySummary, type LoyaltyClientAccount } from "./loyalty.js";

const TZ = "America/Guayaquil";

function makeClient(overrides: Partial<LoyaltyClientAccount> = {}): LoyaltyClientAccount {
  return {
    id: "client-1",
    username: "carlos",
    name: "Carlos Mendoza",
    phone: "+593 99-123-4567",
    status: "ACTIVE",
    ...overrides,
  };
}

describe("buildClientLoyaltySummary (Fase A — fidelización accionable)", () => {
  it("detecta pérdida por cadencia personal (> 1.3x) aunque no hayan pasado 30 días", () => {
    // Cliente que viene cada 12 días (1 nov, 13 nov, 25 nov) y hoy es 13 dic (hace 18 días > 15.6 d)
    const nowMs = Date.parse("2026-12-13T15:00:00.000Z");
    const summary = buildClientLoyaltySummary(
      makeClient(),
      [
        {
          status: "COMPLETED",
          startsAt: new Date("2026-11-01T15:00:00.000Z"),
          priceCents: 1_200,
          barberId: "b-1",
          barberName: "Barbero Uno",
          serviceName: "Arreglo de barba",
          serviceCount: 1,
        },
        {
          status: "COMPLETED",
          startsAt: new Date("2026-11-13T15:00:00.000Z"),
          priceCents: 1_200,
          barberId: "b-1",
          barberName: "Barbero Uno",
          serviceName: "Arreglo de barba",
          serviceCount: 1,
        },
        {
          status: "COMPLETED",
          startsAt: new Date("2026-11-25T15:00:00.000Z"),
          priceCents: 1_200,
          barberId: "b-1",
          barberName: "Barbero Uno",
          serviceName: "Arreglo de barba",
          serviceCount: 1,
        },
      ],
      nowMs,
      TZ,
    );

    expect(summary.avgDaysBetweenVisits).toBe(12);
    expect(summary.daysSinceLastVisit).toBe(18);
    expect(summary.isOverdueByCadence).toBe(true);
    expect(summary.tag).toBe("AT_RISK");
    expect(summary.isSingleServiceCandidate).toBe(true);
    expect(summary.isSecondVisitCandidate).toBe(false);
    expect(summary.avgTicketCents).toBe(1_200);
    expect(summary.favoriteServiceName).toBe("Arreglo de barba");
    expect(summary.favoriteServiceSharePercent).toBe(100);
    expect(summary.preferredBarberName).toBe("Barbero Uno");
  });

  it("despeja AT_RISK si tiene cita futura confirmada y calcula horario favorito en America/Guayaquil", () => {
    // 2026-12-05T15:00Z = sábado 10:00 en America/Guayaquil ("Sábados por la mañana")
    const nowMs = Date.parse("2026-12-30T15:00:00.000Z");
    const summary = buildClientLoyaltySummary(
      makeClient(),
      [
        {
          status: "COMPLETED",
          startsAt: new Date("2026-10-10T15:00:00.000Z"), // sábado 10:00 EC
          priceCents: 1_500,
          barberId: "b-2",
          barberName: "Barbero Dos",
          serviceName: "Corte clásico + Barba",
          serviceCount: 2,
        },
        {
          status: "COMPLETED",
          startsAt: new Date("2026-10-31T15:30:00.000Z"), // sábado 10:30 EC
          priceCents: 1_500,
          barberId: "b-2",
          barberName: "Barbero Dos",
          serviceName: "Corte clásico + Barba",
          serviceCount: 2,
        },
        {
          status: "COMPLETED",
          startsAt: new Date("2026-11-21T16:00:00.000Z"), // sábado 11:00 EC
          priceCents: 1_000,
          barberId: "b-1",
          barberName: "Barbero Uno",
          serviceName: "Corte clásico",
          serviceCount: 1,
        },
        {
          status: "COMPLETED",
          startsAt: new Date("2026-12-05T15:00:00.000Z"), // sábado 10:00 EC
          priceCents: 1_500,
          barberId: "b-2",
          barberName: "Barbero Dos",
          serviceName: "Corte clásico + Barba",
          serviceCount: 2,
        },
        {
          status: "CONFIRMED",
          startsAt: new Date("2027-01-02T15:00:00.000Z"),
          priceCents: 1_500,
          barberId: "b-2",
          barberName: "Barbero Dos",
          serviceName: "Corte clásico + Barba",
          serviceCount: 2,
        },
        {
          status: "NO_SHOW",
          startsAt: new Date("2026-09-10T15:00:00.000Z"),
          priceCents: 1_000,
        },
      ],
      nowMs,
      TZ,
    );

    expect(summary.hasUpcomingAppointment).toBe(true);
    expect(summary.isOverdueByCadence).toBe(false);
    expect(summary.tag).toBe("FREQUENT");
    expect(summary.favoriteServiceName).toBe("Corte clásico + Barba");
    expect(summary.favoriteServiceSharePercent).toBe(75);
    expect(summary.preferredBarberName).toBe("Barbero Dos");
    expect(summary.preferredSlotLabel).toBe("Sábados por la mañana");
    expect(summary.isSingleServiceCandidate).toBe(false);
    expect(summary.reliabilityNoShowPercent).toBe(20);
    expect(summary.reliabilityCancelPercent).toBe(0);
  });

  it("identifica oportunidad de segunda visita (1 visita <= 45 días sin cita próxima) y excluye INACTIVE", () => {
    const nowMs = Date.parse("2026-12-20T15:00:00.000Z");

    const oneVisit = buildClientLoyaltySummary(
      makeClient(),
      [
        {
          status: "COMPLETED",
          startsAt: new Date("2026-12-01T20:00:00.000Z"), // martes 15:00 EC -> tarde
          priceCents: 800,
          barberId: "b-1",
          barberName: "Barbero Uno",
          serviceName: "Corte clásico",
          serviceCount: 1,
        },
      ],
      nowMs,
      TZ,
    );

    expect(oneVisit.avgDaysBetweenVisits).toBeNull();
    expect(oneVisit.daysSinceLastVisit).toBe(18);
    expect(oneVisit.isOverdueByCadence).toBe(false);
    expect(oneVisit.tag).toBe("NEW");
    expect(oneVisit.isSecondVisitCandidate).toBe(true);
    expect(oneVisit.isSingleServiceCandidate).toBe(false);
    expect(oneVisit.preferredSlotLabel).toBe("Martes por la tarde");

    const inactive = buildClientLoyaltySummary(
      makeClient({ status: "INACTIVE" }),
      [
        {
          status: "COMPLETED",
          startsAt: new Date("2026-12-01T20:00:00.000Z"),
          priceCents: 800,
          serviceCount: 1,
        },
      ],
      nowMs,
      TZ,
    );

    expect(inactive.tag).toBe("INACTIVE");
    expect(inactive.isOverdueByCadence).toBe(false);
    expect(inactive.isSecondVisitCandidate).toBe(false);
    expect(inactive.isSingleServiceCandidate).toBe(false);
  });
});
