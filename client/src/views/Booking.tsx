import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  Scissors,
  Sun,
  Sunset,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type {
  AppointmentDto,
  AvailabilitySlotDto,
  BarberDto,
  ServiceDto,
} from "../../../shared/contracts";
import { api, ApiClientError } from "../api";
import {
  barberInitials,
  buildBookingDays,
  buildWhatsAppBookingUrl,
  buildWhatsAppHelpUrl,
  DEFAULT_BOOKING_HORIZON_DAYS,
  firstNameOf,
  formatLongBusinessDate,
  getShopConfig,
  groupSlotsByPeriod,
} from "../booking";
import { Alert, Badge, Button, Card, Spinner } from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import { formatMoney, formatTime, shiftBusinessDate, toBusinessDate } from "../format";

type WizardStep = 1 | 2 | 3 | 4 | "confirmed";

interface ConfirmedBooking {
  appointment: AppointmentDto;
  barberName: string;
  serviceName: string;
  durationMin: number;
  priceCents: number;
}

export interface BookingProps {
  clientName: string;
  onBooked: () => void;
  onGoToAppointments?: () => void;
}

function StepProgress({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div className="space-y-2" aria-label={`Paso ${step} de 4`}>
      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-brand-ink">
        <span>{`Paso ${step}/4`}</span>
        <span className="text-brand-ink/60">
          {step === 1 && "Barbero"}
          {step === 2 && "Servicio"}
          {step === 3 && "Fecha y hora"}
          {step === 4 && "Confirmación"}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {([1, 2, 3, 4] as const).map((index) => (
          <span
            key={index}
            className={`h-1.5 rounded-full transition-colors ${
              index <= step ? "bg-brand-blue" : "bg-brand-border"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function Booking({ clientName, onBooked, onGoToAppointments }: BookingProps) {
  const shop = useMemo(() => getShopConfig(), []);
  const helpUrl = useMemo(() => buildWhatsAppHelpUrl(shop), [shop]);

  const today = useMemo(() => toBusinessDate(new Date()), []);
  const maxDate = useMemo(() => shiftBusinessDate(today, DEFAULT_BOOKING_HORIZON_DAYS), [today]);

  const [step, setStep] = useState<WizardStep>(1);
  const [barbers, setBarbers] = useState<BarberDto[]>([]);
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [barberId, setBarberId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [windowStart, setWindowStart] = useState(today);
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<AvailabilitySlotDto[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selected, setSelected] = useState("");
  const [confirmed, setConfirmed] = useState<ConfirmedBooking | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    Promise.all([api.barbers(), api.services()])
      .then(([barberList, serviceList]) => {
        if (!active) {
          return;
        }
        setBarbers(barberList.barbers);
        setServices(serviceList.services);
        const firstBarber = barberList.barbers[0];
        const firstService = serviceList.services[0];
        if (firstBarber) {
          setBarberId(firstBarber.id);
        }
        if (firstService) {
          setServiceId(firstService.id);
        }
      })
      .catch(() => {
        if (active) {
          setNotice({ kind: "error", text: "No se pudo cargar el catálogo" });
        }
      })
      .finally(() => {
        if (active) {
          setCatalogLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSelected("");
    if (!barberId || !serviceId || !date) {
      setSlots([]);
      return;
    }
    setSlotsLoading(true);
    setNotice(null);
    api
      .availability(barberId, serviceId, date)
      .then((result) => {
        if (active) {
          setSlots(result.slots);
        }
      })
      .catch(() => {
        if (active) {
          setNotice({ kind: "error", text: "No se pudo cargar la disponibilidad" });
        }
      })
      .finally(() => {
        if (active) {
          setSlotsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [barberId, serviceId, date]);

  const selectedBarber = barbers.find((item) => item.id === barberId) ?? null;
  const selectedService = services.find((item) => item.id === serviceId) ?? null;
  const visibleDays = useMemo(
    () => buildBookingDays(windowStart, maxDate, 7),
    [windowStart, maxDate],
  );
  const groupedSlots = useMemo(() => groupSlotsByPeriod(slots), [slots]);

  const canPrevWeek = windowStart > today;
  const nextWindowStart = shiftBusinessDate(windowStart, 7);
  const canNextWeek = nextWindowStart <= maxDate;

  function shiftWeek(delta: number) {
    const candidate = shiftBusinessDate(windowStart, delta);
    if (candidate < today) {
      setWindowStart(today);
      return;
    }
    if (candidate > maxDate) {
      return;
    }
    setWindowStart(candidate);
    if (date < candidate || date > shiftBusinessDate(candidate, 6)) {
      setDate(candidate);
    }
  }

  function handleDateInput(value: string) {
    if (!value || value < today || value > maxDate) {
      return;
    }
    setDate(value);
    if (value < windowStart || value > shiftBusinessDate(windowStart, 6)) {
      setWindowStart(value);
    }
  }

  async function reserve() {
    if (!selected || !selectedBarber || !selectedService || busy) {
      return;
    }
    setBusy(true);
    setNotice(null);
    // Una clave nueva por intento: un reintento tras un error no reutiliza la clave.
    const idempotencyKey = crypto.randomUUID();

    try {
      const response = await api.createAppointment(
        { barberId, serviceId, startsAt: selected },
        idempotencyKey,
      );
      setConfirmed({
        appointment: response.appointment,
        barberName: selectedBarber.name,
        serviceName: selectedService.name,
        durationMin: response.appointment.durationMin,
        priceCents: response.appointment.priceCents,
      });
      setStep("confirmed");
      setSelected("");
      onBooked();
      // M-01: un fallo en el refresco secundario no debe marcar error tras un 201.
      try {
        const refreshed = await api.availability(barberId, serviceId, date);
        setSlots(refreshed.slots);
      } catch {
        // La disponibilidad se recargará al volver al Paso 3.
      }
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error, "No se pudo reservar", "reserve") });
      // M-02: ante conflicto de slot, refresca disponibilidad y vuelve al Paso 3.
      if (error instanceof ApiClientError && error.code === "SLOT_UNAVAILABLE") {
        setSelected("");
        setStep(3);
        try {
          const refreshed = await api.availability(barberId, serviceId, date);
          setSlots(refreshed.slots);
        } catch {
          // Conserva el aviso de conflicto si también falla la recarga.
        }
      }
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setConfirmed(null);
    setSelected("");
    setNotice(null);
    setStep(1);
  }

  if (step === "confirmed" && confirmed) {
    const whatsappSummaryUrl = buildWhatsAppBookingUrl(shop, {
      clientName,
      barberName: confirmed.barberName,
      serviceName: confirmed.serviceName,
      durationMin: confirmed.durationMin,
      priceCents: confirmed.priceCents,
      startsAt: confirmed.appointment.startsAt,
      shopName: shop.shopName,
      shopAddress: shop.shopAddress,
    });

    return (
      <section className="space-y-5">
        <Card padding="lg" className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-brand-blue text-brand-white shadow-sm">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>

          <div className="space-y-1">
            <h2 className="m-0 text-2xl font-black uppercase tracking-tight text-brand-ink">
              ¡Listo, {firstNameOf(clientName)}!
            </h2>
            <p className="m-0 text-sm text-brand-ink/70">Tu cita quedó agendada.</p>
          </div>

          <Card variant="accent" padding="md" className="text-left">
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-sm font-black text-brand-white"
              >
                {barberInitials(confirmed.barberName)}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="m-0 text-lg font-black text-brand-ink">
                  {formatTime(confirmed.appointment.startsAt)}
                </p>
                <p className="m-0 text-xs capitalize text-brand-ink/70">
                  {formatLongBusinessDate(confirmed.appointment.startsAt)}
                </p>
                <p className="m-0 text-sm text-brand-ink">
                  <strong>{confirmed.serviceName}</strong> con {confirmed.barberName} ·{" "}
                  {formatMoney(confirmed.priceCents)}
                </p>
              </div>
            </div>
          </Card>

          {shop.shopAddress && (
            <p className="m-0 flex items-center justify-center gap-1.5 text-xs text-brand-ink/65">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-red" aria-hidden="true" />
              <span>{shop.shopAddress}</span>
            </p>
          )}

          <div className="grid gap-2.5 pt-1">
            {whatsappSummaryUrl && (
              <a
                href={whatsappSummaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-brand-ink bg-brand-ink px-4 py-3 text-sm font-semibold text-brand-white no-underline transition-colors hover:bg-brand-blue-dark"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>Enviar resumen por WhatsApp</span>
              </a>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {onGoToAppointments && (
                <Button variant="primary" fullWidth onClick={onGoToAppointments}>
                  Ver mis citas
                </Button>
              )}
              <Button variant="secondary" fullWidth onClick={startOver}>
                Agendar otra cita
              </Button>
            </div>
          </div>
        </Card>
      </section>
    );
  }

  const progressStep: 1 | 2 | 3 | 4 = step === "confirmed" ? 4 : step;

  return (
    <section className="space-y-4">
      <StepProgress step={progressStep} />

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {catalogLoading ? (
        <Card padding="lg" className="flex justify-center py-10">
          <Spinner size="md" label="Cargando barberos y servicios..." />
        </Card>
      ) : (
        <>
          {step === 1 && (
            <div className="space-y-4">
              <Card variant="dark" padding="lg" className="relative overflow-hidden">
                <div className="flex items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border-2 border-brand-blue bg-brand-white/10 text-2xl font-black tracking-tight text-brand-white">
                    {selectedBarber ? barberInitials(selectedBarber.name) : "BP"}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <Badge variant="red">Barbero profesional</Badge>
                    <h2 className="m-0 truncate text-2xl font-black uppercase tracking-tight text-brand-white">
                      {selectedBarber ? selectedBarber.name : "Sin barberos"}
                    </h2>
                    <p className="m-0 text-xs text-brand-white/70">
                      Elige con quién deseas atenderte hoy o en los próximos 30 días.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex h-1 w-full overflow-hidden rounded-full">
                  <span className="w-1/2 bg-brand-blue" />
                  <span className="w-1/2 bg-brand-red" />
                </div>
              </Card>

              <div className="space-y-2">
                <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-ink">
                  Elige tu barbero
                </p>
                {barbers.length === 0 ? (
                  <Card padding="md">
                    <p className="m-0 text-sm text-brand-ink/70">
                      No hay barberos disponibles en este momento.
                    </p>
                  </Card>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {barbers.map((barber, index) => {
                      const active = barber.id === barberId;
                      return (
                        <button
                          key={barber.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBarberId(barber.id)}
                          className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition-colors ${
                            active
                              ? "border-brand-blue bg-brand-blue/10 text-brand-blue-dark ring-1 ring-brand-blue"
                              : "border-brand-border bg-brand-white text-brand-ink hover:bg-brand-surface"
                          }`}
                        >
                          <span className="text-lg font-black leading-none">{index + 1}</span>
                          <span className="w-full truncate text-xs font-semibold">
                            {barber.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid gap-2.5 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!selectedBarber}
                  onClick={() => {
                    setNotice(null);
                    setStep(2);
                  }}
                >
                  <span>Agendar cita</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                {helpUrl && (
                  <a
                    href={helpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-brand-border bg-brand-white px-4 py-2.5 text-sm font-semibold text-brand-ink no-underline transition-colors hover:bg-brand-surface"
                  >
                    <MessageCircle className="h-4 w-4 text-brand-blue" aria-hidden="true" />
                    <span>Ayuda por WhatsApp</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              {selectedBarber && (
                <Card
                  variant="accent"
                  padding="sm"
                  className="flex items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-xs font-black text-brand-white"
                    >
                      {barberInitials(selectedBarber.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="m-0 text-xs text-brand-ink/60">Tu barbero</p>
                      <p className="m-0 truncate text-sm font-bold text-brand-ink">
                        {selectedBarber.name}
                      </p>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                    Cambiar
                  </Button>
                </Card>
              )}

              <div className="space-y-2.5">
                <h2 className="m-0 text-xl font-black uppercase tracking-tight text-brand-ink">
                  Elige tu servicio
                </h2>
                {services.length === 0 ? (
                  <Card padding="md">
                    <p className="m-0 text-sm text-brand-ink/70">
                      No hay servicios activos disponibles.
                    </p>
                  </Card>
                ) : (
                  <div className="grid gap-2.5">
                    {services.map((service) => {
                      const active = service.id === serviceId;
                      return (
                        <button
                          key={service.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setServiceId(service.id)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left transition-colors ${
                            active
                              ? "border-brand-blue bg-brand-blue/5 ring-1 ring-brand-blue"
                              : "border-brand-border bg-brand-white hover:bg-brand-surface"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden="true"
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                active
                                  ? "border-brand-blue bg-brand-blue text-brand-white"
                                  : "border-brand-border bg-brand-white"
                              }`}
                            >
                              {active && <Check className="h-3.5 w-3.5" />}
                            </span>
                            <div className="min-w-0">
                              <p className="m-0 truncate text-sm font-extrabold uppercase text-brand-ink">
                                {service.name}
                              </p>
                              <p className="m-0 flex items-center gap-1 text-xs text-brand-ink/65">
                                <Scissors className="h-3 w-3" aria-hidden="true" />
                                <span>{service.durationMin} min</span>
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-base font-black text-brand-ink">
                            {formatMoney(service.priceCents)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <Button variant="secondary" size="lg" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Atrás</span>
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!selectedService}
                  onClick={() => {
                    setNotice(null);
                    setStep(3);
                  }}
                >
                  <span>Continuar</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {selectedBarber && selectedService && (
                <Card
                  variant="accent"
                  padding="sm"
                  className="flex items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-xs font-black text-brand-white"
                    >
                      {barberInitials(selectedBarber.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="m-0 truncate text-xs text-brand-ink/65">
                        {selectedService.name} · {selectedService.durationMin} min
                      </p>
                      <p className="m-0 truncate text-sm font-bold text-brand-ink">
                        {selectedBarber.name}
                      </p>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                    Cambiar
                  </Button>
                </Card>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="m-0 text-xl font-black uppercase tracking-tight text-brand-ink">
                    ¿Cuándo vienes?
                  </h2>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label="Semana anterior"
                      disabled={!canPrevWeek}
                      onClick={() => shiftWeek(-7)}
                      className="px-2 py-1.5"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label="Semana siguiente"
                      disabled={!canNextWeek}
                      onClick={() => shiftWeek(7)}
                      className="px-2 py-1.5"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold uppercase tracking-wider text-brand-blue">
                    {visibleDays[0]?.monthLabel ?? ""}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-brand-ink/70">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">Elegir fecha exacta</span>
                    <input
                      type="date"
                      value={date}
                      min={today}
                      max={maxDate}
                      onChange={(event) => handleDateInput(event.target.value)}
                      className="rounded-md border border-brand-border bg-brand-white px-2 py-1 text-xs text-brand-ink"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {visibleDays.map((day) => {
                    const active = day.date === date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDate(day.date)}
                        className={`flex flex-col items-center rounded-lg border px-1 py-2 text-center transition-colors ${
                          active
                            ? "border-brand-blue bg-brand-blue text-brand-white"
                            : "border-brand-border bg-brand-white text-brand-ink hover:bg-brand-surface"
                        }`}
                      >
                        <span className="text-[10px] font-bold uppercase opacity-80">
                          {day.weekdayShort}
                        </span>
                        <span className="text-sm font-black">{day.dayNumber}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {slotsLoading ? (
                <Card padding="md" className="flex justify-center py-6">
                  <Spinner size="sm" label="Buscando horarios disponibles..." />
                </Card>
              ) : slots.length === 0 ? (
                <Card padding="md">
                  <p className="m-0 text-sm text-brand-ink/70">
                    No hay horarios disponibles para esa fecha. Prueba otro día.
                  </p>
                </Card>
              ) : (
                <div className="space-y-4">
                  {groupedSlots.morning.length > 0 && (
                    <div className="space-y-2">
                      <p className="m-0 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand-ink/75">
                        <Sun className="h-3.5 w-3.5 text-brand-blue" aria-hidden="true" />
                        <span>Mañana</span>
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {groupedSlots.morning.map((slot) => {
                          const active = selected === slot.startsAt;
                          return (
                            <button
                              key={slot.startsAt}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setSelected(slot.startsAt)}
                              className={`rounded-lg border px-2 py-2.5 text-sm font-bold transition-colors ${
                                active
                                  ? "border-brand-blue bg-brand-blue text-brand-white"
                                  : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-blue/50 hover:bg-brand-surface"
                              }`}
                            >
                              {formatTime(slot.startsAt)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {groupedSlots.afternoon.length > 0 && (
                    <div className="space-y-2">
                      <p className="m-0 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand-ink/75">
                        <Sunset className="h-3.5 w-3.5 text-brand-red" aria-hidden="true" />
                        <span>Tarde</span>
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {groupedSlots.afternoon.map((slot) => {
                          const active = selected === slot.startsAt;
                          return (
                            <button
                              key={slot.startsAt}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setSelected(slot.startsAt)}
                              className={`rounded-lg border px-2 py-2.5 text-sm font-bold transition-colors ${
                                active
                                  ? "border-brand-blue bg-brand-blue text-brand-white"
                                  : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-blue/50 hover:bg-brand-surface"
                              }`}
                            >
                              {formatTime(slot.startsAt)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selected && (
                <p className="m-0 text-center text-xs font-medium capitalize text-brand-ink/75">
                  {formatLongBusinessDate(selected)} · {formatTime(selected)}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <Button variant="secondary" size="lg" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Atrás</span>
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!selected}
                  onClick={() => {
                    setNotice(null);
                    setStep(4);
                  }}
                >
                  <span>Continuar</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {step === 4 && selectedBarber && selectedService && selected && (
            <div className="space-y-4">
              <h2 className="m-0 text-xl font-black uppercase tracking-tight text-brand-ink">
                Revisa tu cita
              </h2>

              <Card variant="dark" padding="lg" className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="m-0 text-xs text-brand-white/70">Tu barbero</p>
                    <p className="m-0 truncate text-xl font-black uppercase text-brand-white">
                      {selectedBarber.name}
                    </p>
                  </div>
                  <div
                    aria-hidden="true"
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-brand-red bg-brand-white/10 text-lg font-black text-brand-white"
                  >
                    {barberInitials(selectedBarber.name)}
                  </div>
                </div>
                <div className="flex items-center gap-2 border-t border-brand-white/15 pt-3">
                  <Clock className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                  <span className="text-3xl font-black tracking-tight text-brand-white">
                    {formatTime(selected)}
                  </span>
                </div>
              </Card>

              <Card padding="md">
                <dl className="m-0 divide-y divide-brand-border text-sm">
                  <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <dt className="text-brand-ink/65">Día</dt>
                    <dd className="m-0 text-right font-semibold capitalize text-brand-ink">
                      {formatLongBusinessDate(selected)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-brand-ink/65">Servicio</dt>
                    <dd className="m-0 text-right font-semibold text-brand-ink">
                      {selectedService.name} · {selectedService.durationMin} min
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-brand-ink/65">Precio</dt>
                    <dd className="m-0 text-right font-black text-brand-ink">
                      {formatMoney(selectedService.priceCents)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                    <dt className="text-brand-ink/65">A nombre de</dt>
                    <dd className="m-0 text-right font-semibold text-brand-ink">{clientName}</dd>
                  </div>
                </dl>
              </Card>

              <p className="m-0 text-center text-xs text-brand-ink/65">
                Podrás cancelar sin costo hasta 4 horas antes desde Mis citas.
              </p>

              <div className="flex gap-2 pt-1">
                <Button variant="secondary" size="lg" disabled={busy} onClick={() => setStep(3)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Atrás</span>
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={busy}
                  onClick={() => void reserve()}
                >
                  <span>{busy ? "Reservando..." : "Confirmar cita"}</span>
                  {!busy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
