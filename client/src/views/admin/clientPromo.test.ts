import { describe, expect, it } from "vitest";
import type { AdminClientSummaryDto } from "../../../../shared/contracts";
import {
  buildClientPromoTemplates,
  buildRecommendedWhatsAppUrl,
  formatClientCadenceLabel,
  recommendPromoKind,
  sanitizeWhatsAppDigits,
} from "./clientPromo";

function makeClientSummary(overrides: Partial<AdminClientSummaryDto> = {}): AdminClientSummaryDto {
  return {
    id: "c-1",
    username: "carlos",
    name: "Carlos Mendoza",
    phone: "+593 99-123-4567",
    status: "ACTIVE",
    completedCount: 5,
    cancelledCount: 0,
    noShowCount: 0,
    totalSpentCents: 6_000,
    lastVisitAt: "2026-12-01T15:00:00.000Z",
    hasUpcomingAppointment: false,
    tag: "FREQUENT",
    avgDaysBetweenVisits: 15,
    daysSinceLastVisit: 24,
    isOverdueByCadence: false,
    avgTicketCents: 1_200,
    favoriteServiceName: "Corte clásico",
    favoriteServiceSharePercent: 80,
    preferredBarberId: "b-1",
    preferredBarberName: "Barbero Uno",
    preferredSlotLabel: "Sábados por la mañana",
    isSingleServiceCandidate: false,
    isSecondVisitCandidate: false,
    reliabilityCancelPercent: 0,
    reliabilityNoShowPercent: 0,
    ...overrides,
  };
}

describe("clientPromo (Fase A — plantillas WhatsApp y cadencia)", () => {
  it("sanitiza teléfonos para wa.me y rechaza valores inválidos", () => {
    expect(sanitizeWhatsAppDigits("+593 99-123-4567")).toBe("593991234567");
    expect(sanitizeWhatsAppDigits("123")).toBeNull();
    expect(sanitizeWhatsAppDigits(null)).toBeNull();
  });

  it("recomienda la plantilla correcta según segmento y oportunidad", () => {
    expect(
      recommendPromoKind(makeClientSummary({ tag: "AT_RISK", isOverdueByCadence: true })),
    ).toBe("REACTIVATION");
    expect(
      recommendPromoKind(makeClientSummary({ tag: "NEW", isSecondVisitCandidate: true })),
    ).toBe("SECOND_VISIT");
    expect(
      recommendPromoKind(makeClientSummary({ tag: "REGULAR", isSingleServiceCandidate: true })),
    ).toBe("COMBO");
    expect(recommendPromoKind(makeClientSummary({ tag: "VIP" }))).toBe("VIP");
  });

  it("genera 4 plantillas con texto personalizado y enlace wa.me seguro", () => {
    const client = makeClientSummary({
      tag: "AT_RISK",
      isOverdueByCadence: true,
      daysSinceLastVisit: 26,
    });
    const templates = buildClientPromoTemplates(client, "Barbería Clásica");

    expect(templates).toHaveLength(4);
    const reactivation = templates.find((t) => t.kind === "REACTIVATION");
    expect(reactivation?.recommended).toBe(true);
    expect(reactivation?.message).toContain("Carlos");
    expect(reactivation?.message).toContain("26 días");
    expect(reactivation?.message).toContain("Barbería Clásica");
    expect(reactivation?.message).toContain("Corte clásico");
    expect(reactivation?.waUrl).toMatch(/^https:\/\/wa\.me\/593991234567\?text=/);

    const directUrl = buildRecommendedWhatsAppUrl(client, "Barbería Clásica");
    expect(directUrl).toBe(reactivation?.waUrl);
  });

  it("formatea etiquetas de cadencia personal y casos sin visitas", () => {
    expect(
      formatClientCadenceLabel(
        makeClientSummary({ avgDaysBetweenVisits: 18, daysSinceLastVisit: 26 }),
      ),
    ).toBe("Cada 18 d · hace 26 d");
    expect(
      formatClientCadenceLabel(
        makeClientSummary({ avgDaysBetweenVisits: null, daysSinceLastVisit: 0 }),
      ),
    ).toBe("Última visita hoy");
    expect(
      formatClientCadenceLabel(
        makeClientSummary({ avgDaysBetweenVisits: null, daysSinceLastVisit: null }),
      ),
    ).toBeNull();
  });
});
