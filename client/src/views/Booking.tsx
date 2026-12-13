import { useEffect, useState } from "react";
import type { AvailabilitySlotDto, BarberDto, ServiceDto } from "../../../shared/contracts";
import { api } from "../api";
import { NoticeLine } from "../components/Notice";
import { errorMessage, type Notice } from "../errors";
import { formatMoney, formatTime, toBusinessDate } from "../format";

interface BookingProps {
  onBooked: () => void;
}

export function Booking({ onBooked }: BookingProps) {
  const [barbers, setBarbers] = useState<BarberDto[]>([]);
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [barberId, setBarberId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(() => toBusinessDate(new Date()));
  const [slots, setSlots] = useState<AvailabilitySlotDto[]>([]);
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.barbers(), api.services()])
      .then(([barberList, serviceList]) => {
        if (!active) {
          return;
        }
        setBarbers(barberList.barbers);
        setServices(serviceList.services);
        const firstBarber = barberList.barbers[0];
        const firstService = serviceList.services[0];
        if (firstBarber) {
          setBarberId(firstBarber.id);
        }
        if (firstService) {
          setServiceId(firstService.id);
        }
      })
      .catch(() => {
        if (active) {
          setNotice({ kind: "error", text: "No se pudo cargar el catálogo" });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSelected("");
    if (!barberId || !serviceId || !date) {
      setSlots([]);
      return;
    }
    api
      .availability(barberId, serviceId, date)
      .then((result) => {
        if (active) {
          setSlots(result.slots);
        }
      })
      .catch(() => {
        if (active) {
          setNotice({ kind: "error", text: "No se pudo cargar la disponibilidad" });
        }
      });
    return () => {
      active = false;
    };
  }, [barberId, serviceId, date]);

  async function reserve() {
    if (!selected || busy) {
      return;
    }
    setBusy(true);
    setNotice(null);
    // Una clave nueva por intento: un reintento tras un error no reutiliza la clave.
    const idempotencyKey = crypto.randomUUID();

    try {
      await api.createAppointment({ barberId, serviceId, startsAt: selected }, idempotencyKey);
      setNotice({ kind: "success", text: "Cita reservada correctamente" });
      onBooked();
      const refreshed = await api.availability(barberId, serviceId, date);
      setSlots(refreshed.slots);
      setSelected("");
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error, "No se pudo reservar", "reserve") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Reservar cita</h2>
      <div className="form">
        <label>
          Barbero
          <select value={barberId} onChange={(event) => setBarberId(event.target.value)}>
            {barbers.map((barber) => (
              <option key={barber.id} value={barber.id}>
                {barber.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Servicio
          <select value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name} — {formatMoney(service.priceCents)} / {service.durationMin} min
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
      </div>

      {slots.length === 0 ? (
        <p>No hay horarios disponibles para esa fecha.</p>
      ) : (
        <div className="slots">
          {slots.map((slot) => (
            <button
              key={slot.startsAt}
              type="button"
              className={selected === slot.startsAt ? "slot selected" : "slot"}
              onClick={() => setSelected(slot.startsAt)}
            >
              {formatTime(slot.startsAt)}
            </button>
          ))}
        </div>
      )}

      <button type="button" disabled={!selected || busy} onClick={() => void reserve()}>
        {busy ? "Reservando..." : "Reservar"}
      </button>
      <NoticeLine notice={notice} />
    </section>
  );
}
