import {
  Ban,
  BarChart3,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  MoreHorizontal,
  ReceiptText,
  Scissors,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentType, type KeyboardEvent } from "react";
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
import { ExpensesPanel, type ExpenseDraft } from "./ExpensesPanel";
import { MetricsPanel } from "./MetricsPanel";
import { FOCUS_RING } from "./metricsFormat";
import { ServicesPanel } from "./ServicesPanel";
import { StaffPanel } from "./StaffPanel";

type Tab = "summary" | "appointments" | "clients" | "staff" | "expenses" | "schedule";
type ScheduleSubTab = "services" | "calendar" | "blocks";

interface TabItem {
  id: Tab;
  label: string;
  description: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const DAILY_TABS: ReadonlyArray<TabItem> = [
  { id: "summary", label: "Resumen", description: "Métricas y alertas de hoy", Icon: BarChart3 },
  {
    id: "appointments",
    label: "Agenda",
    description: "Citas y cierres diarios",
    Icon: ClipboardList,
  },
  { id: "clients", label: "Clientes", description: "Fichas y segmentos", Icon: UserRound },
];

const ADMIN_TABS: ReadonlyArray<TabItem> = [
  { id: "staff", label: "Staff", description: "Barberos y accesos", Icon: Users },
  { id: "expenses", label: "Gastos", description: "Egresos y nómina", Icon: ReceiptText },
  {
    id: "schedule",
    label: "Horarios",
    description: "Servicios, calendario y bloqueos",
    Icon: CalendarDays,
  },
];

const ALL_TABS: ReadonlyArray<TabItem> = [...DAILY_TABS, ...ADMIN_TABS];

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
 * Panel admin con navegación adaptativa:
 * - Escritorio (`lg+`): sidebar lateral fija con agrupación clara y estado activo en azul sólido.
 * - Móvil/tablet (`< lg`): barra inferior fija de 4 accesos (`Resumen`, `Agenda`, `Clientes`, `Más`),
 *   donde `Más` abre un panel inferior con `Staff`, `Gastos` y `Horarios`.
 */
export function AdminPanel({ adminId }: { adminId: string }) {
  const scheduleTabsId = useId();
  const moreDialogTitleId = useId();
  const scheduleTabRefs = useRef<Partial<Record<ScheduleSubTab, HTMLButtonElement | null>>>({});

  const [tab, setTab] = useState<Tab>("summary");
  const [scheduleSub, setScheduleSub] = useState<ScheduleSubTab>("services");
  const [moreOpen, setMoreOpen] = useState(false);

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
  const [expensesInitialDraft, setExpensesInitialDraft] = useState<ExpenseDraft | null>(null);
  const [appointmentsInitialPendingClose, setAppointmentsInitialPendingClose] = useState(false);
  const [appointmentsInitialStatus, setAppointmentsInitialStatus] = useState<
    AppointmentStatusDto | ""
  >("");

  const isMoreSectionActive = ADMIN_TABS.some((item) => item.id === tab);
  const currentTabMeta = ALL_TABS.find((item) => item.id === tab) ?? DAILY_TABS[0]!;

  useEffect(() => {
    if (!moreOpen || typeof document === "undefined") {
      return;
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setMoreOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  function navigateToTab(id: Tab) {
    if (id === "clients") {
      setClientsTagFilter("ALL");
      setClientsInitialId(null);
    } else if (id === "expenses") {
      setExpensesInitialMonth(undefined);
      setExpensesInitialCategory("ALL");
      setExpensesInitialDraft(null);
    } else if (id === "appointments") {
      setAppointmentsInitialPendingClose(false);
      setAppointmentsInitialStatus("");
    }
    setTab(id);
    setMoreOpen(false);
  }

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

  function renderSidebarItem({ id, label, Icon }: TabItem) {
    const active = tab === id;
    return (
      <button
        key={id}
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => navigateToTab(id)}
        className={`tactile-press flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border-0 px-3 py-2.5 text-left text-sm ${FOCUS_RING} ${
          active
            ? "bg-brand-blue font-bold text-brand-white shadow-sm"
            : "bg-transparent font-semibold text-brand-ink/75 hover:bg-brand-surface hover:text-brand-ink"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
        <span className="truncate">{label}</span>
      </button>
    );
  }

  return (
    <section className="motion-step pb-24 lg:pb-0">
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        {/* Sidebar lateral fija anclada al borde izquierdo para escritorio (`lg+`) */}
        <aside className="hidden lg:sticky lg:top-[63px] lg:flex lg:min-h-[calc(100vh-63px)] lg:flex-col lg:border-r lg:border-brand-border lg:bg-brand-white">
          <div className="p-4">
            <div className="mb-4 border-b border-brand-border px-2 pb-3">
              <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-blue">
                Panel de control
              </p>
              <h2 className="titular m-0 mt-1 text-xl text-brand-ink">Administración</h2>
            </div>

            <nav aria-label="Secciones de administración" className="space-y-5">
              <div className="space-y-1">
                <p className="m-0 px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-brand-ink/55">
                  Operación diaria
                </p>
                {DAILY_TABS.map(renderSidebarItem)}
              </div>

              <div className="space-y-1">
                <p className="m-0 px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-brand-ink/55">
                  Gestión del local
                </p>
                {ADMIN_TABS.map(renderSidebarItem)}
              </div>
            </nav>
          </div>
        </aside>

        {/* Área principal de contenido */}
        <div className="min-w-0 space-y-4 lg:px-8 lg:py-6 lg:pb-12">
          {/* Cabecera compacta solo en móvil/tablet (`< lg`) */}
          <header className="flex items-center justify-between gap-3 lg:hidden">
            <div className="min-w-0">
              <h2 className="titular m-0 text-xl text-brand-ink">Panel de administración</h2>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-blue px-3 py-1 text-xs font-bold text-brand-white shadow-xs">
              <currentTabMeta.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
              <span>{currentTabMeta.label}</span>
            </span>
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
                  setExpensesInitialDraft(null);
                  setTab("expenses");
                }}
                onPrefillPayrollExpense={({ barberName, amountCents, month }) => {
                  setExpensesInitialMonth(month);
                  setExpensesInitialCategory("PAYROLL");
                  setExpensesInitialDraft({
                    category: "PAYROLL",
                    description: `Comisión ${barberName} · ${month}`,
                    amountCents,
                  });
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
                initialDraft={expensesInitialDraft}
                onDraftConsumed={() => setExpensesInitialDraft(null)}
              />
            )}
            {tab === "schedule" && (
              <div className="space-y-4">
                <div
                  role="tablist"
                  aria-label="Configuración de servicios y horarios"
                  className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1 sm:inline-grid"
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
                            ? "bg-brand-blue text-brand-white shadow-xs"
                            : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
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
        </div>
      </div>

      {/* Barra inferior fija de 4 apartados en móvil/tablet (`< lg`) */}
      <nav
        aria-label="Navegación rápida de administración"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-border bg-brand-white/95 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 px-2 py-1.5">
          {DAILY_TABS.map(({ id, label, Icon }) => {
            const active = tab === id && !moreOpen;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => navigateToTab(id)}
                className={`tactile-press flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-0 bg-transparent px-1 py-1 ${FOCUS_RING}`}
              >
                <span
                  className={`grid h-7 w-11 place-items-center rounded-full transition-colors ${
                    active ? "bg-brand-blue text-brand-white shadow-xs" : "text-brand-ink/60"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                </span>
                <span
                  className={`text-[11px] leading-none ${
                    active ? "font-extrabold text-brand-blue" : "font-semibold text-brand-ink/65"
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            onClick={() => setMoreOpen((open) => !open)}
            className={`tactile-press flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-0 bg-transparent px-1 py-1 ${FOCUS_RING}`}
          >
            <span
              className={`grid h-7 w-11 place-items-center rounded-full transition-colors ${
                moreOpen || isMoreSectionActive
                  ? "bg-brand-blue text-brand-white shadow-xs"
                  : "text-brand-ink/60"
              }`}
            >
              <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden={true} />
            </span>
            <span
              className={`text-[11px] leading-none ${
                moreOpen || isMoreSectionActive
                  ? "font-extrabold text-brand-blue"
                  : "font-semibold text-brand-ink/65"
              }`}
            >
              Más
            </span>
          </button>
        </div>
      </nav>

      {/* Panel inferior desplegable («Más») para Staff, Gastos y Horarios en móvil */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-brand-ink/45 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={moreDialogTitleId}
            className="motion-step absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-brand-border bg-brand-white px-4 pb-8 pt-3 shadow-2xl"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-brand-border"
            />
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3
                id={moreDialogTitleId}
                className="m-0 text-base font-extrabold tracking-tight text-brand-ink"
              >
                Más secciones
              </h3>
              <button
                type="button"
                aria-label="Cerrar menú"
                onClick={() => setMoreOpen(false)}
                className={`tactile-press grid size-11 cursor-pointer place-items-center rounded-xl border border-brand-border bg-brand-surface text-brand-ink hover:bg-brand-border/40 ${FOCUS_RING}`}
              >
                <X className="h-4 w-4" aria-hidden={true} />
              </button>
            </div>
            <div className="grid gap-2">
              {ADMIN_TABS.map(({ id, label, description, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigateToTab(id)}
                    className={`tactile-press flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left ${FOCUS_RING} ${
                      active
                        ? "border-brand-blue bg-brand-blue text-brand-white shadow-sm"
                        : "border-brand-border bg-brand-surface text-brand-ink hover:border-brand-control-border"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`grid size-9 shrink-0 place-items-center rounded-xl ${
                          active
                            ? "bg-brand-white/20 text-brand-white"
                            : "bg-brand-white text-brand-blue"
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden={true} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-sm font-bold">{label}</p>
                        <p
                          className={`m-0 truncate text-xs ${
                            active ? "text-brand-white/85" : "text-brand-ink/65"
                          }`}
                        >
                          {description}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 ${active ? "text-brand-white" : "text-brand-ink/40"}`}
                      aria-hidden={true}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
