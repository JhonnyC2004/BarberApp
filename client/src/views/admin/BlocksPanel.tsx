import { Ban, Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AdminUserDto, BarberBlockDto } from "../../../../shared/contracts";
import { api } from "../../api";
import {
  Alert,
  Badge,
  BarberAvatar,
  Button,
  Card,
  ConfirmDialog,
  Spinner,
} from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import {
  blocksForBusinessDate,
  formatDateTime,
  isoToWallTime,
  toBusinessDate,
  wallTimeToIso,
} from "../../format";

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-brand-control-border bg-brand-white px-3 py-2 text-sm text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-9";

export function BlocksPanel() {
  const [barbers, setBarbers] = useState<AdminUserDto[]>([]);
  const [blocks, setBlocks] = useState<BarberBlockDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [date, setDate] = useState<string>(() => toBusinessDate(new Date()));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [barberId, setBarberId] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [reason, setReason] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<BarberBlockDto | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [usersResponse, blocksResponse] = await Promise.all([api.adminUsers(), api.blocks()]);
      const barberList = usersResponse.users.filter((user) => user.role === "BARBER");
      setBarbers(barberList);
      setBlocks(blocksResponse.blocks);
      setBarberId((current) => current || barberList[0]?.id || "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar los bloqueos"));
    });
  }, [reload]);

  function resetForm() {
    setEditingId(null);
    setStartsAt("");
    setEndsAt("");
    setReason("");
  }

  function pick(block: BarberBlockDto) {
    setEditingId(block.id);
    setBarberId(block.barberId);
    setStartsAt(isoToWallTime(block.startsAt));
    setEndsAt(isoToWallTime(block.endsAt));
    setReason(block.reason ?? "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let startsIso: string;
    let endsIso: string;
    try {
      startsIso = wallTimeToIso(startsAt);
      endsIso = wallTimeToIso(endsAt);
    } catch {
      setNotice({ kind: "error", text: "Indica una fecha y hora válidas." });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      if (editingId) {
        await api.updateBlock(editingId, {
          startsAt: startsIso,
          endsAt: endsIso,
          reason: reason.trim() || null,
        });
      } else {
        await api.createBlock({
          barberId,
          startsAt: startsIso,
          endsAt: endsIso,
          reason: reason.trim() || undefined,
        });
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Bloqueo guardado correctamente." });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo guardar el bloqueo"));
    } finally {
      setBusy(false);
    }
  }

  async function executeRemove(block: BarberBlockDto) {
    setBusy(true);
    setNotice(null);
    try {
      await api.deleteBlock(block.id);
      setConfirmDelete(null);
      if (editingId === block.id) {
        resetForm();
      }
      await reload();
      setNotice({ kind: "success", text: "Bloqueo eliminado." });
    } catch (error) {
      setConfirmDelete(null);
      setNotice(noticeFromError(error, "No se pudo eliminar el bloqueo"));
    } finally {
      setBusy(false);
    }
  }

  const barberNames = Object.fromEntries(barbers.map((barber) => [barber.id, barber.name]));
  const visible = blocksForBusinessDate(blocks, date);

  return (
    <div className="space-y-4">
      <Card
        padding="none"
        className="space-y-4 rounded-2xl p-3.5 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-brand-red" aria-hidden="true" />
            <h3 className="m-0 text-base font-extrabold tracking-tight text-brand-ink sm:text-xl">
              Bloqueos de barberos
            </h3>
          </div>
          <label className="inline-flex items-center gap-2 text-sm font-medium text-brand-ink">
            <span>Día:</span>
            <input
              type="date"
              aria-label="Filtrar bloqueos por fecha"
              value={date}
              onChange={(event) => {
                if (event.target.value) {
                  setDate(event.target.value);
                }
              }}
              className="min-h-11 rounded-xl border border-brand-control-border bg-brand-white px-2.5 py-1.5 text-sm text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 sm:min-h-9"
            />
          </label>
        </div>

        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          <label className="grid gap-1 text-sm font-medium text-brand-ink sm:col-span-2">
            <span>Barbero</span>
            <select
              value={barberId}
              onChange={(event) => setBarberId(event.target.value)}
              disabled={editingId !== null}
              required
              className={INPUT_CLASS}
            >
              {barbers.map((barber) => (
                <option key={barber.id} value={barber.id}>
                  {`${barber.name}${barber.status === "INACTIVE" ? " (Inactivo)" : ""}`}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Desde (hora Ecuador)</span>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              required
              className={INPUT_CLASS}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Hasta (hora Ecuador)</span>
            <input
              type="datetime-local"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              required
              className={INPUT_CLASS}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-brand-ink sm:col-span-2">
            <span>Motivo (opcional)</span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="ej. Almuerzo o permiso médico"
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button
              type="submit"
              variant="primary"
              shape="xl"
              loading={busy}
              disabled={busy || !barberId}
              className="min-h-11 w-full sm:min-h-10 sm:w-auto"
            >
              {editingId ? "Guardar bloqueo" : "Crear bloqueo"}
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

      {loading && blocks.length === 0 ? (
        <Card padding="lg" className="flex items-center justify-center rounded-2xl">
          <Spinner label="Cargando bloqueos..." />
        </Card>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
          <p className="m-0 text-sm font-medium text-brand-ink/70">
            No hay bloqueos para este día.
          </p>
        </div>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {visible.map((block) => {
            const name = barberNames[block.barberId] ?? block.barberId.slice(0, 8);
            return (
              <li key={block.id}>
                <Card
                  padding="sm"
                  className="rounded-2xl shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <BarberAvatar
                        barberId={block.barberId}
                        name={name}
                        className="size-10 rounded-xl border border-brand-border"
                        fallbackClassName="bg-brand-ink text-xs font-black italic text-brand-white"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm font-extrabold text-brand-ink">{name}</strong>
                          <Badge variant="red">Bloqueo</Badge>
                        </div>
                        <p className="m-0 text-sm tabular-nums text-brand-ink/80">
                          {`${formatDateTime(block.startsAt)} – ${formatDateTime(block.endsAt)}`}
                        </p>
                        {block.reason && (
                          <p className="m-0 text-xs text-brand-ink/70">{block.reason}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                      <Button
                        variant="secondary"
                        size="sm"
                        shape="xl"
                        disabled={busy}
                        onClick={() => pick(block)}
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
                        onClick={() => setConfirmDelete(block)}
                        className="min-h-11 sm:min-h-9"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Eliminar
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title="¿Eliminar este bloqueo?"
        description={
          confirmDelete
            ? `Se liberará el horario ${formatDateTime(confirmDelete.startsAt)} – ${formatDateTime(confirmDelete.endsAt)} para ${barberNames[confirmDelete.barberId] ?? "el barbero"}.`
            : undefined
        }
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
