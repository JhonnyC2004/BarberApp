import type { MetricsPeriod } from "../../../../shared/contracts";
import { formatMoney, UI_LOCALE } from "../../format";

export const PERIOD_OPTIONS: ReadonlyArray<{ value: MetricsPeriod; label: string }> = [
  { value: "week", label: "Semana" },
  { value: "month", label: "Mes" },
  { value: "year", label: "Año" },
];

export const PREV_PERIOD_LABEL: Record<MetricsPeriod, string> = {
  week: "vs. sem. ant.",
  month: "vs. mes ant.",
  year: "vs. año ant.",
};

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";

const DELAY_CLASSES = [
  "",
  "chart-delay-1",
  "chart-delay-2",
  "chart-delay-3",
  "chart-delay-4",
  "chart-delay-5",
  "chart-delay-6",
  "chart-delay-7",
  "chart-delay-8",
  "chart-delay-9",
  "chart-delay-10",
  "chart-delay-11",
] as const;

const percentFormatter = new Intl.NumberFormat(UI_LOCALE, { maximumFractionDigits: 1 });
const axisWholeFormatter = new Intl.NumberFormat(UI_LOCALE, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** Días de negocio `YYYY-MM-DD` formateados sin desplazarlos de zona horaria. */
const rangeDayFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});
const rangeFullFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const monthNameFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: "UTC",
  month: "long",
});

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTH_FULL_LABELS: Record<string, string> = {
  Ene: "Enero",
  Feb: "Febrero",
  Mar: "Marzo",
  Abr: "Abril",
  May: "Mayo",
  Jun: "Junio",
  Jul: "Julio",
  Ago: "Agosto",
  Sep: "Septiembre",
  Oct: "Octubre",
  Nov: "Noviembre",
  Dic: "Diciembre",
};

const DAY_FULL_LABELS: Record<string, string> = {
  Lun: "Lunes",
  Mar: "Martes",
  Mié: "Miércoles",
  Mie: "Miércoles",
  Jue: "Jueves",
  Vie: "Viernes",
  Sáb: "Sábado",
  Sab: "Sábado",
  Dom: "Domingo",
};

const MONTH_COMPACT_LABELS: Record<string, string> = {
  Ene: "E",
  Feb: "F",
  Mar: "M",
  Abr: "A",
  May: "M",
  Jun: "J",
  Jul: "J",
  Ago: "A",
  Sep: "S",
  Oct: "O",
  Nov: "N",
  Dic: "D",
};

function parseIsoDateUtc(isoDate: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatIsoDateUtc(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function delayClass(index: number): string {
  return DELAY_CLASSES[Math.min(index, DELAY_CLASSES.length - 1)] ?? "";
}

export function formatPercent(value: number): string {
  return `${percentFormatter.format(value)}%`;
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function formatRange(startDate: string, endDate: string): string {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startDate} – ${endDate}`;
  }
  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  const startLabel = (sameYear ? rangeDayFormatter : rangeFullFormatter).format(start);
  return `${startLabel} – ${rangeFullFormatter.format(end)}`;
}

/**
 * Desplaza una fecha de negocio `YYYY-MM-DD` un periodo calendario en UTC sin desbordes:
 * - `week`: ±7 días
 * - `month`: ±1 mes acotado al último día del mes destino
 * - `year`: ±1 año acotado al último día del mes destino (29 feb → 28 feb)
 */
export function shiftAnchorByPeriod(
  anchorDate: string,
  period: MetricsPeriod,
  delta: -1 | 1,
): string {
  const parsed = parseIsoDateUtc(anchorDate);
  if (!parsed) {
    return anchorDate;
  }
  if (period === "week") {
    const shifted = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + delta * 7));
    return formatIsoDateUtc(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  }
  const targetFirst =
    period === "month"
      ? new Date(Date.UTC(parsed.year, parsed.month + delta, 1))
      : new Date(Date.UTC(parsed.year + delta, parsed.month, 1));
  const targetYear = targetFirst.getUTCFullYear();
  const targetMonth = targetFirst.getUTCMonth();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return formatIsoDateUtc(targetYear, targetMonth, Math.min(parsed.day, lastDay));
}

/** Título corto en español natural para la cabecera del periodo activo (`F9`). */
export function formatPeriodTitle(
  period: MetricsPeriod,
  startDate: string,
  endDate: string,
): string {
  if (period === "week") {
    return formatRange(startDate, endDate);
  }
  const start = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) {
    return formatRange(startDate, endDate);
  }
  if (period === "year") {
    return String(start.getUTCFullYear());
  }
  const rawMonth = monthNameFormatter.format(start);
  const capitalizedMonth =
    rawMonth.length > 0 ? rawMonth.charAt(0).toLocaleUpperCase(UI_LOCALE) + rawMonth.slice(1) : "";
  return `${capitalizedMonth} ${start.getUTCFullYear()}`;
}

/** Expande abreviaturas de meses y días para lectores de pantalla y detalle (`F16`). */
export function fullBucketLabel(label: string, isAnnual?: boolean): string {
  if (isAnnual === false) {
    return DAY_FULL_LABELS[label] ?? MONTH_FULL_LABELS[label] ?? label;
  }
  return MONTH_FULL_LABELS[label] ?? DAY_FULL_LABELS[label] ?? label;
}

/** Inicial de una letra para los 12 meses en pantallas angostas (`F1`). */
export function compactBucketLabel(label: string, isAnnual: boolean): string {
  if (!isAnnual) {
    return label;
  }
  return MONTH_COMPACT_LABELS[label] ?? label.slice(0, 1).toUpperCase();
}

/** Redondea el tope del eje Y hacia un valor legible en USD (p. ej. 50, 100, 250, 500). */
export function niceAxisMaxCents(rawMaxCents: number): number {
  if (rawMaxCents <= 0) {
    return 1000;
  }
  const dollars = rawMaxCents / 100;
  const exp = Math.floor(Math.log10(dollars));
  const base = 10 ** exp;
  const frac = dollars / base;
  const niceFrac = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  return Math.max(100, Math.round(niceFrac * base * 100));
}

export function formatAxisMoney(cents: number): string {
  if (cents === 0) {
    return "$0";
  }
  if (cents % 100 === 0) {
    return axisWholeFormatter.format(cents / 100);
  }
  return formatMoney(cents);
}

/** Barra SVG con esquinas superiores redondeadas y base completamente plana sobre el eje X. */
export function topRoundedBarPath(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): string {
  const r = Math.max(0, Math.min(radius, w / 2, h));
  const bottom = y + h;
  return [
    `M ${x} ${bottom}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${x + w - r} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + r}`,
    `L ${x + w} ${bottom}`,
    "Z",
  ].join(" ");
}
