import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  ChevronRight,
  DollarSign,
  Gauge,
  Minus,
  ReceiptText,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useId, type ReactNode } from "react";
import type {
  AdminMetricsDto,
  ClientSegmentTag,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { Alert, Badge, BarberAvatar, Button, Card, Skeleton } from "../../components/ui";
import type { Notice } from "../../errors";
import { formatDate, formatMoney } from "../../format";
import { EXPENSE_CATEGORY_META } from "./ExpensesPanel";
import {
  FOCUS_RING,
  formatPercent,
  formatRange,
  PERIOD_OPTIONS,
  plural,
  PREV_PERIOD_LABEL,
  stableBarberIndex,
} from "./metricsFormat";
import { AnimatedBar, RevenueExpensesChart } from "./RevenueExpensesChart";

/** Enlace de sección hacia otra pestaña del panel, con alineación óptica y tono por superficie. */
function SectionLink({
  onClick,
  align = "right",
  tone = "blue",
  children,
}: {
  onClick: () => void;
  align?: "left" | "center" | "right";
  tone?: "blue" | "red";
  children: ReactNode;
}) {
  const alignClass = align === "right" ? "-mr-2" : align === "left" ? "-ml-2" : "";
  const toneClass =
    tone === "red"
      ? "text-brand-red-dark hover:bg-brand-red/10 hover:text-brand-red"
      : "text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue-dark";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`tactile-press -my-1 inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-xs font-bold ${alignClass} ${toneClass} ${FOCUS_RING}`}
    >
      {children}
      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
      <div className="min-w-0">
        <h4 className="titular m-0 text-lg text-brand-ink">{title}</h4>
        {description && <p className="m-0 mt-1 text-xs text-brand-ink/65">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Estado vacío breve con orientación y, si existe, una acción directa. */
function EmptyNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-1.5 rounded-xl border border-dashed border-brand-border bg-brand-surface px-4 py-5 text-center">
      <p className="m-0 max-w-[34ch] text-xs leading-relaxed text-brand-ink/70">{children}</p>
      {action}
    </div>
  );
}

function KpiCard({
  label,
  adornment,
  value,
  valueClassName,
  meta,
  footnote,
  dark = false,
}: {
  label: string;
  adornment: ReactNode;
  value: string;
  valueClassName: string;
  meta?: ReactNode;
  footnote: ReactNode;
  dark?: boolean;
}) {
  return (
    <Card
      variant={dark ? "dark" : "default"}
      padding="md"
      radius="2xl"
      elevation="card"
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span
          className={`min-w-0 text-xs font-bold uppercase tracking-wider ${
            dark ? "text-brand-white/75" : "text-brand-ink/70"
          }`}
        >
          {label}
        </span>
        {adornment}
      </div>
      <p className={`titular m-0 text-2xl tabular-nums xl:text-3xl ${valueClassName}`}>{value}</p>
      {meta}
      <p
        className={`m-0 mt-auto text-xs tabular-nums ${
          dark ? "text-brand-white/75" : "text-brand-ink/70"
        }`}
      >
        {footnote}
      </p>
    </Card>
  );
}

function MetricsSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-live="polite">
      <span className="sr-only">Cargando métricas...</span>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index} padding="md" radius="2xl" elevation="card" className="space-y-3">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-3 w-36" />
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card padding="md" radius="2xl" elevation="card" className="space-y-3 lg:col-span-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-44 w-full sm:h-48" />
        </Card>
        <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
          <Skeleton className="h-5 w-36" />
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="space-y-1.5">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

export interface MetricsPanelContentProps {
  period: MetricsPeriod;
  anchorDate: string;
  today: string;
  metrics: AdminMetricsDto | null;
  loading: boolean;
  notice: Notice | null;
  onPeriodChange: (period: MetricsPeriod) => void;
  onAnchorDateChange: (date: string) => void;
  onSelectToday: () => void;
  onRefresh: () => void;
  onOpenClients?: (initialTag?: ClientSegmentTag) => void;
  onOpenExpenses?: () => void;
}

