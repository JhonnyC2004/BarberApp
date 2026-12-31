import { CalendarDays, Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { CalendarExceptionDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { Alert, Badge, Button, Card, ConfirmDialog, Spinner } from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { toBusinessDate } from "../../format";

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-brand-control-border bg-brand-white px-3 py-2 text-sm text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-9";

export function CalendarPanel() {
  const [exceptions, setExceptions] = useState<CalendarExceptionDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(() => toBusinessDate(new Date()));
  const [closed, setClosed] = useState(true);
  const [openTime, setOpenTime] = useState("09:00");
  const [closeTime, setCloseTime] = useState("15:00");
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<CalendarExceptionDto | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setExceptions((await api.calendarExceptions()).exceptions);
    } finally {
      setLoading(false);
    }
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
    setOpenTime("09:00");
    setCloseTime("15:00");
    setNote("");
  }

  function pick(item: CalendarExceptionDto) {
    setEditingId(item.id);
    setDate(item.date);
    setClosed(item.closed);
    setOpenTime(item.openTime ?? "09:00");
    setCloseTime(item.closeTime ?? "15:00");
    setNote(item.note ?? "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      closed,
      openTime: closed ? null : openTime,
      closeTime: closed ? null : closeTime,
      note: note.trim() || null,
    };
    setBusy(true);
    setNotice(null);
    try {
      if (editingId) {
        await api.updateCalendarException(editingId, payload);
      } else {
        await api.createCalendarException({ date, ...payload });
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Excepción de calendario guardada." });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo guardar la excepción"));
    } finally {
      setBusy(false);
    }
  }

  async function executeRemove(item: CalendarExceptionDto) {
    setBusy(true);
    setNotice(null);
    try {
      await api.deleteCalendarException(item.id);
      setConfirmDelete(null);
      if (editingId === item.id) {
        resetForm();
      }
      await reload();
      setNotice({ kind: "success", text: "Excepción eliminada." });
    } catch (error) {
      setConfirmDelete(null);
      setNotice(noticeFromError(error, "No se pudo eliminar la excepción"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        padding="none"
        className="space-y-4 rounded-2xl p-3.5 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-brand-blue" aria-hidden="true" />
          <h3 className="m-0 text-base font-extrabold tracking-tight text-brand-ink sm:text-xl">
            Feriados y horarios especiales
          </h3>
        </div>

        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Fecha</span>
            <input
              type="date"
              value={date}
              onChange={(event) => {
                if (event.target.value) {
                  setDate(event.target.value);
                }
              }}
              disabled={editingId !== null}
              required
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex items-center pt-1 sm:pt-6">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-brand-ink sm:min-h-9">
              <input
                type="checkbox"
                checked={closed}
                onChange={(event) => setClosed(event.target.checked)}
                className="h-4 w-4 rounded border-brand-control-border accent-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
              />
              <span>Cerrado todo el día</span>
            </label>
          </div>
          {!closed && (
            <>
              <label className="grid gap-1 text-sm font-medium text-brand-ink">
                <span>Apertura</span>
                <input
                  type="time"
                  value={openTime}
                  onChange={(event) => setOpenTime(event.target.value)}
                  required
                  className={INPUT_CLASS}
                />
              </label>
              <label className="grid gap-1 text-sm font-medium text-brand-ink">
                <span>Cierre</span>
                <input
                  type="time"
                  value={closeTime}
                  onChange={(event) => setCloseTime(event.target.value)}
                  required
                  className={INPUT_CLASS}
                />
              </label>
            </>
          )}
          <label className="grid gap-1 text-sm font-medium text-brand-ink sm:col-span-2">
            <span>Nota (opcional)</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="ej. Feriado nacional"
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button
              type="submit"
              variant="primary"
              shape="xl"
              loading={busy}
              disabled={busy}
              className="min-h-11 w-full sm:min-h-10 sm:w-auto"
            >
              {editingId ? "Guardar excepción" : "Añadir excepción"}
            </Button>
            {editingId && (
              <Button
                type="button"
                variant="secondary"
                shape="xl"
                onClick={resetForm}
                disabled={busy}
                className="min-h-11 w-full sm:min-h-10 sm:w-auto"
              >
                Cancelar edición
              </Button>
            )}
          </div>
        </form>
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && exceptions.length === 0 ? (
        <Card padding="lg" className="flex items-center justify-center rounded-2xl">
          <Spinner label="Cargando excepciones..." />
        </Card>
      ) : exceptions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
          <p className="m-0 text-sm font-medium text-brand-ink/70">
            No hay excepciones configuradas.
          </p>
        </div>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {exceptions.map((item) => (
            <li key={item.date}>
              <Card
                padding="sm"
                className="rounded-2xl shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-base font-black italic tabular-nums text-brand-ink">
                        {item.date}
                      </strong>
                      <Badge variant={item.closed ? "red" : "blue"}>
                        {item.closed
                          ? "Cerrado"
                          : `${item.openTime ?? ""} – ${item.closeTime ?? ""}`}
                      </Badge>
                    </div>
                    {item.note && <p className="m-0 text-xs text-brand-ink/75">{item.note}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      shape="xl"
                      disabled={busy}
                      onClick={() => pick(item)}
                      className="min-h-11 sm:min-h-9"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Editar
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      shape="xl"
                      disabled={busy}
                      onClick={() => setConfirmDelete(item)}
                      className="min-h-11 sm:min-h-9"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Eliminar
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title={`¿Eliminar la excepción del ${confirmDelete?.date ?? ""}?`}
        description="El día volverá al horario base del negocio. Si hay citas confirmadas que queden fuera del horario resultante, la operación se rechazará."
        confirmLabel="Sí, eliminar"
        tone="danger"
        busy={busy}
        onConfirm={() => {
          if (confirmDelete) {
            void executeRemove(confirmDelete);
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
