import type { AvailabilitySlotDto, PublicConfigResponse } from "../../shared/contracts";
import {
  BUSINESS_UTC_OFFSET,
  formatMoney,
  formatTime,
  shiftBusinessDate,
  toBusinessDate,
  UI_LOCALE,
  UI_TIME_ZONE,
} from "./format";

export interface ShopConfig {
  shopName: string;
  shopAddress: string | null;
  whatsappPhoneDigits: string | null;
  whatsappHelpUrl: string | null;
}

export interface BookingDayOption {
  date: string;
  weekdayShort: string;
  dayNumber: string;
  monthLabel: string;
}

export interface GroupedSlots {
  morning: AvailabilitySlotDto[];
  afternoon: AvailabilitySlotDto[];
}

export interface SlotTimeBlock {
  key: string;
  label: string;
  items: AvailabilitySlotDto[];
}

export interface GroupedSlotBlocks {
  morning: SlotTimeBlock[];
  afternoon: SlotTimeBlock[];
}

export interface WhatsAppSummaryParams {
  clientName: string;
  barberName: string;
  serviceName: string;
  durationMin: number;
  priceCents: number;
  startsAt: string;
  shopName: string;
  shopAddress?: string | null;
  referenceCode?: string;
  cancellationWindowHours?: number;
}

export interface CalendarIcsParams extends WhatsAppSummaryParams {
  appointmentId: string;
}

export const DEFAULT_BOOKING_HORIZON_DAYS = 30;
export const DEFAULT_MIN_LEAD_MINUTES = 60;
export const DEFAULT_CANCELLATION_WINDOW_HOURS = 4;
export const MAX_BOOKING_SERVICES = 6;

export const DEFAULT_PUBLIC_CONFIG: PublicConfigResponse = {
  bookingHorizonDays: DEFAULT_BOOKING_HORIZON_DAYS,
  minLeadMinutes: DEFAULT_MIN_LEAD_MINUTES,
  cancellationWindowHours: DEFAULT_CANCELLATION_WINDOW_HOURS,
};

/** Etiqueta corta para la ventana de cancelación (`"4 h"`). */
export function formatCancellationWindow(hours: number): string {
  return `${hours} h`;
}

/** Verifica si el cliente aún puede cancelar (`ahora ≤ inicio − ventana`, regla AGENTS §4). */
export function canClientCancelAppointment(
  startsAtIso: string,
  nowMs: number,
  cancellationWindowHours = DEFAULT_CANCELLATION_WINDOW_HOURS,
): boolean {
  const startMs = Date.parse(startsAtIso);
  if (Number.isNaN(startMs)) {
    return false;
  }
  return nowMs <= startMs - cancellationWindowHours * 3_600_000;
}

const hourFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: UI_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

const weekdayFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  weekday: "short",
});

const monthFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  month: "long",
});

const longDateFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

function sanitizeHttpsUrl(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeWhatsAppPhone(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? digits : null;
}

export function getShopConfig(
  env: Partial<Record<string, string | undefined>> = import.meta.env,
): ShopConfig {
  const shopName = env.VITE_SHOP_NAME?.trim() || "BarberApp";
  const shopAddress = env.VITE_SHOP_ADDRESS?.trim() || null;
  const whatsappPhoneDigits = sanitizeWhatsAppPhone(env.VITE_WHATSAPP_PHONE);
  const whatsappHelpUrl = sanitizeHttpsUrl(env.VITE_WHATSAPP_HELP_URL);

  return {
    shopName,
    shopAddress,
    whatsappPhoneDigits,
    whatsappHelpUrl,
  };
}

/** Iniciales para avatar monograma clásico (sin subida de fotos en M8). */
export function barberInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return "BP";
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

/** Primer nombre para encabezados cortos (ej. `"¡LISTO, ANDRÉS!"`). */
export function firstNameOf(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0];
  return first || "Cliente";
}

/** Agrupa slots disponibles en MAÑANA (< 12:00) y TARDE (>= 12:00) en `America/Guayaquil`. */
export function groupSlotsByPeriod(slots: ReadonlyArray<AvailabilitySlotDto>): GroupedSlots {
  const morning: AvailabilitySlotDto[] = [];
  const afternoon: AvailabilitySlotDto[] = [];

  for (const slot of slots) {
    const hour = Number(hourFormatter.format(new Date(slot.startsAt)));
    if (hour < 12) {
      morning.push(slot);
    } else {
      afternoon.push(slot);
    }
  }

  return { morning, afternoon };
}

