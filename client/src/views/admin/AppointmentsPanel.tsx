import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  RefreshCw,
  RotateCcw,
  Scissors,
  User,
  UserX,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  APPOINTMENT_STATUSES,
  type AdminUserDto,
  type AppointmentDto,
  type AppointmentStatusDto,
} from "../../../../shared/contracts";
import { canCloseAt } from "../../agenda";
import { ApiClientError, api } from "../../api";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Spinner,
  type BadgeVariant,
} from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { formatDateTime, formatMoney, toBusinessDate } from "../../format";

const STATUS_LABELS: Record<AppointmentStatusDto, string> = {
  CONFIRMED: "Confirmada",
  CANCELLED: "Cancelada",
  COMPLETED: "Completada",
  NO_SHOW: "No-show",
};

const STATUS_BADGE: Record<AppointmentStatusDto, BadgeVariant> = {
  CONFIRMED: "blue",
  COMPLETED: "dark",
  NO_SHOW: "red",
  CANCELLED: "neutral",
};

const INPUT_CLASS =
  "rounded-lg border border-brand-ink/45 bg-brand-white px-2.5 py-1.5 text-sm text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55";

type PendingConfirm =
  | { kind: "cancel"; appointment: AppointmentDto }
  | { kind: "reopen"; appointment: AppointmentDto }
  | { kind: "reassign"; appointment: AppointmentDto; targetBarber: AdminUserDto };

export interface AppointmentsPanelProps {
  /** Activa el filtro de citas vencidas pendientes de cierre al abrir la agenda. */
  initialPendingClose?: boolean;
  /** Estado inicial para prefiltrar la agenda. */
  initialStatus?: AppointmentStatusDto | "";
  /** Fecha inicial `YYYY-MM-DD` (o `""` para todas las fechas). */
  initialDate?: string;
}

