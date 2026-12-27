import {
  Ban,
  BarChart3,
  CalendarDays,
  ClipboardList,
  ReceiptText,
  Scissors,
  UserRound,
  Users,
} from "lucide-react";
import { useId, useRef, useState, type ComponentType, type KeyboardEvent } from "react";
import type {
  AppointmentStatusDto,
  ClientSegmentTag,
  ExpenseCategory,
  MetricsPeriod,
} from "../../../../shared/contracts";
import { toBusinessDate } from "../../format";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { BlocksPanel } from "./BlocksPanel";
import { CalendarPanel } from "./CalendarPanel";
import { ClientsPanel } from "./ClientsPanel";
import { ExpensesPanel } from "./ExpensesPanel";
import { MetricsPanel } from "./MetricsPanel";
import { FOCUS_RING } from "./metricsFormat";
import { ServicesPanel } from "./ServicesPanel";
import { StaffPanel } from "./StaffPanel";

type Tab = "summary" | "appointments" | "clients" | "staff" | "expenses" | "schedule";
type ScheduleSubTab = "services" | "calendar" | "blocks";

interface TabItem {
  id: Tab;
  label: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const DAILY_TABS: ReadonlyArray<TabItem> = [
  { id: "summary", label: "Resumen", Icon: BarChart3 },
  { id: "appointments", label: "Agenda", Icon: ClipboardList },
  { id: "clients", label: "Clientes", Icon: UserRound },
];

const ADMIN_TABS: ReadonlyArray<TabItem> = [
  { id: "staff", label: "Staff", Icon: Users },
  { id: "expenses", label: "Gastos", Icon: ReceiptText },
  { id: "schedule", label: "Horarios", Icon: CalendarDays },
];

const SCHEDULE_SUB_TABS: ReadonlyArray<{
  id: ScheduleSubTab;
  label: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "services", label: "Servicios", Icon: Scissors },
  { id: "calendar", label: "Calendario", Icon: CalendarDays },
  { id: "blocks", label: "Bloqueos", Icon: Ban },
];

/**
 * Panel admin reorganizado (M10 / INC-25..28):
 * - Operación diaria: Resumen (dashboard), Agenda, Clientes.
 * - Administración: Staff (solo ADMIN + BARBER), Gastos, Horarios (Servicios/Calendario/Bloqueos).
 */
