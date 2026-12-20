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
  Spinner,
} from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import { formatDateTime, formatMoney } from "../format";

interface MyAppointmentsProps {
  refreshKey: number;
}

const STATUS_META: Record<AppointmentStatusDto, { label: string; variant: BadgeVariant }> = {
  CONFIRMED: { label: "Confirmada", variant: "blue" },
  COMPLETED: { label: "Completada", variant: "dark" },
  CANCELLED: { label: "Cancelada", variant: "red" },
  NO_SHOW: { label: "Inasistencia", variant: "neutral" },
};

export function MyAppointments({ refreshKey }: MyAppointmentsProps) {
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [barberNames, setBarberNames] = useState<Record<string, string>>({});
  const [serviceNames, setServiceNames] = useState<Record<string, string>>({});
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

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-xl font-black uppercase tracking-tight text-brand-ink">
          Mis citas
        </h2>
        <Badge variant="neutral">Cancelación hasta 4 h antes</Badge>
      </div>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading ? (
        <Card padding="lg" className="flex justify-center py-8">
          <Spinner size="md" label="Cargando tus citas..." />
        </Card>
      ) : appointments.length === 0 ? (
        <Card padding="lg" className="space-y-1 text-center">
          <p className="m-0 text-sm font-semibold text-brand-ink">Todavía no tienes citas.</p>
          <p className="m-0 text-xs text-brand-ink/65">
            Usa la pestaña Reservar para elegir tu barbero, servicio y horario.
          </p>
        </Card>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {appointments.map((appointment) => {
            const meta = STATUS_META[appointment.status];
            const barberName = barberNames[appointment.barberId] ?? "Barbero";
            const serviceName = serviceNames[appointment.serviceId] ?? "Servicio";

            return (
              <li key={appointment.id}>
                <Card
                  variant={appointment.status === "CONFIRMED" ? "accent" : "default"}
                  padding="md"
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="m-0 flex items-center gap-1.5 text-sm font-extrabold text-brand-ink">
                        <Calendar className="h-4 w-4 shrink-0 text-brand-blue" aria-hidden="true" />
                        <span>{formatDateTime(appointment.startsAt)}</span>
                      </p>
                      <p className="m-0 flex items-center gap-1.5 text-sm text-brand-ink/80">
                        <Scissors className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {serviceName} · {appointment.durationMin} min
                        </span>
                      </p>
                      <p className="m-0 flex items-center gap-1.5 text-xs text-brand-ink/70">
                        <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{barberName}</span>
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      <span className="text-sm font-black text-brand-ink">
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
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setPendingCancel(appointment)}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Cancelar</span>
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
        open={pendingCancel !== null}
        title="Cancelar cita"
        description={
          pendingCancel
            ? `¿Deseas cancelar tu cita de ${serviceNames[pendingCancel.serviceId] ?? "Servicio"} con ${barberNames[pendingCancel.barberId] ?? "Barbero"} el ${formatDateTime(pendingCancel.startsAt)}? Recuerda que solo puedes cancelar hasta 4 horas antes del inicio.`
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