export function AppointmentsPanel({
  initialPendingClose,
  initialStatus,
  initialDate,
}: AppointmentsPanelProps) {
  const [date, setDate] = useState<string>(() => {
    if (initialPendingClose) {
      return "";
    }
    return initialDate !== undefined ? initialDate : toBusinessDate(new Date());
  });
  const [status, setStatus] = useState<AppointmentStatusDto | "">(() => initialStatus ?? "");
  const [pendingClose, setPendingClose] = useState<boolean>(() => Boolean(initialPendingClose));
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [barbers, setBarbers] = useState<AdminUserDto[]>([]);
  const [serviceNames, setServiceNames] = useState<Record<string, string>>({});
  const [reassignTo, setReassignTo] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [confirmAction, setConfirmAction] = useState<PendingConfirm | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.adminAppointments({
        date: date || undefined,
        status: pendingClose ? undefined : status || undefined,
        pendingClose: pendingClose || undefined,
      });
      setAppointments(response.appointments);
      setNow(new Date());
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo cargar la agenda"));
    } finally {
      setLoading(false);
    }
  }, [date, pendingClose, status]);

  useEffect(() => {
    Promise.all([api.adminUsers(), api.adminServices()])
      .then(([usersResponse, servicesResponse]) => {
        setBarbers(usersResponse.users.filter((user) => user.role === "BARBER"));
        setServiceNames(
          Object.fromEntries(
            servicesResponse.services.map((service) => [service.id, service.name]),
          ),
        );
      })
      .catch(() => {
        // Fallback: `AppointmentDto` ya trae nombres reales desde INC-20.
      });
  }, []);

  useEffect(() => {
    if (initialPendingClose === undefined) {
      return;
    }
    setPendingClose(initialPendingClose);
    if (initialPendingClose) {
      setDate("");
    }
  }, [initialPendingClose]);

  useEffect(() => {
    if (initialStatus !== undefined) {
      setStatus(initialStatus);
    }
  }, [initialStatus]);

  useEffect(() => {
    if (initialDate !== undefined && !initialPendingClose) {
      setDate(initialDate);
    }
  }, [initialDate, initialPendingClose]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function runAction(
    id: string,
    fn: () => Promise<unknown>,
    successText: string,
    operation: "cancel" | "close" | "generic" = "generic",
  ) {
    setBusyId(id);
    setNotice(null);
    try {
      await fn();
      setConfirmAction(null);
      setNotice({ kind: "success", text: successText });
      await loadList();
    } catch (error) {
      setConfirmAction(null);
      setNotice(noticeFromError(error, "No se pudo completar la acción", operation));
      if (error instanceof ApiClientError && error.status === 409) {
        await loadList();
      }
    } finally {
      setBusyId(null);
    }
  }

  function executeConfirm() {
    if (!confirmAction) {
      return;
    }
    const { appointment } = confirmAction;
    if (confirmAction.kind === "cancel") {
      void runAction(
        appointment.id,
        () => api.cancelAppointment(appointment.id),
        "Cita cancelada.",
        "cancel",
      );
      return;
    }
    if (confirmAction.kind === "reopen") {
      void runAction(
        appointment.id,
        () => api.reopenAppointment(appointment.id),
        "Cita reabierta a confirmada.",
      );
      return;
    }
    void runAction(
      appointment.id,
      () => api.reassignAppointment(appointment.id, confirmAction.targetBarber.id),
      `Cita reasignada a ${confirmAction.targetBarber.name}.`,
    );
  }

  const barberNames = Object.fromEntries(barbers.map((barber) => [barber.id, barber.name]));
  const activeBarbers = barbers.filter((barber) => barber.status === "ACTIVE");

  return (
    <div className="space-y-4">
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-brand-blue" aria-hidden="true" />
            <h3 className="m-0 text-base font-bold text-brand-ink">Agenda del negocio</h3>
          </div>
          <Button variant="secondary" size="sm" loading={loading} onClick={() => void loadList()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualizar
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Fecha</span>
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Estado</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as AppointmentStatusDto | "")}
              disabled={pendingClose}
              className={INPUT_CLASS}
            >
              <option value="">Todos</option>
              {APPOINTMENT_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {STATUS_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 pb-1.5 text-sm font-medium text-brand-ink">
            <input
              type="checkbox"
              checked={pendingClose}
              onChange={(event) => setPendingClose(event.target.checked)}
              className="h-4 w-4 rounded border-brand-ink/45 accent-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
            />
            <span>Solo pendientes de cierre</span>
          </label>
        </div>
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && appointments.length === 0 ? (
        <Card padding="lg" className="flex items-center justify-center rounded-2xl">
          <Spinner label="Cargando agenda..." />
        </Card>
      ) : appointments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
          <p className="m-0 text-sm font-medium text-brand-ink/70">
            No hay citas para este filtro.
          </p>
        </div>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {appointments.map((appointment) => {
            const isBusy = busyId === appointment.id;
            const isFuture = new Date(appointment.startsAt).getTime() > now.getTime();
            const targets = activeBarbers.filter((barber) => barber.id !== appointment.barberId);
            const selectedTargetId = reassignTo[appointment.id] ?? targets[0]?.id ?? "";
            const selectedTarget = targets.find((barber) => barber.id === selectedTargetId) ?? null;

            const clientLabel =
              appointment.clientName?.trim() || `Cliente ${appointment.clientId.slice(0, 8)}`;
            const barberLabel =
              appointment.barberName?.trim() ||
              barberNames[appointment.barberId] ||
              appointment.barberId.slice(0, 8);
            const serviceLabel =
              appointment.serviceName?.trim() || serviceNames[appointment.serviceId] || "Servicio";

            return (
              <li key={appointment.id}>
                <Card
                  padding="md"
                  className="space-y-3 rounded-2xl shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-black italic tabular-nums text-brand-ink">
                          <Clock className="h-4 w-4 text-brand-blue" aria-hidden="true" />
                          {formatDateTime(appointment.startsAt)}
                        </span>
                        <Badge variant={STATUS_BADGE[appointment.status]}>
                          {STATUS_LABELS[appointment.status]}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-sm text-brand-ink">
                        <span className="inline-flex items-center gap-1.5 font-bold">
                          <User className="h-3.5 w-3.5 text-brand-ink/60" aria-hidden="true" />
                          {`Cliente: ${clientLabel}`}
                        </span>
                        <span className="text-brand-ink/75">{`Barbero: ${barberLabel}`}</span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-ink/80">
                          <Scissors className="h-3 w-3 text-brand-blue" aria-hidden="true" />
                          {`${serviceLabel} · ${appointment.durationMin} min`}
                        </span>
                        <span className="text-base font-black italic tabular-nums text-brand-blue">
                          {formatMoney(appointment.priceCents)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {appointment.status === "CONFIRMED" && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={isBusy}
                        disabled={!canCloseAt(appointment, "COMPLETED", now) || busyId !== null}
                        onClick={() =>
                          void runAction(
                            appointment.id,
                            () => api.closeAppointment(appointment.id, { status: "COMPLETED" }),
                            "Cita marcada como completada.",
                            "close",
                          )
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Completada
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={isBusy}
                        disabled={!canCloseAt(appointment, "NO_SHOW", now) || busyId !== null}
                        onClick={() =>
                          void runAction(
                            appointment.id,
                            () => api.closeAppointment(appointment.id, { status: "NO_SHOW" }),
                            "Cita marcada como no-show.",
                            "close",
                          )
                        }
                      >
                        <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                        No-show
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busyId !== null}
                        onClick={() => setConfirmAction({ kind: "cancel", appointment })}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancelar
                      </Button>

                      {isFuture && targets.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                          <select
                            aria-label="Barbero destino"
                            value={selectedTargetId}
                            onChange={(event) =>
                              setReassignTo((current) => ({
                                ...current,
                                [appointment.id]: event.target.value,
                              }))
                            }
                            disabled={busyId !== null}
                            className={INPUT_CLASS}
                          >
                            {targets.map((barber) => (
                              <option key={barber.id} value={barber.id}>
                                {barber.name}
                              </option>
                            ))}
                          </select>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!selectedTarget || busyId !== null}
                            onClick={() => {
                              if (selectedTarget) {
                                setConfirmAction({
                                  kind: "reassign",
                                  appointment,
                                  targetBarber: selectedTarget,
                                });
                              }
                            }}
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            Reasignar
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {(appointment.status === "COMPLETED" || appointment.status === "NO_SHOW") && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId !== null}
                        onClick={() => setConfirmAction({ kind: "reopen", appointment })}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Reabrir
                      </Button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.kind === "cancel"
            ? "¿Cancelar esta cita (override admin)?"
            : confirmAction?.kind === "reopen"
              ? "¿Reabrir esta cita a Confirmada?"
              : confirmAction?.kind === "reassign"
                ? `¿Reasignar cita a ${confirmAction.targetBarber.name}?`
                : ""
        }
        description={
          confirmAction?.kind === "cancel"
            ? "La cita pasará a estado Cancelada y el cupo quedará libre inmediatamente."
            : confirmAction?.kind === "reopen"
              ? "La cita volverá a estado Confirmada."
              : confirmAction?.kind === "reassign"
                ? "El servidor validará que el barbero destino esté activo y libre en ese horario."
                : undefined
        }
        confirmLabel={
          confirmAction?.kind === "cancel"
            ? "Sí, cancelar cita"
            : confirmAction?.kind === "reopen"
              ? "Sí, reabrir"
              : "Sí, reasignar"
        }
        tone={confirmAction?.kind === "cancel" ? "danger" : "primary"}
        busy={confirmAction !== null && busyId === confirmAction.appointment.id}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
