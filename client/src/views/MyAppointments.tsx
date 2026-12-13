import { useCallback, useEffect, useState } from "react";
import type { AppointmentDto } from "../../../shared/contracts";
import { api } from "../api";
import { NoticeLine } from "../components/Notice";
import { errorMessage, type Notice } from "../errors";
import { formatDateTime, formatMoney } from "../format";

interface MyAppointmentsProps {
  refreshKey: number;
}

export function MyAppointments({ refreshKey }: MyAppointmentsProps) {
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [barberNames, setBarberNames] = useState<Record<string, string>>({});
  const [serviceNames, setServiceNames] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);

  const reload = useCallback(async () => {
    const [list, barbers, services] = await Promise.all([
      api.appointments(),
      api.barbers(),
      api.services(),
    ]);
    setAppointments(list.appointments);
    setBarberNames(Object.fromEntries(barbers.barbers.map((barber) => [barber.id, barber.name])));
    setServiceNames(
      Object.fromEntries(services.services.map((service) => [service.id, service.name])),
    );
  }, []);

  useEffect(() => {
    let active = true;
    reload().catch((error: unknown) => {
      if (active) {
        setNotice({
          kind: "error",
          text: errorMessage(error, "No se pudieron cargar tus citas"),
        });
      }
    });
    return () => {
      active = false;
    };
  }, [reload, refreshKey]);

  async function cancel(id: string) {
    setNotice(null);
    try {
      await api.cancelAppointment(id);
      await reload();
      setNotice({ kind: "success", text: "Cita cancelada" });
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorMessage(error, "No se pudo cancelar la cita", "cancel"),
      });
    }
  }

  return (
    <section className="card">
      <h2>Mis citas</h2>
      {appointments.length === 0 ? (
        <p>Todavía no tienes citas.</p>
      ) : (
        <ul className="appointments">
          {appointments.map((appointment) => (
            <li key={appointment.id}>
              <strong>{formatDateTime(appointment.startsAt)}</strong>
              <span>{barberNames[appointment.barberId] ?? "Barbero"}</span>
              <span>{serviceNames[appointment.serviceId] ?? "Servicio"}</span>
              <span>{formatMoney(appointment.priceCents)}</span>
              <span className={`status ${appointment.status.toLowerCase()}`}>
                {appointment.status}
              </span>
              {appointment.status === "CONFIRMED" && (
                <button type="button" onClick={() => void cancel(appointment.id)}>
                  Cancelar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <NoticeLine notice={notice} />
    </section>
  );
}
