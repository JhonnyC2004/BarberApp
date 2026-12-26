import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AdminMetricsDto,
  ClientSegmentTag,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { api } from "../../api";
import { noticeFromError, type Notice } from "../../errors";
import { toBusinessDate } from "../../format";
import { MetricsPanelContent, type MetricsPanelContentProps } from "./MetricsPanelContent";

export { MetricsPanelContent, type MetricsPanelContentProps };

interface MetricsPanelProps {
  onOpenClients?: (initialTag?: ClientSegmentTag) => void;
  onOpenExpenses?: () => void;
}

/**
 * Dashboard financiero, operativo y de clientes exclusivo `ADMIN`
 * (INC-17 / INC-27 / INC-28). Gráficos 100 % SVG declarativos + animaciones CSS.
 */
export function MetricsPanel({ onOpenClients, onOpenExpenses }: MetricsPanelProps) {
  const [period, setPeriod] = useState<MetricsPeriod>("month");
  const [anchorDate, setAnchorDate] = useState<string>(() => toBusinessDate(new Date()));
  const [metrics, setMetrics] = useState<AdminMetricsDto | null>(null);
  // Arranca en `true` para que el primer pintado muestre el esqueleto y no un vacío falso.
  const [loading, setLoading] = useState(true);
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

  const today = toBusinessDate(new Date());

  return (
    <MetricsPanelContent
      period={period}
      anchorDate={anchorDate}
      today={today}
      metrics={metrics}
      loading={loading}
      notice={notice}
      onPeriodChange={setPeriod}
      onAnchorDateChange={setAnchorDate}
      onSelectToday={() => setAnchorDate(today)}
      onRefresh={() => void loadMetrics()}
      onOpenClients={onOpenClients}
      onOpenExpenses={onOpenExpenses}
    />
  );
}
