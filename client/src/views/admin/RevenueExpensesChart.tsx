import { useEffect, useRef, useState } from "react";
import type { MetricsSeriesPointDto } from "../../../../shared/contracts";
import { formatMoney } from "../../format";
import {
  delayClass,
  FOCUS_RING,
  formatAxisMoney,
  fullBucketLabel,
  niceAxisMaxCents,
  topRoundedBarPath,
} from "./metricsFormat";

/** Clases estáticas para que Tailwind las detecte (una columna por punto de la serie). */
const CHART_COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
  7: "grid-cols-7",
  8: "grid-cols-8",
  9: "grid-cols-9",
  10: "grid-cols-10",
  11: "grid-cols-11",
  12: "grid-cols-12",
};

/** Barra horizontal SVG declarativa (cero `style=` inline, sin deformación de radios). */
export function AnimatedBar({
  percent,
  fillClass,
  delayIdx = 0,
}: {
  percent: number;
  fillClass: string;
  delayIdx?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <svg
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block h-2 w-full overflow-hidden rounded-full bg-brand-border"
    >
      <rect
        x="0"
        y="0"
        width={clamped}
        height="8"
        className={`chart-bar-x ${delayClass(delayIdx)} ${fillClass}`}
      />
    </svg>
  );
}

/**
 * Gráfico SVG comparativo Ingresos (azul) vs. Gastos (rojo), 100 % CSP-safe:
 * - Rejilla 2×2 que alinea el eje Y exclusivamente con la altura del SVG (`F12`).
 * - Barras con tope redondeado y base plana, sin scroll horizontal en ningún viewport (`F1`).
 * - Selección táctil y por teclado (`Escape` limpia) + tabla `sr-only` para lectores de pantalla.
 */
