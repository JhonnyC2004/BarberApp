import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type {
  MetricsDemandHeatmapDto,
  MetricsHeatmapCellDto,
  MetricsHeatmapClientDto,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { shiftBusinessDate, UI_LOCALE, UI_TIME_ZONE } from "../../format";
import { FOCUS_RING, formatRange, plural } from "./metricsFormat";

const DAY_SHORT: Record<number, string> = {
  0: "Dom",
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
};

const DAY_FULL: Record<number, string> = {
  0: "Domingo",
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
};

/** Clases estáticas de columnas (rango horario + 6 o 7 días) para detección en Tailwind v4. */
const HEATMAP_GRID_COLS: Record<number, string> = {
  6: "grid-cols-[48px_repeat(6,minmax(0,1fr))]",
  7: "grid-cols-[48px_repeat(7,minmax(0,1fr))]",
};

const slotVisitFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function formatHourBand(hour: number): string {
  return `${String(hour).padStart(2, "0")}–${String(hour + 1).padStart(2, "0")}`;
}

function formatSlotVisit(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return slotVisitFormatter.format(date);
}

export function formatHeatmapSlotShort(cell: MetricsHeatmapCellDto): string {
  return `${DAY_SHORT[cell.dayOfWeek] ?? ""} ${formatHour(cell.hour)}`;
}

export function formatHeatmapSlotFull(cell: MetricsHeatmapCellDto): string {
  return `${DAY_FULL[cell.dayOfWeek] ?? ""} ${formatHour(cell.hour)} – ${formatHour(cell.hour + 1)}`;
}

function intensityClass(count: number, maxCount: number): string {
  if (count <= 0 || maxCount <= 0) {
    return "border-brand-border bg-brand-surface text-brand-ink/40 hover:border-brand-control-border";
  }
  const ratio = count / maxCount;
  if (ratio <= 0.34) {
    return "border-brand-blue/25 bg-brand-blue/15 text-brand-blue-dark hover:border-brand-blue/50";
  }
  if (ratio <= 0.67) {
    return "border-brand-blue/50 bg-brand-blue/45 text-brand-ink hover:border-brand-blue";
  }
  return "border-brand-blue bg-brand-blue text-brand-white hover:bg-brand-blue-dark";
}

function intensityLabel(count: number, maxCount: number): string {
  if (count <= 0 || maxCount <= 0) {
    return "Hueco libre";
  }
  const ratio = count / maxCount;
  if (ratio <= 0.34) {
    return "Demanda baja";
  }
  if (ratio <= 0.67) {
    return "Demanda media";
  }
  return "Hora pico";
}

function buildClientSubtitle(client: MetricsHeatmapClientDto): string {
  const parts: string[] = [];
  if (client.lastServiceName) {
    parts.push(client.lastServiceName);
  }
  if (client.lastBarberName) {
    parts.push(client.lastBarberName);
  }
  const formattedDate = formatSlotVisit(client.lastStartsAt);
  if (formattedDate) {
    parts.push(client.visitsCount > 1 ? `últ. ${formattedDate}` : formattedDate);
  }
  return parts.join(" · ");
}

export interface DemandHeatmapProps {
  heatmap: MetricsDemandHeatmapDto;
  /** Rango de fechas mostrado (`YYYY-MM-DD`). */
  rangeStartDate?: string;
  rangeEndDate?: string;
  /** Fecha actual (`YYYY-MM-DD`) para resaltar el día de hoy y mostrar el atajo «Esta semana». */
  today?: string;
  /** Periodo global del dashboard, usado para ofrecer el cambio entre «Por semana» y «Todo el mes/año». */
  globalPeriod?: MetricsPeriod;
  /** Modo activo del mapa (`week` = semana navegable con fechas; `period` = acumulado del periodo global). */
  mode?: "week" | "period";
  loading?: boolean;
  error?: string | null;
  onModeChange?: (mode: "week" | "period") => void;
  onShiftWeek?: (delta: -1 | 1) => void;
  onGoToCurrentWeek?: () => void;
  /** Permite abrir la ficha del cliente al tocarlo en el detalle de una franja. */
  onSelectClient?: (clientId: string) => void;
  /** Clave inicial seleccionada (`"${dayOfWeek}-${hour}"`), útil para pruebas SSR. */
  initialSelectedKey?: string | null;
}

/**
 * Mapa de horas pico y huecos muertos (Fase C), 100 % CSP-safe (sin `style=` inline).
 * Muestra la semana exacta (con navegación por semanas), todo el rango horario con citas
 * y los clientes que estuvieron en cada franja al tocarla.
 */
export function DemandHeatmap({
  heatmap,
  rangeStartDate,
  rangeEndDate,
  today,
  globalPeriod = "week",
  mode = "week",
  loading = false,
  error = null,
  onModeChange,
  onShiftWeek,
  onGoToCurrentWeek,
  onSelectClient,
  initialSelectedKey = null,
}: DemandHeatmapProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(initialSelectedKey);

  const cellMap = new Map<string, MetricsHeatmapCellDto>();
  for (const cell of heatmap.cells) {
    cellMap.set(`${cell.dayOfWeek}-${cell.hour}`, cell);
  }

  const activeCell = selectedKey ? (cellMap.get(selectedKey) ?? null) : null;
  const activeClients = activeCell?.clients ?? [];
  const totalClientsInCell = activeCell?.totalClientsCount ?? activeClients.length;
  const remainingClientsCount = Math.max(0, totalClientsInCell - activeClients.length);
  const gridColsClass = HEATMAP_GRID_COLS[heatmap.days.length] ?? HEATMAP_GRID_COLS[6]!;

  const peakKey = heatmap.peakCell
    ? `${heatmap.peakCell.dayOfWeek}-${heatmap.peakCell.hour}`
    : null;
  const quietKey = heatmap.quietCell
    ? `${heatmap.quietCell.dayOfWeek}-${heatmap.quietCell.hour}`
    : null;

  const isWeeklyMode = mode === "week" || globalPeriod === "week";
  const rangeLabel =
    rangeStartDate && rangeEndDate ? formatRange(rangeStartDate, rangeEndDate) : null;
  const isCurrentWeek = Boolean(
    isWeeklyMode &&
    today &&
    rangeStartDate &&
    rangeEndDate &&
    today >= rangeStartDate &&
    today <= rangeEndDate,
  );
  const periodAggregateLabel = globalPeriod === "year" ? "Todo el año" : "Todo el mes";
  const showModeToggle = globalPeriod !== "week" && Boolean(onModeChange);
  const showWeekNav = isWeeklyMode && (Boolean(onShiftWeek) || Boolean(rangeLabel));

  return (
    <div
      className="space-y-3"
      onKeyDown={(event) => {
        if (event.key === "Escape" && selectedKey !== null) {
          setSelectedKey(null);
        }
      }}
    >
      {/* Barra de periodo del mapa: rango exacto + navegación por semanas */}
      {(showWeekNav || showModeToggle || rangeLabel) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {showModeToggle && onModeChange ? (
            <div
              role="group"
              aria-label="Vista del mapa de demanda"
              className="grid grid-cols-2 items-center rounded-xl border border-brand-border bg-brand-surface p-0.5 sm:inline-flex"
            >
              <button
                type="button"
                aria-pressed={isWeeklyMode}
                onClick={() => onModeChange("week")}
                className={`tactile-press min-h-10 cursor-pointer rounded-lg border-0 px-2.5 text-xs font-bold sm:min-h-8 ${FOCUS_RING} ${
                  isWeeklyMode
                    ? "bg-brand-blue text-brand-white shadow-xs"
                    : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
                }`}
              >
                Por semana
              </button>
              <button
                type="button"
                aria-pressed={!isWeeklyMode}
                onClick={() => onModeChange("period")}
                className={`tactile-press min-h-10 cursor-pointer rounded-lg border-0 px-2.5 text-xs font-bold sm:min-h-8 ${FOCUS_RING} ${
                  !isWeeklyMode
                    ? "bg-brand-blue text-brand-white shadow-xs"
                    : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
                }`}
              >
                {periodAggregateLabel}
              </button>
            </div>
          ) : null}

          {isWeeklyMode ? (
            <div className="flex items-center justify-between gap-1.5 sm:justify-end">
              {onGoToCurrentWeek && (
                <button
                  type="button"
                  tabIndex={isCurrentWeek ? -1 : 0}
                  aria-hidden={isCurrentWeek || undefined}
                  onClick={onGoToCurrentWeek}
                  className={`tactile-press inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-lg border-0 bg-transparent px-2 text-xs font-bold text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue-dark sm:min-h-8 ${FOCUS_RING} ${
                    isCurrentWeek ? "pointer-events-none invisible" : ""
                  }`}
                >
                  Esta semana
                </button>
              )}
              <div className="flex items-center gap-1">
                {onShiftWeek && (
                  <button
                    type="button"
                    aria-label="Semana anterior"
                    disabled={loading}
                    onClick={() => onShiftWeek(-1)}
                    className={`tactile-press inline-flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 sm:min-w-8 ${FOCUS_RING}`}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                {rangeLabel && (
                  <span className="min-w-0 truncate rounded-xl border border-brand-border bg-brand-surface px-3 py-1.5 text-center text-xs font-extrabold tabular-nums text-brand-ink">
                    {`Semana · ${rangeLabel}`}
                  </span>
                )}
                {onShiftWeek && (
                  <button
                    type="button"
                    aria-label="Semana siguiente"
                    disabled={loading}
                    onClick={() => onShiftWeek(1)}
                    className={`tactile-press inline-flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border hover:bg-brand-surface disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 sm:min-w-8 ${FOCUS_RING}`}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ) : rangeLabel ? (
            <span className="inline-flex items-center self-start rounded-xl border border-brand-border bg-brand-surface px-3 py-1.5 text-xs font-bold tabular-nums text-brand-ink/80 sm:self-auto">
              {`Acumulado · ${rangeLabel}`}
            </span>
          ) : null}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="m-0 rounded-xl border border-brand-red/30 bg-brand-red/5 px-3 py-2 text-xs font-semibold text-brand-red-dark"
        >
          {error}
        </p>
      )}

      <div
        aria-busy={loading || undefined}
        className={`space-y-3 transition-opacity duration-150 ${loading ? "opacity-60" : ""}`}
      >
        {heatmap.maxCount === 0 ? (
          <div className="rounded-xl border border-brand-border bg-brand-surface px-4 py-6 text-center text-xs text-brand-ink/70">
            Sin citas confirmadas o completadas en este rango. Usa las flechas para revisar otra
            semana.
          </div>
        ) : (
          <>
            {/* Resumen comercial: accesos directos a la hora pico y al hueco ideal para promociones */}
            {heatmap.peakCell && heatmap.quietCell && (
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={selectedKey === peakKey}
                  onClick={() => setSelectedKey(selectedKey === peakKey ? null : peakKey)}
                  className={`tactile-press flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs sm:min-h-9 ${FOCUS_RING} ${
                    selectedKey === peakKey
                      ? "border-brand-blue bg-brand-blue/10 ring-1 ring-brand-blue"
                      : "border-brand-blue/35 bg-brand-blue/5 hover:border-brand-blue"
                  }`}
                >
                  <span className="font-bold text-brand-blue-dark">Hora pico</span>
                  <span className="font-extrabold tabular-nums text-brand-ink">
                    {`${formatHeatmapSlotShort(heatmap.peakCell)} · ${plural(heatmap.peakCell.count, "cita", "citas")}`}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={selectedKey === quietKey}
                  onClick={() => setSelectedKey(selectedKey === quietKey ? null : quietKey)}
                  className={`tactile-press flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs sm:min-h-9 ${FOCUS_RING} ${
                    selectedKey === quietKey
                      ? "border-brand-ink bg-brand-white ring-1 ring-brand-ink"
                      : "border-brand-border bg-brand-surface hover:border-brand-control-border"
                  }`}
                >
                  <span className="font-bold text-brand-ink/70">Hueco para promo</span>
                  <span className="font-extrabold tabular-nums text-brand-ink">
                    {`${formatHeatmapSlotShort(heatmap.quietCell)} · ${
                      heatmap.quietCell.count === 0
                        ? "libre"
                        : plural(heatmap.quietCell.count, "cita", "citas")
                    }`}
                  </span>
                </button>
              </div>
            )}

            {/* Matriz compacta Día × Hora */}
            <div className="space-y-1">
              <div className={`grid items-center gap-1 ${gridColsClass}`}>
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-ink/50">
                  Hora
                </span>
                {heatmap.days.map((day) => {
                  const colDate =
                    isWeeklyMode && rangeStartDate
                      ? shiftBusinessDate(rangeStartDate, (day + 6) % 7)
                      : null;
                  const colDayNum = colDate ? Number(colDate.slice(8, 10)) : null;
                  const isTodayCol = Boolean(today && colDate && colDate === today);
                  return (
                    <span
                      key={day}
                      className={`flex flex-col items-center leading-tight ${
                        isTodayCol ? "text-brand-blue" : "text-brand-ink/70"
                      }`}
                    >
                      <span className="text-[11px] font-extrabold uppercase tracking-wider">
                        {DAY_SHORT[day]}
                      </span>
                      {colDayNum !== null && (
                        <span
                          className={`text-[10px] font-bold tabular-nums ${
                            isTodayCol ? "text-brand-blue" : "text-brand-ink/55"
                          }`}
                        >
                          {colDayNum}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>

              <div className="space-y-1" role="group" aria-label="Mapa de demanda por día y hora">
                {heatmap.hours.map((hour) => (
                  <div key={hour} className={`grid items-center gap-1 ${gridColsClass}`}>
                    <span className="text-[11px] font-semibold tabular-nums text-brand-ink/60">
                      {formatHourBand(hour)}
                    </span>
                    {heatmap.days.map((day) => {
                      const key = `${day}-${hour}`;
                      const cell = cellMap.get(key) ?? { dayOfWeek: day, hour, count: 0 };
                      const isSelected = selectedKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`${formatHeatmapSlotFull(cell)}: ${plural(cell.count, "cita", "citas")} (${intensityLabel(cell.count, heatmap.maxCount)})`}
                          onClick={() => setSelectedKey(isSelected ? null : key)}
                          className={`tactile-press flex min-h-9 cursor-pointer items-center justify-center rounded-lg border text-xs font-bold tabular-nums sm:min-h-8 ${FOCUS_RING} ${intensityClass(
                            cell.count,
                            heatmap.maxCount,
                          )} ${isSelected ? "ring-2 ring-brand-ink ring-offset-1" : ""}`}
                        >
                          {cell.count > 0 ? cell.count : "·"}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Leyenda */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-brand-ink/65">
              <div className="flex items-center gap-2">
                <span>Menos</span>
                <span
                  aria-hidden="true"
                  className="size-3 rounded-xs border border-brand-border bg-brand-surface"
                />
                <span
                  aria-hidden="true"
                  className="size-3 rounded-xs border border-brand-blue/25 bg-brand-blue/15"
                />
                <span
                  aria-hidden="true"
                  className="size-3 rounded-xs border border-brand-blue/50 bg-brand-blue/45"
                />
                <span
                  aria-hidden="true"
                  className="size-3 rounded-xs border border-brand-blue bg-brand-blue"
                />
                <span>Más</span>
              </div>
              {heatmap.hours.length > 0 && (
                <span className="tabular-nums text-brand-ink/55">
                  {`Horario ${formatHour(heatmap.hours[0]!)} – ${formatHour(heatmap.hours[heatmap.hours.length - 1]! + 1)}`}
                </span>
              )}
            </div>

            {/* Panel interactivo con los clientes que estuvieron en la franja seleccionada */}
            <div
              aria-live="polite"
              className="space-y-2.5 rounded-xl border border-brand-border bg-brand-surface p-3 text-xs"
            >
              {activeCell ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <strong className="font-extrabold text-brand-ink">
                        {formatHeatmapSlotFull(activeCell)}
                      </strong>
                      <span className="font-semibold text-brand-blue-dark">
                        {plural(activeCell.count, "cita", "citas")}
                      </span>
                      {totalClientsInCell > 0 && (
                        <span className="text-brand-ink/65">
                          {`· ${plural(totalClientsInCell, "cliente", "clientes")}`}
                        </span>
                      )}
                      <span className="text-brand-ink/65">
                        {`· ${intensityLabel(activeCell.count, heatmap.maxCount)}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedKey(null)}
                      className={`tactile-press min-h-11 cursor-pointer rounded-lg border border-brand-control-border bg-brand-white px-3 py-1 text-xs font-bold text-brand-ink hover:border-brand-ink/60 sm:min-h-8 ${FOCUS_RING}`}
                    >
                      Limpiar
                    </button>
                  </div>

                  {activeClients.length > 0 ? (
                    <div className="space-y-1.5 border-t border-brand-border pt-2">
                      <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-brand-ink/60">
                        Clientes en esta franja
                      </p>
                      <ul className="m-0 grid list-none gap-1.5 p-0">
                        {activeClients.map((client) => {
                          const subtitle = buildClientSubtitle(client);
                          const rowInner = (
                            <>
                              <div className="min-w-0 flex-1">
                                <p className="m-0 truncate text-xs font-extrabold text-brand-ink">
                                  {client.clientName}
                                </p>
                                {subtitle && (
                                  <p className="m-0 mt-0.5 truncate text-[11px] text-brand-ink/65">
                                    {subtitle}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {client.visitsCount > 1 && (
                                  <span className="rounded-md bg-brand-blue/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-brand-blue-dark">
                                    {plural(client.visitsCount, "visita", "visitas")}
                                  </span>
                                )}
                                {onSelectClient && (
                                  <ChevronRight
                                    className="h-4 w-4 text-brand-ink/45"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                            </>
                          );

                          return (
                            <li key={client.clientId}>
                              {onSelectClient ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectClient(client.clientId)}
                                  aria-label={`Ver ficha de ${client.clientName}`}
                                  className={`tactile-press flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-white px-2.5 py-2 text-left transition-colors hover:border-brand-blue/50 hover:bg-brand-blue/5 sm:min-h-9 ${FOCUS_RING}`}
                                >
                                  {rowInner}
                                </button>
                              ) : (
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-white px-2.5 py-2">
                                  {rowInner}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {remainingClientsCount > 0 && (
                        <p className="m-0 text-[11px] text-brand-ink/65">
                          {`Y ${plural(remainingClientsCount, "cliente más", "clientes más")} en esta franja.`}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="m-0 border-t border-brand-border pt-2 text-brand-ink/70">
                      Sin clientes registrados en esta franja. Ideal para lanzar una promoción o
                      reactivar clientes en riesgo.
                    </p>
                  )}
                </>
              ) : (
                <span className="text-brand-ink/65">
                  Toca una franja para ver qué clientes estuvieron en ese horario.
                </span>
              )}
            </div>

            <table className="sr-only">
              <caption>Demanda de citas por día de semana y hora local</caption>
              <thead>
                <tr>
                  <th scope="col">Hora</th>
                  {heatmap.days.map((day) => (
                    <th key={day} scope="col">
                      {DAY_FULL[day]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmap.hours.map((hour) => (
                  <tr key={hour}>
                    <th scope="row">{formatHourBand(hour)}</th>
                    {heatmap.days.map((day) => (
                      <td key={day}>{cellMap.get(`${day}-${hour}`)?.count ?? 0}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}