/** Presentacional: permite probar cada estado del dashboard por SSR sin ejecutar efectos. */
export function MetricsPanelContent({
  period,
  anchorDate,
  today,
  metrics,
  loading,
  notice,
  onPeriodChange,
  onAnchorDateChange,
  onSelectToday,
  onRefresh,
  onOpenClients,
  onOpenExpenses,
}: MetricsPanelContentProps) {
  const periodLabelId = useId();
  const totalClientsActive = metrics ? metrics.newClientsCount + metrics.returningClientsCount : 0;
  const returningPct =
    totalClientsActive > 0
      ? Math.round(((metrics?.returningClientsCount ?? 0) / totalClientsActive) * 100)
      : 0;
  const maxExpenseCat = metrics?.expensesByCategory[0]?.amountCents ?? 1;
  const maxServiceRev = metrics?.topServices[0]?.revenueCents ?? 1;
  const totalSeriesRevenue = metrics?.series.reduce((sum, p) => sum + p.revenueCents, 0) ?? 0;
  const totalSeriesExpenses = metrics?.series.reduce((sum, p) => sum + p.expensesCents, 0) ?? 0;
  const hasSeriesData = totalSeriesRevenue > 0 || totalSeriesExpenses > 0;
  const isLoss = (metrics?.netProfitCents ?? 0) < 0;
  const hiddenAtRisk = metrics
    ? Math.max(0, metrics.atRiskClientsCount - metrics.atRiskClients.length)
    : 0;

  // Comprueba si los datos en pantalla corresponden al periodo y fecha actualmente seleccionados.
  const metricsMatchSelection = Boolean(
    metrics &&
    metrics.period === period &&
    anchorDate >= metrics.startDate &&
    anchorDate <= metrics.endDate,
  );

  // Evita recargar si `today` ya cae dentro del rango actualmente mostrado para la selección activa.
  const isShowingTodayRange =
    anchorDate === today ||
    (metricsMatchSelection &&
      Boolean(metrics && today >= metrics.startDate && today <= metrics.endDate));

  // Detecta si tras un error los datos visibles corresponden a otro periodo o fecha.
  const isStaleRangeError = Boolean(notice?.kind === "error" && metrics && !metricsMatchSelection);

  return (
    <div className="space-y-4">
      <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 shrink-0 text-brand-blue" aria-hidden="true" />
              <h3 className="titular m-0 text-xl text-brand-ink">Métricas del negocio</h3>
            </div>
            <p className="m-0 mt-1.5 text-xs text-brand-ink/70">
              Ingresos, gastos, utilidad neta y clientes (hora de Guayaquil).
            </p>
          </div>
          <Button variant="secondary" size="sm" shape="xl" loading={loading} onClick={onRefresh}>
            {!loading && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            Actualizar
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <span id={periodLabelId} className="text-sm font-medium text-brand-ink">
              Periodo
            </span>
            <div
              role="group"
              aria-labelledby={periodLabelId}
              className="inline-flex h-10 items-center rounded-xl border border-brand-border bg-brand-surface p-1"
            >
              {PERIOD_OPTIONS.map((option) => {
                const active = period === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onPeriodChange(option.value)}
                    className={`tactile-press h-full cursor-pointer rounded-lg border-0 px-3.5 text-sm font-bold ${FOCUS_RING} ${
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
            <span className="relative flex items-center">
              <Calendar
                className="pointer-events-none absolute left-3 h-4 w-4 text-brand-ink/60"
                aria-hidden="true"
              />
              <input
                type="date"
                value={anchorDate}
                onChange={(event) => {
                  if (event.target.value) {
                    onAnchorDateChange(event.target.value);
                  }
                }}
                className="h-10 rounded-xl border border-brand-border bg-brand-white pl-9 pr-3 text-sm font-medium tabular-nums text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
            </span>
          </label>

          <Button
            variant="secondary"
            size="sm"
            shape="xl"
            disabled={isShowingTodayRange}
            onClick={onSelectToday}
            className="h-10"
          >
            Hoy
          </Button>
        </div>

        {metrics && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-brand-border pt-3 text-xs text-brand-ink/70">
            <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-brand-ink">
              <Calendar className="h-3.5 w-3.5 text-brand-ink/60" aria-hidden="true" />
              {formatRange(metrics.startDate, metrics.endDate)}
            </span>
            <span className="tabular-nums">
              {plural(metrics.activeBarbersCount, "barbero activo", "barberos activos")}
            </span>
            <span className="tabular-nums">
              {`Ocupación global ${formatPercent(metrics.occupancyPercent)}`}
            </span>
          </div>
        )}
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="m-0">{notice.text}</p>
              {isStaleRangeError && metrics && (
                <p className="m-0 text-xs opacity-90">
                  {`Mostrando todavía el rango anterior (${formatRange(metrics.startDate, metrics.endDate)}).`}
                </p>
              )}
            </div>
            {notice.kind === "error" && (
              <Button
                variant="secondary"
                size="sm"
                shape="xl"
                loading={loading}
                onClick={onRefresh}
              >
                {!loading && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                Reintentar
              </Button>
            )}
          </div>
        </Alert>
      )}

      {loading && !metrics ? (
        <MetricsSkeleton />
      ) : metrics ? (
        <div
          key={`${metrics.period}-${metrics.startDate}`}
          aria-busy={loading || undefined}
          className={`space-y-4 transition-opacity duration-150 ${loading ? "opacity-60" : ""}`}
        >
          {/* 4 KPIs financieros principales */}
          <div className="stagger-list grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              dark
              label="Utilidad neta"
              adornment={
                isLoss ? (
                  <TrendingDown
                    className="h-4 w-4 shrink-0 text-brand-white/80"
                    aria-hidden="true"
                  />
                ) : (
                  <TrendingUp className="h-4 w-4 shrink-0 text-brand-white/80" aria-hidden="true" />
                )
              }
              value={formatMoney(metrics.netProfitCents)}
              valueClassName="text-brand-white"
              meta={
                isLoss ? (
                  <span className="inline-flex w-fit items-center gap-1 rounded-full bg-brand-red px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-white">
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                    Pérdida
                  </span>
                ) : undefined
              }
              footnote={
                metrics.profitMarginPercent !== null
                  ? `Margen neto ${formatPercent(metrics.profitMarginPercent)}`
                  : "Sin ingresos cerrados aún"
              }
            />

            <KpiCard
              label="Ingresos brutos"
              adornment={
                <DollarSign className="h-4 w-4 shrink-0 text-brand-blue" aria-hidden="true" />
              }
              value={formatMoney(metrics.estimatedRevenueCents)}
              valueClassName="text-brand-blue"
              meta={
                metrics.revenueDeltaPercent !== null ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {metrics.revenueDeltaPercent > 0 ? (
                      <Badge variant="blue">
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        <span className="tabular-nums">
                          {formatPercent(metrics.revenueDeltaPercent)}
                        </span>
                        <span className="sr-only">más que el periodo anterior</span>
                      </Badge>
                    ) : metrics.revenueDeltaPercent < 0 ? (
                      <Badge variant="red">
                        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                        <span className="tabular-nums">
                          {formatPercent(Math.abs(metrics.revenueDeltaPercent))}
                        </span>
                        <span className="sr-only">menos que el periodo anterior</span>
                      </Badge>
                    ) : (
                      <Badge variant="neutral">
                        <Minus className="h-3 w-3" aria-hidden="true" />
                        <span className="tabular-nums">0%</span>
                        <span className="sr-only">sin cambio respecto al periodo anterior</span>
                      </Badge>
                    )}
                    <span className="text-xs text-brand-ink/70">
                      {PREV_PERIOD_LABEL[metrics.period]}
                    </span>
                  </div>
                ) : undefined
              }
              footnote={
                metrics.projectedRevenueCents > 0
                  ? `Proyectado +${formatMoney(metrics.projectedRevenueCents)} en citas futuras`
                  : "Sin ingresos futuros proyectados"
              }
            />

            <KpiCard
              label="Gastos del local"
              adornment={
                <ReceiptText className="h-4 w-4 shrink-0 text-brand-red" aria-hidden="true" />
              }
              value={formatMoney(metrics.totalExpensesCents)}
              valueClassName="text-brand-red"
              footnote={
                metrics.expensesByCategory.length > 0
                  ? `${plural(metrics.expensesByCategory.length, "categoría", "categorías")} con movimiento`
                  : "Sin gastos registrados"
              }
            />

            <KpiCard
              label="Ticket promedio"
              adornment={
                <Gauge className="h-4 w-4 shrink-0 text-brand-ink/70" aria-hidden="true" />
              }
              value={metrics.completedCount > 0 ? formatMoney(metrics.averageTicketCents) : "—"}
              valueClassName="text-brand-ink"
              footnote={
                metrics.completedCount > 0
                  ? `${plural(metrics.completedCount, "completada", "completadas")} · ${formatPercent(metrics.noShowRatePercent)} no-show`
                  : "Sin citas completadas"
              }
            />
          </div>

          {/* Gráfico Ingresos vs Gastos + Desglose de Gastos */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card padding="md" radius="2xl" elevation="card" className="space-y-4 lg:col-span-2">
              <SectionHeader
                title="Ingresos vs. Gastos"
                description="Comparativo en USD del rango seleccionado."
                action={
                  <dl className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-xs bg-brand-blue" aria-hidden="true" />
                      <dt className="font-bold text-brand-ink">Ingresos</dt>
                      <dd className="m-0 tabular-nums text-brand-ink/70">
                        {formatMoney(totalSeriesRevenue)}
                      </dd>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-xs bg-brand-red" aria-hidden="true" />
                      <dt className="font-bold text-brand-ink">Gastos</dt>
                      <dd className="m-0 tabular-nums text-brand-ink/70">
                        {formatMoney(totalSeriesExpenses)}
                      </dd>
                    </div>
                  </dl>
                }
              />
              {hasSeriesData ? (
                <RevenueExpensesChart series={metrics.series} />
              ) : (
                <EmptyNote>
                  Aún no hay ingresos cerrados ni gastos en este rango. Prueba con otro periodo o
                  fecha de referencia.
                </EmptyNote>
              )}
            </Card>

            <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
              <SectionHeader
                title="En qué se gasta"
                action={
                  onOpenExpenses && metrics.expensesByCategory.length > 0 ? (
                    <SectionLink onClick={onOpenExpenses}>Ver gastos</SectionLink>
                  ) : undefined
                }
              />
              {metrics.expensesByCategory.length === 0 ? (
                <EmptyNote
                  action={
                    onOpenExpenses && (
                      <SectionLink align="center" onClick={onOpenExpenses}>
                        Registrar gasto
                      </SectionLink>
                    )
                  }
                >
                  Sin gastos registrados en este periodo.
                </EmptyNote>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {metrics.expensesByCategory.map((item, idx) => (
                    <li key={item.category} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="min-w-0 font-bold text-brand-ink">
                          {EXPENSE_CATEGORY_META[item.category].label}
                        </span>
                        <span className="shrink-0 font-black italic tabular-nums text-brand-red">
                          {formatMoney(item.amountCents)}
                        </span>
                      </div>
                      <AnimatedBar
                        percent={(item.amountCents / maxExpenseCat) * 100}
                        fillClass="fill-brand-red"
                        delayIdx={idx}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Retención de clientes + Top clientes + Top servicios */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
              <SectionHeader title="Nuevos vs. Recurrentes" />
              <div className="space-y-2.5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="m-0 flex items-center gap-1.5 text-xs text-brand-ink/70">
                      <span className="size-2 rounded-full bg-brand-blue" aria-hidden="true" />
                      Recurrentes
                    </p>
                    <p className="titular m-0 mt-1 text-3xl tabular-nums text-brand-blue">
                      {metrics.returningClientsCount}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="m-0 flex items-center justify-end gap-1.5 text-xs text-brand-ink/70">
                      <span className="size-2 rounded-full bg-brand-ink" aria-hidden="true" />
                      Nuevos
                    </p>
                    <p className="titular m-0 mt-1 text-3xl tabular-nums text-brand-ink">
                      {metrics.newClientsCount}
                    </p>
                  </div>
                </div>
                <svg
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className={`block h-2.5 w-full overflow-hidden rounded-full ${
                    totalClientsActive > 0 ? "bg-brand-ink" : "bg-brand-border"
                  }`}
                >
                  {totalClientsActive > 0 && (
                    <rect
                      x="0"
                      y="0"
                      width={returningPct}
                      height="10"
                      className="chart-bar-x fill-brand-blue"
                    />
                  )}
                </svg>
                <p className="m-0 text-xs text-brand-ink/70">
                  {totalClientsActive > 0
                    ? `El ${returningPct}% de los clientes del periodo ya había reservado antes.`
                    : "Sin clientes con citas en este periodo."}
                </p>
              </div>

              {metrics.atRiskClientsCount > 0 && (
                <div className="space-y-2 border-t border-brand-border pt-4">
                  <div className="space-y-2 rounded-xl border border-brand-red/25 bg-brand-red/5 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="m-0 flex items-center gap-1.5 text-xs font-extrabold text-brand-red-dark">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {`${plural(metrics.atRiskClientsCount, "cliente", "clientes")} en riesgo`}
                      </p>
                      <Badge variant="neutral">Estado actual (hoy)</Badge>
                    </div>
                    <p className="m-0 text-xs text-brand-ink/70">
                      Más de 30 días sin volver y sin cita próxima.
                    </p>
                    <ul className="m-0 grid list-none gap-1 p-0">
                      {metrics.atRiskClients.map((client) => (
                        <li
                          key={client.clientId}
                          className="flex items-baseline justify-between gap-3 text-xs"
                        >
                          <span className="min-w-0 truncate font-semibold text-brand-ink">
                            {client.clientName}
                          </span>
                          <span className="shrink-0 tabular-nums text-brand-ink/65">
                            {formatDate(client.lastVisitAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {onOpenClients ? (
                      <SectionLink align="left" tone="red" onClick={() => onOpenClients("AT_RISK")}>
                        {hiddenAtRisk > 0 ? `Ver ${hiddenAtRisk} más` : "Ver en Clientes"}
                      </SectionLink>
                    ) : (
                      hiddenAtRisk > 0 && (
                        <p className="m-0 text-xs text-brand-ink/65">{`y ${hiddenAtRisk} más`}</p>
                      )
                    )}
                  </div>
                </div>
              )}
            </Card>

            <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
              <SectionHeader
                title="Top clientes"
                action={
                  onOpenClients && metrics.topClients.length > 0 ? (
                    <SectionLink onClick={() => onOpenClients()}>Ver todos</SectionLink>
                  ) : undefined
                }
              />
              {metrics.topClients.length === 0 ? (
                <EmptyNote
                  action={
                    onOpenClients && (
                      <SectionLink align="center" onClick={() => onOpenClients()}>
                        Ver clientes
                      </SectionLink>
                    )
                  }
                >
                  Sin citas completadas en el rango. Aparecen al cerrar citas como completadas.
                </EmptyNote>
              ) : (
                <ol className="m-0 list-none divide-y divide-brand-border p-0">
                  {metrics.topClients.slice(0, 5).map((client, idx) => (
                    <li
                      key={client.clientId}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-black italic tabular-nums ${
                            idx === 0
                              ? "bg-brand-ink text-brand-white"
                              : "border border-brand-border bg-brand-surface text-brand-ink"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="m-0 truncate text-sm font-extrabold text-brand-ink">
                            {client.clientName}
                          </p>
                          <p className="m-0 text-xs tabular-nums text-brand-ink/65">
                            {plural(client.visitsCount, "visita", "visitas")}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-black italic tabular-nums text-brand-blue">
                        {formatMoney(client.totalSpentCents)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
              <SectionHeader title="Top servicios" />
              {metrics.topServices.length === 0 ? (
                <EmptyNote>
                  Sin servicios completados. Aparecen al cerrar citas como completadas.
                </EmptyNote>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {metrics.topServices.map((svc, idx) => (
                    <li key={svc.serviceId} className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <span className="line-clamp-2 min-w-0 font-extrabold uppercase leading-snug text-brand-ink">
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
                        <span className="w-16 shrink-0 text-right text-xs font-semibold tabular-nums text-brand-ink/65">
                          {plural(svc.count, "cita", "citas")}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Rendimiento por barbero */}
          <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
            <SectionHeader title="Rendimiento por barbero" />
            {metrics.barberPerformance.length === 0 ? (
              <EmptyNote>Sin citas asignadas a barberos en este periodo.</EmptyNote>
            ) : (
              <ul className="stagger-list m-0 grid list-none gap-x-6 gap-y-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
                {metrics.barberPerformance.map((barber, idx) => (
                  <li key={barber.barberId} className="space-y-3 border-t border-brand-border pt-4">
                    <div className="flex items-center gap-3">
                      <BarberAvatar
                        name={barber.barberName}
                        index={stableBarberIndex(barber.barberId)}
                        className="size-11 rounded-xl border border-brand-border"
                        fallbackClassName="bg-brand-ink text-sm font-black italic text-brand-white"
                      />
                      <div className="min-w-0">
                        <p className="m-0 truncate text-sm font-extrabold text-brand-ink">
                          {barber.barberName}
                        </p>
                        <p className="m-0 text-xs tabular-nums text-brand-ink/65">
                          {`${plural(barber.completedCount, "completada", "completadas")} · ${barber.noShowCount} no-show`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/65">
                        Generado
                      </span>
                      <span className="titular text-xl tabular-nums text-brand-blue">
                        {formatMoney(barber.revenueCents)}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold tabular-nums text-brand-ink/70">
                        <span>Ocupación</span>
                        <span>{formatPercent(barber.occupancyPercent)}</span>
                      </div>
                      <AnimatedBar
                        percent={barber.occupancyPercent}
                        fillClass="fill-brand-blue"
                        delayIdx={idx}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Desglose clásico de citas */}
          <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
            <SectionHeader
              title="Desglose de citas"
              action={
                <span className="text-xs tabular-nums text-brand-ink/70">
                  {`Cancelación ${formatPercent(metrics.cancellationRatePercent)} · No-show ${formatPercent(metrics.noShowRatePercent)}`}
                </span>
              }
            />
            <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-brand-border bg-brand-border sm:grid-cols-5">
              {[
                {
                  label: "Total",
                  value: metrics.totalAppointments,
                  labelClass: "text-brand-ink/70",
                  valueClass: "text-brand-ink",
                  cellClass: "col-span-2 sm:col-span-1",
                },
                {
                  label: "Confirmadas",
                  value: metrics.confirmedCount,
                  labelClass: "text-brand-blue-dark",
                  valueClass: "text-brand-blue",
                  cellClass: "",
                },
                {
                  label: "Completadas",
                  value: metrics.completedCount,
                  labelClass: "text-brand-ink/70",
                  valueClass: "text-brand-ink",
                  cellClass: "",
                },
                {
                  label: "Canceladas",
                  value: metrics.cancelledCount,
                  labelClass: "text-brand-red-dark",
                  valueClass: "text-brand-red",
                  cellClass: "",
                },
                {
                  label: "No-show",
                  value: metrics.noShowCount,
                  labelClass: "text-brand-red-dark",
                  valueClass: "text-brand-red-dark",
                  cellClass: "",
                },
              ].map((item) => (
                <div key={item.label} className={`bg-brand-white p-3 ${item.cellClass}`}>
                  <dt className={`text-xs font-medium ${item.labelClass}`}>{item.label}</dt>
                  <dd className={`titular m-0 mt-1.5 text-xl tabular-nums ${item.valueClass}`}>
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      ) : notice ? null : (
        <Card
          padding="lg"
          radius="2xl"
          elevation="card"
          className="grid justify-items-center gap-3 text-center"
        >
          <p className="m-0 text-sm text-brand-ink/70">Sin datos de métricas disponibles.</p>
          <Button variant="secondary" size="sm" shape="xl" onClick={onRefresh}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualizar
          </Button>
        </Card>
      )}
    </div>
  );
}
