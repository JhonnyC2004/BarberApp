import { useState } from "react";
import type { MetricsSeriesPointDto } from "../../../../shared/contracts";
import { formatMoney } from "../../format";
import {
  delayClass,
  FOCUS_RING,
  formatAxisMoney,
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
 * - Eje Y fijo a la izquierda con marcas `0`, punto medio y máximo redondeado.
 * - Barras con tope redondeado y base plana (escala uniforme sin deformación).
 * - Scroll horizontal suave solo en vista anual (`> 7` puntos) en móvil.
 * - Selección táctil y por teclado por tramo + tabla `sr-only` para lectores de pantalla.
 */
export function RevenueExpensesChart({ series }: { series: ReadonlyArray<MetricsSeriesPointDto> }) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const rawMax = Math.max(...series.flatMap((d) => [d.revenueCents, d.expensesCents]), 1);
  const axisMax = niceAxisMaxCents(rawMax);
  const count = Math.max(series.length, 1);
  const needsHorizontalScroll = series.length > 7;
  const width = needsHorizontalScroll ? 560 : 460;
  const height = needsHorizontalScroll ? 196 : 172;
  const padTop = 6;
  const baselineY = height - 1;
  const plotH = baselineY - padTop;
  const groupW = width / count;
  const barW = Math.min(26, groupW * 0.3);
  const gap = Math.min(4, Math.max(2, groupW * 0.05));

  const activeIdx = selectedIdx !== null && selectedIdx < series.length ? selectedIdx : null;
  const activePoint = activeIdx !== null ? (series[activeIdx] ?? null) : null;
  const activeNet = activePoint ? activePoint.revenueCents - activePoint.expensesCents : 0;

  return (
    <figure className="m-0 space-y-2.5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-stretch gap-2.5">
        <div
          aria-hidden="true"
          className={`flex flex-col justify-between pt-1 text-right text-[11px] font-medium leading-none tabular-nums text-brand-ink/60 ${
            needsHorizontalScroll ? "pb-12" : "pb-11"
          }`}
        >
          <span>{formatAxisMoney(axisMax)}</span>
          <span>{formatAxisMoney(Math.round(axisMax / 2))}</span>
          <span>$0</span>
        </div>

        <div className={needsHorizontalScroll ? "overflow-x-auto pb-1" : "min-w-0"}>
          <div className={needsHorizontalScroll ? "min-w-[440px]" : "w-full"}>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              aria-hidden="true"
              className="block h-auto w-full"
            >
              {[0, 0.5].map((tick) => {
                const y = padTop + plotH * tick;
                return (
                  <line
                    key={tick}
                    x1="0"
                    y1={y}
                    x2={width}
                    y2={y}
                    strokeDasharray="4 4"
                    className="stroke-brand-border"
                  />
                );
              })}
              <line
                x1="0"
                y1={baselineY}
                x2={width}
                y2={baselineY}
                className="stroke-brand-ink/20"
              />
              {series.map((point, index) => {
                const cx = index * groupW + groupW / 2;
                const revH = Math.max(4, (point.revenueCents / axisMax) * plotH);
                const expH = Math.max(4, (point.expensesCents / axisMax) * plotH);
                const dc = delayClass(index);
                const isSelected = activeIdx === index;
                const isDimmed = activeIdx !== null && !isSelected;

                return (
                  <g
                    key={`${point.label}-${index}`}
                    onClick={() => setSelectedIdx(isSelected ? null : index)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={index * groupW + 2}
                      y={0}
                      width={Math.max(0, groupW - 4)}
                      height={baselineY}
                      rx="6"
                      className={isSelected ? "fill-brand-blue/8" : "fill-transparent"}
                    />
                    {point.revenueCents > 0 && (
                      <path
                        d={topRoundedBarPath(cx - barW - gap / 2, baselineY - revH, barW, revH, 4)}
                        className={`chart-bar-y fill-brand-blue transition-opacity duration-150 ${dc} ${
                          isDimmed ? "opacity-40" : ""
                        }`}
                      >
                        <title>{`${point.label} · Ingresos ${formatMoney(point.revenueCents)}`}</title>
                      </path>
                    )}
                    {point.expensesCents > 0 && (
                      <path
                        d={topRoundedBarPath(cx + gap / 2, baselineY - expH, barW, expH, 4)}
                        className={`chart-bar-y fill-brand-red transition-opacity duration-150 ${dc} ${
                          isDimmed ? "opacity-40" : ""
                        }`}
                      >
                        <title>{`${point.label} · Gastos ${formatMoney(point.expensesCents)}`}</title>
                      </path>
                    )}
                  </g>
                );
              })}
            </svg>

            <div
              role="group"
              aria-label="Seleccionar tramo del periodo"
              className={`mt-1.5 grid h-9 items-center ${CHART_COLUMNS[count] ?? "grid-cols-12"}`}
            >
              {series.map((point, index) => {
                const isSelected = activeIdx === index;
                return (
                  <button
                    key={`${point.label}-${index}`}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${point.label}: ingresos ${formatMoney(point.revenueCents)}, gastos ${formatMoney(point.expensesCents)}`}
                    onClick={() => setSelectedIdx(isSelected ? null : index)}
                    className={`tactile-press mx-0.5 flex h-9 cursor-pointer items-center justify-center rounded-lg border-0 px-0.5 text-[11px] font-bold ${FOCUS_RING} ${
                      isSelected
                        ? "bg-brand-ink text-brand-white"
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
        className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-brand-border bg-brand-surface px-3 py-2 text-xs"
      >
        {activePoint ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <strong className="font-extrabold text-brand-ink">{activePoint.label}</strong>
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
              className={`cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-0.5 text-xs font-bold text-brand-ink/65 hover:text-brand-ink ${FOCUS_RING}`}
            >
              Limpiar
            </button>
          </>
        ) : (
          <span className="text-brand-ink/65">
            {needsHorizontalScroll && (
              <span className="sm:hidden">Desliza para ver los 12 meses · </span>
            )}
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
          </tr>
        </thead>
        <tbody>
          {series.map((point, index) => (
            <tr key={`${point.label}-${index}`}>
              <th scope="row">{point.label}</th>
              <td>{formatMoney(point.revenueCents)}</td>
              <td>{formatMoney(point.expensesCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
