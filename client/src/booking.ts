import type { AvailabilitySlotDto } from "../../shared/contracts";
import {
  BUSINESS_UTC_OFFSET,
  formatMoney,
  formatTime,
  shiftBusinessDate,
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

export interface WhatsAppSummaryParams {
  clientName: string;
  barberName: string;
  serviceName: string;
  durationMin: number;
  priceCents: number;
  startsAt: string;
  shopName: string;
  shopAddress?: string | null;
}

export const DEFAULT_BOOKING_HORIZON_DAYS = 30;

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

/** Enlace `wa.me` sin costo de API con el resumen completo de la cita confirmada. */
export function buildWhatsAppBookingUrl(
  config: ShopConfig,
  summary: WhatsAppSummaryParams,
): string | null {
  if (!config.whatsappPhoneDigits) {
    return null;
  }

  const lines = [
    `Hola ${summary.shopName}, acabo de agendar mi cita:`,
    `• Cliente: ${summary.clientName}`,
    `• Barbero: ${summary.barberName}`,
    `• Servicio: ${summary.serviceName} (${summary.durationMin} min)`,
    `• Fecha: ${formatLongBusinessDate(summary.startsAt)}`,
    `• Hora: ${formatTime(summary.startsAt)}`,
    `• Precio: ${formatMoney(summary.priceCents)}`,
  ];
  if (summary.shopAddress) {
    lines.push(`• Dirección: ${summary.shopAddress}`);
  }

  return `https://wa.me/${config.whatsappPhoneDigits}?text=${encodeURIComponent(lines.join("\n"))}`;
}