function buildTwoHourBlocks(slots: ReadonlyArray<AvailabilitySlotDto>): SlotTimeBlock[] {
  const buckets = new Map<number, AvailabilitySlotDto[]>();
  for (const slot of slots) {
    const hour = Number(hourFormatter.format(new Date(slot.startsAt)));
    const blockStart = Math.floor(hour / 2) * 2;
    const list = buckets.get(blockStart);
    if (list) {
      list.push(slot);
    } else {
      buckets.set(blockStart, [slot]);
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([startHour, items]) => {
      const endHour = startHour + 2;
      const startLabel = `${String(startHour).padStart(2, "0")}:00`;
      const endLabel = `${String(endHour).padStart(2, "0")}:00`;
      return {
        key: `${startLabel}-${endLabel}`,
        label: `${startLabel} – ${endLabel}`,
        items,
      };
    });
}

/** Agrupa slots en `MAÑANA` / `TARDE` y sub-bloques de 2 h en `America/Guayaquil` (F11). */
export function groupSlotsByTimeBlocks(
  slots: ReadonlyArray<AvailabilitySlotDto>,
): GroupedSlotBlocks {
  const { morning, afternoon } = groupSlotsByPeriod(slots);
  return {
    morning: buildTwoHourBlocks(morning),
    afternoon: buildTwoHourBlocks(afternoon),
  };
}

/** Rango horario legible en `America/Guayaquil`, p. ej. `"10:30 – 11:15"` (F16). */
export function formatTimeRange(startsAtIso: string, durationMin: number): string {
  const startMs = Date.parse(startsAtIso);
  if (Number.isNaN(startMs)) {
    return formatTime(startsAtIso);
  }
  const endIso = new Date(startMs + durationMin * 60_000).toISOString();
  return `${formatTime(startsAtIso)} – ${formatTime(endIso)}`;
}

/** Fecha larga legible en `America/Guayaquil`, p. ej. `"lunes, 7 de diciembre"`. */
export function formatLongBusinessDate(dateOrIso: string): string {
  const instant =
    dateOrIso.length === 10
      ? new Date(`${dateOrIso}T12:00:00${BUSINESS_UTC_OFFSET}`)
      : new Date(dateOrIso);
  return longDateFormatter.format(instant);
}

/** Genera la franja horizontal de días hábiles dentro de `[minDate, maxDate]`. */
export function buildBookingDays(
  windowStart: string,
  maxDate: string,
  count = 7,
): BookingDayOption[] {
  const days: BookingDayOption[] = [];

  for (let offset = 0; offset < count; offset += 1) {
    const date = shiftBusinessDate(windowStart, offset);
    if (date > maxDate) {
      break;
    }
    const midday = new Date(`${date}T12:00:00${BUSINESS_UTC_OFFSET}`);
    const weekdayShort = weekdayFormatter.format(midday).replace(".", "").slice(0, 3).toUpperCase();
    const dayNumber = String(Number(date.slice(8, 10)));
    const monthLabel = monthFormatter.format(midday).toUpperCase();

    days.push({ date, weekdayShort, dayNumber, monthLabel });
  }

  return days;
}

/** Etiqueta de mes para la tira visible (`"DICIEMBRE"` o `"DICIEMBRE / ENERO"`). */
export function formatVisibleDaysMonthLabel(days: ReadonlyArray<BookingDayOption>): string {
  const first = days[0]?.monthLabel;
  const last = days[days.length - 1]?.monthLabel;
  if (!first) {
    return "";
  }
  if (!last || last === first) {
    return first;
  }
  return `${first} / ${last}`;
}

/**
 * Calcula un `windowStart` que evite dejar un chip solitario al elegir fechas
 * cercanas o iguales a `maxDate` desde «Otra fecha».
 */
export function windowStartForDate(
  targetDate: string,
  minDate: string,
  maxDate: string,
  count = 7,
): string {
  const latestStart = shiftBusinessDate(maxDate, -(count - 1));
  const maxWindowStart = latestStart < minDate ? minDate : latestStart;
  if (targetDate < minDate) {
    return minDate;
  }
  if (targetDate > maxWindowStart) {
    return maxWindowStart;
  }
  return targetDate;
}

/**
 * Desplaza la ventana semanal de 7 días manteniendo `date` siempre dentro de
 * `[nextWindowStart, min(nextWindowStart + 6, maxDate)]` (F12) y evitando un
 * chip solitario en `maxDate` (I-04).
 */
export function shiftBookingWeek(
  windowStart: string,
  currentDate: string,
  delta: number,
  minDate: string,
  maxDate: string,
): { windowStart: string; date: string } {
  const candidate = shiftBusinessDate(windowStart, delta);
  const rawNextWindowStart = candidate < minDate ? minDate : candidate;
  if (rawNextWindowStart > maxDate) {
    return { windowStart, date: currentDate };
  }
  const latestStart = shiftBusinessDate(maxDate, -6);
  const nextWindowStart =
    rawNextWindowStart === maxDate && latestStart >= minDate && latestStart < maxDate
      ? latestStart
      : rawNextWindowStart;
  const windowEnd = shiftBusinessDate(nextWindowStart, 6);
  const cappedEnd = windowEnd > maxDate ? maxDate : windowEnd;
  const nextDate =
    currentDate < nextWindowStart || currentDate > cappedEnd ? nextWindowStart : currentDate;

  return { windowStart: nextWindowStart, date: nextDate };
}

/** Enlace opcional de ayuda por WhatsApp (`VITE_WHATSAPP_HELP_URL` o `wa.me` con saludo). */
export function buildWhatsAppHelpUrl(config: ShopConfig): string | null {
  if (config.whatsappHelpUrl) {
    return config.whatsappHelpUrl;
  }
  if (!config.whatsappPhoneDigits) {
    return null;
  }
  const text = encodeURIComponent(`Hola ${config.shopName}, necesito ayuda con mi cita.`);
  return `https://wa.me/${config.whatsappPhoneDigits}?text=${text}`;
}

/** Código corto legible para referencia del cliente en el comprobante (F20). */
export function shortAppointmentCode(appointmentId: string): string {
  const cleaned = appointmentId.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return cleaned.length > 0 ? cleaned.slice(-6) : "CITA";
}

/** Texto reutilizable de resumen de cita para copiar o compartir por WhatsApp (F20). */
export function formatBookingSummaryText(summary: WhatsAppSummaryParams): string {
  const lines = [
    `Hola ${summary.shopName}, acabo de agendar mi cita:`,
    ...(summary.referenceCode ? [`• Referencia: #${summary.referenceCode}`] : []),
    `• Cliente: ${summary.clientName}`,
    `• Barbero: ${summary.barberName}`,
    `• Servicio: ${summary.serviceName} (${summary.durationMin} min)`,
    `• Fecha: ${formatLongBusinessDate(summary.startsAt)}`,
    `• Hora: ${formatTimeRange(summary.startsAt, summary.durationMin)}`,
    `• Precio: ${formatMoney(summary.priceCents)}`,
  ];
  if (summary.shopAddress) {
    lines.push(`• Dirección: ${summary.shopAddress}`);
  }
  const windowLabel = formatCancellationWindow(
    summary.cancellationWindowHours ?? DEFAULT_CANCELLATION_WINDOW_HOURS,
  );
  lines.push(`• Pago en el local. Cancelación sin costo hasta ${windowLabel} antes.`);
  return lines.join("\n");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function toIcsUtcStamp(instant: Date): string {
  const iso = instant.toISOString();
  return iso.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Genera un evento RFC 5545 (`.ics`) sin dependencias externas ni servidor (F20). */
export function buildAppointmentIcs(params: CalendarIcsParams): string {
  const start = new Date(params.startsAt);
  const end = new Date(start.getTime() + params.durationMin * 60_000);
  const referenceCode = params.referenceCode ?? shortAppointmentCode(params.appointmentId);
  const uid = `${params.appointmentId}@barberia.local`;
  const summary = `Cita en ${params.shopName}: ${params.serviceName}`;
  const windowLabel = formatCancellationWindow(
    params.cancellationWindowHours ?? DEFAULT_CANCELLATION_WINDOW_HOURS,
  );
  const description = [
    `Referencia: #${referenceCode}`,
    `Barbero: ${params.barberName}`,
    `Servicio: ${params.serviceName} (${params.durationMin} min)`,
    `Total: ${formatMoney(params.priceCents)}`,
    `Pago en el local. Cancelación sin costo hasta ${windowLabel} antes.`,
  ].join("\n");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BarberApp//Reservas//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${toIcsUtcStamp(new Date())}`,
    `DTSTART:${toIcsUtcStamp(start)}`,
    `DTEND:${toIcsUtcStamp(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...(params.shopAddress ? [`LOCATION:${escapeIcsText(params.shopAddress)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.join("\r\n")}\r\n`;
}

/** Dispara la descarga local del `.ics` difiriendo `revokeObjectURL` (P-07). */
export function downloadAppointmentIcs(params: CalendarIcsParams): void {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return;
  }
  const ics = buildAppointmentIcs(params);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const businessDate = toBusinessDate(new Date(params.startsAt));
  link.href = url;
  link.download = `cita-barberia-${businessDate}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Enlace `wa.me` sin costo de API con el resumen completo de la cita confirmada. */
export function buildWhatsAppBookingUrl(
  config: ShopConfig,
  summary: WhatsAppSummaryParams,
): string | null {
  if (!config.whatsappPhoneDigits) {
    return null;
  }

  return `https://wa.me/${config.whatsappPhoneDigits}?text=${encodeURIComponent(
    formatBookingSummaryText(summary),
  )}`;
}
