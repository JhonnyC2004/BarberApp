import {
  BarChart3,
  Calendar,
  CheckCircle2,
  DollarSign,
  Gauge,
  RefreshCw,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminMetricsDto, MetricsPeriod } from "../../../../shared/contracts";
import { api } from "../../api";
import { Alert, Badge, Button, Card, Skeleton } from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { formatMoney, toBusinessDate } from "../../format";

const PERIOD_OPTIONS: ReadonlyArray<{ value: MetricsPeriod; label: string }> = [
  { value: "week", label: "Semana" },
  { value: "month", label: "Mes" },
  { value: "year", label: "Año" },
];

/**
 * Vista de metricas basicas solo lectura para ADMIN (INC-17 / A6).
 * Muestra cifras agregadas sobre `starts_at` en `America/Guayaquil`.
 */
export function MetricsPanel() {
  const [period, setPeriod] = useState<MetricsPeriod>("week");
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

  return (
    <div className="space-y-4">
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-brand-blue" aria-hidden="true" />
              <h3 className="m-0 text-base font-bold text-brand-ink">Métricas del negocio</h3>
            </div>
            <p className="m-0 mt-1 text-xs text-brand-ink/70">
              Solo lectura · Rangos semanales (lunes–domingo), mensuales y anuales en
              America/Guayaquil.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={() => void loadMetrics()}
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
              className="inline-flex rounded-lg border border-brand-border bg-brand-surface p-1"
            >
              {PERIOD_OPTIONS.map((option) => {
                const active = period === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPeriod(option.value)}
                    className={`tactile-press cursor-pointer rounded-md px-3 py-1.5 text-sm font-bold ${
                      active
                        ? "bg-brand-ink text-brand-white shadow-2xs"
                        : "bg-transparent text-brand-ink hover:bg-brand-white"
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
                className="rounded-lg border border-brand-border bg-brand-white py-1.5 pl-8 pr-2.5 text-sm font-medium text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
            </div>
          </label>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setAnchorDate(toBusinessDate(new Date()))}
          >
            Hoy
          </Button>
        </div>

        {metrics && (
          <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3 text-xs text-brand-ink/75">
            <Badge variant="neutral">{`${metrics.startDate} → ${metrics.endDate}`}</Badge>
            <span>{`Barberos activos: ${metrics.activeBarbersCount}`}</span>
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
              <Card key={index} padding="md" className="space-y-2.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-3 w-36" />
              </Card>
            ))}
          </div>
          <Card padding="md" className="space-y-3">
            <Skeleton className="h-4 w-44" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {Array.from({ length: 5 }).map((_, index) => (
                <Skeleton key={index} className="h-16 rounded-lg" />
              ))}
            </div>
          </Card>
        </div>
      ) : metrics ? (
        <div className={`space-y-4 transition-opacity duration-150 ${loading ? "opacity-75" : ""}`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card variant="dark" padding="md" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-white/75">
                  Recaudación estimada
                </span>
                <DollarSign className="h-4 w-4 text-brand-white/80" aria-hidden="true" />
              </div>
              <p className="m-0 text-3xl font-black tabular-nums tracking-tight text-brand-white">
                {formatMoney(metrics.estimatedRevenueCents)}
              </p>
              <p className="m-0 text-xs text-brand-white/70">Suma de citas completadas</p>
            </Card>

            <Card padding="md" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/70">
                  Cortes realizados
                </span>
                <CheckCircle2 className="h-4 w-4 text-brand-blue" aria-hidden="true" />
              </div>
              <p className="m-0 text-3xl font-black tabular-nums tracking-tight text-brand-ink">
                {metrics.completedCount}
              </p>
              <p className="m-0 text-xs text-brand-ink/70">Citas en estado Completada</p>
            </Card>

            <Card padding="md" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/70">
                  Clientes distintos
                </span>
                <Users className="h-4 w-4 text-brand-blue" aria-hidden="true" />
              </div>
              <p className="m-0 text-3xl font-black tabular-nums tracking-tight text-brand-ink">
                {metrics.distinctClients}
              </p>
              <p className="m-0 text-xs text-brand-ink/70">Excluye citas canceladas</p>
            </Card>

            <Card padding="md" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/70">
                  Ocupación estimada
                </span>
                <Gauge className="h-4 w-4 text-brand-red" aria-hidden="true" />
              </div>
              <p className="m-0 text-3xl font-black tabular-nums tracking-tight text-brand-ink">
                {`${metrics.occupancyPercent}%`}
              </p>
              <div aria-hidden="true" className="grid grid-cols-10 gap-1 pt-0.5">
                {Array.from({ length: 10 }).map((_, index) => {
                  const filled = index < Math.round(metrics.occupancyPercent / 10);
                  return (
                    <span
                      key={index}
                      className={`h-1.5 rounded-full ${filled ? "bg-brand-blue" : "bg-brand-border"}`}
                    />
                  );
                })}
              </div>
              <p className="m-0 text-xs tabular-nums text-brand-ink/70">
                {`${metrics.occupiedMinutes} / ${metrics.availableMinutes} min`}
              </p>
            </Card>
          </div>

          <Card padding="md" className="space-y-3">
            <h4 className="m-0 text-sm font-bold text-brand-ink">Desglose de citas en el rango</h4>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded-lg border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-ink/70">Total</p>
                <p className="m-0 mt-1 text-xl font-black tabular-nums text-brand-ink">
                  {metrics.totalAppointments}
                </p>
              </div>
              <div className="rounded-lg border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-blue-dark">Confirmadas</p>
                <p className="m-0 mt-1 text-xl font-black tabular-nums text-brand-blue">
                  {metrics.confirmedCount}
                </p>
              </div>
              <div className="rounded-lg border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-ink/70">Completadas</p>
                <p className="m-0 mt-1 text-xl font-black tabular-nums text-brand-ink">
                  {metrics.completedCount}
                </p>
              </div>
              <div className="rounded-lg border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-red-dark">Canceladas</p>
                <p className="m-0 mt-1 text-xl font-black tabular-nums text-brand-red">
                  {metrics.cancelledCount}
                </p>
              </div>
              <div className="rounded-lg border border-brand-border bg-brand-surface p-3">
                <p className="m-0 text-xs font-medium text-brand-red-dark">No show</p>
                <p className="m-0 mt-1 text-xl font-black tabular-nums text-brand-red-dark">
                  {metrics.noShowCount}
                </p>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <Card padding="lg" className="text-center">
          <p className="m-0 text-sm text-brand-ink/70">Sin datos de métricas disponibles.</p>
        </Card>
      )}
    </div>
  );
}
