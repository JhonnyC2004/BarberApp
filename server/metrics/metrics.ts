import type {
  AdminMetricsDto,
  AppointmentStatusDto,
  ExpenseCategory,
  MetricsAtRiskClientDto,
  MetricsBarberPerformanceDto,
  MetricsExpenseCategoryDto,
  MetricsPeriod,
  MetricsSeriesPointDto,
  MetricsTopClientDto,
  MetricsTopServiceDto,
} from "../../shared/contracts.js";
import {
  addBusinessDays,
  businessDateFromUtcDate,
  businessDateInTimeZone,
  resolveBusinessDay,
  timeToMinutes,
  zonedDateTimeToUtc,
  type BusinessHours,
  type CalendarExceptionLike,
} from "../calendar/calendar.js";

const AT_RISK_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_SHORT_LABELS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const MONTH_SHORT_LABELS = [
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
] as const;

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

export interface MetricsAppointmentItemInput {
  serviceId: string;
  serviceName?: string;
  durationMin: number;
  priceCents: number;
}

export interface MetricsAppointmentInput {
  clientId: string;
  clientName?: string;
  barberId?: string;
  barberName?: string;
  serviceId?: string;
  serviceName?: string;
  items?: readonly MetricsAppointmentItemInput[];
  startsAt?: Date;
  status: AppointmentStatusDto;
  durationMin: number;
  priceCents: number;
}

export interface MetricsExpenseInput {
  category: ExpenseCategory;
  amountCents: number;
  /** Fecha de negocio `YYYY-MM-DD`. */
  expenseDate: string;
}

