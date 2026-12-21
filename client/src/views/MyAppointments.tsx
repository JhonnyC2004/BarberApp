import { Calendar, Clock, Scissors, User, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AppointmentDto, AppointmentStatusDto } from "../../../shared/contracts";
import { api } from "../api";
import {
  Alert,
  Badge,
  type BadgeVariant,
  Button,
  Card,
  ConfirmDialog,
  Skeleton,
} from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import { formatDateTime, formatMoney } from "../format";

interface MyAppointmentsProps {
  refreshKey: number;
}

type AppointmentFilter = "all" | "upcoming" | "past";

const STATUS_META: Record<AppointmentStatusDto, { label: string; variant: BadgeVariant }> = {
  CONFIRMED: { label: "Confirmada", variant: "blue" },
  COMPLETED: { label: "Completada", variant: "dark" },
  CANCELLED: { label: "Cancelada", variant: "red" },
  NO_SHOW: { label: "Inasistencia", variant: "neutral" },
};

function isUpcomingAppointment(appointment: AppointmentDto, nowMs: number): boolean {
  return appointment.status === "CONFIRMED" && Date.parse(appointment.startsAt) >= nowMs;
}

export function MyAppointments({ refreshKey }: MyAppointmentsProps) {
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [barberNames, setBarberNames] = useState<Record<string, string>>({});
  const [serviceNames, setServiceNames] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<AppointmentFilter>("all");
  const [loading, setLoading] = useState(true);
  const [pendingCancel, setPendingCancel] = useState<AppointmentDto | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const reload = useCallback(async () => {
    const [list, barbers, services] = await Promise.all([
      api.appointments(),
      api.barbers(),
      api.services(),
    ]);
    setAppointments(list.appointments);
    setBarberNames(Object.fromEntries(barbers.barbers.map((barber) => [barber.id, barber.name])));
    setServiceNames(
      Object.fromEntries(services.services.map((service) => [service.id, service.name])),
    );
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    reload()
      .catch((error: unknown) => {
        if (active) {
          setNotice({
            kind: "error",
            text: errorMessage(error, "No se pudieron cargar tus citas"),
          });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [reload, refreshKey]);

  async function confirmCancel() {
    if (!pendingCancel || cancelling) {
      return;
    }
    setCancelling(true);
    setNotice(null);
    try {
      await api.cancelAppointment(pendingCancel.id);
      setPendingCancel(null);
      await reload();
      setNotice({ kind: "success", text: "Cita cancelada correctamente." });
    } catch (error) {
      setPendingCancel(null);
      setNotice({
        kind: "error",
        text: errorMessage(error, "No se pudo cancelar la cita", "cancel"),
      });
    } finally {
      setCancelling(false);
    }
  }

  const nowMs = Date.now();
  const upcoming = appointments.filter((item) => isUpcomingAppointment(item, nowMs));
  const past = appointments.filter((item) => !isUpcomingAppointment(item, nowMs));

  function renderCard(appointment: AppointmentDto, isPastCard: boolean) {
    const meta = STATUS_META[appointment.status];
    const barberName =
      appointment.barberName?.trim() || barberNames[appointment.barberId] || "Barbero";
    const serviceName =
      appointment.serviceName?.trim() || serviceNames[appointment.serviceId] || "Servicio";

    return (
      <li key={appointment.id}>
        <Card
          variant={!isPastCard && appointment.status === "CONFIRMED" ? "accent" : "default"}
          padding="md"
          className={`space-y-3 ${
            isPastCard ? "bg-brand-surface/70 opacity-85 transition-opacity hover:opacity-100" : ""
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="m-0 flex items-center gap-1.5 text-sm font-extrabold tabular-nums text-brand-ink">
                <Calendar
                  className={`h-4 w-4 shrink-0 ${isPastCard ? "text-brand-ink/50" : "text-brand-blue"}`}
                  aria-hidden="true"
                />
                <span>{formatDateTime(appointment.startsAt)}</span>
              </p>
              <p className="m-0 flex items-center gap-1.5 text-sm text-brand-ink/80">
                <Scissors
                  className={`h-3.5 w-3.5 shrink-0 ${isPastCard ? "text-brand-ink/45" : "text-brand-blue"}`}
                  aria-hidden="true"
                />
                <span className="line-clamp-2 leading-snug">
                  {`${serviceName} · ${appointment.durationMin} min`}
                </span>
              </p>
              <p className="m-0 flex items-center gap-1.5 text-xs text-brand-ink/70">
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{barberName}</span>
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Badge variant={meta.variant}>{meta.label}</Badge>
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-black tabular-nums ${
                  isPastCard
                    ? "border border-brand-border bg-brand-white text-brand-ink/75"
                    : "bg-brand-ink text-brand-white"
                }`}
              >
                {formatMoney(appointment.priceCents)}
              </span>
            </div>
          </div>

          {appointment.status === "CONFIRMED" && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border pt-3">
              <span className="inline-flex items-center gap-1 text-xs text-brand-ink/65">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancelable hasta 4 h antes</span>
              </span>
              <Button variant="danger" size="sm" onClick={() => setPendingCancel(appointment)}>
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>Cancelar</span>
              </Button>
            </div>
          )}
        </Card>
      </li>
    );
  }

  return (
    <section className="motion-step space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-xl font-black uppercase tracking-tight text-brand-ink">
          Mis citas
        </h2>
        <Badge variant="neutral">Cancelación hasta 4 h antes</Badge>
      </div>

      {!loading && appointments.length > 0 && (
        <div
          role="group"
          aria-label="Filtrar mis citas"
          className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-white p-1"
        >
          {(
            [
              { id: "all", label: `Todas (${appointments.length})` },
              { id: "upcoming", label: `Próximas (${upcoming.length})` },
              { id: "past", label: `Anteriores (${past.length})` },
            ] as const
          ).map((option) => {
            const active = filter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(option.id)}
                className={`tactile-press cursor-pointer rounded-lg px-2 py-1.5 text-xs font-bold ${
                  active
                    ? "bg-brand-ink text-brand-white shadow-2xs"
                    : "bg-transparent text-brand-ink hover:bg-brand-surface"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-3" role="status" aria-live="polite">
          <span className="sr-only">Cargando tus citas...</span>
          {Array.from({ length: 2 }).map((_, index) => (
            <Card key={index} padding="md" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3.5 w-28" />
            </Card>
          ))}
        </div>
      ) : appointments.length === 0 ? (
        <Card padding="lg" className="space-y-1 text-center">
          <p className="m-0 text-sm font-semibold text-brand-ink">Todavía no tienes citas.</p>
          <p className="m-0 text-xs text-brand-ink/65">
            Usa la pestaña Reservar para elegir tu barbero, servicio y horario.
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {(filter === "all" || filter === "upcoming") && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-blue-dark">
                  Próximas
                </h3>
                <span className="text-xs font-semibold tabular-nums text-brand-ink/60">
                  {upcoming.length}
                </span>
              </div>
              {upcoming.length === 0 ? (
                <Card padding="md" className="text-center">
                  <p className="m-0 text-xs text-brand-ink/70">No tienes citas próximas.</p>
                </Card>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {upcoming.map((item) => renderCard(item, false))}
                </ul>
              )}
            </div>
          )}

          {(filter === "all" || filter === "past") && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-ink/65">
                  Anteriores
                </h3>
                <span className="text-xs font-semibold tabular-nums text-brand-ink/60">
                  {past.length}
                </span>
              </div>
              {past.length === 0 ? (
                <Card padding="md" className="text-center">
                  <p className="m-0 text-xs text-brand-ink/70">
                    Todavía no tienes citas anteriores.
                  </p>
                </Card>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {past.map((item) => renderCard(item, true))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pendingCancel !== null}
        title="Cancelar cita"
        description={
          pendingCancel
            ? `¿Deseas cancelar tu cita de ${pendingCancel.serviceName?.trim() || serviceNames[pendingCancel.serviceId] || "Servicio"} con ${pendingCancel.barberName?.trim() || barberNames[pendingCancel.barberId] || "Barbero"} el ${formatDateTime(pendingCancel.startsAt)}? Recuerda que solo puedes cancelar hasta 4 horas antes del inicio.`
            : undefined
        }
        confirmLabel="Sí, cancelar cita"
        cancelLabel="Mantener cita"
        tone="danger"
        busy={cancelling}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setPendingCancel(null)}
      />
    </section>
  );
}
