import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AdminMetricsDto,
  AppointmentStatusDto,
  ClientSegmentTag,
  ExpenseCategory,
  MetricsDemandHeatmapDto,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { api } from "../../api";
import { noticeFromError, type Notice } from "../../errors";
import { toBusinessDate } from "../../format";
import { shiftAnchorByPeriod } from "./metricsFormat";
import { MetricsPanelContent, type MetricsPanelContentProps } from "./MetricsPanelContent";

export { MetricsPanelContent, type MetricsPanelContentProps };

export interface MetricsPanelProps {
  period?: MetricsPeriod;
  anchorDate?: string;
  onPeriodChange?: (period: MetricsPeriod) => void;
  onAnchorDateChange?: (date: string) => void;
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
}

interface HeatmapWeekSlice {
  startDate: string;
  endDate: string;
  heatmap: MetricsDemandHeatmapDto;
}

/**
 * Dashboard financiero, operativo y de clientes exclusivo `ADMIN`
 * (INC-17 / INC-27 / INC-28). Gráficos 100 % SVG declarativos + animaciones CSS.
 */
export function MetricsPanel({
  period: controlledPeriod,
  anchorDate: controlledAnchorDate,
  onPeriodChange,
  onAnchorDateChange,
  onOpenClients,
  onOpenExpenses,
  onPrefillPayrollExpense,
  onOpenAppointments,
}: MetricsPanelProps = {}) {
  const [internalPeriod, setInternalPeriod] = useState<MetricsPeriod>("month");
  const [internalAnchorDate, setInternalAnchorDate] = useState<string>(() =>
    toBusinessDate(new Date()),
  );
  const period = controlledPeriod ?? internalPeriod;
  const anchorDate = controlledAnchorDate ?? internalAnchorDate;
  const handlePeriodChange = onPeriodChange ?? setInternalPeriod;
  const handleAnchorDateChange = onAnchorDateChange ?? setInternalAnchorDate;

  const [metrics, setMetrics] = useState<AdminMetricsDto | null>(null);
  // Arranca en `true` para que el primer pintado muestre el esqueleto y no un vacío falso.
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestIdRef = useRef(0);

  const today = toBusinessDate(new Date());

  // Estado independiente del mapa de demanda para navegar semana por semana sin alterar los KPIs globales.
  const [heatmapMode, setHeatmapMode] = useState<"week" | "period">("week");
  const [heatmapWeekAnchor, setHeatmapWeekAnchor] = useState<string>(anchorDate);
  const [heatmapWeekSlice, setHeatmapWeekSlice] = useState<HeatmapWeekSlice | null>(null);
  const [heatmapLoading, setHeatmapLoading] = useState(false);
  const [heatmapError, setHeatmapError] = useState<string | null>(null);
  const heatmapRequestIdRef = useRef(0);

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

  // Al cambiar el rango global, alinea el ancla semanal del mapa con el periodo recién elegido.
  useEffect(() => {
    setHeatmapWeekAnchor(anchorDate);
    setHeatmapError(null);
  }, [period, anchorDate]);

  const metricsCoversHeatmapWeek = Boolean(
    metrics &&
    metrics.period === "week" &&
    metrics.demandHeatmap &&
    heatmapWeekAnchor >= metrics.startDate &&
    heatmapWeekAnchor <= metrics.endDate,
  );

  useEffect(() => {
    const effectiveMode = period === "week" ? "week" : heatmapMode;
    if (effectiveMode !== "week") {
      setHeatmapLoading(false);
      setHeatmapError(null);
      return;
    }

    if (metricsCoversHeatmapWeek && metrics?.demandHeatmap) {
      setHeatmapWeekSlice({
        startDate: metrics.startDate,
        endDate: metrics.endDate,
        heatmap: metrics.demandHeatmap,
      });
      setHeatmapLoading(false);
      setHeatmapError(null);
      return;
    }

    const requestId = ++heatmapRequestIdRef.current;
    setHeatmapLoading(true);
    setHeatmapError(null);

    void api
      .adminMetrics("week", heatmapWeekAnchor)
      .then((response) => {
        if (requestId !== heatmapRequestIdRef.current) {
          return;
        }
        if (response.metrics.demandHeatmap) {
          setHeatmapWeekSlice({
            startDate: response.metrics.startDate,
            endDate: response.metrics.endDate,
            heatmap: response.metrics.demandHeatmap,
          });
        }
      })
      .catch((error: unknown) => {
        if (requestId === heatmapRequestIdRef.current) {
          setHeatmapError(noticeFromError(error, "No se pudo cargar esa semana del mapa").text);
        }
      })
      .finally(() => {
        if (requestId === heatmapRequestIdRef.current) {
          setHeatmapLoading(false);
        }
      });

    return () => {
      heatmapRequestIdRef.current += 1;
    };
  }, [period, heatmapMode, heatmapWeekAnchor, metricsCoversHeatmapWeek, metrics]);

  const handleHeatmapShiftWeek = useCallback((delta: -1 | 1) => {
    setHeatmapMode("week");
    setHeatmapWeekAnchor((prev) => shiftAnchorByPeriod(prev, "week", delta));
  }, []);

  const handleHeatmapGoToCurrentWeek = useCallback(() => {
    setHeatmapMode("week");
    setHeatmapWeekAnchor(today);
  }, [today]);

  const effectiveHeatmapMode = period === "week" ? "week" : heatmapMode;

  return (
    <MetricsPanelContent
      period={period}
      anchorDate={anchorDate}
      today={today}
      metrics={metrics}
      loading={loading}
      notice={notice}
      onPeriodChange={handlePeriodChange}
      onAnchorDateChange={handleAnchorDateChange}
      onSelectToday={() => handleAnchorDateChange(today)}
      onRefresh={() => void loadMetrics()}
      onOpenClients={onOpenClients}
      onOpenExpenses={onOpenExpenses}
      onPrefillPayrollExpense={onPrefillPayrollExpense}
      onOpenAppointments={onOpenAppointments}
      heatmapOverride={effectiveHeatmapMode === "week" ? heatmapWeekSlice : null}
      heatmapMode={effectiveHeatmapMode}
      heatmapLoading={heatmapLoading}
      heatmapError={heatmapError}
      onHeatmapModeChange={setHeatmapMode}
      onHeatmapShiftWeek={handleHeatmapShiftWeek}
      onHeatmapGoToCurrentWeek={handleHeatmapGoToCurrentWeek}
    />
  );
}
