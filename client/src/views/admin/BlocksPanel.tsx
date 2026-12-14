import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { BarberBlockDto, BarberDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { NoticeLine } from "../../components/Notice";
import { noticeFromError, type Notice } from "../../errors";
import {
  blocksForBusinessDate,
  formatDateTime,
  isoToWallTime,
  toBusinessDate,
  wallTimeToIso,
} from "../../format";

export function BlocksPanel() {
  const [barbers, setBarbers] = useState<BarberDto[]>([]);
  const [blocks, setBlocks] = useState<BarberBlockDto[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(() => toBusinessDate(new Date()));
  const [filterBarberId, setFilterBarberId] = useState("");
  const [barberId, setBarberId] = useState("");
  const [startLocal, setStartLocal] = useState(() => `${toBusinessDate(new Date())}T09:00`);
  const [endLocal, setEndLocal] = useState(() => `${toBusinessDate(new Date())}T10:00`);
  const [reason, setReason] = useState("");

  const reload = useCallback(async () => {
    setBlocks((await api.blocks(filterBarberId || undefined)).blocks);
  }, [filterBarberId]);

  useEffect(() => {
    api
      .barbers()
      .then((list) => {
        setBarbers(list.barbers);
        setBarberId((current) => current || list.barbers[0]?.id || "");
      })
      .catch((error: unknown) => {
        setNotice(noticeFromError(error, "No se pudo cargar los barberos"));
      });
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar los bloqueos"));
    });
  }, [reload]);

  function resetForm() {
    setEditingId(null);
    setReason("");
  }

  function pick(block: BarberBlockDto) {
    setEditingId(block.id);
    setBarberId(block.barberId);
    setStartLocal(isoToWallTime(block.startsAt));
    setEndLocal(isoToWallTime(block.endsAt));
    setReason(block.reason ?? "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyId(editingId ?? "new");
    setNotice(null);
    try {
      // D4: hora de pared de Guayaquil → ISO con offset antes de enviar.
      const startsAt = wallTimeToIso(startLocal);
      const endsAt = wallTimeToIso(endLocal);
      if (editingId) {
        await api.updateBlock(editingId, { startsAt, endsAt, reason: reason || null });
      } else {
        await api.createBlock({ barberId, startsAt, endsAt, reason: reason || null });
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Bloqueo guardado" });
    } catch (error) {
      // D6: el 409 incluye las citas que impiden el bloqueo.
      setNotice(noticeFromError(error, "No se pudo guardar el bloqueo"));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(block: BarberBlockDto) {
    setBusyId(block.id);
    setNotice(null);
    try {
      await api.deleteBlock(block.id);
      await reload();
      setNotice({ kind: "success", text: "Bloqueo eliminado" });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo eliminar el bloqueo"));
    } finally {
      setBusyId(null);
    }
  }

  const visible = blocksForBusinessDate(blocks, date);

  return (
    <div className="admin-section">
      <h3>Bloqueos de barberos</h3>
      <div className="agenda-day">
        <label>
          Fecha
          <input
            type="date"
            value={date}
            onChange={(event) => {
              // C-01: un valor vacío no es una fecha; se ignora como en BarberAgenda.
              if (event.target.value) {
                setDate(event.target.value);
              }
            }}
          />
        </label>
        <label>
          Barbero
          <select
            value={filterBarberId}
            onChange={(event) => setFilterBarberId(event.target.value)}
          >
            <option value="">Todos</option>
            {barbers.map((barber) => (
              <option key={barber.id} value={barber.id}>
                {barber.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <form className="form admin-form" onSubmit={(event) => void submit(event)}>
        <label>
          Barbero
          <select value={barberId} onChange={(event) => setBarberId(event.target.value)} required>
            {barbers.map((barber) => (
              <option key={barber.id} value={barber.id}>
                {barber.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Desde
          <input
            type="datetime-local"
            value={startLocal}
            onChange={(event) => setStartLocal(event.target.value)}
            required
          />
        </label>
        <label>
          Hasta
          <input
            type="datetime-local"
            value={endLocal}
            onChange={(event) => setEndLocal(event.target.value)}
            required
          />
        </label>
        <label>
          Motivo (opcional)
          <input value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <div className="form-actions">
          <button type="submit" disabled={busyId !== null || !barberId}>
            {editingId ? "Guardar cambios" : "Crear bloqueo"}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} disabled={busyId !== null}>
              Cancelar edición
            </button>
          )}
        </div>
      </form>

      <ul className="appointments">
        {visible.map((block) => (
          <li key={block.id}>
            <strong>{formatDateTime(block.startsAt)}</strong>
            <span>
              {barbers.find((barber) => barber.id === block.barberId)?.name ??
                block.barberId.slice(0, 8)}
            </span>
            <span>{formatDateTime(block.endsAt)}</span>
            {block.reason && <span>{block.reason}</span>}
            <button type="button" onClick={() => pick(block)} disabled={busyId !== null}>
              Editar
            </button>
            <button type="button" onClick={() => void remove(block)} disabled={busyId !== null}>
              Eliminar
            </button>
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p>No hay bloqueos para este día.</p>}
      <NoticeLine notice={notice} />
    </div>
  );
}