export function AdminPanel({ adminId }: { adminId: string }) {
  const scheduleTabsId = useId();
  const scheduleTabRefs = useRef<Partial<Record<ScheduleSubTab, HTMLButtonElement | null>>>({});

  const [tab, setTab] = useState<Tab>("summary");
  const [scheduleSub, setScheduleSub] = useState<ScheduleSubTab>("services");

  // Estado persistente del dashboard de métricas al cambiar entre pestañas (F10).
  const [metricsPeriod, setMetricsPeriod] = useState<MetricsPeriod>("month");
  const [metricsAnchorDate, setMetricsAnchorDate] = useState<string>(() =>
    toBusinessDate(new Date()),
  );

  // Filtros contextuales para navegación drill-down desde Resumen hacia otros paneles (F15).
  const [clientsTagFilter, setClientsTagFilter] = useState<ClientSegmentTag | "ALL">("ALL");
  const [clientsInitialId, setClientsInitialId] = useState<string | null>(null);
  const [expensesInitialMonth, setExpensesInitialMonth] = useState<string | undefined>(undefined);
  const [expensesInitialCategory, setExpensesInitialCategory] = useState<ExpenseCategory | "ALL">(
    "ALL",
  );
  const [appointmentsInitialPendingClose, setAppointmentsInitialPendingClose] = useState(false);
  const [appointmentsInitialStatus, setAppointmentsInitialStatus] = useState<
    AppointmentStatusDto | ""
  >("");

  function handleScheduleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % SCHEDULE_SUB_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + SCHEDULE_SUB_TABS.length) % SCHEDULE_SUB_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SCHEDULE_SUB_TABS.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextTab = SCHEDULE_SUB_TABS[nextIndex];
    if (!nextTab) {
      return;
    }
    setScheduleSub(nextTab.id);
    scheduleTabRefs.current[nextTab.id]?.focus();
  }

  function renderTabButton({ id, label, Icon }: TabItem) {
    const active = tab === id;
    return (
      <button
        key={id}
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => {
          if (id === "clients") {
            setClientsTagFilter("ALL");
            setClientsInitialId(null);
          } else if (id === "expenses") {
            setExpensesInitialMonth(undefined);
            setExpensesInitialCategory("ALL");
          } else if (id === "appointments") {
            setAppointmentsInitialPendingClose(false);
            setAppointmentsInitialStatus("");
          }
          setTab(id);
        }}
        className={`tactile-press inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 px-2 py-2 text-xs font-bold sm:min-h-10 sm:px-2.5 sm:text-sm ${FOCUS_RING} ${
          active
            ? "bg-brand-ink text-brand-white shadow-xs"
            : "bg-transparent text-brand-ink/75 hover:bg-brand-surface hover:text-brand-ink"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <section className="motion-step space-y-3 sm:space-y-4">
      <header className="space-y-2 sm:space-y-3">
        <h2 className="titular m-0 text-lg text-brand-ink sm:text-2xl">Panel de administración</h2>

        <nav
          aria-label="Secciones de administración"
          className="grid gap-1.5 sm:gap-3 md:grid-cols-2"
        >
          <div className="space-y-1">
            <p className="m-0 text-[11px] font-extrabold uppercase tracking-wider text-brand-blue-dark">
              Operación diaria
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-brand-control-border bg-brand-white p-1">
              {DAILY_TABS.map(renderTabButton)}
            </div>
          </div>

          <div className="space-y-1">
            <p className="m-0 text-[11px] font-extrabold uppercase tracking-wider text-brand-ink/70">
              Administración
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-brand-control-border bg-brand-white p-1">
              {ADMIN_TABS.map(renderTabButton)}
            </div>
          </div>
        </nav>
      </header>

      <div key={tab} className="motion-step">
        {tab === "summary" && (
          <MetricsPanel
            period={metricsPeriod}
            anchorDate={metricsAnchorDate}
            onPeriodChange={setMetricsPeriod}
            onAnchorDateChange={setMetricsAnchorDate}
            onOpenClients={(tag, clientId) => {
              setClientsTagFilter(tag ?? "ALL");
              setClientsInitialId(clientId ?? null);
              setTab("clients");
            }}
            onOpenExpenses={(month, category) => {
              setExpensesInitialMonth(month);
              setExpensesInitialCategory(category ?? "ALL");
              setTab("expenses");
            }}
            onOpenAppointments={(opts) => {
              setAppointmentsInitialPendingClose(Boolean(opts?.pendingClose));
              setAppointmentsInitialStatus(opts?.status ?? "");
              setTab("appointments");
            }}
          />
        )}
        {tab === "appointments" && (
          <AppointmentsPanel
            initialPendingClose={appointmentsInitialPendingClose}
            initialStatus={appointmentsInitialStatus}
          />
        )}
        {tab === "clients" && (
          <ClientsPanel
            initialTag={clientsTagFilter}
            initialClientId={clientsInitialId}
            onInitialClientHandled={() => setClientsInitialId(null)}
          />
        )}
        {tab === "staff" && <StaffPanel adminId={adminId} />}
        {tab === "expenses" && (
          <ExpensesPanel
            initialMonth={expensesInitialMonth}
            initialCategory={expensesInitialCategory}
          />
        )}
        {tab === "schedule" && (
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Configuración de servicios y horarios"
              className="grid grid-cols-3 gap-1 rounded-xl border border-brand-control-border bg-brand-white p-1 sm:inline-grid"
            >
              {SCHEDULE_SUB_TABS.map(({ id, label, Icon }, index) => {
                const active = scheduleSub === id;
                return (
                  <button
                    key={id}
                    ref={(node) => {
                      scheduleTabRefs.current[id] = node;
                    }}
                    id={`${scheduleTabsId}-tab-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={`${scheduleTabsId}-panel-${id}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setScheduleSub(id)}
                    onKeyDown={(event) => handleScheduleTabKeyDown(event, index)}
                    className={`tactile-press inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 px-3 py-2 text-xs font-bold sm:min-h-9 sm:text-sm ${FOCUS_RING} ${
                      active
                        ? "bg-brand-ink text-brand-white shadow-xs"
                        : "bg-transparent text-brand-ink/75 hover:bg-brand-surface hover:text-brand-ink"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <div
              key={scheduleSub}
              id={`${scheduleTabsId}-panel-${scheduleSub}`}
              role="tabpanel"
              aria-labelledby={`${scheduleTabsId}-tab-${scheduleSub}`}
              className="motion-step"
            >
              {scheduleSub === "services" && <ServicesPanel />}
              {scheduleSub === "calendar" && <CalendarPanel />}
              {scheduleSub === "blocks" && <BlocksPanel />}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
