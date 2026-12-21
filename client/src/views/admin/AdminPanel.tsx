import { Ban, BarChart3, CalendarDays, ClipboardList, Scissors, Users } from "lucide-react";
import { useState, type ComponentType } from "react";
import { Card } from "../../components/ui";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { BlocksPanel } from "./BlocksPanel";
import { CalendarPanel } from "./CalendarPanel";
import { MetricsPanel } from "./MetricsPanel";
import { ServicesPanel } from "./ServicesPanel";
import { StaffPanel } from "./StaffPanel";

type Tab = "staff" | "services" | "calendar" | "blocks" | "appointments" | "metrics";

interface TabItem {
  id: Tab;
  label: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const DAILY_TABS: ReadonlyArray<TabItem> = [
  { id: "appointments", label: "Agenda", Icon: ClipboardList },
  { id: "metrics", label: "Métricas", Icon: BarChart3 },
  { id: "staff", label: "Staff", Icon: Users },
];

const CONFIG_TABS: ReadonlyArray<TabItem> = [
  { id: "services", label: "Servicios", Icon: Scissors },
  { id: "calendar", label: "Calendario", Icon: CalendarDays },
  { id: "blocks", label: "Bloqueos", Icon: Ban },
];

/** Panel admin: las acciones son exclusivas de `ADMIN` (la ruta lo garantiza). */
export function AdminPanel({ adminId }: { adminId: string }) {
  const [tab, setTab] = useState<Tab>("staff");

  function renderTabButton({ id, label, Icon }: TabItem) {
    const active = tab === id;
    return (
      <button
        key={id}
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => setTab(id)}
        className={`tactile-press inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold sm:text-sm ${
          active
            ? "border-brand-ink bg-brand-ink text-brand-white shadow-xs"
            : "border-transparent bg-transparent text-brand-ink hover:bg-brand-white"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <section className="space-y-4">
      <Card padding="md" className="relative overflow-hidden space-y-4">
        <div aria-hidden="true" className="barber-stripe -mx-4 -mt-4 mb-2 h-1 sm:-mx-5 sm:-mt-5" />
        <div>
          <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-blue">
            Administración
          </p>
          <h2 className="m-0 mt-0.5 text-2xl font-black tracking-tight text-brand-ink">
            Panel de administración
          </h2>
        </div>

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
              Configuración
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1">
              {CONFIG_TABS.map(renderTabButton)}
            </div>
          </div>
        </nav>
      </Card>

      <div key={tab} className="motion-step">
        {tab === "staff" && <StaffPanel adminId={adminId} />}
        {tab === "services" && <ServicesPanel />}
        {tab === "calendar" && <CalendarPanel />}
        {tab === "blocks" && <BlocksPanel />}
        {tab === "appointments" && <AppointmentsPanel />}
        {tab === "metrics" && <MetricsPanel />}
      </div>
    </section>
  );
}
