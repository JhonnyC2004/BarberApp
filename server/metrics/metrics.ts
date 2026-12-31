import type {
  AdminMetricsDto,
  AppRole,
  AppointmentStatusDto,
  ExpenseCategory,
  MetricsAtRiskClientDto,
  MetricsBarberPerformanceDto,
  MetricsDemandHeatmapDto,
  MetricsExpenseCategoryDto,
  MetricsHeatmapCellDto,
  MetricsHeatmapClientDto,
  MetricsPeriod,
  MetricsSeriesPointDto,
  MetricsTodayClosingDto,
  MetricsTopClientDto,
  MetricsTopServiceDto,
  UserStatusDto,
} from "../../shared/contracts.js";
import {
  addBusinessDays,
  businessDateFromUtcDate,
  businessDateInTimeZone,
  businessDateToUtcDate,
  resolveBusinessDay,
  timeToMinutes,
  zonedDateTimeToUtc,
  type BusinessHours,
  type CalendarExceptionLike,
} from "../calendar/calendar.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const AT_RISK_DAYS = 30;
export const AT_RISK_DAYS_MS = AT_RISK_DAYS * DAY_MS;
export const CADENCE_OVERDUE_FACTOR = 1.3;
export const MIN_CADENCE_THRESHOLD_DAYS = 7;

/**
 * Calcula el promedio entero de días entre visitas `COMPLETED` (>= 2 visitas).
 * Retorna `null` si hay menos de 2 visitas completadas.
 */
export function computeAvgDaysBetweenVisits(
  completedTimestampsMs: readonly number[],
): number | null {
  if (completedTimestampsMs.length < 2) {
    return null;
  }
  const sorted = [...completedTimestampsMs].sort((a, b) => a - b);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const avgDays = (last - first) / ((sorted.length - 1) * DAY_MS);
  return Math.max(1, Math.round(avgDays));
}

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
const MONTH_SHORT_LOWER = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

export interface IsAtRiskClientInput {
  status: UserStatusDto;
  role: AppRole;
  hasCompleted: boolean;
  lastCompletedMs: number | null;
  hasUpcoming: boolean;
  nowMs: number;
  /** Cadencia personal promedio en días (`>= 2` visitas); si es `null`, usa el umbral base de 30 días. */
  avgDaysBetweenVisits?: number | null;
}

/**
 * Regla única compartida con `ClientsPanel` (`F2` + Fase A):
 * solo cuentas `ACTIVE` con rol `CLIENT`, al menos una cita `COMPLETED` y sin cita
 * `CONFIRMED` futura califican como `AT_RISK` cuando superan su cadencia personal
 * (`avgDaysBetweenVisits * 1.3`, mínimo 7 d) o el umbral base de 30 días si tienen < 2 visitas.
 */
export function isAtRiskClient(input: IsAtRiskClientInput): boolean {
  if (
    input.status !== "ACTIVE" ||
    input.role !== "CLIENT" ||
    !input.hasCompleted ||
    input.hasUpcoming ||
    input.lastCompletedMs === null
  ) {
    return false;
  }
  const thresholdMs =
    input.avgDaysBetweenVisits !== undefined && input.avgDaysBetweenVisits !== null
      ? Math.max(MIN_CADENCE_THRESHOLD_DAYS, input.avgDaysBetweenVisits * CADENCE_OVERDUE_FACTOR) *
        DAY_MS
      : AT_RISK_DAYS_MS;
  return input.nowMs - input.lastCompletedMs > thresholdMs;
}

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

export interface PreviousComparisonRange {
  isPartialPeriod: boolean;
  startDate: string;
  endDate: string;
  endDateExclusive: string;
  startsAt: Date;
  endsAt: Date;
  compareLabel: string | undefined;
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
  endsAt?: Date;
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
  clientStatus?: UserStatusDto;
  clientRole?: AppRole;
  clientPhone?: string | null;
  status: AppointmentStatusDto;
  startsAt: Date;
}

export interface MetricsActiveBarberInput {
  id: string;
  name: string;
}

