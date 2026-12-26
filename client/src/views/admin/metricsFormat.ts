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

/** Índice determinista por `barberId` para que la foto de respaldo no cambie con el ranking. */
export function stableBarberIndex(barberId: string): number {
  let hash = 0;
  for (let i = 0; i < barberId.length; i += 1) {
    hash = (hash * 31 + barberId.charCodeAt(i)) >>> 0;
  }
  return hash % 3;
}
