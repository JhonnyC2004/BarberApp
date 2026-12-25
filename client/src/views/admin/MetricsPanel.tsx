import {
  AlertTriangle,
  BarChart3,
  Calendar,
  DollarSign,
  Gauge,
  ReceiptText,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AdminMetricsDto,
  MetricsPeriod,
  MetricsSeriesPointDto,
} from "../../../../shared/contracts";
import { api } from "../../api";
import { Alert, Badge, BarberAvatar, Button, Card, Skeleton } from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { formatDate, formatMoney, toBusinessDate } from "../../format";
import { EXPENSE_CATEGORY_META } from "./ExpensesPanel";

const PERIOD_OPTIONS: ReadonlyArray<{ value: MetricsPeriod; label: string }> = [
  { value: "week", label: "Semana" },
  { value: "month", label: "Mes" },
  { value: "year", label: "Año" },
];

const DELAY_CLASSES = [
  "",
  "chart-delay-1",
  "chart-delay-2",
  "chart-delay-3",
  "chart-delay-4",
  "chart-delay-5",
  "chart-delay-6",
] as const;

function delayClass(index: number): string {
  return DELAY_CLASSES[Math.min(index, DELAY_CLASSES.length - 1)] ?? "";
}

/** Barra horizontal SVG declarativa (cero `style=` inline, 100% CSP-safe). */
function AnimatedBar({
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
      className="h-2 w-full overflow-hidden rounded-full bg-brand-border"
    >
      <rect
        x="0"
        y="0"
        width={clamped}
        height="8"
        rx="4"
        className={`chart-bar-x ${delayClass(delayIdx)} ${fillClass}`}
      />
    </svg>
  );
}

