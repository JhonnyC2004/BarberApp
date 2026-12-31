import type {
  AdminClientSummaryDto,
  AppointmentStatusDto,
  ClientSegmentTag,
  UserStatusDto,
} from "../../shared/contracts.js";
import { computeAvgDaysBetweenVisits, isAtRiskClient } from "../metrics/metrics.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TIME_ZONE = "America/Guayaquil";
const SINGLE_SERVICE_MIN_VISITS = 3;
const SECOND_VISIT_MAX_DAYS = 45;

const WEEKDAY_PLURAL: Record<string, string> = {
  Mon: "Lunes",
  Tue: "Martes",
  Wed: "Miércoles",
  Thu: "Jueves",
  Fri: "Viernes",
  Sat: "Sábados",
  Sun: "Domingos",
};

export interface LoyaltyClientAccount {
  id: string;
  username: string | null;
  name: string;
  phone: string | null;
  status: UserStatusDto;
}

export interface LoyaltyAppointmentRow {
  status: AppointmentStatusDto;
  startsAt: Date;
  priceCents: number;
  barberId?: string;
  barberName?: string;
  serviceName?: string;
  serviceCount?: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function resolveSlotLabel(startsAt: Date, timeZone: string): string | null {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(startsAt);

  const weekday = parts.find((p) => p.type === "weekday")?.value;
  const hourStr = parts.find((p) => p.type === "hour")?.value;
  if (!weekday || !hourStr) {
    return null;
  }
  const dayLabel = WEEKDAY_PLURAL[weekday];
  if (!dayLabel) {
    return null;
  }
  const hour = Number(hourStr);
  const period = hour < 12 ? "por la mañana" : "por la tarde";
  return `${dayLabel} ${period}`;
}

function computeClientTag(
  status: UserStatusDto,
  completedCount: number,
  isOverdueByCadence: boolean,
): ClientSegmentTag {
  if (status === "INACTIVE") {
    return "INACTIVE";
  }
  if (isOverdueByCadence) {
    return "AT_RISK";
  }
  if (completedCount >= 10) {
    return "VIP";
  }
  if (completedCount >= 4) {
    return "FREQUENT";
  }
  if (completedCount <= 1) {
    return "NEW";
  }
  return "REGULAR";
}

/**
 * Calcula el resumen completo de fidelización y perfil de consumo de un cliente (Fase A).
 * Función 100 % pura: sin acceso a BD ni reloj interno.
 */
export function buildClientLoyaltySummary(
  client: LoyaltyClientAccount,
  rows: readonly LoyaltyAppointmentRow[],
  nowMs: number,
  timeZone = DEFAULT_TIME_ZONE,
): AdminClientSummaryDto {
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let totalSpentCents = 0;
  let lastVisitMs: number | null = null;
  let hasUpcomingAppointment = false;

  const completedVisits: Array<{ ms: number; serviceCount: number }> = [];
  const serviceCounts = new Map<string, number>();
  const barberCounts = new Map<string, { name: string; count: number }>();
  const slotCounts = new Map<string, number>();

  for (const row of rows) {
    const startMs = row.startsAt.getTime();
    if (row.status === "COMPLETED") {
      completedCount += 1;
      totalSpentCents += row.priceCents;
      if (lastVisitMs === null || startMs > lastVisitMs) {
        lastVisitMs = startMs;
      }
      completedVisits.push({ ms: startMs, serviceCount: row.serviceCount ?? 1 });

      if (row.serviceName) {
        serviceCounts.set(row.serviceName, (serviceCounts.get(row.serviceName) ?? 0) + 1);
      }
      if (row.barberId && row.barberName) {
        const prev = barberCounts.get(row.barberId);
        barberCounts.set(row.barberId, {
          name: row.barberName,
          count: (prev?.count ?? 0) + 1,
        });
      }
      const slot = resolveSlotLabel(row.startsAt, timeZone);
      if (slot) {
        slotCounts.set(slot, (slotCounts.get(slot) ?? 0) + 1);
      }
    } else if (row.status === "CANCELLED") {
      cancelledCount += 1;
    } else if (row.status === "NO_SHOW") {
      noShowCount += 1;
    } else if (row.status === "CONFIRMED" && startMs >= nowMs) {
      hasUpcomingAppointment = true;
    }
  }

  const avgDaysBetweenVisits = computeAvgDaysBetweenVisits(completedVisits.map((v) => v.ms));
  const daysSinceLastVisit =
    lastVisitMs !== null ? Math.max(0, Math.floor((nowMs - lastVisitMs) / DAY_MS)) : null;

  const isOverdueByCadence = isAtRiskClient({
    status: client.status,
    role: "CLIENT",
    hasCompleted: completedCount > 0,
    lastCompletedMs: lastVisitMs,
    hasUpcoming: hasUpcomingAppointment,
    nowMs,
    avgDaysBetweenVisits,
  });

  const avgTicketCents = completedCount > 0 ? Math.round(totalSpentCents / completedCount) : 0;

  let favoriteServiceName: string | null = null;
  let favoriteServiceCount = 0;
  for (const [name, count] of serviceCounts.entries()) {
    if (
      count > favoriteServiceCount ||
      (count === favoriteServiceCount && favoriteServiceName !== null && name < favoriteServiceName)
    ) {
      favoriteServiceName = name;
      favoriteServiceCount = count;
    }
  }
  const favoriteServiceSharePercent =
    favoriteServiceName && completedCount > 0
      ? Math.round((favoriteServiceCount / completedCount) * 100)
      : null;

  let preferredBarberId: string | null = null;
  let preferredBarberName: string | null = null;
  let preferredBarberCount = 0;
  for (const [id, info] of barberCounts.entries()) {
    if (
      info.count > preferredBarberCount ||
      (info.count === preferredBarberCount &&
        preferredBarberName !== null &&
        info.name < preferredBarberName)
    ) {
      preferredBarberId = id;
      preferredBarberName = info.name;
      preferredBarberCount = info.count;
    }
  }

  let preferredSlotLabel: string | null = null;
  let preferredSlotCount = 0;
  for (const [label, count] of slotCounts.entries()) {
    if (
      count > preferredSlotCount ||
      (count === preferredSlotCount && preferredSlotLabel !== null && label < preferredSlotLabel)
    ) {
      preferredSlotLabel = label;
      preferredSlotCount = count;
    }
  }

  // Oportunidad de combo: últimas >= 3 visitas completadas de un solo servicio (solo clientes activos).
  completedVisits.sort((a, b) => b.ms - a.ms);
  const isSingleServiceCandidate =
    client.status === "ACTIVE" &&
    completedVisits.length >= SINGLE_SERVICE_MIN_VISITS &&
    completedVisits.slice(0, SINGLE_SERVICE_MIN_VISITS).every((visit) => visit.serviceCount === 1);

  // Oportunidad segunda visita: 1 sola visita completada en los últimos 45 días sin cita próxima.
  const isSecondVisitCandidate =
    client.status === "ACTIVE" &&
    completedCount === 1 &&
    !hasUpcomingAppointment &&
    daysSinceLastVisit !== null &&
    daysSinceLastVisit <= SECOND_VISIT_MAX_DAYS;

  const totalHistorical = completedCount + cancelledCount + noShowCount;
  const reliabilityCancelPercent =
    totalHistorical > 0 ? round1((cancelledCount / totalHistorical) * 100) : 0;
  const reliabilityNoShowPercent =
    totalHistorical > 0 ? round1((noShowCount / totalHistorical) * 100) : 0;

  return {
    id: client.id,
    username: client.username,
    name: client.name,
    phone: client.phone,
    status: client.status,
    completedCount,
    cancelledCount,
    noShowCount,
    totalSpentCents,
    lastVisitAt: lastVisitMs !== null ? new Date(lastVisitMs).toISOString() : null,
    hasUpcomingAppointment,
    tag: computeClientTag(client.status, completedCount, isOverdueByCadence),
    avgDaysBetweenVisits,
    daysSinceLastVisit,
    isOverdueByCadence,
    avgTicketCents,
    favoriteServiceName,
    favoriteServiceSharePercent,
    preferredBarberId,
    preferredBarberName,
    preferredSlotLabel,
    isSingleServiceCandidate,
    isSecondVisitCandidate,
    reliabilityCancelPercent,
    reliabilityNoShowPercent,
  };
}
