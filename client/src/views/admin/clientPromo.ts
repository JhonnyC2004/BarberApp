import type { AdminClientSummaryDto } from "../../../../shared/contracts";
import { firstNameOf } from "../../booking";

export type PromoTemplateKind = "REACTIVATION" | "COMBO" | "SECOND_VISIT" | "VIP";

export interface ClientPromoTemplate {
  kind: PromoTemplateKind;
  title: string;
  subtitle: string;
  message: string;
  recommended: boolean;
  waUrl: string | null;
}

/** Extrae solo dígitos válidos para `wa.me` (7..15 dígitos); nunca registra teléfonos en logs. */
export function sanitizeWhatsAppDigits(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? digits : null;
}

/** Selecciona la plantilla comercial más relevante según el estado y consumo del cliente. */
export function recommendPromoKind(client: AdminClientSummaryDto): PromoTemplateKind {
  if (client.tag === "AT_RISK" || client.isOverdueByCadence) {
    return "REACTIVATION";
  }
  if (client.isSecondVisitCandidate) {
    return "SECOND_VISIT";
  }
  if (client.isSingleServiceCandidate) {
    return "COMBO";
  }
  if (client.tag === "VIP" || client.tag === "FREQUENT") {
    return "VIP";
  }
  return "SECOND_VISIT";
}

/** Etiqueta compacta de cadencia personal para la fila y ficha del cliente. */
export function formatClientCadenceLabel(client: AdminClientSummaryDto): string | null {
  if (client.daysSinceLastVisit === null) {
    return null;
  }
  const ago =
    client.daysSinceLastVisit === 0
      ? "hoy"
      : client.daysSinceLastVisit === 1
        ? "hace 1 d"
        : `hace ${client.daysSinceLastVisit} d`;
  if (client.avgDaysBetweenVisits !== null) {
    return `Cada ${client.avgDaysBetweenVisits} d · ${ago}`;
  }
  return `Última visita ${ago}`;
}

/** Construye las 4 plantillas editables listas para enviar por WhatsApp (1 toque). */
export function buildClientPromoTemplates(
  client: AdminClientSummaryDto,
  shopName: string,
): ClientPromoTemplate[] {
  const firstName = firstNameOf(client.name);
  const service = client.favoriteServiceName ?? "corte";
  const barber = client.preferredBarberName;
  const daysText =
    client.daysSinceLastVisit !== null && client.daysSinceLastVisit > 0
      ? `${client.daysSinceLastVisit} días`
      : "varios días";
  const recommendedKind = recommendPromoKind(client);
  const digits = sanitizeWhatsAppDigits(client.phone);

  const toWaUrl = (message: string): string | null =>
    digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;

  const definitions: Array<{
    kind: PromoTemplateKind;
    title: string;
    subtitle: string;
    message: string;
  }> = [
    {
      kind: "REACTIVATION",
      title: "Reactivación",
      subtitle: "Para clientes que superaron su cadencia",
      message: `Hola ${firstName}, hace ${daysText} que no te vemos en ${shopName}. ¿Te reservamos tu ${service} esta semana?`,
    },
    {
      kind: "COMBO",
      title: "Combo / upsell",
      subtitle: "Para sumar barba o servicio adicional",
      message: `Hola ${firstName}, en tu próxima visita por ${service} en ${shopName} puedes sumar arreglo de barba con un beneficio especial.`,
    },
    {
      kind: "SECOND_VISIT",
      title: "Segunda visita",
      subtitle: "Bienvenida tras la primera atención",
      message: barber
        ? `Hola ${firstName}, gracias por visitarnos en ${shopName}. ¿Agendamos tu próxima cita con ${barber}?`
        : `Hola ${firstName}, gracias por visitarnos en ${shopName}. ¿Agendamos tu próxima cita esta semana?`,
    },
    {
      kind: "VIP",
      title: "Cliente VIP",
      subtitle: "Reconocimiento a clientes frecuentes",
      message: `Hola ${firstName}, gracias por ser cliente frecuente de ${shopName}. Queremos premiar tu próxima visita.`,
    },
  ];

  return definitions.map((def) => ({
    ...def,
    recommended: def.kind === recommendedKind,
    waUrl: toWaUrl(def.message),
  }));
}

/** URL directa `wa.me` con la plantilla recomendada para el botón rápido de cada fila. */
export function buildRecommendedWhatsAppUrl(
  client: AdminClientSummaryDto,
  shopName: string,
): string | null {
  const templates = buildClientPromoTemplates(client, shopName);
  const preferred = templates.find((item) => item.recommended) ?? templates[0];
  return preferred?.waUrl ?? null;
}