/** Gráfico SVG comparativo Ingresos (azul) vs. Gastos (rojo) con animación vertical. */
function RevenueExpensesChart({ series }: { series: ReadonlyArray<MetricsSeriesPointDto> }) {
  const maxVal = Math.max(...series.flatMap((d) => [d.revenueCents, d.expensesCents]), 1);
  const width = 560;
  const height = 196;
  const padTop = 16;
  const padBottom = 30;
  const plotH = height - padTop - padBottom;
  const count = Math.max(series.length, 1);
  const groupW = width / count;
  const barW = Math.min(24, groupW * 0.28);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label="Comparativo de ingresos y gastos en USD"
    >
      {[0, 0.5, 1].map((tick) => {
        const y = padTop + plotH * tick;
        return (
          <line key={tick} x1="0" y1={y} x2={width} y2={y} stroke="#e2e8f0" strokeDasharray="4 4" />
        );
      })}
      {series.map((point, index) => {
        const cx = index * groupW + groupW / 2;
        const revH =
          point.revenueCents > 0 ? Math.max(5, (point.revenueCents / maxVal) * plotH) : 2;
        const expH =
          point.expensesCents > 0 ? Math.max(5, (point.expensesCents / maxVal) * plotH) : 2;
        const revY = padTop + (plotH - revH);
        const expY = padTop + (plotH - expH);
        const dc = delayClass(index);

        return (
          <g key={`${point.label}-${index}`}>
            <rect
              x={cx - barW - 2}
              y={revY}
              width={barW}
              height={revH}
              rx="4"
              className={`chart-bar-y fill-brand-blue ${dc}`}
            />
            <rect
              x={cx + 2}
              y={expY}
              width={barW}
              height={expH}
              rx="4"
              className={`chart-bar-y fill-brand-red opacity-90 ${dc}`}
            />
            <text
              x={cx}
              y={height - 8}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="#0b0d12"
              opacity="0.72"
            >
              {point.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface MetricsPanelProps {
  onOpenClients?: () => void;
  onOpenExpenses?: () => void;
}

/**
 * Dashboard financiero, operativo y de clientes exclusivo `ADMIN`
 * (INC-17 / INC-27 / INC-28). Graficos 100% SVG declarativos + animaciones CSS.
 */
export function MetricsPanel({ onOpenClients, onOpenExpenses }: MetricsPanelProps) {
  const [period, setPeriod] = useState<MetricsPeriod>("month");
  const [anchorDate, setAnchorDate] = useState<string>(() => toBusinessDate(new Date()));
  const [metrics, setMetrics] = useState<AdminMetricsDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestIdRef = useRef(0);

  const loadMetrics = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setNotice(null);
    try {
      const response = await api.adminMetrics(period, anchorDate);
      if (requestId === requestIdRef.current) {
        setMetrics(response.metrics);
      }
    } catch (error) {
      if (requestId === requestIdRef.current) {
        setNotice(noticeFromError(error, "No se pudieron cargar las métricas"));
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [period, anchorDate]);

  useEffect(() => {
    void loadMetrics();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadMetrics]);

  const totalClientsActive = metrics ? metrics.newClientsCount + metrics.returningClientsCount : 0;
  const returningPct =
    totalClientsActive > 0
      ? Math.round(((metrics?.returningClientsCount ?? 0) / totalClientsActive) * 100)
      : 0;
  const maxExpenseCat = metrics?.expensesByCategory[0]?.amountCents ?? 1;
  const maxServiceRev = metrics?.topServices[0]?.revenueCents ?? 1;

  return (
    <div className="space-y-4">
      <Card padding="md" className="space-y-4 rounded-2xl shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-brand-blue" aria-hidden="true" />
              <h3 className="titular m-0 text-xl text-brand-ink">Métricas del negocio</h3>
            </div>
            <p className="m-0 mt-1 text-xs text-brand-ink/70">
              Ingresos, gastos, utilidad neta y clientes en America/Guayaquil.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={() => void loadMetrics()}
            className="rounded-xl"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualizar
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <span className="text-sm font-medium text-brand-ink">Periodo</span>
            <div
              role="group"
              aria-label="Selector de periodo"
              className="inline-flex rounded-xl border border-brand-border bg-brand-surface p-1"
            >
              {PERIOD_OPTIONS.map((option) => {
                const active = period === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPeriod(option.value)}
                    className={`tactile-press cursor-pointer rounded-lg border-0 px-3 py-1.5 text-sm font-bold ${
                      active
                        ? "bg-brand-white text-brand-ink shadow-[var(--shadow-card)]"
                        : "bg-transparent text-brand-ink/65 hover:text-brand-ink"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Fecha de referencia</span>
            <div className="relative flex items-center">
              <Calendar
                className="pointer-events-none absolute left-2.5 h-4 w-4 text-brand-ink/60"
                aria-hidden="true"
              />
              <input
                type="date"
                aria-label="Fecha de referencia de métricas"
                value={anchorDate}
                onChange={(event) => {
                  if (event.target.value) {
                    setAnchorDate(event.target.value);
                  }
                }}
                className="rounded-xl border border-brand-border bg-brand-white py-1.5 pl-8 pr-2.5 text-sm font-medium text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
            </div>
          </label>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setAnchorDate(toBusinessDate(new Date()))}
            className="rounded-xl"
          >
            Hoy
          </Button>
        </div>

        {metrics && (
          <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3 text-xs text-brand-ink/75">
            <Badge variant="neutral">{`${metrics.startDate} → ${metrics.endDate}`}</Badge>
            <span>{`Barberos activos: ${metrics.activeBarbersCount}`}</span>
            <span>{`Ocupación global: ${metrics.occupancyPercent}%`}</span>
          </div>
        )}
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && !metrics ? (
        <div className="space-y-4" role="status" aria-live="polite">
          <span className="sr-only">Cargando métricas...</span>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Card key={index} padding="md" className="space-y-3 rounded-2xl">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-3 w-32" />
              </Card>
            ))}
          </div>
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      ) : metrics ? (
        <div
          key={`${metrics.period}-${metrics.startDate}`}
          className={`space-y-4 transition-opacity duration-150 ${loading ? "opacity-75" : ""}`}
        >
          {/* 4 KPIs financieros principales */}
          <div className="stagger-list grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card
              variant="dark"
              padding="md"
              className="relative space-y-2 overflow-hidden rounded-2xl border-t-4 border-t-brand-blue shadow-[var(--shadow-card)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-white/75">
                  Utilidad neta
                </span>
                <TrendingUp className="h-4 w-4 text-brand-white/80" aria-hidden="true" />
              </div>
              <p className="titular m-0 text-3xl tabular-nums text-brand-white">
                {formatMoney(metrics.netProfitCents)}
              </p>
              <p className="m-0 text-xs tabular-nums text-brand-white/75">
                {metrics.profitMarginPercent !== null
                  ? `Margen neto: ${metrics.profitMarginPercent}%`
                  : "Sin ingresos cerrados aún"}
              </p>
            </Card>

            <Card padding="md" className="space-y-2 rounded-2xl shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/70">
                  Ingresos brutos
                </span>
                {metrics.revenueDeltaPercent !== null ? (
                  <Badge variant={metrics.revenueDeltaPercent >= 0 ? "blue" : "red"}>
                    {`${metrics.revenueDeltaPercent >= 0 ? "▲" : "▼"} ${Math.abs(metrics.revenueDeltaPercent)}%`}
                  </Badge>
                ) : (
                  <DollarSign className="h-4 w-4 text-brand-blue" aria-hidden="true" />
                )}
              </div>
              <p className="titular m-0 text-3xl tabular-nums text-brand-blue">
                {formatMoney(metrics.estimatedRevenueCents)}
              </p>
              <p className="m-0 text-xs tabular-nums text-brand-ink/70">
                {`Proyectado: +${formatMoney(metrics.projectedRevenueCents)}`}
              </p>
            </Card>

            <Card padding="md" className="space-y-2 rounded-2xl shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/70">
                  Gastos del local
                </span>
                <ReceiptText className="h-4 w-4 text-brand-red" aria-hidden="true" />
              </div>
              <p className="titular m-0 text-3xl tabular-nums text-brand-red">
                {formatMoney(metrics.totalExpensesCents)}
              </p>
              <p className="m-0 text-xs text-brand-ink/70">
                {`${metrics.expensesByCategory.length} categoría(s) con movimiento`}
              </p>
            </Card>

            <Card padding="md" className="space-y-2 rounded-2xl shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/70">
                  Ticket promedio
                </span>
                <Gauge className="h-4 w-4 text-brand-ink/70" aria-hidden="true" />
              </div>
              <p className="titular m-0 text-3xl tabular-nums text-brand-ink">
                {formatMoney(metrics.averageTicketCents)}
              </p>
              <p className="m-0 text-xs tabular-nums text-brand-ink/70">
                {`${metrics.completedCount} citas · ${metrics.noShowRatePercent}% no-show`}
              </p>
            </Card>
          </div>

          {/* Gráfico Ingresos vs Gastos + Desglose de Gastos */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card
              padding="md"
              className="space-y-3 rounded-2xl shadow-[var(--shadow-card)] lg:col-span-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="titular m-0 text-lg text-brand-ink">Ingresos vs. Gastos</h4>
                  <p className="m-0 mt-0.5 text-xs text-brand-ink/60">
                    Comparativo en USD del rango seleccionado.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-brand-blue" aria-hidden="true" />
                    Ingresos
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-brand-red" aria-hidden="true" />
                    Gastos
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <RevenueExpensesChart series={metrics.series} />
              </div>
            </Card>

            <Card padding="md" className="space-y-3 rounded-2xl shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <h4 className="titular m-0 text-lg text-brand-ink">En qué se gasta</h4>
                {onOpenExpenses && (
                  <button
                    type="button"
                    onClick={onOpenExpenses}
                    className="cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-brand-blue hover:underline"
                  >
                    Ver gastos
                  </button>
                )}
              </div>
              {metrics.expensesByCategory.length === 0 ? (
                <p className="m-0 rounded-xl border border-dashed border-brand-border bg-brand-surface p-4 text-center text-xs text-brand-ink/65">
                  Sin gastos registrados en este periodo.
                </p>
              ) : (
                <div className="space-y-3">
                  {metrics.expensesByCategory.map((item, idx) => (
                    <div key={item.category} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-brand-ink">
                          {EXPENSE_CATEGORY_META[item.category].label}
                        </span>
                        <span className="font-black italic tabular-nums text-brand-red">
                          {formatMoney(item.amountCents)}
                        </span>
                      </div>
                      <AnimatedBar
                        percent={(item.amountCents / maxExpenseCat) * 100}
                        fillClass="fill-brand-red"
                        delayIdx={idx}
                      />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Retención de clientes + Top clientes + Top servicios */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card padding="md" className="space-y-3 rounded-2xl shadow-[var(--shadow-card)]">
              <h4 className="titular m-0 text-lg text-brand-ink">Nuevos vs. Recurrentes</h4>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="m-0 text-xs text-brand-ink/60">Recurrentes</p>
                  <p className="titular m-0 text-3xl tabular-nums text-brand-blue">
                    {metrics.returningClientsCount}
                  </p>
                </div>
                <div className="text-right">
                  <p className="m-0 text-xs text-brand-ink/60">Nuevos</p>
                  <p className="titular m-0 text-3xl tabular-nums text-brand-ink">
                    {metrics.newClientsCount}
                  </p>
                </div>
              </div>
              <svg
                viewBox="0 0 100 10"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="h-2.5 w-full overflow-hidden rounded-full bg-brand-ink"
              >
                <rect
                  x="0"
                  y="0"
                  width={returningPct}
                  height="10"
                  className="chart-bar-x fill-brand-blue"
                />
              </svg>
              <p className="m-0 text-xs text-brand-ink/70">
                {`El ${returningPct}% de clientes atendidos ya había reservado antes.`}
              </p>

              {metrics.atRiskClientsCount > 0 && (
                <div className="space-y-1 rounded-xl border border-brand-red/25 bg-brand-red/5 p-3">
                  <p className="m-0 flex items-center gap-1.5 text-xs font-extrabold text-brand-red-dark">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {`${metrics.atRiskClientsCount} cliente(s) en riesgo (> 30 días)`}
                  </p>
                  <p className="m-0 text-xs text-brand-ink/75">
                    {metrics.atRiskClients
                      .map((c) => `${c.clientName} (${formatDate(c.lastVisitAt)})`)
                      .join(" · ")}
                  </p>
                </div>
              )}
            </Card>

            <Card padding="md" className="space-y-3 rounded-2xl shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <h4 className="titular m-0 text-lg text-brand-ink">Top clientes</h4>
                {onOpenClients && (
                  <button
                    type="button"
                    onClick={onOpenClients}
                    className="cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-brand-blue hover:underline"
                  >
                    Ver todos
                  </button>
                )}
              </div>
              {metrics.topClients.length === 0 ? (
                <p className="m-0 text-xs text-brand-ink/65">Sin citas completadas en el rango.</p>
              ) : (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {metrics.topClients.slice(0, 3).map((client, idx) => (
                    <li
                      key={client.clientId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-brand-border bg-brand-surface p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-ink text-xs font-black italic text-brand-white">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="m-0 truncate text-xs font-extrabold text-brand-ink">
                            {client.clientName}
                          </p>
                          <p className="m-0 text-xs tabular-nums text-brand-ink/60">
                            {`${client.visitsCount} visitas`}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-black italic tabular-nums text-brand-blue">
                        {formatMoney(client.totalSpentCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="md" className="space-y-3 rounded-2xl shadow-[var(--shadow-card)]">
              <h4 className="titular m-0 text-lg text-brand-ink">Top servicios</h4>
              {metrics.topServices.length === 0 ? (
                <p className="m-0 text-xs text-brand-ink/65">Sin servicios completados.</p>
              ) : (
                <div className="space-y-3">
                  {metrics.topServices.map((svc, idx) => (
                    <div key={svc.serviceId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-extrabold uppercase text-brand-ink">
                          {svc.serviceName}
                        </span>
                        <span className="shrink-0 font-black italic tabular-nums text-brand-blue">
                          {formatMoney(svc.revenueCents)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <AnimatedBar
                            percent={(svc.revenueCents / maxServiceRev) * 100}
                            fillClass="fill-brand-blue"
                            delayIdx={idx}
                          />
                        </div>
                        <span className="w-16 shrink-0 text-right text-xs font-semibold tabular-nums text-brand-ink/60">
                          {`${svc.count} citas`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Rendimiento por barbero */}
          {metrics.barberPerformance.length > 0 && (
            <Card padding="md" className="space-y-3 rounded-2xl shadow-[var(--shadow-card)]">
              <h4 className="titular m-0 text-lg text-brand-ink">Rendimiento por barbero</h4>
              <div className="stagger-list grid gap-3 md:grid-cols-3">
                {metrics.barberPerformance.map((barber, idx) => (
                  <div
                    key={barber.barberId}
                    className="space-y-2.5 rounded-2xl border border-brand-border bg-brand-surface p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <BarberAvatar
                        name={barber.barberName}
                        index={idx}
                        className="size-11 rounded-xl border border-brand-border"
                        fallbackClassName="bg-brand-ink text-sm font-black italic text-brand-white"
                      />
                      <div className="min-w-0">
                        <p className="m-0 truncate text-sm font-extrabold text-brand-ink">
                          {barber.barberName}
                        </p>
                        <p className="m-0 text-xs tabular-nums text-brand-ink/60">
                          {`${barber.completedCount} completadas · ${barber.noShowCount} no-show`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-end justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/60">
                        Generado
                      </span>
                      <span className="titular text-xl tabular-nums text-brand-blue">
                        {formatMoney(barber.revenueCents)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold tabular-nums text-brand-ink/70">
                        <span>Ocupación</span>
                        <span>{`${barber.occupancyPercent}%`}</span>
                      </div>
                      <AnimatedBar
                        percent={barber.occupancyPercent}
                        fillClass="fill-brand-blue"
                        delayIdx={idx}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Desglose clásico de citas */}
          <Card padding="md" className="space-y-3 rounded-2xl shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="titular m-0 text-base text-brand-ink">Desglose de citas</h4>
              <span className="text-xs tabular-nums text-brand-ink/65">
                {`Cancelación: ${metrics.cancellationRatePercent}% · No-show: ${metrics.noShowRatePercent}%`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-ink/70">Total</p>
                <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-ink">
                  {metrics.totalAppointments}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-blue-dark">Confirmadas</p>
                <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-blue">
                  {metrics.confirmedCount}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-ink/70">Completadas</p>
                <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-ink">
                  {metrics.completedCount}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-red-dark">Canceladas</p>
                <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-red">
                  {metrics.cancelledCount}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-red-dark">No show</p>
                <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-red-dark">
                  {metrics.noShowCount}
                </p>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <Card padding="lg" className="rounded-2xl text-center">
          <p className="m-0 text-sm text-brand-ink/70">Sin datos de métricas disponibles.</p>
        </Card>
      )}
    </div>
  );
}
