import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ServiceDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { NoticeLine } from "../../components/Notice";
import { noticeFromError, type Notice } from "../../errors";
import { formatMoney } from "../../format";

export function ServicesPanel() {
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [durationMin, setDurationMin] = useState("30");
  const [priceCents, setPriceCents] = useState("800");
  const [active, setActive] = useState(true);

  const reload = useCallback(async () => {
    setServices((await api.adminServices()).services);
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar los servicios"));
    });
  }, [reload]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setDurationMin("30");
    setPriceCents("800");
    setActive(true);
  }

  function pick(service: ServiceDto) {
    setEditingId(service.id);
    setName(service.name);
    setDurationMin(String(service.durationMin));
    setPriceCents(String(service.priceCents));
    setActive(service.active);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = {
      name,
      durationMin: Number(durationMin),
      priceCents: Number(priceCents),
      active,
    };
    setBusyId(editingId ?? "new");
    setNotice(null);
    try {
      if (editingId) {
        await api.updateService(editingId, body);
      } else {
        await api.createService(body);
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Servicio guardado" });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo guardar el servicio"));
    } finally {
      setBusyId(null);
    }
  }

  async function toggle(service: ServiceDto) {
    setBusyId(service.id);
    setNotice(null);
    try {
      await api.updateService(service.id, { active: !service.active });
      await reload();
      setNotice({
        kind: "success",
        text: `Servicio ${service.active ? "desactivado" : "activado"}`,
      });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo cambiar el servicio"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-section">
      <h3>Servicios</h3>
      <form className="form admin-form" onSubmit={(event) => void submit(event)}>
        <label>
          Nombre
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label>
          Duración (min)
          <input
            type="number"
            min={15}
            max={30}
            value={durationMin}
            onChange={(event) => setDurationMin(event.target.value)}
            required
          />
        </label>
        <label>
          Precio (centavos)
          <input
            type="number"
            min={0}
            value={priceCents}
            onChange={(event) => setPriceCents(event.target.value)}
            required
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          Activo
        </label>
        <div className="form-actions">
          <button type="submit" disabled={busyId !== null}>
            {editingId ? "Guardar cambios" : "Crear servicio"}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} disabled={busyId !== null}>
              Cancelar edición
            </button>
          )}
        </div>
      </form>

      <ul className="appointments">
        {services.map((service) => (
          <li key={service.id}>
            <strong>{service.name}</strong>
            <span>{service.durationMin} min</span>
            <span>{formatMoney(service.priceCents)}</span>
            <span className={`status ${service.active ? "confirmed" : "cancelled"}`}>
              {service.active ? "ACTIVO" : "INACTIVO"}
            </span>
            <button type="button" onClick={() => pick(service)} disabled={busyId !== null}>
              Editar
            </button>
            <button type="button" onClick={() => void toggle(service)} disabled={busyId !== null}>
              {service.active ? "Desactivar" : "Activar"}
            </button>
          </li>
        ))}
      </ul>
      <NoticeLine notice={notice} />
    </div>
  );
}
