import type {
  AdminMetricsDto,
  AppointmentStatusDto,
  MetricsPeriod,
} from "../../shared/contracts.js";
import {
  addBusinessDays,
  businessDateFromUtcDate,
  resolveBusinessDay,
  timeToMinutes,
  zonedDateTimeToUtc,
  type BusinessHours,
  type CalendarExceptionLike,
} from "../calendar/calendar.js";

export interface MetricsRange {
  period: MetricsPeriod;
  anchorDate: string;
  /** Primer dia de negocio inclusive (`YYYY-MM-DD`). */
  startDate: string;
  /** Ultimo dia de negocio inclusive (`YYYY-MM-DD`). */
  endDate: string;
  /** Dia siguiente al ultimo dia incluido (`YYYY-MM-DD`), para rangos `[start, end)`. */
  endDateExclusive: string;
  /** Limite inferior UTC (`timestamptz`) convertido desde `startDate 00:00` en `timeZone`. */
  startsAt: Date;
  /** Limite superior exclusivo UTC (`timestamptz`) convertido desde `endDateExclusive 00:00`. */
  endsAt: Date;
}

export interface MetricsAppointmentInput {
  clientId: string;
  status: AppointmentStatusDto;
  durationMin: number;
  priceCents: number;
}

export interface MetricsCalendarExceptionInput extends CalendarExceptionLike {
  /** Fecha de negocio `YYYY-MM-DD`. */
  date: string;
}

export interface ComputeMetricsInput {
  range: MetricsRange;
  businessHours: BusinessHours;
  exceptions: readonly MetricsCalendarExceptionInput[];
  appointments: readonly MetricsAppointmentInput[];
  activeBarbersCount: number;
}

/**
 * Resuelve los limites de negocio de semana (lunes–domingo), mes o anio
 * alrededor de `anchorDate` (`YYYY-MM-DD`) y los convierte a instantes UTC
 * `[startsAt, endsAt)` en `timeZone` (`America/Guayaquil`).
 */
export function resolveMetricsRange(
  period: MetricsPeriod,
  anchorDate: string,
  timeZone: string,
): MetricsRange {
  const [yearPart, monthPart, dayPart] = anchorDate.split("-").map(Number);
  const year = yearPart ?? 1970;
  const month = monthPart ?? 1;
  const day = dayPart ?? 1;

  let startDate: string;
  let endDate: string;
  let endDateExclusive: string;

  if (period === "week") {
    const anchorUtc = new Date(Date.UTC(year, month - 1, day));
    // Lunes = 0, martes = 1, ..., domingo = 6.
    const daysSinceMonday = (anchorUtc.getUTCDay() + 6) % 7;
    startDate = addBusinessDays(anchorDate, -daysSinceMonday);
    endDate = addBusinessDays(startDate, 6);
    endDateExclusive = addBusinessDays(startDate, 7);
  } else if (period === "month") {
    startDate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
    endDateExclusive = businessDateFromUtcDate(new Date(Date.UTC(year, month, 1)));
    endDate = addBusinessDays(endDateExclusive, -1);
  } else {
    startDate = `${String(year).padStart(4, "0")}-01-01`;
    endDate = `${String(year).padStart(4, "0")}-12-31`;
    endDateExclusive = `${String(year + 1).padStart(4, "0")}-01-01`;
  }

  return {
    period,
    anchorDate,
    startDate,
    endDate,
    endDateExclusive,
    startsAt: zonedDateTimeToUtc(startDate, "00:00", timeZone),
    endsAt: zonedDateTimeToUtc(endDateExclusive, "00:00", timeZone),
  };
}

/**
 * Calcula los minutos disponibles estimados en el rango `[startDate, endDateExclusive)`:
 * suma los minutos abiertos de cada dia de negocio (aplicando `CalendarException`)
 * multiplicados por el numero de barberos activos.
 */
export function computeAvailableMinutes(
  startDate: string,
  endDateExclusive: string,
  businessHours: BusinessHours,
  exceptions: readonly MetricsCalendarExceptionInput[],
  activeBarbersCount: number,
): number {
  if (activeBarbersCount <= 0) {
    return 0;
  }

  const exceptionsByDate = new Map<string, CalendarExceptionLike>();
  for (const item of exceptions) {
    exceptionsByDate.set(item.date, item);
  }

  let totalOpenMinutes = 0;
  let cursor = startDate;
  while (cursor < endDateExclusive) {
    const resolved = resolveBusinessDay(businessHours, exceptionsByDate.get(cursor) ?? null);
    if (!resolved.closed) {
      const openMinutes = Math.max(
        0,
        timeToMinutes(resolved.closeTime) - timeToMinutes(resolved.openTime),
      );
      totalOpenMinutes += openMinutes;
    }
    cursor = addBusinessDays(cursor, 1);
  }

  return totalOpenMinutes * activeBarbersCount;
}

/**
 * Calcula metricas agregadas de solo lectura segun A6 (INC-17):
 * - Clientes distintos: `clientId` unicos en citas con `status <> 'CANCELLED'`.
 * - Recaudacion estimada: suma de `priceCents` (snapshot) solo de `COMPLETED`.
 * - Ocupacion: `clamp(0, 100, round1(occupiedMinutes / availableMinutes * 100))`,
 *   donde `occupiedMinutes` es la suma de `durationMin` de citas no canceladas
 *   y `availableMinutes` son los minutos abiertos estimados del rango por barberos activos.
 */
export function computeMetrics(input: ComputeMetricsInput): AdminMetricsDto {
  let confirmedCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let estimatedRevenueCents = 0;
  let occupiedMinutes = 0;
  const distinctClientIds = new Set<string>();

  for (const appointment of input.appointments) {
    if (appointment.status === "CONFIRMED") {
      confirmedCount += 1;
    } else if (appointment.status === "COMPLETED") {
      completedCount += 1;
      estimatedRevenueCents += appointment.priceCents;
    } else if (appointment.status === "CANCELLED") {
      cancelledCount += 1;
    } else if (appointment.status === "NO_SHOW") {
      noShowCount += 1;
    }

    if (appointment.status !== "CANCELLED") {
      distinctClientIds.add(appointment.clientId);
      occupiedMinutes += appointment.durationMin;
    }
  }

  const activeBarbersCount = Math.max(0, input.activeBarbersCount);
  const availableMinutes = computeAvailableMinutes(
    input.range.startDate,
    input.range.endDateExclusive,
    input.businessHours,
    input.exceptions,
    activeBarbersCount,
  );

  const rawPercent = availableMinutes > 0 ? (occupiedMinutes / availableMinutes) * 100 : 0;
  const occupancyPercent = Math.min(100, Math.max(0, Math.round(rawPercent * 10) / 10));

  return {
    period: input.range.period,
    anchorDate: input.range.anchorDate,
    startDate: input.range.startDate,
    endDate: input.range.endDate,
    startsAt: input.range.startsAt.toISOString(),
    endsAt: input.range.endsAt.toISOString(),
    totalAppointments: input.appointments.length,
    confirmedCount,
    completedCount,
    cancelledCount,
    noShowCount,
    distinctClients: distinctClientIds.size,
    estimatedRevenueCents,
    occupiedMinutes,
    availableMinutes,
    occupancyPercent,
    activeBarbersCount,
  };
}