export interface MetricsBarberBlockInput {
  barberId: string;
  startsAt: Date;
  endsAt: Date;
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
  // Extensiones M10, Clarify y Fase B (opcionales para retrocompatibilidad con tests U de INC-17).
  activeBarbers?: readonly MetricsActiveBarberInput[];
  barberCommissions?: Readonly<Record<string, number | null>>;
  barberBlocks?: readonly MetricsBarberBlockInput[];
  timeZone?: string;
  now?: Date;
  previousRevenueCents?: number;
  previousCompareLabel?: string;
  expenses?: readonly MetricsExpenseInput[];
  allClientHistory?: readonly MetricsClientHistoryInput[];
}

const WEEKDAY_EN_TO_JS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const MAX_HEATMAP_CELL_CLIENTS = 15;

interface HeatmapClientAcc {
  clientId: string;
  clientName: string;
  visitsCount: number;
  lastStartsAtMs: number;
  lastServiceName?: string;
  lastBarberName?: string;
}

function summarizeAppointmentServices(appt: MetricsAppointmentInput): string | undefined {
  if (appt.items && appt.items.length > 0) {
    const names = appt.items
      .map((item) => item.serviceName?.trim())
      .filter((name): name is string => Boolean(name));
    if (names.length > 0) {
      return names.join(" + ");
    }
  }
  const fallback = appt.serviceName?.trim();
  return fallback || undefined;
}

/**
 * Construye la matriz Día × Hora (bloques de 1 h en `timeZone`) con citas productivas
 * (`COMPLETED` + `CONFIRMED`) para detectar horas pico, huecos muertos y clientes por franja (Fase C).
 * Expande automáticamente el rango horario para cubrir el horario base, excepciones de calendario
 * con horario extendido y cualquier cita fuera del horario estándar.
 */
