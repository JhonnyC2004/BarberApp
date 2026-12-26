import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Scissors,
  User,
  UserX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AppointmentDto, AppointmentStatusDto } from "../../../shared/contracts";
import { canCloseAt, isPendingClose } from "../agenda";
import { ApiClientError, api } from "../api";
import {
  Alert,
  Badge,
  BarberAvatar,
  Button,
  Card,
  Skeleton,
  type BadgeVariant,
} from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import {
  BUSINESS_UTC_OFFSET,
  formatDate,
  formatMoney,
  formatTime,
  shiftBusinessDate,
  toBusinessDate,
} from "../format";

interface BarberAgendaProps {
  /** Fecha inicial opcional `YYYY-MM-DD` (útil en pruebas; por defecto hoy). */
  initialDate?: string;
  /** ID del barbero autenticado para resolver avatar (DC-4). */
  barberId?: string;
  /** Nombre del barbero autenticado para mostrar su avatar de estudio en la cabecera. */
  barberName?: string;
}

const STATUS_LABELS: Record<AppointmentStatusDto, string> = {
  CONFIRMED: "Confirmada",
  CANCELLED: "Cancelada",
  COMPLETED: "Completada",
  NO_SHOW: "No show",
};

const STATUS_DOT: Record<AppointmentStatusDto, string> = {
  CONFIRMED: "bg-brand-blue",
  COMPLETED: "bg-brand-white",
  NO_SHOW: "bg-brand-red",
  CANCELLED: "bg-brand-ink/40",
};

const STATUS_BADGE: Record<AppointmentStatusDto, BadgeVariant> = {
  CONFIRMED: "blue",
  COMPLETED: "dark",
  NO_SHOW: "red",
  CANCELLED: "neutral",
};

function formatHeadingDate(date: string): string {
  const instant = new Date(`${date}T12:00:00${BUSINESS_UTC_OFFSET}`);
  if (Number.isNaN(instant.getTime())) {
    return date;
  }
  return formatDate(instant.toISOString());
}

/**
 * Agenda propia del barbero (INC-13 / INC-20).
 * Sin acciones de administración ni gestos swipe: el cierre de atención
 * siempre es con botones explícitos `Completada` / `No show`.
 */
