import { useCallback, useEffect, useState } from "react";
import type { AppointmentDto, BarberDto, ServiceDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { NoticeLine } from "../../components/Notice";
import { noticeFromError, type Notice } from "../../errors";
import { formatDateTime, formatMoney, toBusinessDate } from "../../format";

export function AppointmentsPanel() {
  const [date, setDate] = useState(() => toBusinessDate(new Date()));
  const [pendingOnly, setPendingOnly] = useState(false);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [barbers, setBarbers] = useState<BarberDto[]>([]);
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [list, barberList, serviceList] = await Promise.all([
      api.adminAppointments({
        date: date || undefined,
        pendingClose: pendingOnly || undefined,
        limit: 100,
      }),
      api.barbers(),
      api.adminServices(),
    ]);
    setAppointments(list.appointments);
    setBarbers(barberList.barbers);
    setServices(serviceList.services);
  }, [date, pendingOnly]);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar la agenda global"));
    });
  }, [reload]);

  async function act(id: string, fallback: string, action: () => Promise<unknown>, okText: string) {
    setBusyId(id);
    setNotice(null);
    try {
      await action();
      await reload();
      setNotice({ kind: "success", text: okText });
    } catch (error) {
      // D6: conflictos 409 muestran sus detalles (p. ej. destino ocupado).
      setNotice(noticeFromError(error, fallback));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-section">
      <h3>Agenda global</h3>
      <div className="agenda-day">
        <label>
          Fecha
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={pendingOnly}
            onChange={(event) => setPendingOnly(event.target.checked)}
          />
          Solo pendientes de cierre
        </label>
      </div>

      {appointments.length === 0 ? (
        <p>No hay citas para este filtro.</p>
      ) : (
        <ul className="appointments">
          {appointments.map((appointment) => {
            const activeBarbers = barbers.filter((barber) => barber.id !== appointment.barberId);
            return (
              <li key={appointment.id}>
                <strong>{formatDateTime(appointment.startsAt)}</strong>
                <span>
                  {services.find((service) => service.id === appointment.serviceId)?.name ??
                    "Servicio"}
                </span>
                <span>{formatMoney(appointment.priceCents)}</span>
                {/* D3: referencia corta, sin tocar AppointmentDto ni queries. */}
                <span className="client-ref">Cliente {appointment.clientId.slice(0, 8)}</span>
                <span>
                  {barbers.find((barber) => barber.id === appointment.barberId)?.name ??
                    `Barbero ${appointment.barberId.slice(0, 8)}`}
                </span>
                <span className={`status ${appointment.status.toLowerCase()}`}>
                  {appointment.status}
                </span>

                {appointment.status === "CONFIRMED" && (
                  <div className="close-actions">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void act(
                          appointment.id,
                          "No se pudo cancelar",
                          () => api.cancelAppointment(appointment.id),
                          "Cita cancelada (override)",
                        )
                      }
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void act(
                          appointment.id,
                          "No se pudo cerrar",
                          () => api.closeAppointment(appointment.id, { status: "COMPLETED" }),
                          "Cita completada",
                        )
                      }
                    >
                      Completada
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void act(
                          appointment.id,
                          "No se pudo cerrar",
                          () => api.closeAppointment(appointment.id, { status: "NO_SHOW" }),
                          "Cita marcada como no show",
                        )
                      }
                    >
                      No show
                    </button>
                    <select
                      value={targets[appointment.id] ?? ""}
                      onChange={(event) =>
                        setTargets((current) => ({
                          ...current,
                          [appointment.id]: event.target.value,
                        }))
                      }
                      disabled={busyId !== null}
                      aria-label="Nuevo barbero"
                    >
                      <option value="">Reasignar a...</option>
                      {activeBarbers.map((barber) => (
                        <option key={barber.id} value={barber.id}>
                          {barber.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busyId !== null || !targets[appointment.id]}
                      onClick={() =>
                        void act(
                          appointment.id,
                          "No se pudo reasignar",
                          () =>
                            api.reassignAppointment(
                              appointment.id,
                              targets[appointment.id] as string,
                            ),
                          "Cita reasignada",
                        )
                      }
                    >
                      Reasignar
                    </button>
                  </div>
                )}

                {(appointment.status === "COMPLETED" || appointment.status === "NO_SHOW") && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void act(
                        appointment.id,
                        "No se pudo reabrir",
                        () => api.reopenAppointment(appointment.id),
                        "Cita reabierta",
                      )
                    }
                  >
                    Reabrir
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <NoticeLine notice={notice} />
    </div>
  );
}
