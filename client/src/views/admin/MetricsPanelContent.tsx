import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  Gauge,
  MessageCircle,
  Minus,
  ReceiptText,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type {
  AdminMetricsDto,
  AppointmentStatusDto,
  ClientSegmentTag,
  ExpenseCategory,
  MetricsDemandHeatmapDto,
  MetricsExpenseCategoryDto,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { Alert, Badge, BarberAvatar, Button, Card, Skeleton } from "../../components/ui";
import type { Notice } from "../../errors";
import { formatDate, formatMoney } from "../../format";
import { DemandHeatmap, formatHeatmapSlotShort } from "./DemandHeatmap";
import { EXPENSE_CATEGORY_META } from "./ExpensesPanel";
import {
  FOCUS_RING,
  formatPercent,
  formatRange,
  PERIOD_OPTIONS,
  plural,
  PREV_PERIOD_LABEL,
  shiftAnchorByPeriod,
} from "./metricsFormat";
import { AnimatedBar, RevenueExpensesChart } from "./RevenueExpensesChart";

/** Enlace de sección hacia otra pestaña del panel, con área táctil >= 44px en móvil (`F13`) y contraste WCAG (`F27`). */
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
      ? "text-brand-red-dark hover:bg-brand-red/10 hover:text-brand-red-dark"
      : "text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue-dark";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-0.5 rounded-lg border-0 bg-transparent px-2 text-xs font-bold sm:min-h-8 ${alignClass} ${toneClass} ${FOCUS_RING}`}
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
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <div className="min-w-0">
        <h4 className="m-0 text-base font-extrabold tracking-tight text-brand-ink sm:text-lg">
          {title}
        </h4>
        {description && <p className="m-0 mt-1 text-xs text-brand-ink/65">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * Tarjeta secundaria con divulgación progresiva:
 * - Móvil (`< sm`): colapsada por defecto con resumen breve en una línea.
 * - Escritorio (`sm+`): siempre abierta con cabecera estándar.
 * Cero desajustes de hidratación y 100 % CSP-safe.
 */
function CollapsibleCard({
  title,
  summary,
  action,
  elevation = "none",
  children,
}: {
  title: string;
  summary: string;
  action?: ReactNode;
  elevation?: "card" | "none";
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();

  return (
    <Card padding="md" radius="2xl" elevation={elevation} className="space-y-4">
      <div className="sm:hidden">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded((open) => !open)}
          className={`tactile-press flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-0 bg-transparent p-0 text-left ${FOCUS_RING}`}
        >
          <div className="min-w-0">
            <h4 className="m-0 text-base font-extrabold tracking-tight text-brand-ink">{title}</h4>
            <p className="m-0 mt-0.5 truncate text-xs tabular-nums text-brand-ink/65">{summary}</p>
          </div>
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-surface text-brand-ink/70">
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </span>
        </button>
      </div>

      <div className="hidden sm:block">
        <SectionHeader title={title} action={action} />
      </div>

      <div id={contentId} className={expanded ? "space-y-4" : "hidden space-y-4 sm:block"}>
        {action && <div className="flex justify-end sm:hidden">{action}</div>}
        {children}
      </div>
    </Card>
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
  className = "",
}: {
  label: string;
  adornment?: ReactNode;
  value: string;
  valueClassName: string;
  meta?: ReactNode;
  footnote: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <Card
      variant={dark ? "dark" : "default"}
      padding="none"
      radius="2xl"
      elevation="card"
      className={`flex min-w-0 flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-5 ${className}`}
    >
      <div className="flex min-h-5 items-center justify-between gap-1.5 sm:min-h-6 sm:gap-2">
        <span
          className={`min-w-0 text-[11px] font-bold uppercase tracking-wider sm:text-xs ${
            dark ? "text-brand-white/75" : "text-brand-ink/70"
          }`}
        >
          {label}
        </span>
        {adornment}
      </div>
      <p className={`titular m-0 text-xl tabular-nums sm:text-2xl xl:text-3xl ${valueClassName}`}>
        {value}
      </p>
      {meta}
      <div
        className={`mt-auto text-[11px] leading-snug tabular-nums sm:text-xs ${
          dark ? "text-brand-white/80" : "text-brand-ink/70"
        }`}
      >
        {footnote}
      </div>
    </Card>
  );
}

function MetricsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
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
  onOpenClients?: (initialTag?: ClientSegmentTag, clientId?: string) => void;
  onOpenExpenses?: (month?: string, category?: ExpenseCategory) => void;
  onPrefillPayrollExpense?: (draft: {
    barberName: string;
    amountCents: number;
    month: string;
  }) => void;
  onOpenAppointments?: (options?: {
    pendingClose?: boolean;
    status?: AppointmentStatusDto;
  }) => void;
  /** Semana independiente para navegar el mapa de demanda sin alterar los KPIs globales (Fase C). */
  heatmapOverride?: {
    startDate: string;
    endDate: string;
    heatmap: MetricsDemandHeatmapDto;
  } | null;
  heatmapMode?: "week" | "period";
  heatmapLoading?: boolean;
  heatmapError?: string | null;
  onHeatmapModeChange?: (mode: "week" | "period") => void;
  onHeatmapShiftWeek?: (delta: -1 | 1) => void;
  onHeatmapGoToCurrentWeek?: () => void;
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
  onPrefillPayrollExpense,
  onOpenAppointments,
  heatmapOverride = null,
  heatmapMode,
  heatmapLoading = false,
  heatmapError = null,
  onHeatmapModeChange,
  onHeatmapShiftWeek,
  onHeatmapGoToCurrentWeek,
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

  const pendingCloseCount = metrics?.pendingCloseCount ?? 0;
  const pendingCloseRevenueCents = metrics?.pendingCloseRevenueCents ?? 0;
  const hasPendingClose = pendingCloseCount > 0;
  const atRiskClientsPreview = metrics ? metrics.atRiskClients.slice(0, 5) : [];
  const hasAtRisk = (metrics?.atRiskClientsCount ?? 0) > 0;
  const showAttentionToday = hasPendingClose || hasAtRisk;
  const hiddenAtRisk = metrics
    ? Math.max(0, metrics.atRiskClientsCount - atRiskClientsPreview.length)
    : 0;

  const topExpenses = metrics ? metrics.expensesByCategory.slice(0, 4) : [];
  const restExpenses = metrics ? metrics.expensesByCategory.slice(4) : [];
  const restExpensesSum = restExpenses.reduce((sum, item) => sum + item.amountCents, 0);
  const activeMonth = anchorDate.slice(0, 7);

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

  const todayYear = Number(today.slice(0, 4)) || 2026;
  const selectedYear = Number(anchorDate.slice(0, 4)) || todayYear;
  const yearOptions = Array.from(
    new Set([todayYear - 2, todayYear - 1, todayYear, todayYear + 1, selectedYear]),
  ).sort((a, b) => a - b);

  function renderExpenseRow(item: MetricsExpenseCategoryDto, idx: number) {
    const label = EXPENSE_CATEGORY_META[item.category].label;
    const inner = (
      <>
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="min-w-0 font-bold text-brand-ink">{label}</span>
          <span className="shrink-0 font-black italic tabular-nums text-brand-red">
            {formatMoney(item.amountCents)}
          </span>
        </div>
        <AnimatedBar
          percent={(item.amountCents / maxExpenseCat) * 100}
          fillClass="fill-brand-red"
          delayIdx={idx}
        />
      </>
    );

    if (onOpenExpenses) {
      return (
        <li key={item.category}>
          <button
            type="button"
            onClick={() => onOpenExpenses(activeMonth, item.category)}
            aria-label={`Ver gastos de ${label}: ${formatMoney(item.amountCents)}`}
            className={`tactile-press -mx-1.5 block w-[calc(100%+0.75rem)] cursor-pointer space-y-1.5 rounded-lg border-0 bg-transparent p-1.5 text-left transition-colors hover:bg-brand-surface ${FOCUS_RING}`}
          >
            {inner}
          </button>
        </li>
      );
    }

    return (
      <li key={item.category} className="space-y-1.5">
        {inner}
      </li>
    );
  }

  return (
    <div className="space-y-4">
      {/* Región persistente para lectores de pantalla (`F16`) */}
      <p role="status" aria-live="polite" className="sr-only">
        {loading
          ? "Actualizando métricas del negocio..."
          : metrics
            ? `Métricas actualizadas para ${formatRange(metrics.startDate, metrics.endDate)}.`
            : ""}
      </p>

      {/* Cabecera minimalista de altura fija: cero saltos de layout al cambiar periodo o fecha */}
      <div className="space-y-2.5">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BarChart3 className="h-5 w-5 shrink-0 text-brand-blue" aria-hidden="true" />
            <h3 className="m-0 truncate text-lg font-extrabold tracking-tight text-brand-ink sm:text-xl">
              Resumen
            </h3>
          </div>
          <button
            type="button"
            tabIndex={isShowingTodayRange ? -1 : 0}
            aria-hidden={isShowingTodayRange || undefined}
            onClick={onSelectToday}
            className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border-0 bg-transparent px-2.5 text-xs font-bold text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue-dark sm:min-h-9 ${FOCUS_RING} ${
              isShowingTodayRange ? "pointer-events-none invisible" : ""
            }`}
          >
            Ir a hoy
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span id={periodLabelId} className="sr-only">
            Periodo
          </span>
          <div
            role="group"
            aria-labelledby={periodLabelId}
            className="grid w-full grid-cols-3 items-center rounded-xl border border-brand-border bg-brand-surface p-1 sm:inline-flex sm:w-auto"
          >
            {PERIOD_OPTIONS.map((option) => {
              const active = period === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPeriodChange(option.value)}
                  className={`tactile-press min-h-11 cursor-pointer rounded-lg border-0 px-3 text-sm font-bold sm:min-h-9 ${FOCUS_RING} ${
                    active
                      ? "bg-brand-blue text-brand-white shadow-xs"
                      : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-nowrap items-center gap-1.5">
            <button
              type="button"
              aria-label="Periodo anterior"
              onClick={() => onAnchorDateChange(shiftAnchorByPeriod(anchorDate, period, -1))}
              className={`tactile-press inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border hover:bg-brand-surface sm:min-h-9 sm:min-w-9 ${FOCUS_RING}`}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            {period === "week" ? (
              <input
                type="date"
                aria-label="Fecha de referencia"
                value={anchorDate}
                onChange={(event) => {
                  if (event.target.value) {
                    onAnchorDateChange(event.target.value);
                  }
                }}
                className={`min-h-11 min-w-0 flex-1 rounded-xl border border-brand-border bg-brand-white px-2.5 text-sm font-semibold tabular-nums text-brand-ink hover:border-brand-control-border sm:min-h-9 sm:w-44 sm:flex-none sm:px-3 ${FOCUS_RING}`}
              />
            ) : period === "month" ? (
              <input
                type="month"
                aria-label="Mes de referencia"
                value={activeMonth}
                onChange={(event) => {
                  if (event.target.value) {
                    onAnchorDateChange(`${event.target.value}-01`);
                  }
                }}
                className={`min-h-11 min-w-0 flex-1 rounded-xl border border-brand-border bg-brand-white px-2.5 text-sm font-semibold tabular-nums text-brand-ink hover:border-brand-control-border sm:min-h-9 sm:w-44 sm:flex-none sm:px-3 ${FOCUS_RING}`}
              />
            ) : (
              <select
                aria-label="Año de referencia"
                value={String(selectedYear)}
                onChange={(event) => {
                  if (event.target.value) {
                    onAnchorDateChange(`${event.target.value}-01-01`);
                  }
                }}
                className={`min-h-11 min-w-0 flex-1 cursor-pointer rounded-xl border border-brand-border bg-brand-white px-2.5 text-sm font-semibold tabular-nums text-brand-ink hover:border-brand-control-border sm:min-h-9 sm:w-44 sm:flex-none sm:px-3 ${FOCUS_RING}`}
              >
                {yearOptions.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              aria-label="Periodo siguiente"
              onClick={() => onAnchorDateChange(shiftAnchorByPeriod(anchorDate, period, 1))}
              className={`tactile-press inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border hover:bg-brand-surface sm:min-h-9 sm:min-w-9 ${FOCUS_RING}`}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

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
                className="min-h-11 sm:min-h-9"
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
          aria-busy={loading || undefined}
          className={`space-y-4 transition-opacity duration-150 ${loading ? "opacity-60" : ""}`}
        >
          {/* Resumen «Cierre de hoy» cuando el rango activo incluye hoy (Fase B) */}
          {metrics.todayClosing && (
            <Card
              padding="none"
              radius="2xl"
              elevation="none"
              className="space-y-3 border-brand-border bg-brand-white p-3.5 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="m-0 text-sm font-extrabold uppercase tracking-wider text-brand-ink">
                  Cierre de hoy
                </h4>
                <span className="text-xs font-medium tabular-nums text-brand-ink/65">
                  {metrics.todayClosing.date}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                  <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-brand-ink/65">
                    Cobrado hoy
                  </p>
                  <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-blue">
                    {formatMoney(metrics.todayClosing.collectedCents)}
                  </p>
                  <p className="m-0 mt-0.5 text-[11px] tabular-nums text-brand-ink/65">
                    {plural(metrics.todayClosing.completedCount, "cita cerrada", "citas cerradas")}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    metrics.todayClosing.pendingCloseCount > 0
                      ? "border-brand-blue/60 bg-brand-blue/5"
                      : "border-brand-border bg-brand-surface"
                  }`}
                >
                  <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-brand-blue-dark">
                    Por cerrar
                  </p>
                  <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-ink">
                    {formatMoney(metrics.todayClosing.pendingCloseCents)}
                  </p>
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px] tabular-nums text-brand-ink/70">
                    <span>
                      {plural(metrics.todayClosing.pendingCloseCount, "vencida", "vencidas")}
                    </span>
                    {metrics.todayClosing.pendingCloseCount > 0 && onOpenAppointments && (
                      <button
                        type="button"
                        onClick={() => onOpenAppointments({ pendingClose: true })}
                        className={`cursor-pointer border-0 bg-transparent p-0 text-[11px] font-bold text-brand-blue underline underline-offset-2 hover:text-brand-blue-dark ${FOCUS_RING}`}
                      >
                        Cerrar
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                  <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-brand-ink/65">
                    Por atender
                  </p>
                  <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-ink">
                    {formatMoney(metrics.todayClosing.upcomingCents)}
                  </p>
                  <p className="m-0 mt-0.5 text-[11px] tabular-nums text-brand-ink/65">
                    {plural(metrics.todayClosing.upcomingCount, "cita futura", "citas futuras")}
                  </p>
                </div>

                <div className="rounded-xl border border-brand-border bg-brand-surface p-3">
                  <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-brand-red-dark">
                    No-show hoy
                  </p>
                  <p className="titular m-0 mt-1 text-xl tabular-nums text-brand-red">
                    {formatMoney(metrics.todayClosing.noShowCents)}
                  </p>
                  <p className="m-0 mt-0.5 text-[11px] tabular-nums text-brand-ink/65">
                    {plural(metrics.todayClosing.noShowCount, "inasistencia", "inasistencias")}
                  </p>
                </div>
              </div>
            </Card>
          )}

          {/* Bloque operativo independiente del filtro de periodo: «Atención hoy» (`F5`, `F2`, `F15`, `F22`) */}
          {showAttentionToday && (
            <Card
              padding="md"
              radius="2xl"
              elevation="none"
              className="space-y-3 border-brand-border bg-brand-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="m-0 text-sm font-extrabold uppercase tracking-wider text-brand-ink">
                  Atención hoy
                </h4>
                <Badge variant="neutral">Estado actual (hoy)</Badge>
              </div>

              <div className={`grid gap-3 ${hasPendingClose && hasAtRisk ? "md:grid-cols-2" : ""}`}>
                {hasPendingClose && (
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-brand-blue/70 bg-brand-blue/5 p-3">
                    <div className="space-y-1">
                      <p className="m-0 flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-brand-blue-dark">
                        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {plural(
                            pendingCloseCount,
                            "cita vencida sin cerrar",
                            "citas vencidas sin cerrar",
                          )}
                        </span>
                        <span className="font-black italic tabular-nums text-brand-ink">
                          ({formatMoney(pendingCloseRevenueCents)})
                        </span>
                      </p>
                      <p className="m-0 text-xs text-brand-ink/75">
                        Cierra estas citas para reflejarlas en tus ingresos.
                      </p>
                    </div>
                    {onOpenAppointments && (
                      <div>
                        <Button
                          variant="primary"
                          size="sm"
                          shape="xl"
                          onClick={() => onOpenAppointments({ pendingClose: true })}
                          className="min-h-11 sm:min-h-9"
                        >
                          Cerrar en Agenda
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {hasAtRisk && (
                  <div className="flex flex-col justify-between gap-2 rounded-xl border border-brand-red/70 bg-brand-red/5 p-3">
                    <div className="space-y-2">
                      <div className="space-y-0.5">
                        <p className="m-0 flex items-center gap-1.5 text-sm font-extrabold text-brand-red-dark">
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            {`${plural(metrics.atRiskClientsCount, "cliente", "clientes")} en riesgo`}
                          </span>
                        </p>
                        <p className="m-0 text-xs text-brand-ink/75">
                          Más de 30 días sin volver y sin cita próxima.
                        </p>
                      </div>

                      <ul className="m-0 grid list-none gap-1.5 p-0">
                        {atRiskClientsPreview.map((client, idx) => {
                          const phoneDigits = client.clientPhone
                            ? client.clientPhone.replace(/\D/g, "")
                            : "";
                          return (
                            <li
                              key={client.clientId}
                              className={`flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-white/75 px-2 py-1.5 text-xs ${
                                idx >= 2 ? "hidden sm:flex" : "flex"
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <span className="block truncate font-bold text-brand-ink">
                                  {client.clientName}
                                </span>
                                <span className="tabular-nums text-brand-ink/65">
                                  {`Última visita: ${formatDate(client.lastVisitAt)}`}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                {phoneDigits.length > 0 && (
                                  <a
                                    href={`https://wa.me/${phoneDigits}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Escribir por WhatsApp a ${client.clientName}`}
                                    className={`tactile-press inline-flex min-h-11 items-center gap-1 rounded-lg border border-brand-control-border bg-brand-white px-2.5 text-xs font-bold text-brand-ink no-underline hover:border-brand-blue hover:text-brand-blue-dark sm:min-h-8 ${FOCUS_RING}`}
                                  >
                                    <MessageCircle
                                      className="h-3.5 w-3.5 shrink-0 text-brand-blue"
                                      aria-hidden="true"
                                    />
                                    WhatsApp
                                  </a>
                                )}
                                {onOpenClients && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenClients("AT_RISK", client.clientId)}
                                    aria-label={`Ver ficha de ${client.clientName}`}
                                    className={`tactile-press inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-brand-control-border bg-brand-white px-2.5 text-xs font-bold text-brand-ink hover:border-brand-ink/60 hover:bg-brand-surface sm:min-h-8 ${FOCUS_RING}`}
                                  >
                                    Ficha
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {onOpenClients ? (
                      <div>
                        <SectionLink
                          align="left"
                          tone="red"
                          onClick={() => onOpenClients("AT_RISK")}
                        >
                          {hiddenAtRisk > 0 ? `Ver ${hiddenAtRisk} más` : "Ver en Clientes"}
                        </SectionLink>
                      </div>
                    ) : (
                      hiddenAtRisk > 0 && (
                        <p className="m-0 text-xs text-brand-ink/70">{`y ${hiddenAtRisk} más`}</p>
                      )
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* 4 KPIs financieros principales (en móvil: Utilidad neta arriba + Ingresos/Gastos en 2 cols) */}
          <div className="stagger-list grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <KpiCard
              dark
              className="col-span-2 lg:col-span-1"
              label="Utilidad neta"
              adornment={
                !isLoss ? (
                  <TrendingUp className="h-4 w-4 shrink-0 text-brand-white/80" aria-hidden="true" />
                ) : undefined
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
                isLoss ? (
                  <div className="flex flex-col items-start gap-1">
                    <span>
                      {`Faltan ${formatMoney(Math.abs(metrics.netProfitCents))} para equilibrar gastos${
                        metrics.projectedRevenueCents > 0
                          ? ` · +${formatMoney(metrics.projectedRevenueCents)} proyectados`
                          : ""
                      }`}
                    </span>
                    {onOpenExpenses && (
                      <button
                        type="button"
                        onClick={() => onOpenExpenses(activeMonth)}
                        className={`tactile-press inline-flex min-h-11 cursor-pointer items-center rounded border-0 bg-transparent p-0 text-xs font-bold text-brand-white underline underline-offset-2 hover:text-brand-white/80 sm:min-h-8 ${FOCUS_RING}`}
                      >
                        Revisar gastos →
                      </button>
                    )}
                  </div>
                ) : metrics.profitMarginPercent !== null ? (
                  `Margen neto ${formatPercent(metrics.profitMarginPercent)}`
                ) : (
                  "Sin ingresos cerrados aún"
                )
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
                      {metrics.previousCompareLabel ?? PREV_PERIOD_LABEL[metrics.period]}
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
              className="col-span-2 lg:col-span-1"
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
                <RevenueExpensesChart
                  key={`${metrics.period}-${metrics.startDate}`}
                  series={metrics.series}
                />
              ) : (
                <EmptyNote>
                  Aún no hay ingresos cerrados ni gastos en este rango. Prueba con otro periodo o
                  fecha de referencia.
                </EmptyNote>
              )}
            </Card>

            <CollapsibleCard
              title="En qué se gasta"
              summary={
                metrics.expensesByCategory.length > 0
                  ? `${plural(metrics.expensesByCategory.length, "categoría", "categorías")} · ${formatMoney(metrics.totalExpensesCents)}`
                  : "Sin gastos en este periodo"
              }
              elevation="card"
              action={
                onOpenExpenses && metrics.expensesByCategory.length > 0 ? (
                  <SectionLink onClick={() => onOpenExpenses(activeMonth)}>Ver gastos</SectionLink>
                ) : undefined
              }
            >
              {metrics.expensesByCategory.length === 0 ? (
                <EmptyNote
                  action={
                    onOpenExpenses && (
                      <SectionLink align="center" onClick={() => onOpenExpenses(activeMonth)}>
                        Registrar gasto
                      </SectionLink>
                    )
                  }
                >
                  Sin gastos registrados en este periodo.
                </EmptyNote>
              ) : (
                <div className="space-y-2.5">
                  <ul className="m-0 grid list-none gap-2 p-0">
                    {topExpenses.map((item, idx) => renderExpenseRow(item, idx))}
                  </ul>
                  {restExpenses.length > 0 && (
                    <details className="group border-t border-brand-border pt-2">
                      <summary
                        className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1.5 text-xs font-bold text-brand-blue-dark hover:bg-brand-surface sm:min-h-9 ${FOCUS_RING}`}
                      >
                        <span className="tabular-nums">
                          {`Ver ${plural(restExpenses.length, "categoría más", "categorías más")} (${formatMoney(restExpensesSum)})`}
                        </span>
                        <ChevronDown
                          className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180"
                          aria-hidden="true"
                        />
                      </summary>
                      <ul className="m-0 mt-2 grid list-none gap-2 p-0">
                        {restExpenses.map((item, idx) => renderExpenseRow(item, idx + 4))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
            </CollapsibleCard>
          </div>

          {/* Retención de clientes + Top clientes + Top servicios (nivel operativo secundario) */}
          <div className="grid gap-4 lg:grid-cols-3">
            <CollapsibleCard
              title="Nuevos vs. Recurrentes"
              summary={
                totalClientsActive > 0
                  ? `${returningPct}% recurrentes · ${plural(totalClientsActive, "cliente", "clientes")}`
                  : "Sin clientes en este periodo"
              }
            >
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
                      Primera visita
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
                  {metrics.returningClientsCount > 0 && metrics.newClientsCount > 0 && (
                    <rect
                      x={Math.max(0, Math.min(98, returningPct - 1))}
                      y="0"
                      width="2"
                      height="10"
                      className="fill-brand-white"
                    />
                  )}
                </svg>
                <p className="m-0 text-xs text-brand-ink/70">
                  {totalClientsActive > 0
                    ? `El ${returningPct}% volvió o reservó más de una vez en el periodo.`
                    : "Sin clientes con citas en este periodo."}
                </p>
              </div>
            </CollapsibleCard>

            <CollapsibleCard
              title="Top clientes"
              summary={
                metrics.topClients.length > 0
                  ? `${metrics.topClients[0]!.clientName} · ${formatMoney(metrics.topClients[0]!.totalSpentCents)}`
                  : "Sin citas completadas en el rango"
              }
              action={
                onOpenClients && metrics.topClients.length > 0 ? (
                  <SectionLink onClick={() => onOpenClients()}>Ver todos</SectionLink>
                ) : undefined
              }
            >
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
                  {metrics.topClients.slice(0, 5).map((client, idx) => {
                    const rowContent = (
                      <>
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
                      </>
                    );

                    return (
                      <li key={client.clientId} className="first:pt-0 last:pb-0">
                        {onOpenClients ? (
                          <button
                            type="button"
                            onClick={() => onOpenClients(undefined, client.clientId)}
                            aria-label={`Ver ficha de ${client.clientName}`}
                            className={`tactile-press -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between gap-3 rounded-lg border-0 bg-transparent px-1.5 py-2 text-left transition-colors hover:bg-brand-surface ${FOCUS_RING}`}
                          >
                            {rowContent}
                          </button>
                        ) : (
                          <div className="flex items-center justify-between gap-3 py-2">
                            {rowContent}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </CollapsibleCard>

            <CollapsibleCard
              title="Top servicios"
              summary={
                metrics.topServices.length > 0
                  ? `${metrics.topServices[0]!.serviceName} · ${plural(metrics.topServices.length, "servicio", "servicios")}`
                  : "Sin servicios completados"
              }
            >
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
            </CollapsibleCard>
          </div>

          {/* Rendimiento por barbero */}
          <CollapsibleCard
            title="Rendimiento por barbero"
            summary={`Ocupación global ${formatPercent(metrics.occupancyPercent)} · ${plural(metrics.activeBarbersCount, "barbero activo", "barberos activos")}`}
            action={
              <span className="text-xs tabular-nums text-brand-ink/70">
                {`Ocupación global ${formatPercent(metrics.occupancyPercent)} · ${plural(metrics.activeBarbersCount, "barbero activo", "barberos activos")}`}
              </span>
            }
          >
            {metrics.barberPerformance.length === 0 ? (
              <EmptyNote>Sin citas asignadas a barberos en este periodo.</EmptyNote>
            ) : (
              <ul className="stagger-list m-0 grid list-none gap-x-6 gap-y-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
                {metrics.barberPerformance.map((barber, idx) => (
                  <li key={barber.barberId} className="space-y-3 border-t border-brand-border pt-4">
                    <div className="flex items-center gap-3">
                      <BarberAvatar
                        barberId={barber.barberId}
                        name={barber.barberName}
                        className="size-11 rounded-xl border border-brand-border"
                        fallbackClassName="bg-brand-ink text-sm font-black italic text-brand-white"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="m-0 truncate text-sm font-extrabold text-brand-ink">
                            {barber.barberName}
                          </p>
                          {barber.active === false && <Badge variant="neutral">Inactivo</Badge>}
                        </div>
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
                    {barber.commissionPercent !== undefined &&
                      barber.commissionPercent !== null && (
                        <div className="space-y-2 rounded-xl border border-brand-border bg-brand-surface p-2.5">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="font-semibold text-brand-ink/70">
                              {`Comisión (${barber.commissionPercent}%)`}
                            </span>
                            <span className="font-black italic tabular-nums text-brand-ink">
                              {formatMoney(barber.estimatedCommissionCents ?? 0)}
                            </span>
                          </div>
                          {onPrefillPayrollExpense &&
                            (barber.estimatedCommissionCents ?? 0) > 0 && (
                              <Button
                                variant="secondary"
                                size="sm"
                                shape="xl"
                                fullWidth
                                onClick={() =>
                                  onPrefillPayrollExpense({
                                    barberName: barber.barberName,
                                    amountCents: barber.estimatedCommissionCents ?? 0,
                                    month: activeMonth,
                                  })
                                }
                                className="min-h-11 sm:min-h-8"
                              >
                                Registrar en nómina
                              </Button>
                            )}
                        </div>
                      )}
                  </li>
                ))}
              </ul>
            )}
          </CollapsibleCard>

          {/* Mapa de horas pico y huecos muertos (Fase C) */}
          {(() => {
            const activeHeatmap = heatmapOverride?.heatmap ?? metrics.demandHeatmap;
            if (!activeHeatmap) {
              return null;
            }
            const activeHeatmapStart = heatmapOverride?.startDate ?? metrics.startDate;
            const activeHeatmapEnd = heatmapOverride?.endDate ?? metrics.endDate;
            const resolvedHeatmapMode =
              heatmapMode ?? (metrics.period === "week" ? "week" : "period");
            const heatmapRangeShort = formatRange(activeHeatmapStart, activeHeatmapEnd);

            return (
              <CollapsibleCard
                title="Horas pico y huecos muertos"
                summary={
                  activeHeatmap.peakCell && activeHeatmap.quietCell
                    ? `${heatmapRangeShort} · Pico ${formatHeatmapSlotShort(activeHeatmap.peakCell)}`
                    : `${heatmapRangeShort} · Sin citas registradas`
                }
                action={
                  <span className="text-xs text-brand-ink/70">
                    Citas confirmadas y completadas por franja
                  </span>
                }
              >
                <DemandHeatmap
                  key={`${resolvedHeatmapMode}-${activeHeatmapStart}-${activeHeatmapEnd}`}
                  heatmap={activeHeatmap}
                  rangeStartDate={activeHeatmapStart}
                  rangeEndDate={activeHeatmapEnd}
                  today={today}
                  globalPeriod={metrics.period}
                  mode={resolvedHeatmapMode}
                  loading={heatmapLoading}
                  error={heatmapError}
                  onModeChange={onHeatmapModeChange}
                  onShiftWeek={onHeatmapShiftWeek}
                  onGoToCurrentWeek={onHeatmapGoToCurrentWeek}
                  onSelectClient={
                    onOpenClients ? (clientId) => onOpenClients(undefined, clientId) : undefined
                  }
                />
              </CollapsibleCard>
            );
          })()}

          {/* Desglose clásico de citas */}
          <CollapsibleCard
            title="Desglose de citas"
            summary={`${plural(metrics.totalAppointments, "cita", "citas")} · ${formatPercent(metrics.cancellationRatePercent)} cancelación · ${formatPercent(metrics.noShowRatePercent)} no-show`}
            action={
              <span className="text-xs tabular-nums text-brand-ink/70">
                {`Cancelación ${formatPercent(metrics.cancellationRatePercent)} · No-show ${formatPercent(metrics.noShowRatePercent)}`}
              </span>
            }
          >
            <ul className="m-0 grid list-none grid-cols-2 gap-px overflow-hidden rounded-xl border border-brand-border bg-brand-border p-0 sm:grid-cols-5">
              {[
                {
                  label: "Total",
                  value: metrics.totalAppointments,
                  labelClass: "text-brand-ink/70",
                  valueClass: "text-brand-ink",
                  cellClass: "col-span-2 sm:col-span-1",
                  onClick: undefined,
                },
                {
                  label: "Confirmadas",
                  value: metrics.confirmedCount,
                  labelClass: "text-brand-blue-dark",
                  valueClass: "text-brand-blue",
                  cellClass: "",
                  onClick:
                    onOpenAppointments && metrics.confirmedCount > 0
                      ? () => onOpenAppointments({ status: "CONFIRMED" })
                      : undefined,
                },
                {
                  label: "Completadas",
                  value: metrics.completedCount,
                  labelClass: "text-brand-ink/70",
                  valueClass: "text-brand-ink",
                  cellClass: "",
                  onClick: undefined,
                },
                {
                  label: "Canceladas",
                  value: metrics.cancelledCount,
                  labelClass: "text-brand-red-dark",
                  valueClass: "text-brand-red",
                  cellClass: "",
                  onClick: undefined,
                },
                {
                  label: "No-show",
                  value: metrics.noShowCount,
                  labelClass: "text-brand-red-dark",
                  valueClass: "text-brand-red-dark",
                  cellClass: "",
                  onClick: undefined,
                },
              ].map((item) => (
                <li key={item.label} className={`bg-brand-white ${item.cellClass}`}>
                  {item.onClick ? (
                    <button
                      type="button"
                      onClick={item.onClick}
                      aria-label={`Ver ${plural(item.value, "cita confirmada", "citas confirmadas")} en Agenda`}
                      className={`tactile-press flex h-full w-full cursor-pointer flex-col items-start justify-between border-0 bg-transparent p-3 text-left transition-colors hover:bg-brand-blue/5 ${FOCUS_RING}`}
                    >
                      <span
                        className={`inline-flex items-center gap-0.5 text-xs font-bold ${item.labelClass}`}
                      >
                        {item.label}
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className={`titular mt-1.5 text-xl tabular-nums ${item.valueClass}`}>
                        {item.value}
                      </span>
                    </button>
                  ) : (
                    <div className="p-3">
                      <span className={`block text-xs font-medium ${item.labelClass}`}>
                        {item.label}
                      </span>
                      <span
                        className={`titular mt-1.5 block text-xl tabular-nums ${item.valueClass}`}
                      >
                        {item.value}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </CollapsibleCard>
        </div>
      ) : notice ? null : (
        <Card
          padding="lg"
          radius="2xl"
          elevation="none"
          className="grid justify-items-center gap-3 text-center"
        >
          <p className="m-0 text-sm text-brand-ink/70">Sin datos de métricas disponibles.</p>
        </Card>
      )}
    </div>
  );
}
