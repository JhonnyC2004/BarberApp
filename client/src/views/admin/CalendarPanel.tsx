import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { CalendarExceptionDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { NoticeLine } from "../../components/Notice";
import { noticeFromError, type Notice } from "../../errors";
import { toBusinessDate } from "../../format";

export function CalendarPanel() {
  const [exceptions, setExceptions] = useState<CalendarExceptionDto[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(() => toBusinessDate(new Date()));
  const [closed, setClosed] = useState(true);
  const [openTime, setOpenTime] = useState("08:00");
  const [closeTime, setCloseTime] = useState("17:00");
  const [note, setNote] = useState("");

  const reload = useCallback(async () => {
    setExceptions((await api.calendarExceptions()).exceptions);
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar el calendario"));
    });
  }, [reload]);

  function resetForm() {
    setEditingId(null);
    setDate(toBusinessDate(new Date()));
    setClosed(true);
    setNote("");
  }

  function pick(item: CalendarExceptionDto) {
    setEditingId(item.id);
    setDate(item.date);
    setClosed(item.closed);
    setOpenTime(item.openTime ?? "08:00");
    setCloseTime(item.closeTime ?? "17:00");
    setNote(item.note ?? "");
  }

  const hours = closed ? { openTime: null, closeTime: null } : { openTime, closeTime };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyId(editingId ?? "new");
    setNotice(null);
    try {
      if (editingId) {
        await api.updateCalendarException(editingId, {
          closed,
          ...hours,
          note: note || null,
        });
      } else {
        await api.createCalendarException({ date, closed, ...hours, note: note || null });
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Calendario actualizado" });
    } catch (error) {
      // D6: un 409 trae `details` con las citas que impiden el cambio.
      setNotice(noticeFromError(error, "No se pudo guardar la excepción"));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: CalendarExceptionDto) {
    setBusyId(item.id);
    setNotice(null);
    try {
      await api.deleteCalendarException(item.id);
      await reload();
      setNotice({ kind: "success", text: `Excepción del ${item.date} eliminada` });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo eliminar la excepción"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-section">
      <h3>Feriados y horarios especiales</h3>
      <form className="form admin-form" onSubmit={(event) => void submit(event)}>
        <label>
          Fecha
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            disabled={editingId !== null}
            required
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={closed}
            onChange={(event) => setClosed(event.target.checked)}
          />
          Cerrado
        </label>
        {!closed && (
          <>
            <label>
              Apertura
              <input
                type="time"
                value={openTime}
                onChange={(event) => setOpenTime(event.target.value)}
                required
              />
            </label>
            <label>
              Cierre
              <input
                type="time"
                value={closeTime}
                onChange={(event) => setCloseTime(event.target.value)}
                required
              />
            </label>
          </>
        )}
        <label>
          Nota (opcional)
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="form-actions">
          <button type="submit" disabled={busyId !== null}>
            {editingId ? "Guardar cambios" : "Crear excepción"}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} disabled={busyId !== null}>
              Cancelar edición
            </button>
          )}
        </div>
      </form>

      <ul className="appointments">
        {exceptions.map((item) => (
          <li key={item.id}>
            <strong>{item.date}</strong>
            <span>{item.closed ? "Cerrado" : `${item.openTime}–${item.closeTime}`}</span>
            {item.note && <span>{item.note}</span>}
            <button type="button" onClick={() => pick(item)} disabled={busyId !== null}>
              Editar
            </button>
            <button type="button" onClick={() => void remove(item)} disabled={busyId !== null}>
              Eliminar
            </button>
          </li>
        ))}
      </ul>
      <NoticeLine notice={notice} />
    </div>
  );
}