export function RevenueExpensesChart({ series }: { series: ReadonlyArray<MetricsSeriesPointDto> }) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const rawMax = Math.max(...series.flatMap((d) => [d.revenueCents, d.expensesCents]), 1);
  const axisMax = niceAxisMaxCents(rawMax);
  const count = Math.max(series.length, 1);
  const isAnnual = series.length > 7;
  const svgWidth = isAnnual ? 560 : 460;
  const svgHeight = isAnnual ? 196 : 172;
  const padTop = 8;
  const baselineY = svgHeight - 8;
  const plotH = baselineY - padTop;
  const groupW = svgWidth / count;
  const barW = Math.min(26, groupW * 0.3);
  const gap = Math.min(4, Math.max(2, groupW * 0.05));

  // Auto-scroll en móvil anual hacia el último mes con movimiento para evitar abrir en blanco (`F17` + `F1`).
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!isAnnual || !el) {
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) {
      return;
    }
    let lastActiveIdx = -1;
    for (let i = series.length - 1; i >= 0; i -= 1) {
      const point = series[i];
      if (point && (point.revenueCents > 0 || point.expensesCents > 0)) {
        lastActiveIdx = i;
        break;
      }
    }
    if (lastActiveIdx >= 0) {
      const targetCenter = ((lastActiveIdx + 0.5) / Math.max(series.length, 1)) * el.scrollWidth;
      el.scrollLeft = Math.max(0, Math.min(maxScroll, targetCenter - el.clientWidth * 0.72));
    }
  }, [isAnnual, series]);

  const activeIdx = selectedIdx !== null && selectedIdx < series.length ? selectedIdx : null;
  const activePoint = activeIdx !== null ? (series[activeIdx] ?? null) : null;
  const activeNet = activePoint ? activePoint.revenueCents - activePoint.expensesCents : 0;

  return (
    <figure
      className="m-0 space-y-2.5"
      onKeyDown={(event) => {
        if (event.key === "Escape" && activeIdx !== null) {
          setSelectedIdx(null);
        }
      }}
    >
      <figcaption className="sr-only">
        Gráfico comparativo de ingresos y gastos por tramo del periodo en dólares estadounidenses.
      </figcaption>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-1.5">
        {/* Eje Y en SVG con altura fija acoplada al área de trazado (`F18`: alineación al píxel) */}
        <svg
          viewBox={`0 0 56 ${svgHeight}`}
          aria-hidden="true"
          className={`block w-12 shrink-0 sm:w-14 ${isAnnual ? "h-[196px]" : "h-[172px]"}`}
        >
          {[0, 0.5, 1].map((tick) => {
            const y = padTop + plotH * tick;
            const value = tick === 1 ? 0 : Math.round(axisMax * (1 - tick));
            return (
              <text
                key={tick}
                x="52"
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={isAnnual ? "12" : "11"}
                fontWeight="600"
                className="fill-brand-ink/60 tabular-nums"
              >
                {formatAxisMoney(value)}
              </text>
            );
          })}
        </svg>

        <div
          ref={scrollContainerRef}
          className={isAnnual ? "overflow-x-auto pb-1 sm:overflow-visible sm:pb-0" : "min-w-0"}
        >
          <div className={isAnnual ? "min-w-[432px] sm:min-w-0" : "w-full"}>
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className={`block w-full ${isAnnual ? "h-[196px]" : "h-[172px]"}`}
            >
              {[0, 0.5].map((tick) => {
                const y = padTop + plotH * tick;
                return (
                  <line
                    key={tick}
                    x1="0"
                    y1={y}
                    x2={svgWidth}
                    y2={y}
                    strokeDasharray="4 4"
                    vectorEffect="non-scaling-stroke"
                    className="stroke-brand-border"
                  />
                );
              })}
              <line
                x1="0"
                y1={baselineY}
                x2={svgWidth}
                y2={baselineY}
                vectorEffect="non-scaling-stroke"
                className="stroke-brand-ink/45"
              />
              {series.map((point, index) => {
                const cx = index * groupW + groupW / 2;
                const revH = Math.max(4, (point.revenueCents / axisMax) * plotH);
                const expH = Math.max(4, (point.expensesCents / axisMax) * plotH);
                const dc = delayClass(index);
                const isSelected = activeIdx === index;
                const isDimmed = activeIdx !== null && !isSelected;
                const fullLabel = fullBucketLabel(point.label, isAnnual);

                return (
                  <g
                    key={`${point.label}-${index}`}
                    onClick={() => setSelectedIdx(isSelected ? null : index)}
                    className={`cursor-pointer transition-opacity duration-150 ${
                      isDimmed ? "opacity-55" : ""
                    }`}
                  >
                    <rect
                      x={index * groupW + 2}
                      y={0}
                      width={Math.max(0, groupW - 4)}
                      height={baselineY}
                      rx="6"
                      className={
                        isSelected
                          ? "fill-brand-blue/10"
                          : "fill-transparent transition-colors duration-150 hover:fill-brand-blue/5"
                      }
                    />
                    {point.revenueCents > 0 && (
                      <path
                        d={topRoundedBarPath(cx - barW - gap / 2, baselineY - revH, barW, revH, 4)}
                        className={`chart-bar-y fill-brand-blue ${dc}`}
                      >
                        <title>{`${fullLabel} · Ingresos ${formatMoney(point.revenueCents)}`}</title>
                      </path>
                    )}
                    {point.expensesCents > 0 && (
                      <path
                        d={topRoundedBarPath(cx + gap / 2, baselineY - expH, barW, expH, 4)}
                        className={`chart-bar-y fill-brand-red ${dc}`}
                      >
                        <title>{`${fullLabel} · Gastos ${formatMoney(point.expensesCents)}`}</title>
                      </path>
                    )}
                  </g>
                );
              })}
            </svg>

            <div
              role="group"
              aria-label="Seleccionar tramo del periodo"
              className={`mt-1.5 grid items-center ${CHART_COLUMNS[count] ?? "grid-cols-12"}`}
            >
              {series.map((point, index) => {
                const isSelected = activeIdx === index;
                const fullLabel = fullBucketLabel(point.label, isAnnual);
                const netCents = point.revenueCents - point.expensesCents;

                return (
                  <button
                    key={`${point.label}-${index}`}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${fullLabel}: ingresos ${formatMoney(point.revenueCents)}, gastos ${formatMoney(point.expensesCents)}, balance ${formatMoney(netCents)}${point.isFuture ? " (tramo futuro)" : ""}`}
                    onClick={() => setSelectedIdx(isSelected ? null : index)}
                    className={`tactile-press mx-0.5 flex min-h-11 min-w-0 cursor-pointer items-center justify-center rounded-lg border-0 px-0.5 text-[11px] font-bold sm:min-h-9 ${FOCUS_RING} ${
                      isSelected
                        ? "bg-brand-ink text-brand-white"
                        : point.isFuture
                          ? "bg-transparent text-brand-ink opacity-60 hover:bg-brand-surface hover:opacity-85"
                          : "bg-transparent text-brand-ink/70 hover:bg-brand-surface hover:text-brand-ink"
                    }`}
                  >
                    <span className="truncate">{point.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div
        aria-live="polite"
        className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-xl border border-brand-border bg-brand-surface px-3 py-2 text-xs"
      >
        {activePoint ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <strong className="font-extrabold text-brand-ink">
                {fullBucketLabel(activePoint.label, isAnnual)}
              </strong>
              {activePoint.isFuture && (
                <span className="font-medium text-brand-ink/65">· Próximo</span>
              )}
              <span className="font-semibold text-brand-blue">
                {`Ingresos ${formatMoney(activePoint.revenueCents)}`}
              </span>
              <span className="font-semibold text-brand-red">
                {`Gastos ${formatMoney(activePoint.expensesCents)}`}
              </span>
              <span
                className={`font-semibold ${
                  activeNet < 0 ? "text-brand-red-dark" : "text-brand-ink/75"
                }`}
              >
                {`Balance ${formatMoney(activeNet)}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedIdx(null)}
              className={`tactile-press min-h-11 cursor-pointer rounded-lg border border-brand-control-border bg-brand-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:border-brand-ink/60 sm:min-h-8 ${FOCUS_RING}`}
            >
              Limpiar
            </button>
          </>
        ) : (
          <span className="text-brand-ink/65">
            Toca o selecciona un tramo del gráfico para ver sus cifras exactas.
          </span>
        )}
      </div>

      <table className="sr-only">
        <caption>Ingresos y gastos por tramo del periodo, en USD</caption>
        <thead>
          <tr>
            <th scope="col">Tramo</th>
            <th scope="col">Ingresos</th>
            <th scope="col">Gastos</th>
            <th scope="col">Balance</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point, index) => (
            <tr key={`${point.label}-${index}`}>
              <th scope="row">{fullBucketLabel(point.label, isAnnual)}</th>
              <td>{formatMoney(point.revenueCents)}</td>
              <td>{formatMoney(point.expensesCents)}</td>
              <td>{formatMoney(point.revenueCents - point.expensesCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
