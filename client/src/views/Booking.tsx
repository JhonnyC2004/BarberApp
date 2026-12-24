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
import { Alert, Button, Card, Skeleton } from "../components/ui";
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

const PROGRESS_STEPS: ReadonlyArray<{ index: 1 | 2 | 3 | 4; label: string }> = [
  { index: 1, label: "Barbero" },
  { index: 2, label: "Servicio" },
  { index: 3, label: "Fecha/hora" },
  { index: 4, label: "Resumen" },
];

function StepProgress({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div className="w-full" aria-label={`Paso ${step} de 4`}>
      <span className="sr-only">{`Paso ${step}/4`}</span>
      <div className="grid grid-cols-4 gap-[6px]">
        {PROGRESS_STEPS.map(({ index, label }) => {
          const isActive = index === step;
          const isCompleted = index < step;
          return (
            <div key={index} className="flex flex-col gap-[5px]">
              <span
                className={`block h-[3px] w-full transition-colors duration-200 ${
                  isActive ? "bg-brand-blue" : isCompleted ? "bg-brand-ink" : "bg-brand-border"
                }`}
              />
              <span
                className={`block truncate text-[10px] leading-[13px] ${
                  isActive
                    ? "font-bold text-brand-blue"
                    : isCompleted
                      ? "font-semibold text-brand-ink"
                      : "font-normal text-brand-ink/60"
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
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
      <section className="motion-step space-y-5">
        <Card padding="lg" className="relative overflow-hidden space-y-5 text-center">
          <div aria-hidden="true" className="barber-stripe -mx-6 -mt-6 mb-2 h-1.5" />
          <div className="motion-pop mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-blue text-brand-white shadow-md ring-4 ring-brand-blue/15">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>

          <div className="space-y-1">
            <p className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-blue">
              CITA CONFIRMADA
            </p>
            <h2 className="m-0 text-3xl font-black tracking-tight text-brand-ink">
              ¡Listo, {firstNameOf(clientName)}!
            </h2>
            <p className="m-0 text-sm text-brand-ink/70">Tu cita quedó agendada.</p>
          </div>

          <Card variant="accent" padding="md" className="text-left">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-ink text-sm font-black text-brand-white shadow-xs"
                >
                  {barberInitials(confirmed.barberName)}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="m-0 text-xl font-black tabular-nums text-brand-ink">
                    {formatTime(confirmed.appointment.startsAt)}
                  </p>
                  <p className="m-0 text-xs font-medium capitalize text-brand-ink/70">
                    {formatLongBusinessDate(confirmed.appointment.startsAt)}
                  </p>
                  <p className="m-0 line-clamp-2 text-sm leading-snug text-brand-ink">
                    <strong>{confirmed.serviceName}</strong> con {confirmed.barberName} ·{" "}
                    <span className="tabular-nums text-brand-ink/75">
                      {`${confirmed.durationMin} min`}
                    </span>
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-lg border border-brand-border bg-brand-surface px-2.5 py-1.5 text-base font-black tabular-nums text-brand-blue-dark">
                {formatMoney(confirmed.priceCents)}
              </span>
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
                className="tactile-press inline-flex h-[50px] w-full items-center justify-between gap-2 rounded-[10px] border border-brand-blue bg-brand-blue px-4 text-sm font-bold text-brand-white no-underline shadow-sm ring-2 ring-brand-blue/20 hover:border-brand-blue-dark hover:bg-brand-blue-dark"
              >
                <span className="inline-flex items-center gap-2">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Enviar resumen por WhatsApp</span>
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {onGoToAppointments && (
                <Button
                  variant={whatsappSummaryUrl ? "secondary" : "primary"}
                  fullWidth
                  onClick={onGoToAppointments}
                >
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
  const shopCredit = shop.shopAddress
    ? `${shop.shopName.toUpperCase()} / ${shop.shopAddress.toUpperCase()}`
    : shop.shopName.toUpperCase();

  return (
    <section className="space-y-4">
      <Card padding="sm" className="flex flex-col gap-[15px] px-[22px] pb-[18px] pt-[21px]">
        <StepProgress step={progressStep} />

        {notice && (
          <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
            {notice.text}
          </Alert>
        )}

        {catalogLoading ? (
          <div className="space-y-[15px]" role="status" aria-live="polite">
            <span className="sr-only">Cargando barberos y servicios...</span>
            <div className="space-y-[7px]">
              <Skeleton className="h-3 w-28 rounded-full" />
              <Skeleton className="h-[82px] w-52" />
              <Skeleton className="h-[18px] w-44" />
            </div>
            <Skeleton className="h-[230px] w-full rounded-[12px]" />
            <div className="grid grid-cols-2 gap-[8px]">
              <Skeleton className="h-[60px] rounded-[9px]" />
              <Skeleton className="h-[60px] rounded-[9px]" />
            </div>
            <Skeleton className="h-[50px] w-full rounded-[10px]" />
          </div>
        ) : (
          <div key={step} className="motion-step flex flex-col gap-[15px]">
            {step === 1 && (
              <>
                <div className="flex flex-col gap-[7px]">
                  <p className="m-0 text-[10px] font-bold uppercase leading-[13px] tracking-[1.2px] text-brand-blue">
                    01 / 04 · EQUIPO
                  </p>
                  <h2 className="m-0 text-[40px] font-bold leading-[41px] tracking-[-2.1px] text-brand-ink">
                    Elige tu
                    <br />
                    barbero.
                  </h2>
                  <p className="m-0 text-[14px] font-normal leading-[18px] text-brand-ink/65">
                    Buen corte, en buenas manos.
                  </p>
                </div>

                {/* Retrato editorial 230px fiel a Figma 3:160 */}
                <Card
                  variant="dark"
                  padding="sm"
                  className="relative flex h-[230px] flex-col justify-between overflow-hidden rounded-[12px] p-0"
                >
                  <div className="relative z-10 flex items-start justify-between px-[16px] pt-[20px]">
                    <div className="flex flex-col gap-[7px]">
                      <p className="m-0 text-[10px] font-bold uppercase leading-[13px] tracking-[1.2px] text-brand-white">
                        OFICIO
                      </p>
                      <p className="m-0 text-[42px] font-bold leading-[43px] tracking-[-3px] text-brand-white">
                        {`${barberInitials(shop.shopName)}.`}
                      </p>
                      <span aria-hidden="true" className="block h-[3px] w-[25px] bg-brand-red" />
                    </div>

                    <div
                      aria-hidden="true"
                      className="flex size-[104px] shrink-0 items-center justify-center rounded-2xl border border-brand-white/10 bg-brand-white/[0.04] text-4xl font-bold tracking-[-0.06em] text-brand-white/25"
                    >
                      {selectedBarber ? barberInitials(selectedBarber.name) : "BP"}
                    </div>
                  </div>

                  <div className="relative z-10 px-[8px] pb-[8px]">
                    <div className="inline-flex max-w-full flex-col gap-[4px] rounded-[7px] bg-brand-ink p-[8px]">
                      <p className="m-0 text-[10px] font-bold uppercase leading-[13px] tracking-[1.2px] text-brand-white">
                        BARBERO
                      </p>
                      <p className="m-0 truncate text-[23px] font-bold leading-[29px] tracking-[-0.8px] text-brand-white">
                        {selectedBarber ? selectedBarber.name : "Sin barberos"}
                      </p>
                    </div>
                  </div>
                </Card>

                {barbers.length === 0 ? (
                  <Card padding="md" className="bg-brand-surface">
                    <p className="m-0 text-sm text-brand-ink/70">
                      No hay barberos disponibles en este momento.
                    </p>
                  </Card>
                ) : (
                  <div
                    role="group"
                    aria-label="Barberos disponibles"
                    className="grid grid-cols-2 gap-[8px]"
                  >
                    {barbers.map((barber, index) => {
                      const active = barber.id === barberId;
                      const orderLabel = String(index + 1).padStart(2, "0");
                      return (
                        <button
                          key={barber.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBarberId(barber.id)}
                          className={`selectable-tile flex cursor-pointer flex-col items-start gap-[4px] rounded-[9px] p-[12px] text-left ${
                            active
                              ? "border-2 border-brand-blue bg-brand-blue/[0.07] text-brand-ink"
                              : "border border-brand-border bg-brand-surface text-brand-ink hover:border-brand-blue/40 hover:bg-brand-white"
                          }`}
                        >
                          <span className="text-[10px] font-bold tabular-nums leading-[13px] tracking-[1.2px] text-brand-blue">
                            {orderLabel}
                          </span>
                          <span className="line-clamp-2 w-full text-[13px] font-bold leading-[16px] text-brand-ink">
                            {barber.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col gap-[7px] pt-2">
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    disabled={!selectedBarber}
                    onClick={() => {
                      setNotice(null);
                      setStep(2);
                    }}
                    className="h-[50px] justify-between rounded-[10px] px-[14px] text-[14px] font-bold leading-[18px]"
                  >
                    <span>Elegir servicio</span>
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                  {helpUrl && (
                    <a
                      href={helpUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tactile-press inline-flex w-full items-center justify-center gap-2 rounded-[10px] border border-brand-border bg-brand-surface px-4 py-2.5 text-xs font-bold text-brand-ink no-underline hover:bg-brand-white"
                    >
                      <MessageCircle className="h-4 w-4 text-brand-blue" aria-hidden="true" />
                      <span>Ayuda por WhatsApp</span>
                    </a>
                  )}
                </div>
              </>
            )}

            {step === 2 && (
              <>
                {selectedBarber && (
                  <div className="flex items-center justify-between gap-2 rounded-[9px] border border-brand-border border-l-4 border-l-brand-blue bg-brand-surface px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-[11px] font-black text-brand-white"
                      >
                        {barberInitials(selectedBarber.name)}
                      </div>
                      <p className="m-0 truncate text-xs text-brand-ink/75">
                        <span>Barbero: </span>
                        <strong className="font-bold text-brand-ink">{selectedBarber.name}</strong>
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setStep(1)}
                      className="shrink-0 px-2 py-1 text-xs"
                    >
                      Cambiar
                    </Button>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-blue">
                    02 / 04 · SERVICIO
                  </p>
                  <h2 className="m-0 text-3xl font-black leading-[1.06] tracking-[-0.03em] text-brand-ink">
                    Elige tu servicio.
                  </h2>
                </div>

                {services.length === 0 ? (
                  <Card padding="md" className="bg-brand-surface">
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
                          className={`selectable-tile flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] p-3.5 text-left ${
                            active
                              ? "border-2 border-brand-blue bg-brand-blue/6 shadow-xs"
                              : "border border-brand-border bg-brand-surface hover:border-brand-blue/40 hover:bg-brand-white"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden="true"
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                active
                                  ? "border-brand-blue bg-brand-blue text-brand-white"
                                  : "border-brand-border bg-brand-white"
                              }`}
                            >
                              {active && <Check className="h-3.5 w-3.5" />}
                            </span>
                            <div className="min-w-0 space-y-1">
                              <p className="m-0 line-clamp-2 text-sm font-black leading-snug tracking-tight text-brand-ink">
                                {service.name}
                              </p>
                              <span className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-white px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-ink/75">
                                <Scissors className="h-3 w-3 text-brand-blue" aria-hidden="true" />
                                <span>{`${service.durationMin} min`}</span>
                              </span>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-base font-black tabular-nums ${
                              active
                                ? "bg-brand-blue text-brand-white shadow-2xs"
                                : "border border-brand-border bg-brand-white text-brand-ink"
                            }`}
                          >
                            {formatMoney(service.priceCents)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => setStep(1)}
                    className="h-[50px] rounded-[10px]"
                  >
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
                    className="h-[50px] justify-between rounded-[10px] px-4 text-sm font-bold"
                  >
                    <span>Elegir horario</span>
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                {selectedBarber && selectedService && (
                  <div className="flex items-center justify-between gap-2 rounded-[9px] border border-brand-border border-l-4 border-l-brand-blue bg-brand-surface px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-[11px] font-black text-brand-white"
                      >
                        {barberInitials(selectedBarber.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="m-0 truncate text-xs font-black text-brand-ink">
                          {selectedBarber.name}
                        </p>
                        <p className="m-0 line-clamp-2 text-xs leading-snug text-brand-ink/75">
                          {`${selectedService.name} · ${selectedService.durationMin} min · ${formatMoney(selectedService.priceCents)}`}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setStep(2)}
                      className="shrink-0 px-2 py-1 text-xs"
                    >
                      Cambiar
                    </Button>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-blue">
                      03 / 04 · HORARIO
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="m-0 text-3xl font-black leading-[1.06] tracking-[-0.03em] text-brand-ink">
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
                    <p className="m-0 text-xs text-brand-ink/70">
                      Elige una hora disponible y pulsa Continuar para revisar tu resumen antes de
                      confirmar.
                    </p>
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
                        className="rounded-md border border-brand-border bg-brand-surface px-2 py-1 text-xs text-brand-ink"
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
                          className={`selectable-tile flex cursor-pointer flex-col items-center rounded-lg border px-1 py-2 text-center ${
                            active
                              ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs"
                              : "border-brand-border bg-brand-surface text-brand-ink hover:border-brand-blue/40 hover:bg-brand-white"
                          }`}
                        >
                          <span className="text-[10px] font-bold uppercase opacity-80">
                            {day.weekdayShort}
                          </span>
                          <span className="text-sm font-black tabular-nums">{day.dayNumber}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {slotsLoading ? (
                  <div
                    className="space-y-3 rounded-xl border border-brand-border bg-brand-surface p-4"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="sr-only">Buscando horarios disponibles...</span>
                    <Skeleton className="h-3.5 w-24 rounded-full" />
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {Array.from({ length: 8 }).map((_, index) => (
                        <Skeleton key={index} className="h-10 rounded-lg" />
                      ))}
                    </div>
                  </div>
                ) : slots.length === 0 ? (
                  <div className="rounded-xl border border-brand-border bg-brand-surface p-4 text-center">
                    <p className="m-0 text-sm text-brand-ink/70">
                      No hay horarios disponibles para esa fecha. Prueba otro día.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupedSlots.morning.length > 0 && (
                      <div className="space-y-2">
                        <p className="m-0 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-brand-ink/75">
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
                                className={`selectable-tile cursor-pointer rounded-lg border px-2 py-2.5 text-sm font-bold tabular-nums ${
                                  active
                                    ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs ring-2 ring-brand-blue/25"
                                    : "border-brand-border bg-brand-surface text-brand-ink hover:border-brand-blue/50 hover:bg-brand-white"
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
                        <p className="m-0 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-brand-ink/75">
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
                                className={`selectable-tile cursor-pointer rounded-lg border px-2 py-2.5 text-sm font-bold tabular-nums ${
                                  active
                                    ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs ring-2 ring-brand-blue/25"
                                    : "border-brand-border bg-brand-surface text-brand-ink hover:border-brand-blue/50 hover:bg-brand-white"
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
                  <p className="m-0 rounded-lg border border-brand-blue/25 bg-brand-blue/5 px-3 py-2 text-center text-xs font-medium text-brand-blue-dark">
                    <span className="font-bold capitalize">
                      {`${formatLongBusinessDate(selected)} · ${formatTime(selected)}`}
                    </span>
                    {" — en el siguiente paso revisarás y confirmarás tu cita."}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => setStep(2)}
                    className="h-[50px] rounded-[10px]"
                  >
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
                    className="h-[50px] justify-between rounded-[10px] px-4 text-sm font-bold"
                  >
                    <span>Continuar</span>
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                </div>
              </>
            )}

            {step === 4 && selectedBarber && selectedService && selected && (
              <>
                <div className="flex items-center justify-between gap-2 rounded-[9px] border border-brand-border border-l-4 border-l-brand-blue bg-brand-surface px-3 py-2">
                  <p className="m-0 line-clamp-2 text-xs leading-snug text-brand-ink/80">
                    <strong className="font-bold text-brand-ink">{selectedBarber.name}</strong>
                    {` · ${selectedService.name} · ${formatTime(selected)}`}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setStep(3)}
                    className="shrink-0 px-2 py-1 text-xs"
                  >
                    Cambiar
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <p className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-blue">
                    04 / 04 · RESUMEN
                  </p>
                  <h2 className="m-0 text-3xl font-black leading-[1.06] tracking-[-0.03em] text-brand-ink">
                    Revisa tu cita.
                  </h2>
                </div>

                <Card variant="dark" padding="md" className="relative overflow-hidden space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-white/75">
                        BARBERO
                      </p>
                      <p className="m-0 truncate text-xl font-black text-brand-white">
                        {selectedBarber.name}
                      </p>
                      <span aria-hidden="true" className="block h-[3px] w-6 bg-brand-red" />
                    </div>
                    <div
                      aria-hidden="true"
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-brand-white/15 bg-brand-white/5 text-lg font-black text-brand-white"
                    >
                      {barberInitials(selectedBarber.name)}
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-brand-white/15 pt-3">
                    <div className="flex items-center gap-2">
                      <Clock className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                      <span className="text-3xl font-black tabular-nums tracking-tight text-brand-white">
                        {formatTime(selected)}
                      </span>
                    </div>
                    <span className="rounded-lg bg-brand-white/10 px-2.5 py-1 text-base font-black tabular-nums text-brand-white">
                      {formatMoney(selectedService.priceCents)}
                    </span>
                  </div>
                </Card>

                <div className="rounded-xl border border-brand-border bg-brand-surface px-4 py-1">
                  <dl className="m-0 divide-y divide-brand-border text-sm">
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-brand-ink/65">Día</dt>
                      <dd className="m-0 text-right font-semibold capitalize text-brand-ink">
                        {formatLongBusinessDate(selected)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-brand-ink/65">Servicio</dt>
                      <dd className="m-0 text-right font-semibold text-brand-ink">
                        {selectedService.name} ·{" "}
                        <span className="tabular-nums text-brand-ink/75">
                          {`${selectedService.durationMin} min`}
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-brand-ink/65">Precio</dt>
                      <dd className="m-0 text-right text-base font-black tabular-nums text-brand-blue-dark">
                        {formatMoney(selectedService.priceCents)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-brand-ink/65">A nombre de</dt>
                      <dd className="m-0 text-right font-semibold text-brand-ink">{clientName}</dd>
                    </div>
                  </dl>
                </div>

                <p className="m-0 text-center text-xs text-brand-ink/65">
                  Podrás cancelar sin costo hasta 4 horas antes desde Mis citas.
                </p>

                <div className="flex gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="lg"
                    disabled={busy}
                    onClick={() => setStep(3)}
                    className="h-[50px] rounded-[10px]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Atrás</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={busy}
                    onClick={() => void reserve()}
                    className="h-[50px] justify-between rounded-[10px] px-4 text-sm font-bold"
                  >
                    <span>{busy ? "Reservando..." : "Confirmar cita"}</span>
                    {!busy && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
                  </Button>
                </div>
              </>
            )}

            <footer className="flex items-center justify-between gap-2 pt-1 text-[9px] font-bold uppercase leading-[11px] tracking-[0.9px] text-brand-ink/60">
              <span className="truncate">{shopCredit}</span>
              <span className="shrink-0 tracking-[1px]">RESERVAS ONLINE</span>
            </footer>
          </div>
        )}
      </Card>
    </section>
  );
}
