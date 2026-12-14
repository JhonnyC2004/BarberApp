import type { BarberBlockDto } from "../../shared/contracts";

export const UI_LOCALE = "es-EC";
export const UI_TIME_ZONE = "America/Guayaquil";

/** Ecuador no aplica horario de verano (ADR-0001): la hora de pared es UTC-5. */
export const BUSINESS_UTC_OFFSET = "-05:00";

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** C-01: un input `type="date"` puede quedar vacío; nunca debe romper el render. */
function isValidBusinessDate(value: string): boolean {
  if (!BUSINESS_DATE.test(value)) {
    return false;
  }
  const instant = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(instant.getTime()) && instant.toISOString().startsWith(value);
}

const dateTimeFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

const dateFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  dateStyle: "medium",
});

const timeFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const moneyFormatter = new Intl.NumberFormat(UI_LOCALE, {
  style: "currency",
  currency: "USD",
});

export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
}

/** USD desde `price_cents` (centavos), con el locale del negocio. */
export function formatMoney(priceCents: number): string {
  return moneyFormatter.format(priceCents / 100);
}

/** Suma dias a una fecha de negocio `YYYY-MM-DD` sin salir de la zona del negocio. */
export function shiftBusinessDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));

  const parts: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(shifted)) {
    if (part.type !== "literal") {
      parts[part.type] = part.value;
    }
  }

  return `${parts.year ?? "1970"}-${parts.month ?? "01"}-${parts.day ?? "01"}`;
}

/** Fecha de negocio `YYYY-MM-DD` en `America/Guayaquil` para `/api/availability`. */
export function toBusinessDate(instant: Date): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: UI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") {
      parts[part.type] = part.value;
    }
  }

  return `${parts.year ?? "0000"}-${parts.month ?? "01"}-${parts.day ?? "01"}`;
}

/**
 * D4: un `datetime-local` es hora de pared en `America/Guayaquil`. Se envía
 * como ISO 8601 con offset explícito (INC-06 rechaza fechas sin zona).
 */
export function wallTimeToIso(local: string): string {
  if (!LOCAL_DATE_TIME.test(local)) {
    throw new RangeError("Fecha y hora invalidas");
  }
  const instant = new Date(`${local}:00${BUSINESS_UTC_OFFSET}`);
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("Fecha y hora invalidas");
  }
  return instant.toISOString();
}

/** Inversa de `wallTimeToIso`: ISO UTC → valor editable en `datetime-local`. */
export function isoToWallTime(iso: string): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: UI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(iso))) {
    if (part.type !== "literal") {
      parts[part.type] = part.value;
    }
  }
  return `${parts.year ?? "1970"}-${parts.month ?? "01"}-${parts.day ?? "01"}T${parts.hour ?? "00"}:${parts.minute ?? "00"}`;
}

/**
 * Rango UTC semiabierto `[inicio, fin)` del día de negocio en Guayaquil.
 * Devuelve `null` si la fecha está vacía o es inválida (C-01).
 */
export function businessDayUtcRange(date: string): { start: string; end: string } | null {
  if (!isValidBusinessDate(date)) {
    return null;
  }
  return {
    start: wallTimeToIso(`${date}T00:00`),
    end: wallTimeToIso(`${shiftBusinessDate(date, 1)}T00:00`),
  };
}

/** D4: filtro en cliente sobre `GET /api/blocks`, sin añadir filtros al backend. */
export function blocksForBusinessDate(blocks: BarberBlockDto[], date: string): BarberBlockDto[] {
  const range = businessDayUtcRange(date);
  if (!range) {
    return [];
  }
  return blocks.filter((block) => block.startsAt < range.end && block.endsAt > range.start);
}