export function computeDemandHeatmap(
  appointments: readonly MetricsAppointmentInput[],
  businessHours: BusinessHours,
  timeZone: string,
  exceptions: readonly MetricsCalendarExceptionInput[] = [],
): MetricsDemandHeatmapDto {
  let minHour = Math.max(0, Math.min(23, Math.floor(timeToMinutes(businessHours.openTime) / 60)));
  let maxHourExclusive = Math.max(
    minHour + 1,
    Math.min(24, Math.ceil(timeToMinutes(businessHours.closeTime) / 60)),
  );

  for (const ex of exceptions) {
    if (ex.closed) {
      continue;
    }
    if (ex.openTime) {
      const exOpen = Math.max(0, Math.min(23, Math.floor(timeToMinutes(ex.openTime) / 60)));
      if (exOpen < minHour) {
        minHour = exOpen;
      }
    }
    if (ex.closeTime) {
      const exClose = Math.max(1, Math.min(24, Math.ceil(timeToMinutes(ex.closeTime) / 60)));
      if (exClose > maxHourExclusive) {
        maxHourExclusive = exClose;
      }
    }
  }

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  });

  const counts = new Map<string, number>();
  const clientsByCell = new Map<string, Map<string, HeatmapClientAcc>>();
  let hasSunday = false;

  for (const appt of appointments) {
    if (!appt.startsAt || (appt.status !== "COMPLETED" && appt.status !== "CONFIRMED")) {
      continue;
    }
    const parts = formatter.formatToParts(appt.startsAt);
    const weekdayToken = parts.find((p) => p.type === "weekday")?.value;
    const hourToken = parts.find((p) => p.type === "hour")?.value;
    if (!weekdayToken || !hourToken) {
      continue;
    }
    const dayOfWeek = WEEKDAY_EN_TO_JS[weekdayToken];
    const hour = Number(hourToken);
    if (dayOfWeek === undefined || Number.isNaN(hour) || hour < 0 || hour > 23) {
      continue;
    }
    if (hour < minHour) {
      minHour = hour;
    }
    if (hour + 1 > maxHourExclusive) {
      maxHourExclusive = Math.min(24, hour + 1);
    }
    if (appt.endsAt && appt.endsAt.getTime() > appt.startsAt.getTime()) {
      const endParts = formatter.formatToParts(new Date(appt.endsAt.getTime() - 1));
      const endHourToken = endParts.find((p) => p.type === "hour")?.value;
      const endHour = endHourToken !== undefined ? Number(endHourToken) : Number.NaN;
      if (
        !Number.isNaN(endHour) &&
        endHour >= hour &&
        endHour < 24 &&
        endHour + 1 > maxHourExclusive
      ) {
        maxHourExclusive = Math.min(24, endHour + 1);
      }
    }
    if (dayOfWeek === 0) {
      hasSunday = true;
    }
    const key = `${dayOfWeek}-${hour}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);

    let cellClients = clientsByCell.get(key);
    if (!cellClients) {
      cellClients = new Map<string, HeatmapClientAcc>();
      clientsByCell.set(key, cellClients);
    }
    const startsAtMs = appt.startsAt.getTime();
    const serviceLabel = summarizeAppointmentServices(appt);
    const barberLabel = appt.barberName?.trim() || undefined;
    const clientLabel = appt.clientName?.trim() || "Cliente";

    const existing = cellClients.get(appt.clientId);
    if (!existing) {
      cellClients.set(appt.clientId, {
        clientId: appt.clientId,
        clientName: clientLabel,
        visitsCount: 1,
        lastStartsAtMs: startsAtMs,
        ...(serviceLabel ? { lastServiceName: serviceLabel } : {}),
        ...(barberLabel ? { lastBarberName: barberLabel } : {}),
      });
    } else {
      existing.visitsCount += 1;
      if (startsAtMs >= existing.lastStartsAtMs) {
        existing.lastStartsAtMs = startsAtMs;
        if (appt.clientName?.trim()) {
          existing.clientName = appt.clientName.trim();
        }
        existing.lastServiceName = serviceLabel ?? existing.lastServiceName;
        existing.lastBarberName = barberLabel ?? existing.lastBarberName;
      }
    }
  }

  const hours: number[] = [];
  for (let h = minHour; h < maxHourExclusive; h += 1) {
    hours.push(h);
  }

  const days = hasSunday ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5, 6];
  const cells: MetricsHeatmapCellDto[] = [];
  let maxCount = 0;
  let peakCell: MetricsHeatmapCellDto | null = null;
  let quietCell: MetricsHeatmapCellDto | null = null;

  for (const hour of hours) {
    for (const dayOfWeek of days) {
      const key = `${dayOfWeek}-${hour}`;
      const count = counts.get(key) ?? 0;
      let cell: MetricsHeatmapCellDto;
      if (count > 0) {
        const rawClients = Array.from(clientsByCell.get(key)?.values() ?? []);
        rawClients.sort(
          (a, b) =>
            b.visitsCount - a.visitsCount ||
            b.lastStartsAtMs - a.lastStartsAtMs ||
            a.clientName.localeCompare(b.clientName, "es-EC"),
        );
        const clients: MetricsHeatmapClientDto[] = rawClients
          .slice(0, MAX_HEATMAP_CELL_CLIENTS)
          .map((item) => ({
            clientId: item.clientId,
            clientName: item.clientName,
            visitsCount: item.visitsCount,
            lastStartsAt: new Date(item.lastStartsAtMs).toISOString(),
            ...(item.lastServiceName ? { lastServiceName: item.lastServiceName } : {}),
            ...(item.lastBarberName ? { lastBarberName: item.lastBarberName } : {}),
          }));
        cell = {
          dayOfWeek,
          hour,
          count,
          clients,
          totalClientsCount: rawClients.length,
        };
      } else {
        cell = { dayOfWeek, hour, count: 0 };
      }
      cells.push(cell);
      if (count > maxCount) {
        maxCount = count;
        peakCell = cell;
      }
      if (quietCell === null || count < quietCell.count) {
        quietCell = cell;
      }
    }
  }

  return {
    days,
    hours,
    maxCount,
    cells,
    peakCell: maxCount > 0 ? peakCell : null,
    quietCell: maxCount > 0 ? quietCell : null,
  };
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

function diffBusinessDays(startDate: string, endDate: string): number {
  const startUtc = businessDateToUtcDate(startDate).getTime();
  const endUtc = businessDateToUtcDate(endDate).getTime();
  return Math.round((endUtc - startUtc) / DAY_MS);
}

function formatPartialCompareLabel(
  period: MetricsPeriod,
  startDate: string,
  endDate: string,
): string {
  const [startYear, startMonth, startDay] = startDate.split("-").map(Number);
  const [endYear, endMonth, endDay] = endDate.split("-").map(Number);
  const sm = MONTH_SHORT_LOWER[(startMonth ?? 1) - 1] ?? "";
  const em = MONTH_SHORT_LOWER[(endMonth ?? 1) - 1] ?? "";
  const sd = startDay ?? 1;
  const ed = endDay ?? 1;

  if (period === "month") {
    return sd === ed ? `vs. ${sd} ${sm}` : `vs. ${sd}–${ed} ${sm}`;
  }
  if (period === "week") {
    if (startMonth === endMonth) {
      return sd === ed ? `vs. ${sd} ${sm}` : `vs. ${sd}–${ed} ${sm}`;
    }
    return `vs. ${sd} ${sm}–${ed} ${em}`;
  }
  if (startMonth === endMonth) {
    return sd === ed ? `vs. ${sd} ${sm} ${startYear}` : `vs. ${sd}–${ed} ${sm} ${startYear}`;
  }
  return `vs. ${sd} ${sm}–${ed} ${em} ${endYear}`;
}

/**
 * Resuelve la ventana de comparación del periodo anterior (`F7`):
 * - Si el periodo actual está en curso (`startDate <= today < endDate`), recorta el periodo
 *   anterior al mismo número de días transcurridos (acotado al fin del periodo anterior)
 *   y genera una etiqueta concisa en español (`es-EC`).
 * - En periodos cerrados o futuros, usa el periodo anterior completo (`compareLabel: undefined`).
 */
export function resolvePreviousComparisonRange(
  range: MetricsRange,
  now: Date,
  timeZone: string,
): PreviousComparisonRange {
  const todayDate = businessDateInTimeZone(now, timeZone);
  const isPartialPeriod =
    todayDate >= range.startDate && todayDate <= range.endDate && todayDate < range.endDate;
  const prevFull = resolvePreviousMetricsRange(range, timeZone);

  if (!isPartialPeriod) {
    return {
      isPartialPeriod: false,
      startDate: prevFull.startDate,
      endDate: prevFull.endDate,
      endDateExclusive: prevFull.endDateExclusive,
      startsAt: prevFull.startsAt,
      endsAt: prevFull.endsAt,
      compareLabel: undefined,
    };
  }

  const elapsedDays = diffBusinessDays(range.startDate, todayDate) + 1;
  const candidateEndExclusive = addBusinessDays(prevFull.startDate, elapsedDays);
  const endDateExclusive =
    candidateEndExclusive < prevFull.endDateExclusive
      ? candidateEndExclusive
      : prevFull.endDateExclusive;
  const endDate = addBusinessDays(endDateExclusive, -1);

  return {
    isPartialPeriod: true,
    startDate: prevFull.startDate,
    endDate,
    endDateExclusive,
    startsAt: prevFull.startsAt,
    endsAt: zonedDateTimeToUtc(endDateExclusive, "00:00", timeZone),
    compareLabel: formatPartialCompareLabel(range.period, prevFull.startDate, endDate),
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
 * Calcula minutos bloqueados por barbero dentro de `[rangeStartMs, effectiveEndsAtMs)`
 * intersecando cada bloqueo (tras fusionar solapes) con las ventanas abiertas del negocio (`F3`).
 */
function computeBlockedMinutesByBarber(
  blocks: readonly MetricsBarberBlockInput[],
  rangeStartMs: number,
  effectiveEndsAtMs: number,
  businessHours: BusinessHours,
  exceptionsByDate: ReadonlyMap<string, CalendarExceptionLike>,
  timeZone: string,
): Map<string, number> {
  const result = new Map<string, number>();
  if (blocks.length === 0 || effectiveEndsAtMs <= rangeStartMs) {
    return result;
  }

  const intervalsByBarber = new Map<string, Array<{ startMs: number; endMs: number }>>();
  for (const block of blocks) {
    const startMs = Math.max(block.startsAt.getTime(), rangeStartMs);
    const endMs = Math.min(block.endsAt.getTime(), effectiveEndsAtMs);
    if (endMs <= startMs) {
      continue;
    }
    const list = intervalsByBarber.get(block.barberId) ?? [];
    list.push({ startMs, endMs });
    intervalsByBarber.set(block.barberId, list);
  }

  for (const [barberId, intervals] of intervalsByBarber.entries()) {
    intervals.sort((a, b) => a.startMs - b.startMs);
    const merged: Array<{ startMs: number; endMs: number }> = [];
    for (const current of intervals) {
      const prev = merged[merged.length - 1];
      if (prev && current.startMs <= prev.endMs) {
        prev.endMs = Math.max(prev.endMs, current.endMs);
      } else {
        merged.push({ ...current });
      }
    }

    let blockedMinutes = 0;
    for (const interval of merged) {
      const firstDate = businessDateInTimeZone(new Date(interval.startMs), timeZone);
      const lastDate = businessDateInTimeZone(new Date(interval.endMs - 1), timeZone);
      let cursor = firstDate;
      while (cursor <= lastDate) {
        const resolved = resolveBusinessDay(businessHours, exceptionsByDate.get(cursor) ?? null);
        if (!resolved.closed) {
          const openMs = zonedDateTimeToUtc(cursor, resolved.openTime, timeZone).getTime();
          const closeMs = zonedDateTimeToUtc(cursor, resolved.closeTime, timeZone).getTime();
          const overlapStart = Math.max(interval.startMs, openMs);
          const overlapEnd = Math.min(interval.endMs, closeMs);
          if (overlapEnd > overlapStart) {
            blockedMinutes += (overlapEnd - overlapStart) / 60_000;
          }
        }
        cursor = addBusinessDays(cursor, 1);
      }
    }

    if (blockedMinutes > 0) {
      result.set(barberId, Math.round(blockedMinutes));
    }
  }

  return result;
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

function buildInitialSeries(
  range: MetricsRange,
  todayDate: string,
): {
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
      map.set(key, {
        label,
        revenueCents: 0,
        expensesCents: 0,
        isFuture: cursor > todayDate,
      });
      cursor = addBusinessDays(cursor, 1);
    }
  } else if (range.period === "month") {
    const yearMonth = range.startDate.slice(0, 7);
    const lastDay = Number(range.endDate.slice(8, 10));
    for (let w = 1; w <= 5; w += 1) {
      const startDay = (w - 1) * 7 + 1;
      if (startDay > lastDay) {
        continue;
      }
      const endDay = Math.min(lastDay, w * 7);
      const label = startDay === endDay ? String(startDay) : `${startDay}–${endDay}`;
      const bucketStartDate = `${yearMonth}-${String(startDay).padStart(2, "0")}`;
      const key = `w${w}`;
      order.push(key);
      map.set(key, {
        label,
        revenueCents: 0,
        expensesCents: 0,
        isFuture: bucketStartDate > todayDate,
      });
    }
  } else {
    const yearStr = range.startDate.slice(0, 4);
    for (let m = 0; m < 12; m += 1) {
      const key = String(m).padStart(2, "0");
      const bucketStartDate = `${yearStr}-${String(m + 1).padStart(2, "0")}-01`;
      order.push(key);
      map.set(key, {
        label: MONTH_SHORT_LABELS[m] ?? key,
        revenueCents: 0,
        expensesCents: 0,
        isFuture: bucketStartDate > todayDate,
      });
    }
  }

  return { order, map };
}

/**
 * Calcula metricas agregadas de solo lectura segun A6 (INC-17), M10 (INC-27/28)
 * y mejoras de claridad analitica (`F2`, `F3`, `F5`, `F6`, `F7`, `F11`):
 * - Clientes distintos: `clientId` unicos en citas con `status <> 'CANCELLED'`.
 * - Recaudacion estimada: suma de `priceCents` (snapshot) solo de `COMPLETED`.
 * - Utilidad neta: `estimatedRevenueCents - totalExpensesCents`.
 * - Ocupacion: `clamp(0, 100, round1(occupiedMinutes / availableMinutes * 100))`,
 *   acotada al tiempo transcurrido, restando bloqueos y excluyendo `NO_SHOW`/`CANCELLED`.
 */
export function computeMetrics(input: ComputeMetricsInput): AdminMetricsDto {
  const timeZone = input.timeZone ?? "America/Guayaquil";
  const nowDate = input.now ?? new Date();
  const nowMs = nowDate.getTime();
  const todayDate = businessDateInTimeZone(nowDate, timeZone);
  const expenses = input.expenses ?? [];
  const previousRevenueCents = input.previousRevenueCents ?? 0;

  const prevComparison = resolvePreviousComparisonRange(input.range, nowDate, timeZone);
  const isPartialPeriod = prevComparison.isPartialPeriod;
  const previousCompareLabel = input.previousCompareLabel ?? prevComparison.compareLabel;

  let confirmedCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let estimatedRevenueCents = 0;
  let projectedRevenueCents = 0;
  let pendingCloseCount = 0;
  let pendingCloseRevenueCents = 0;
  let occupiedMinutes = 0;
  const distinctClientIds = new Set<string>();
  const inRangeAppointmentsCount = new Map<string, number>();

  const { order: seriesOrder, map: seriesMap } = buildInitialSeries(input.range, todayDate);
  const serviceMap = new Map<string, MetricsTopServiceDto>();
  const activeBarberIds = new Set((input.activeBarbers ?? []).map((barber) => barber.id));
  const barberMap = new Map<
    string,
    {
      barberId: string;
      barberName: string;
      completedCount: number;
      noShowCount: number;
      revenueCents: number;
      occupiedMinutes: number;
      active: boolean;
    }
  >();

  // F3: sembrar todos los barberos activos aunque tengan 0 citas en el periodo.
  for (const barber of input.activeBarbers ?? []) {
    barberMap.set(barber.id, {
      barberId: barber.id,
      barberName: barber.name,
      completedCount: 0,
      noShowCount: 0,
      revenueCents: 0,
      occupiedMinutes: 0,
      active: true,
    });
  }

  const clientAggMap = new Map<string, MetricsTopClientDto>();

  for (const appointment of input.appointments) {
    if (appointment.status === "CONFIRMED") {
      confirmedCount += 1;
      const endsAtMs = appointment.endsAt?.getTime() ?? appointment.startsAt?.getTime();
      if (endsAtMs !== undefined && endsAtMs <= nowMs) {
        pendingCloseCount += 1;
        pendingCloseRevenueCents += appointment.priceCents;
      }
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
      inRangeAppointmentsCount.set(
        appointment.clientId,
        (inRangeAppointmentsCount.get(appointment.clientId) ?? 0) + 1,
      );
    }

    const occupiesProductiveChairTime =
      appointment.status === "CONFIRMED" || appointment.status === "COMPLETED";
    if (occupiesProductiveChairTime) {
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
        active: input.activeBarbers ? activeBarberIds.has(appointment.barberId) : true,
      };
      if (appointment.status === "COMPLETED") {
        b.completedCount += 1;
        b.revenueCents += appointment.priceCents;
      } else if (appointment.status === "NO_SHOW") {
        b.noShowCount += 1;
      }
      if (occupiesProductiveChairTime) {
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

  // F3: acotar disponibilidad al tiempo transcurrido cuando `now` cae dentro del periodo
  // y descontar bloqueos de barberos solapados con el horario abierto.
  const isNowInsideRange = todayDate >= input.range.startDate && todayDate <= input.range.endDate;
  const effectiveEndDateExclusive = isNowInsideRange
    ? addBusinessDays(todayDate, 1)
    : input.range.endDateExclusive;
  const effectiveEndsAtMs = isNowInsideRange
    ? zonedDateTimeToUtc(effectiveEndDateExclusive, "00:00", timeZone).getTime()
    : input.range.endsAt.getTime();

  const exceptionsByDate = new Map<string, CalendarExceptionLike>();
  for (const item of input.exceptions) {
    exceptionsByDate.set(item.date, item);
  }

  const activeBarbersCount = Math.max(0, input.activeBarbersCount);
  const openMinutesPerBarber = computeAvailableMinutes(
    input.range.startDate,
    effectiveEndDateExclusive,
    input.businessHours,
    input.exceptions,
    1,
  );
  const blockedMinutesByBarber = computeBlockedMinutesByBarber(
    input.barberBlocks ?? [],
    input.range.startsAt.getTime(),
    effectiveEndsAtMs,
    input.businessHours,
    exceptionsByDate,
    timeZone,
  );

  let totalBlockedMinutes = 0;
  if (activeBarbersCount > 0) {
    if (input.activeBarbers !== undefined) {
      for (const barber of input.activeBarbers) {
        totalBlockedMinutes += Math.min(
          openMinutesPerBarber,
          blockedMinutesByBarber.get(barber.id) ?? 0,
        );
      }
    } else {
      for (const mins of blockedMinutesByBarber.values()) {
        totalBlockedMinutes += Math.min(openMinutesPerBarber, mins);
      }
    }
  }
  const availableMinutes = Math.max(
    0,
    openMinutesPerBarber * activeBarbersCount - totalBlockedMinutes,
  );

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

  // Analítica de clientes (F2 paridad `AT_RISK` + F6 nuevos vs recurrentes en periodos largos)
  let newClientsCount = 0;
  let returningClientsCount = 0;
  const atRiskClients: MetricsAtRiskClientDto[] = [];

  if (input.allClientHistory && input.allClientHistory.length > 0) {
    const rangeStartMs = input.range.startsAt.getTime();
    const rangeEndMs = input.range.endsAt.getTime();
    const firstNonCancelled = new Map<string, number>();
    const inRangeHistoryCount = new Map<string, number>();
    const lastCompleted = new Map<string, { name: string; ms: number }>();
    const completedTimestamps = new Map<string, number[]>();
    const upcomingClients = new Set<string>();
    const clientMeta = new Map<
      string,
      { status: UserStatusDto; role: AppRole; phone: string | null }
    >();

    for (const row of input.allClientHistory) {
      if (!clientMeta.has(row.clientId)) {
        clientMeta.set(row.clientId, {
          status: row.clientStatus ?? "ACTIVE",
          role: row.clientRole ?? "CLIENT",
          phone: row.clientPhone ?? null,
        });
      }
      const ms = row.startsAt.getTime();
      if (row.status !== "CANCELLED") {
        const prev = firstNonCancelled.get(row.clientId);
        if (prev === undefined || ms < prev) {
          firstNonCancelled.set(row.clientId, ms);
        }
        if (ms >= rangeStartMs && ms < rangeEndMs) {
          inRangeHistoryCount.set(row.clientId, (inRangeHistoryCount.get(row.clientId) ?? 0) + 1);
        }
      }
      if (row.status === "COMPLETED") {
        const prev = lastCompleted.get(row.clientId);
        if (!prev || ms > prev.ms) {
          lastCompleted.set(row.clientId, { name: row.clientName, ms });
        }
        const tsList = completedTimestamps.get(row.clientId) ?? [];
        tsList.push(ms);
        completedTimestamps.set(row.clientId, tsList);
      } else if (row.status === "CONFIRMED" && ms >= nowMs) {
        upcomingClients.add(row.clientId);
      }
    }

    for (const clientId of distinctClientIds) {
      const firstMs = firstNonCancelled.get(clientId);
      const visitsInRange = Math.max(
        inRangeHistoryCount.get(clientId) ?? 0,
        inRangeAppointmentsCount.get(clientId) ?? 0,
      );
      const isFirstInRange =
        firstMs !== undefined && firstMs >= rangeStartMs && firstMs < rangeEndMs;
      if (isFirstInRange && visitsInRange < 2) {
        newClientsCount += 1;
      } else {
        returningClientsCount += 1;
      }
    }

    for (const [clientId, info] of lastCompleted.entries()) {
      const meta = clientMeta.get(clientId);
      const avgDaysBetweenVisits = computeAvgDaysBetweenVisits(
        completedTimestamps.get(clientId) ?? [],
      );
      if (
        isAtRiskClient({
          status: meta?.status ?? "ACTIVE",
          role: meta?.role ?? "CLIENT",
          hasCompleted: true,
          lastCompletedMs: info.ms,
          hasUpcoming: upcomingClients.has(clientId),
          nowMs,
          avgDaysBetweenVisits,
        })
      ) {
        atRiskClients.push({
          clientId,
          clientName: info.name,
          lastVisitAt: new Date(info.ms).toISOString(),
          clientPhone: meta?.phone ?? null,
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
    .map((b) => {
      const barberAvailableMinutes = Math.max(
        0,
        openMinutesPerBarber - (blockedMinutesByBarber.get(b.barberId) ?? 0),
      );
      const commissionPercent = input.barberCommissions?.[b.barberId] ?? null;
      const estimatedCommissionCents =
        commissionPercent !== null ? Math.round((b.revenueCents * commissionPercent) / 100) : null;
      return {
        barberId: b.barberId,
        barberName: b.barberName,
        completedCount: b.completedCount,
        noShowCount: b.noShowCount,
        revenueCents: b.revenueCents,
        occupancyPercent:
          barberAvailableMinutes > 0
            ? Math.min(100, Math.max(0, round1((b.occupiedMinutes / barberAvailableMinutes) * 100)))
            : 0,
        active: b.active,
        ...(input.barberCommissions !== undefined
          ? { commissionPercent, estimatedCommissionCents }
          : {}),
      };
    })
    .sort(
      (a, b) =>
        b.revenueCents - a.revenueCents ||
        Number(b.active ?? false) - Number(a.active ?? false) ||
        a.barberName.localeCompare(b.barberName),
    );

  const topClients = Array.from(clientAggMap.values())
    .sort((a, b) => b.totalSpentCents - a.totalSpentCents || b.visitsCount - a.visitsCount)
    .slice(0, 5);

  const series = seriesOrder
    .map((key) => seriesMap.get(key))
    .filter((item): item is MetricsSeriesPointDto => item !== undefined);

  // Fase B — Resumen «Cierre de hoy» cuando el rango seleccionado incluye hoy.
  let todayClosing: MetricsTodayClosingDto | undefined;
  if (isNowInsideRange) {
    let todayCollectedCents = 0;
    let todayCompletedCount = 0;
    let todayPendingCloseCount = 0;
    let todayPendingCloseCents = 0;
    let todayUpcomingCount = 0;
    let todayUpcomingCents = 0;
    let todayNoShowCount = 0;
    let todayNoShowCents = 0;

    for (const appt of input.appointments) {
      if (!appt.startsAt) {
        continue;
      }
      if (businessDateInTimeZone(appt.startsAt, timeZone) !== todayDate) {
        continue;
      }
      if (appt.status === "COMPLETED") {
        todayCompletedCount += 1;
        todayCollectedCents += appt.priceCents;
      } else if (appt.status === "CONFIRMED") {
        const endsAtMs = appt.endsAt?.getTime() ?? appt.startsAt.getTime();
        if (endsAtMs <= nowMs) {
          todayPendingCloseCount += 1;
          todayPendingCloseCents += appt.priceCents;
        } else {
          todayUpcomingCount += 1;
          todayUpcomingCents += appt.priceCents;
        }
      } else if (appt.status === "NO_SHOW") {
        todayNoShowCount += 1;
        todayNoShowCents += appt.priceCents;
      }
    }

    todayClosing = {
      date: todayDate,
      collectedCents: todayCollectedCents,
      completedCount: todayCompletedCount,
      pendingCloseCount: todayPendingCloseCount,
      pendingCloseCents: todayPendingCloseCents,
      upcomingCount: todayUpcomingCount,
      upcomingCents: todayUpcomingCents,
      noShowCount: todayNoShowCount,
      noShowCents: todayNoShowCents,
    };
  }

  const demandHeatmap = computeDemandHeatmap(
    input.appointments,
    input.businessHours,
    timeZone,
    input.exceptions,
  );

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
    pendingCloseCount,
    pendingCloseRevenueCents,
    isPartialPeriod,
    ...(previousCompareLabel !== undefined ? { previousCompareLabel } : {}),
    ...(todayClosing !== undefined ? { todayClosing } : {}),
    demandHeatmap,
  };
}