export interface MetricsClientHistoryInput {
  clientId: string;
  clientName: string;
  status: AppointmentStatusDto;
  startsAt: Date;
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
  // Extensiones M10 (opcionales para retrocompatibilidad con tests U de INC-17).
  timeZone?: string;
  now?: Date;
  previousRevenueCents?: number;
  expenses?: readonly MetricsExpenseInput[];
  allClientHistory?: readonly MetricsClientHistoryInput[];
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

/** Calcula el periodo anterior equivalente para mostrar variación porcentual. */
export function resolvePreviousMetricsRange(range: MetricsRange, timeZone: string): MetricsRange {
  const prevAnchor = addBusinessDays(range.startDate, -1);
  return resolveMetricsRange(range.period, prevAnchor, timeZone);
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

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function bucketForDate(period: MetricsPeriod, dateStr: string): { key: string; label: string } {
  if (period === "week") {
    const [y, m, d] = dateStr.split("-").map(Number);
    const utc = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
    return { key: dateStr, label: DAY_SHORT_LABELS[utc.getUTCDay()] ?? dateStr.slice(8, 10) };
  }
  if (period === "month") {
    const day = Number(dateStr.slice(8, 10));
    const weekIdx = Math.min(4, Math.floor((day - 1) / 7)) + 1;
    return { key: `w${weekIdx}`, label: `Sem ${weekIdx}` };
  }
  const monthIdx = Math.max(0, Math.min(11, Number(dateStr.slice(5, 7)) - 1));
  return { key: String(monthIdx).padStart(2, "0"), label: MONTH_SHORT_LABELS[monthIdx] ?? "" };
}

function buildInitialSeries(range: MetricsRange): {
  order: string[];
  map: Map<string, MetricsSeriesPointDto>;
} {
  const order: string[] = [];
  const map = new Map<string, MetricsSeriesPointDto>();

  if (range.period === "week") {
    let cursor = range.startDate;
    while (cursor < range.endDateExclusive) {
      const { key, label } = bucketForDate("week", cursor);
      order.push(key);
      map.set(key, { label, revenueCents: 0, expensesCents: 0 });
      cursor = addBusinessDays(cursor, 1);
    }
  } else if (range.period === "month") {
    for (let w = 1; w <= 5; w += 1) {
      const key = `w${w}`;
      if (w === 5 && Number(range.endDate.slice(8, 10)) <= 28) {
        continue;
      }
      order.push(key);
      map.set(key, { label: `Sem ${w}`, revenueCents: 0, expensesCents: 0 });
    }
  } else {
    for (let m = 0; m < 12; m += 1) {
      const key = String(m).padStart(2, "0");
      order.push(key);
      map.set(key, { label: MONTH_SHORT_LABELS[m] ?? key, revenueCents: 0, expensesCents: 0 });
    }
  }

  return { order, map };
}

/**
 * Calcula metricas agregadas de solo lectura segun A6 (INC-17) y M10 (INC-27/28):
 * - Clientes distintos: `clientId` unicos en citas con `status <> 'CANCELLED'`.
 * - Recaudacion estimada: suma de `priceCents` (snapshot) solo de `COMPLETED`.
 * - Utilidad neta: `estimatedRevenueCents - totalExpensesCents`.
 * - Ocupacion: `clamp(0, 100, round1(occupiedMinutes / availableMinutes * 100))`.
 */
export function computeMetrics(input: ComputeMetricsInput): AdminMetricsDto {
  const timeZone = input.timeZone ?? "America/Guayaquil";
  const nowMs = (input.now ?? new Date()).getTime();
  const expenses = input.expenses ?? [];
  const previousRevenueCents = input.previousRevenueCents ?? 0;

  let confirmedCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let estimatedRevenueCents = 0;
  let projectedRevenueCents = 0;
  let occupiedMinutes = 0;
  const distinctClientIds = new Set<string>();

  const { order: seriesOrder, map: seriesMap } = buildInitialSeries(input.range);
  const serviceMap = new Map<string, MetricsTopServiceDto>();
  const barberMap = new Map<
    string,
    {
      barberId: string;
      barberName: string;
      completedCount: number;
      noShowCount: number;
      revenueCents: number;
      occupiedMinutes: number;
    }
  >();
  const clientAggMap = new Map<string, MetricsTopClientDto>();

  for (const appointment of input.appointments) {
    if (appointment.status === "CONFIRMED") {
      confirmedCount += 1;
      if (appointment.startsAt && appointment.startsAt.getTime() >= nowMs) {
        projectedRevenueCents += appointment.priceCents;
      }
    } else if (appointment.status === "COMPLETED") {
      completedCount += 1;
      estimatedRevenueCents += appointment.priceCents;

      if (appointment.startsAt) {
        const localDate = businessDateInTimeZone(appointment.startsAt, timeZone);
        const { key } = bucketForDate(input.range.period, localDate);
        const point = seriesMap.get(key);
        if (point) {
          point.revenueCents += appointment.priceCents;
        }
      }

      if (appointment.items && appointment.items.length > 0) {
        // DC-3 (P-03): cada servicio del combo recibe su snapshot `priceCents` y +1 conteo.
        for (const item of appointment.items) {
          const svc = serviceMap.get(item.serviceId) ?? {
            serviceId: item.serviceId,
            serviceName: item.serviceName ?? "Servicio",
            count: 0,
            revenueCents: 0,
          };
          svc.count += 1;
          svc.revenueCents += item.priceCents;
          serviceMap.set(item.serviceId, svc);
        }
      } else if (appointment.serviceId) {
        // Fallback para citas previas a la migración sin filas en `appointment_services`.
        const svc = serviceMap.get(appointment.serviceId) ?? {
          serviceId: appointment.serviceId,
          serviceName: appointment.serviceName ?? "Servicio",
          count: 0,
          revenueCents: 0,
        };
        svc.count += 1;
        svc.revenueCents += appointment.priceCents;
        serviceMap.set(appointment.serviceId, svc);
      }

      const cli = clientAggMap.get(appointment.clientId) ?? {
        clientId: appointment.clientId,
        clientName: appointment.clientName ?? "Cliente",
        visitsCount: 0,
        totalSpentCents: 0,
      };
      cli.visitsCount += 1;
      cli.totalSpentCents += appointment.priceCents;
      clientAggMap.set(appointment.clientId, cli);
    } else if (appointment.status === "CANCELLED") {
      cancelledCount += 1;
    } else if (appointment.status === "NO_SHOW") {
      noShowCount += 1;
    }

    if (appointment.status !== "CANCELLED") {
      distinctClientIds.add(appointment.clientId);
      occupiedMinutes += appointment.durationMin;
    }

    if (appointment.barberId) {
      const b = barberMap.get(appointment.barberId) ?? {
        barberId: appointment.barberId,
        barberName: appointment.barberName ?? "Barbero",
        completedCount: 0,
        noShowCount: 0,
        revenueCents: 0,
        occupiedMinutes: 0,
      };
      if (appointment.status === "COMPLETED") {
        b.completedCount += 1;
        b.revenueCents += appointment.priceCents;
      } else if (appointment.status === "NO_SHOW") {
        b.noShowCount += 1;
      }
      if (appointment.status !== "CANCELLED") {
        b.occupiedMinutes += appointment.durationMin;
      }
      barberMap.set(appointment.barberId, b);
    }
  }

  // Gastos del rango y desglose por categoría
  let totalExpensesCents = 0;
  const expenseCatMap = new Map<ExpenseCategory, number>();
  for (const exp of expenses) {
    totalExpensesCents += exp.amountCents;
    expenseCatMap.set(exp.category, (expenseCatMap.get(exp.category) ?? 0) + exp.amountCents);
    const { key } = bucketForDate(input.range.period, exp.expenseDate);
    const point = seriesMap.get(key);
    if (point) {
      point.expensesCents += exp.amountCents;
    }
  }

  const activeBarbersCount = Math.max(0, input.activeBarbersCount);
  const openMinutesPerBarber = computeAvailableMinutes(
    input.range.startDate,
    input.range.endDateExclusive,
    input.businessHours,
    input.exceptions,
    1,
  );
  const availableMinutes = openMinutesPerBarber * activeBarbersCount;

  const rawPercent = availableMinutes > 0 ? (occupiedMinutes / availableMinutes) * 100 : 0;
  const occupancyPercent = Math.min(100, Math.max(0, round1(rawPercent)));

  const netProfitCents = estimatedRevenueCents - totalExpensesCents;
  const profitMarginPercent =
    estimatedRevenueCents > 0 ? round1((netProfitCents / estimatedRevenueCents) * 100) : null;
  const averageTicketCents =
    completedCount > 0 ? Math.round(estimatedRevenueCents / completedCount) : 0;
  const revenueDeltaPercent =
    previousRevenueCents > 0
      ? round1(((estimatedRevenueCents - previousRevenueCents) / previousRevenueCents) * 100)
      : null;

  const closedAttempts = completedCount + noShowCount;
  const noShowRatePercent = closedAttempts > 0 ? round1((noShowCount / closedAttempts) * 100) : 0;
  const cancellationRatePercent =
    input.appointments.length > 0 ? round1((cancelledCount / input.appointments.length) * 100) : 0;

  // Analítica de clientes (nuevos vs recurrentes y en riesgo > 30 días sin venir)
  let newClientsCount = 0;
  let returningClientsCount = 0;
  const atRiskClients: MetricsAtRiskClientDto[] = [];

  if (input.allClientHistory && input.allClientHistory.length > 0) {
    const firstNonCancelled = new Map<string, number>();
    const lastCompleted = new Map<string, { name: string; ms: number }>();
    const upcomingClients = new Set<string>();

    for (const row of input.allClientHistory) {
      const ms = row.startsAt.getTime();
      if (row.status !== "CANCELLED") {
        const prev = firstNonCancelled.get(row.clientId);
        if (prev === undefined || ms < prev) {
          firstNonCancelled.set(row.clientId, ms);
        }
      }
      if (row.status === "COMPLETED") {
        const prev = lastCompleted.get(row.clientId);
        if (!prev || ms > prev.ms) {
          lastCompleted.set(row.clientId, { name: row.clientName, ms });
        }
      } else if (row.status === "CONFIRMED" && ms >= nowMs) {
        upcomingClients.add(row.clientId);
      }
    }

    const rangeStartMs = input.range.startsAt.getTime();
    const rangeEndMs = input.range.endsAt.getTime();
    for (const clientId of distinctClientIds) {
      const firstMs = firstNonCancelled.get(clientId);
      if (firstMs !== undefined && firstMs >= rangeStartMs && firstMs < rangeEndMs) {
        newClientsCount += 1;
      } else {
        returningClientsCount += 1;
      }
    }

    for (const [clientId, info] of lastCompleted.entries()) {
      if (!upcomingClients.has(clientId) && nowMs - info.ms > AT_RISK_DAYS_MS) {
        atRiskClients.push({
          clientId,
          clientName: info.name,
          lastVisitAt: new Date(info.ms).toISOString(),
        });
      }
    }
    atRiskClients.sort((a, b) => Date.parse(a.lastVisitAt) - Date.parse(b.lastVisitAt));
  }

  const expensesByCategory: MetricsExpenseCategoryDto[] = Array.from(expenseCatMap.entries())
    .map(([category, amountCents]) => ({ category, amountCents }))
    .sort((a, b) => b.amountCents - a.amountCents);

  const topServices = Array.from(serviceMap.values())
    .sort((a, b) => b.revenueCents - a.revenueCents || b.count - a.count)
    .slice(0, 5);

  const barberPerformance: MetricsBarberPerformanceDto[] = Array.from(barberMap.values())
    .map((b) => ({
      barberId: b.barberId,
      barberName: b.barberName,
      completedCount: b.completedCount,
      noShowCount: b.noShowCount,
      revenueCents: b.revenueCents,
      occupancyPercent:
        openMinutesPerBarber > 0
          ? Math.min(100, Math.max(0, round1((b.occupiedMinutes / openMinutesPerBarber) * 100)))
          : 0,
    }))
    .sort((a, b) => b.revenueCents - a.revenueCents || a.barberName.localeCompare(b.barberName));

  const topClients = Array.from(clientAggMap.values())
    .sort((a, b) => b.totalSpentCents - a.totalSpentCents || b.visitsCount - a.visitsCount)
    .slice(0, 5);

  const series = seriesOrder
    .map((key) => seriesMap.get(key))
    .filter((item): item is MetricsSeriesPointDto => item !== undefined);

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
    previousRevenueCents,
    revenueDeltaPercent,
    projectedRevenueCents,
    totalExpensesCents,
    netProfitCents,
    profitMarginPercent,
    averageTicketCents,
    noShowRatePercent,
    cancellationRatePercent,
    newClientsCount,
    returningClientsCount,
    atRiskClientsCount: atRiskClients.length,
    atRiskClients: atRiskClients.slice(0, 5),
    topClients,
    expensesByCategory,
    topServices,
    barberPerformance,
    series,
  };
}
