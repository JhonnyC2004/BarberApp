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
import { useState, type ComponentType } from "react";
import type { ClientSegmentTag } from "../../../../shared/contracts";
import { Card } from "../../components/ui";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { BlocksPanel } from "./BlocksPanel";
import { CalendarPanel } from "./CalendarPanel";
import { ClientsPanel } from "./ClientsPanel";
import { ExpensesPanel } from "./ExpensesPanel";
import { MetricsPanel } from "./MetricsPanel";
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
  const [tab, setTab] = useState<Tab>("summary");
  const [scheduleSub, setScheduleSub] = useState<ScheduleSubTab>("services");
  const [clientsTagFilter, setClientsTagFilter] = useState<ClientSegmentTag | "ALL">("ALL");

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
          }
          setTab(id);
        }}
        className={`tactile-press inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 px-2.5 py-2.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:text-sm ${
          active
            ? "bg-brand-white text-brand-ink shadow-[var(--shadow-card)]"
            : "bg-transparent text-brand-ink/65 hover:text-brand-ink"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <section className="motion-step space-y-4">
      <Card padding="md" radius="2xl" elevation="card" className="space-y-4">
        <h2 className="titular m-0 text-3xl text-brand-ink">Panel de administración</h2>

        <nav aria-label="Secciones de administración" className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <p className="m-0 text-[11px] font-extrabold uppercase tracking-wider text-brand-blue-dark">
              Operación diaria
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1">
              {DAILY_TABS.map(renderTabButton)}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="m-0 text-[11px] font-extrabold uppercase tracking-wider text-brand-ink/65">
              Administración
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1">
              {ADMIN_TABS.map(renderTabButton)}
            </div>
          </div>
        </nav>
      </Card>

      <div key={tab} className="motion-step">
        {tab === "summary" && (
          <MetricsPanel
            onOpenClients={(tag) => {
              setClientsTagFilter(tag ?? "ALL");
              setTab("clients");
            }}
            onOpenExpenses={() => setTab("expenses")}
          />
        )}
        {tab === "appointments" && <AppointmentsPanel />}
        {tab === "clients" && <ClientsPanel initialTag={clientsTagFilter} />}
        {tab === "staff" && <StaffPanel adminId={adminId} />}
        {tab === "expenses" && <ExpensesPanel />}
        {tab === "schedule" && (
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Configuración de servicios y horarios"
              className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1 sm:inline-grid"
            >
              {SCHEDULE_SUB_TABS.map(({ id, label, Icon }) => {
                const active = scheduleSub === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScheduleSub(id)}
                    className={`tactile-press inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 px-3 py-2 text-xs font-bold sm:text-sm ${
                      active
                        ? "bg-brand-white text-brand-ink shadow-[var(--shadow-card)]"
                        : "bg-transparent text-brand-ink/65 hover:text-brand-ink"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <div key={scheduleSub} className="motion-step">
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
