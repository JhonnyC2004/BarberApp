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

const TABS: ReadonlyArray<{
  id: Tab;
  label: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "staff", label: "Staff", Icon: Users },
  { id: "services", label: "Servicios", Icon: Scissors },
  { id: "calendar", label: "Calendario", Icon: CalendarDays },
  { id: "blocks", label: "Bloqueos", Icon: Ban },
  { id: "appointments", label: "Agenda", Icon: ClipboardList },
  { id: "metrics", label: "Métricas", Icon: BarChart3 },
];

/** Panel admin: las acciones son exclusivas de `ADMIN` (la ruta lo garantiza). */
export function AdminPanel({ adminId }: { adminId: string }) {
  const [tab, setTab] = useState<Tab>("staff");

  return (
    <section className="space-y-4">
      <Card padding="md" className="space-y-4">
        <div>
          <p className="m-0 text-xs font-bold uppercase tracking-wider text-brand-blue">
            Administración
          </p>
          <h2 className="m-0 mt-0.5 text-xl font-black tracking-tight text-brand-ink">
            Panel de administración
          </h2>
        </div>

        <nav
          aria-label="Secciones de administración"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-brand-border bg-brand-surface p-1.5 sm:grid-cols-3 lg:grid-cols-6"
        >
          {TABS.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setTab(id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-bold transition-colors ${
                  active
                    ? "border-brand-ink bg-brand-ink text-brand-white"
                    : "border-transparent bg-transparent text-brand-ink hover:bg-brand-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </Card>

      {tab === "staff" && <StaffPanel adminId={adminId} />}
      {tab === "services" && <ServicesPanel />}
      {tab === "calendar" && <CalendarPanel />}
      {tab === "blocks" && <BlocksPanel />}
      {tab === "appointments" && <AppointmentsPanel />}
      {tab === "metrics" && <MetricsPanel />}
    </section>
  );
}