export function BarberAgenda({ initialDate, barberId, barberName }: BarberAgendaProps) {
  const [date, setDate] = useState<string>(() => initialDate ?? toBusinessDate(new Date()));
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [serviceNames, setServiceNames] = useState<Record<string, string>>({});
  const [onlyPending, setOnlyPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  const loadAgenda = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.agenda(date);
      setAppointments(response.appointments);
      setNow(new Date());
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorMessage(error, "No se pudo cargar tu agenda"),
      });
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    api
      .services()
      .then((response) => {
        setServiceNames(
          Object.fromEntries(response.services.map((service) => [service.id, service.name])),
        );
      })
      .catch(() => {
        // Fallback: `AppointmentDto` ya incluye `serviceName` desde INC-20.
      });
  }, []);

  useEffect(() => {
    void loadAgenda();
  }, [loadAgenda]);

  // Refresco al recuperar foco o visibilidad de la pestaña (INC-13).
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        void loadAgenda();
      }
    };
    const onFocus = () => {
      void loadAgenda();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loadAgenda]);

  async function handleClose(id: string, status: "COMPLETED" | "NO_SHOW") {
    setBusyId(id);
    setNotice(null);
    try {
      await api.closeAppointment(id, { status });
      setNotice({
        kind: "success",
        text:
          status === "COMPLETED" ? "Cita marcada como completada." : "Cita marcada como no show.",
      });
      await loadAgenda();
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorMessage(error, "No se pudo cerrar la cita", "close"),
      });
      // B5: si el servidor rechaza con 409 (reloj desfasado o cambio concurrente),
      // refrescar la agenda y nunca reintentar con otro estado.
      if (error instanceof ApiClientError && error.status === 409) {
        await loadAgenda();
      }
    } finally {
      setBusyId(null);
    }
  }

  const pending = appointments.filter((item) => isPendingClose(item, now));
  const pendingIds = new Set(pending.map((item) => item.id));
  const completedCount = appointments.filter((item) => item.status === "COMPLETED").length;
  const visible = onlyPending ? pending : appointments;
  const isToday = date === toBusinessDate(now);

  return (
    <section className="motion-step space-y-4">
      <Card
        padding="md"
        className="relative overflow-hidden space-y-4 rounded-2xl border-t-4 border-t-brand-blue shadow-[var(--shadow-card)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            {barberName && (
              <BarberAvatar
                barberId={barberId}
                name={barberName}
                className="size-14 rounded-2xl border border-brand-border shadow-xs"
                fallbackClassName="bg-brand-ink text-lg font-black italic text-brand-white"
              />
            )}
            <div className="min-w-0">
              <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-blue">
                Agenda diaria · America/Guayaquil
              </p>
              <h2 className="titular m-0 mt-1 text-3xl text-brand-ink">Mi agenda</h2>
              <p className="m-0 mt-1 truncate text-sm font-medium capitalize text-brand-ink/70">
                {formatHeadingDate(date)}
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" loading={loading} onClick={() => void loadAgenda()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualizar
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDate((current) => shiftBusinessDate(current, -1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Día anterior
          </Button>

          <div className="relative flex items-center">
            <Calendar
              className="pointer-events-none absolute left-2.5 h-4 w-4 text-brand-ink/60"
              aria-hidden="true"
            />
            <input
              type="date"
              aria-label="Fecha de agenda"
              value={date}
              onChange={(event) => {
                if (event.target.value) {
                  setDate(event.target.value);
                }
              }}
              className="rounded-lg border border-brand-border bg-brand-white py-1.5 pl-8 pr-2.5 text-sm font-medium text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDate((current) => shiftBusinessDate(current, 1))}
          >
            Día siguiente
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>

          <Button variant="primary" size="sm" onClick={() => setDate(toBusinessDate(new Date()))}>
            Hoy
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border pt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-brand-ink">
            <input
              type="checkbox"
              checked={onlyPending}
              onChange={(event) => setOnlyPending(event.target.checked)}
              className="h-4 w-4 rounded border-brand-border accent-brand-blue"
            />
            <span>Solo pendientes de cierre</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
            <Badge variant="neutral">
              {`${appointments.length} ${appointments.length === 1 ? "cita" : "citas"}`}
            </Badge>
            <Badge variant="dark">{`${completedCount} completadas`}</Badge>
            {pending.length > 0 && <Badge variant="red">{`${pending.length} pendientes`}</Badge>}
          </div>
        </div>
      </Card>

      {pending.length > 0 && (
        <Card
          variant="accent"
          padding="sm"
          className="flex flex-wrap items-center justify-between gap-3 border-brand-red/30 border-l-brand-red bg-brand-red/5"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" aria-hidden="true" />
            <div>
              <p className="m-0 text-sm font-bold text-brand-red-dark">
                {pending.length === 1
                  ? "Tienes 1 cita pendiente de cierre"
                  : `Tienes ${pending.length} citas pendientes de cierre`}
              </p>
              <p className="m-0 text-xs text-brand-ink/80">
                Marca cada cita vencida como Completada o No show.
              </p>
            </div>
          </div>
          <Button
            variant={onlyPending ? "secondary" : "danger"}
            size="sm"
            onClick={() => setOnlyPending((current) => !current)}
          >
            {onlyPending ? "Ver todas" : "Ver pendientes"}
          </Button>
        </Card>
      )}

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && appointments.length === 0 ? (
        <div className="grid gap-3" role="status" aria-live="polite">
          <span className="sr-only">Cargando agenda...</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <Card key={index} padding="md" className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-16" />
              </div>
            </Card>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-border bg-brand-surface text-brand-blue">
            <Calendar className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="m-0 text-sm font-bold text-brand-ink">
              {onlyPending ? "No hay citas pendientes de cierre." : "No hay citas para este día."}
            </p>
            <p className="m-0 text-xs text-brand-ink/70">
              {onlyPending
                ? "Todas las citas vencidas de esta fecha ya están al día."
                : "Usa el selector de fecha para revisar otros días o vuelve al día actual."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onlyPending ? (
              <Button variant="secondary" size="sm" onClick={() => setOnlyPending(false)}>
                Ver todas las citas
              </Button>
            ) : (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  className="cta-shine rounded-xl shadow-[var(--shadow-cta)]"
                  onClick={() => {
                    setOnlyPending(false);
                    if (isToday) {
                      void loadAgenda();
                    } else {
                      setDate(toBusinessDate(new Date()));
                    }
                  }}
                >
                  {isToday ? "Actualizar hoy" : "Ir a Hoy"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-xl"
                  onClick={() => setDate((current) => shiftBusinessDate(current, 1))}
                >
                  Ver día siguiente
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <ul
          key={`${date}-${onlyPending ? "pending" : "all"}`}
          className="stagger-list m-0 grid list-none gap-3 p-0"
        >
          {visible.map((appointment) => {
            const isPending = pendingIds.has(appointment.id);
            const allowComplete = canCloseAt(appointment, "COMPLETED", now);
            const allowNoShow = canCloseAt(appointment, "NO_SHOW", now);
            const isBusy = busyId === appointment.id;
            const clientLabel =
              appointment.clientName?.trim() || `Cliente ${appointment.clientId.slice(0, 8)}`;
            const serviceLabel =
              appointment.serviceName?.trim() || serviceNames[appointment.serviceId] || "Servicio";

            const blockClass = isPending
              ? "bg-brand-red text-brand-white"
              : appointment.status === "CONFIRMED"
                ? "bg-brand-ink text-brand-white"
                : "border border-brand-border bg-brand-surface text-brand-ink/70";

            return (
              <li key={appointment.id}>
                <Card
                  variant={isPending ? "accent" : "default"}
                  padding="md"
                  className={`rounded-2xl shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5 ${
                    isPending ? "border-brand-red/30 border-l-brand-red" : ""
                  }`}
                >
                  <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <div
                        className={`grid w-20 shrink-0 place-content-center rounded-xl py-2.5 text-center ${blockClass}`}
                      >
                        <span className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-80">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Inicio
                        </span>
                        <span className="titular mt-0.5 text-xl tabular-nums">
                          {formatTime(appointment.startsAt)}
                        </span>
                        <span className="mt-0.5 text-[10px] font-semibold tabular-nums opacity-75">
                          {formatTime(appointment.endsAt)}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={STATUS_BADGE[appointment.status]}>
                            <span
                              className={`mr-1.5 inline-block size-1.5 rounded-full ${STATUS_DOT[appointment.status]}`}
                              aria-hidden="true"
                            />
                            {STATUS_LABELS[appointment.status]}
                          </Badge>
                          {isPending && <Badge variant="red">Pendiente de cierre</Badge>}
                        </div>

                        <p className="m-0 flex items-center gap-1.5 text-base font-extrabold text-brand-ink">
                          <User className="h-4 w-4 shrink-0 text-brand-ink/55" aria-hidden="true" />
                          <span className="truncate">{clientLabel}</span>
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-surface px-2 py-0.5 font-semibold tabular-nums text-brand-ink/80">
                            <Scissors className="h-3 w-3 text-brand-blue" aria-hidden="true" />
                            {`${serviceLabel} · ${appointment.durationMin} min`}
                          </span>
                          <span className="text-sm font-black italic tabular-nums text-brand-blue">
                            {formatMoney(appointment.priceCents)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {appointment.status === "CONFIRMED" && (
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <Button
                          variant="primary"
                          size="sm"
                          loading={isBusy}
                          disabled={!allowComplete || busyId !== null}
                          className="rounded-xl shadow-[var(--shadow-cta)] disabled:shadow-none"
                          onClick={() => void handleClose(appointment.id, "COMPLETED")}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Completada
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          loading={isBusy}
                          disabled={!allowNoShow || busyId !== null}
                          className="rounded-xl"
                          onClick={() => void handleClose(appointment.id, "NO_SHOW")}
                        >
                          <UserX className="h-4 w-4" aria-hidden="true" />
                          No show
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
