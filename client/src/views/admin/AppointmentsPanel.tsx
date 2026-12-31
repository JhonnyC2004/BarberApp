import {
  ArrowRightLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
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
import { buildBookingDays, formatLongBusinessDate } from "../../booking";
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
import {
  formatDateTime,
  formatMoney,
  formatTime,
  shiftBusinessDate,
  toBusinessDate,
} from "../../format";
import { FOCUS_RING } from "./metricsFormat";
import { DatePickerDialog } from "./DatePickerDialog";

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
  "rounded-lg border border-brand-control-border bg-brand-white px-2.5 py-1.5 text-sm text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55";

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
  const today = toBusinessDate(new Date());
  const [date, setDate] = useState<string>(() => {
    if (initialPendingClose) {
      return "";
    }
    return initialDate !== undefined ? initialDate : today;
  });
  const [windowStart, setWindowStart] = useState<string>(() => {
    const base = initialDate && initialDate.length === 10 ? initialDate : today;
    return base;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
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
      if (initialDate.length === 10) {
        setWindowStart(initialDate);
      }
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
  const visibleDays = buildBookingDays(windowStart, shiftBusinessDate(windowStart, 6), 7);
  const activeMonthLabel =
    visibleDays.find((day) => day.date === date)?.monthLabel ?? visibleDays[0]?.monthLabel ?? "";

  function selectDay(nextDate: string) {
    setDate(nextDate);
    if (pendingClose) {
      setPendingClose(false);
    }
    const windowEnd = shiftBusinessDate(windowStart, 6);
    if (nextDate < windowStart || nextDate > windowEnd) {
      setWindowStart(nextDate);
    }
  }

  function shiftWeek(delta: number) {
    const nextStart = shiftBusinessDate(windowStart, delta);
    setWindowStart(nextStart);
    if (date && !pendingClose) {
      const nextEnd = shiftBusinessDate(nextStart, 6);
      if (date < nextStart || date > nextEnd) {
        setDate(nextStart);
      }
    }
  }

  return (
    <div className="space-y-4">
      <Card padding="md" className="space-y-4">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <ClipboardList className="h-5 w-5 shrink-0 text-brand-blue" aria-hidden="true" />
            <h3 className="m-0 truncate text-base font-extrabold tracking-tight text-brand-ink sm:text-lg">
              Agenda del negocio
            </h3>
          </div>
          <button
            type="button"
            tabIndex={date === today ? -1 : 0}
            aria-hidden={date === today || undefined}
            onClick={() => selectDay(today)}
            className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border-0 bg-transparent px-2.5 text-xs font-bold text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue-dark sm:min-h-9 ${FOCUS_RING} ${
              date === today ? "pointer-events-none invisible" : ""
            }`}
          >
            Ir a hoy
          </button>
        </div>

        {/* Selector semanal de jerarquía fija (cero saltos al cambiar mes o semana) */}
        <div className="space-y-2.5">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <p className="m-0 min-w-0 flex-1 truncate text-xs font-black italic uppercase tracking-wide text-brand-blue">
              {activeMonthLabel}
            </p>
            <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
              <button
                type="button"
                aria-expanded={showDatePicker}
                aria-haspopup="dialog"
                onClick={() => setShowDatePicker(true)}
                className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold sm:min-h-9 ${FOCUS_RING} ${
                  showDatePicker
                    ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs"
                    : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border"
                }`}
              >
                <Calendar className="size-4 shrink-0" aria-hidden="true" />
                <span>Otra fecha</span>
              </button>
              <Button
                variant="secondary"
                size="icon"
                shape="xl"
                aria-label="Semana anterior"
                onClick={() => shiftWeek(-7)}
                className="sm:size-9"
              >
                ‹
              </Button>
              <Button
                variant="secondary"
                size="icon"
                shape="xl"
                aria-label="Semana siguiente"
                onClick={() => shiftWeek(7)}
                className="sm:size-9"
              >
                ›
              </Button>
            </div>
          </div>

          <div
            className="flex gap-2 overflow-x-auto pb-1.5"
            role="radiogroup"
            aria-label="Filtrar agenda por día"
          >
            {visibleDays.map((day) => {
              const active = !pendingClose && day.date === date;
              return (
                <button
                  key={day.date}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={formatLongBusinessDate(day.date)}
                  onClick={() => selectDay(day.date)}
                  className={`selectable-tile relative grid h-[72px] w-14 shrink-0 cursor-pointer place-content-center rounded-xl border text-center ${FOCUS_RING} ${
                    active
                      ? "border-brand-blue bg-brand-blue text-brand-white shadow-[var(--shadow-cta)] ring-2 ring-brand-blue/35 ring-offset-1"
                      : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border"
                  }`}
                >
                  {active && (
                    <Check
                      className="absolute right-1 top-1 size-3"
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  )}
                  <span className="text-[10px] font-bold tracking-wider">{day.weekdayShort}</span>
                  <span className="text-2xl font-black italic leading-tight tabular-nums">
                    {day.dayNumber}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-brand-border pt-3">
          <label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
            <span>Estado</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as AppointmentStatusDto | "")}
              disabled={pendingClose}
              className={`min-h-11 sm:min-h-9 ${INPUT_CLASS}`}
            >
              <option value="">Todos</option>
              {APPOINTMENT_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {STATUS_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-brand-ink sm:min-h-9">
            <input
              type="checkbox"
              checked={pendingClose}
              onChange={(event) => {
                const checked = event.target.checked;
                setPendingClose(checked);
                if (checked) {
                  setDate("");
                } else if (!date) {
                  setDate(today);
                }
              }}
              className="h-4 w-4 rounded border-brand-control-border accent-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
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

      <div className="min-h-[320px]">
        {loading && appointments.length === 0 ? (
          <Card padding="lg" className="flex min-h-[140px] items-center justify-center rounded-2xl">
            <Spinner label="Cargando agenda..." />
          </Card>
        ) : appointments.length === 0 ? (
          <div className="flex min-h-[140px] items-center justify-center rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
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
              const selectedTarget =
                targets.find((barber) => barber.id === selectedTargetId) ?? null;

              const clientLabel =
                appointment.clientName?.trim() || `Cliente ${appointment.clientId.slice(0, 8)}`;
              const barberLabel =
                appointment.barberName?.trim() ||
                barberNames[appointment.barberId] ||
                appointment.barberId.slice(0, 8);
              const serviceLabel =
                appointment.serviceName?.trim() ||
                serviceNames[appointment.serviceId] ||
                "Servicio";

              return (
                <li key={appointment.id}>
                  <Card
                    padding="none"
                    className="space-y-3 rounded-2xl p-3.5 shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5 sm:p-5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-black italic tabular-nums text-brand-ink">
                            <Clock
                              className="h-4 w-4 shrink-0 text-brand-blue"
                              aria-hidden="true"
                            />
                            {date && !pendingClose
                              ? formatTime(appointment.startsAt)
                              : formatDateTime(appointment.startsAt)}
                          </span>
                          <Badge variant={STATUS_BADGE[appointment.status]}>
                            {STATUS_LABELS[appointment.status]}
                          </Badge>
                        </div>
                        <span className="shrink-0 text-base font-black italic tabular-nums text-brand-blue">
                          {formatMoney(appointment.priceCents)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-brand-ink">
                        <span className="inline-flex min-w-0 items-center gap-1.5 font-bold">
                          <User
                            className="h-3.5 w-3.5 shrink-0 text-brand-ink/60"
                            aria-hidden="true"
                          />
                          <span className="truncate">{clientLabel}</span>
                        </span>
                        <span className="text-brand-ink/40" aria-hidden="true">
                          ·
                        </span>
                        <span className="truncate text-xs font-medium text-brand-ink/70 sm:text-sm">
                          {barberLabel}
                        </span>
                      </div>

                      <div>
                        <span className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-ink/80">
                          <Scissors
                            className="h-3 w-3 shrink-0 text-brand-blue"
                            aria-hidden="true"
                          />
                          {`${serviceLabel} · ${appointment.durationMin} min`}
                        </span>
                      </div>
                    </div>

                    {appointment.status === "CONFIRMED" && (
                      <div className="space-y-2 border-t border-brand-border pt-3">
                        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                          <Button
                            variant="primary"
                            size="sm"
                            shape="xl"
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
                            className="min-h-11 sm:min-h-9"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Completada
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            shape="xl"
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
                            className="min-h-11 sm:min-h-9"
                          >
                            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                            No-show
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            shape="xl"
                            disabled={busyId !== null}
                            onClick={() => setConfirmAction({ kind: "cancel", appointment })}
                            className="col-span-2 min-h-11 sm:col-span-1 sm:min-h-9"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Cancelar
                          </Button>

                          {isFuture && targets.length > 0 && (
                            <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:ml-auto sm:flex">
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
                                className={`min-h-11 min-w-0 sm:min-h-9 ${INPUT_CLASS}`}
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
                                shape="xl"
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
                                className="min-h-11 shrink-0 sm:min-h-9"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                Reasignar
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {(appointment.status === "COMPLETED" || appointment.status === "NO_SHOW") && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3">
                        <Button
                          variant="secondary"
                          size="sm"
                          shape="xl"
                          disabled={busyId !== null}
                          onClick={() => setConfirmAction({ kind: "reopen", appointment })}
                          className="min-h-11 w-full sm:min-h-9 sm:w-auto"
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
      </div>

      <DatePickerDialog
        open={showDatePicker}
        value={date}
        today={today}
        onSelect={selectDay}
        onClose={() => setShowDatePicker(false)}
      />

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
