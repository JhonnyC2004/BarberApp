import { useState } from "react";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { BlocksPanel } from "./BlocksPanel";
import { CalendarPanel } from "./CalendarPanel";
import { ServicesPanel } from "./ServicesPanel";
import { StaffPanel } from "./StaffPanel";

type Tab = "staff" | "services" | "calendar" | "blocks" | "appointments";

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "staff", label: "Staff" },
  { id: "services", label: "Servicios" },
  { id: "calendar", label: "Calendario" },
  { id: "blocks", label: "Bloqueos" },
  { id: "appointments", label: "Agenda" },
];

/** Panel admin: las acciones son exclusivas de `ADMIN` (la ruta lo garantiza). */
export function AdminPanel({ adminId }: { adminId: string }) {
  const [tab, setTab] = useState<Tab>("staff");

  return (
    <section className="card admin">
      <h2>Panel de administración</h2>
      <nav className="tabs admin-tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "active" : ""}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "staff" && <StaffPanel adminId={adminId} />}
      {tab === "services" && <ServicesPanel />}
      {tab === "calendar" && <CalendarPanel />}
      {tab === "blocks" && <BlocksPanel />}
      {tab === "appointments" && <AppointmentsPanel />}
    </section>
  );
}
