import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppointmentDto } from "../../../shared/contracts";
import {
  isUpcomingAppointment,
  mergeUniqueAppointments,
  MyAppointments,
  nextAppointmentTab,
} from "./MyAppointments";

function makeAppointment(overrides: Partial<AppointmentDto> = {}): AppointmentDto {
  return {
    id: "appt-1",
    clientId: "c1",
    barberId: "b1",
    serviceId: "s1",
    clientName: "Ana",
    barberName: "Carlos",
    serviceName: "Corte",
    startsAt: "2027-01-10T15:00:00.000Z",
    endsAt: "2027-01-10T15:30:00.000Z",
    blockedUntil: "2027-01-10T15:35:00.000Z",
    durationMin: 30,
    priceCents: 800,
    status: "CONFIRMED",
    ...overrides,
  };
}

describe("MyAppointments (Fase 2: P-01, P-06, T-01)", () => {
  it("clasifica citas próximas incluyendo las que están en curso (endsAt > now)", () => {
    const nowMs = Date.parse("2027-01-10T15:15:00.000Z");

    expect(isUpcomingAppointment(makeAppointment(), nowMs)).toBe(true);
    expect(
      isUpcomingAppointment(makeAppointment({ endsAt: "2027-01-10T15:15:00.000Z" }), nowMs),
    ).toBe(false);
    expect(isUpcomingAppointment(makeAppointment({ status: "CANCELLED" }), nowMs)).toBe(false);
    expect(isUpcomingAppointment(makeAppointment({ status: "COMPLETED" }), nowMs)).toBe(false);
  });

  it("une páginas sin duplicar citas por id y preserva el orden del servidor", () => {
    const a1 = makeAppointment({ id: "a1" });
    const a2 = makeAppointment({ id: "a2" });
    const a3 = makeAppointment({ id: "a3" });

    expect(mergeUniqueAppointments([a1, a2], [a2, a3]).map((item) => item.id)).toEqual([
      "a1",
      "a2",
      "a3",
    ]);
  });

  it("navega tabs Próximas/Anteriores con flechas, Home y End (A-03)", () => {
    expect(nextAppointmentTab("upcoming", "ArrowRight")).toBe("past");
    expect(nextAppointmentTab("upcoming", "ArrowLeft")).toBe("past");
    expect(nextAppointmentTab("past", "ArrowRight")).toBe("upcoming");
    expect(nextAppointmentTab("past", "Home")).toBe("upcoming");
    expect(nextAppointmentTab("upcoming", "End")).toBe("past");
    expect(nextAppointmentTab("upcoming", "Tab")).toBeNull();
  });

  it("renderiza SSR con tablist/tabpanel, targets min-h-11 y sin estilos inline", () => {
    const html = renderToString(<MyAppointments refreshKey={0} onNewBooking={() => {}} />);

    expect(html).toContain("Mis citas");
    expect(html).not.toContain(">Actualizar<");
    expect(html).toContain("Nueva");
    expect(html).toContain("Próximas");
    expect(html).toContain("Anteriores");
    expect(html).toContain("Cancelación hasta 4 h antes");
    expect(html).toContain("Cargando tus citas...");
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-controls="panel-appointments"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('aria-labelledby="tab-upcoming"');
    expect(html).toContain('id="tab-upcoming"');
    expect(html).toContain('id="tab-past"');
    expect(html).toContain("min-h-11");
    expect(html).not.toContain("h-10 ");
    expect(html).not.toContain("border-brand-red/30");
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/orange|amber/i);

    const customHtml = renderToString(
      <MyAppointments
        refreshKey={0}
        clientName="Andrés"
        cancellationWindowHours={6}
        onNewBooking={() => {}}
      />,
    );
    expect(customHtml).toContain("Cancelación hasta 6 h antes");
  });
});
