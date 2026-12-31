import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AdminMetricsDto,
  AppointmentStatusDto,
  ClientSegmentTag,
  ExpenseCategory,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { api } from "../../api";
import { noticeFromError, type Notice } from "../../errors";
import { toBusinessDate } from "../../format";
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
      onPeriodChange={handlePeriodChange}
      onAnchorDateChange={handleAnchorDateChange}
      onSelectToday={() => handleAnchorDateChange(today)}
      onRefresh={() => void loadMetrics()}
      onOpenClients={onOpenClients}
      onOpenExpenses={onOpenExpenses}
      onPrefillPayrollExpense={onPrefillPayrollExpense}
      onOpenAppointments={onOpenAppointments}
    />
  );
}
