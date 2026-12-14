import { useCallback, useEffect, useRef, useState } from "react";
import type { AppointmentDto } from "../../../shared/contracts";
import { canCloseAt, isPendingClose, type CloseTarget } from "../agenda";
import { api } from "../api";
import { NoticeLine } from "../components/Notice";
import { errorMessage, type Notice } from "../errors";
import { formatDateTime, shiftBusinessDate, toBusinessDate } from "../format";

export function BarberAgenda() {
  const [date, setDate] = useState(() => toBusinessDate(new Date()));
  const [pendingOnly, setPendingOnly] = useState(false);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [serviceNames, setServiceNames] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Foco, cambio de día y mutaciones pueden disparar reload simultáneos. Solo
  // la respuesta más reciente debe pintarse: se descartan las tardías.
  const reloadSeq = useRef(0);

  const reload = useCallback(async () => {
    const seq = ++reloadSeq.current;
    const [agenda, services] = await Promise.all([api.agenda(date), api.services()]);
    if (seq !== reloadSeq.current) {
      return;
    }
    setAppointments(agenda.appointments);
    setServiceNames(
      Object.fromEntries(services.services.map((service) => [service.id, service.name])),
    );
  }, [date]);

  useEffect(() => {
    let active = true;
    reload().catch((error: unknown) => {
      if (active) {
        setNotice({ kind: "error", text: errorMessage(error, "No se pudo cargar la agenda") });
      }
    });
    return () => {
      active = false;
    };
  }, [reload]);

  // Refresco al recuperar foco: la agenda cambia mientras el barbero está en
  // otra pestaña o vuelve de atender a un cliente.
  useEffect(() => {
    const refresh = () => {
      reload().catch(() => {
        // Error secundario: no pisa el aviso principal.
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
    };
  }, [reload]);

  async function close(id: string, target: CloseTarget) {
    setBusyId(id);
    setNotice(null);

    try {
      await api.closeAppointment(id, { status: target });
      await reload();
      setNotice({ kind: "success", text: `Cita cerrada como ${target}` });
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error, "No se pudo cerrar la cita", "close") });
      // El servidor es la verdad: ante 409 (p. ej. CLOSE_TOO_EARLY por desfase
      // del reloj) se refresca la agenda en vez de conservar un estado viejo.
      await reload().catch(() => {
        // Error secundario: el aviso principal ya fue mostrado.
      });
    } finally {
      setBusyId(null);
    }
  }

  const now = new Date();
  const visible = pendingOnly
    ? appointments.filter((item) => isPendingClose(item, now))
    : appointments;

  return (
    <section className="card">
      <h2>Mi agenda</h2>

      <div className="agenda-day">
        <button type="button" onClick={() => setDate(shiftBusinessDate(date, -1))}>
          ← Día anterior
        </button>
        <input
          type="date"
          value={date}
          onChange={(event) => {
            // Un valor vacío no es una fecha: se ignora para no caer en 1970.
            if (event.target.value) {
              setDate(event.target.value);
            }
          }}
        />
        <button type="button" onClick={() => setDate(shiftBusinessDate(date, 1))}>
          Día siguiente →
        </button>
        <button type="button" onClick={() => setDate(toBusinessDate(new Date()))}>
          Hoy
        </button>
      </div>

      <label className="checkbox">
        <input
          type="checkbox"
          checked={pendingOnly}
          onChange={(event) => setPendingOnly(event.target.checked)}
        />
        Solo pendientes de cierre
      </label>

      {visible.length === 0 ? (
        <p>No hay citas para este día.</p>
      ) : (
        <ul className="appointments">
          {visible.map((appointment) => (
            <li key={appointment.id}>
              <strong>{formatDateTime(appointment.startsAt)}</strong>
              <span>{serviceNames[appointment.serviceId] ?? "Servicio"}</span>
              <span className="client-ref">Cliente {appointment.clientId.slice(0, 8)}</span>
              <span className={`status ${appointment.status.toLowerCase()}`}>
                {appointment.status}
              </span>
              {appointment.status === "CONFIRMED" && (
                <div className="close-actions">
                  <button
                    type="button"
                    disabled={busyId !== null || !canCloseAt(appointment, "NO_SHOW", now)}
                    onClick={() => void close(appointment.id, "NO_SHOW")}
                  >
                    No show
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null || !canCloseAt(appointment, "COMPLETED", now)}
                    onClick={() => void close(appointment.id, "COMPLETED")}
                  >
                    Completada
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <NoticeLine notice={notice} />
    </section>
  );
}
