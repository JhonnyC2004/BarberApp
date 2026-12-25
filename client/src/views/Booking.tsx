import { ArrowLeft, ArrowRight, Calendar, Check, MapPin, MessageCircle } from "lucide-react";
import { GiBeard, GiEyelashes, GiRazor, GiScissors } from "react-icons/gi";
import { useEffect, useMemo, useState } from "react";
import type {
  AppointmentDto,
  AvailabilitySlotDto,
  BarberDto,
  ServiceDto,
} from "../../../shared/contracts";
import { api, ApiClientError } from "../api";
import {
  buildBookingDays,
  buildWhatsAppBookingUrl,
  buildWhatsAppHelpUrl,
  DEFAULT_BOOKING_HORIZON_DAYS,
  firstNameOf,
  formatLongBusinessDate,
  getShopConfig,
  groupSlotsByPeriod,
} from "../booking";
import { Alert, Badge, BarberAvatar, Button, Skeleton } from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import { formatMoney, formatTime, shiftBusinessDate, toBusinessDate } from "../format";

type WizardStep = 1 | 2 | 3 | 4 | "confirmed";

interface ConfirmedBooking {
  appointment: AppointmentDto;
  barberName: string;
  barberIndex: number;
  serviceName: string;
  durationMin: number;
  priceCents: number;
}

export interface BookingProps {
  clientName: string;
  onBooked: () => void;
  onGoToAppointments?: () => void;
}

const STEP_LABELS = ["Barbero", "Servicio", "Fecha y hora", "Resumen"] as const;

const CARD_BASE =
  "selectable-tile w-full cursor-pointer rounded-2xl border border-brand-border bg-brand-white text-left hover:border-brand-ink/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";
const CARD_ACTIVE =
  "border-brand-blue bg-brand-blue/[0.06] shadow-[var(--shadow-card)] hover:border-brand-blue";

function SelectionCheck({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors duration-200 ${
        active
          ? "border-brand-blue bg-brand-blue text-brand-white"
          : "border-brand-border bg-brand-white"
      }`}
    >
      {active && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

function ServiceIcon({ name, active }: { name: string; active: boolean }) {
  const normalized = name.toLowerCase();
  const boxClass = active
    ? "border border-brand-ink bg-brand-ink text-brand-white"
    : "border border-brand-border bg-brand-surface text-brand-ink";

  const isEyebrow = normalized.includes("ceja");
  const isBeard = normalized.includes("barba");
  const isRazor = normalized.includes("fade") || normalized.includes("afeit");

  return (
    <span
      aria-hidden="true"
      className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-200 ${boxClass}`}
    >
      {isEyebrow ? (
        <GiEyelashes className="size-6" />
      ) : isBeard ? (
        <GiBeard className="size-6" />
      ) : isRazor ? (
        <GiRazor className="size-6" />
      ) : (
        <GiScissors className="size-6" />
      )}
    </span>
  );
}

/**
 * Flujo de reserva en 4 pasos + pase de confirmación tipo ticket inspirado en
 * el diseño de referencia Lovable (`don-lucho-chairside-bookings`).
 * Preserva: `A8` (cliente desde sesión, sin inputs de nombre/teléfono),
 * `Idempotency-Key` por intento, `M-01`/`M-02` ante 409, sanitización `wa.me`,
 * CSP `style-src 'self'` y compatibilidad Vitest SSR.
 */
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
  const [serviceIds, setServiceIds] = useState<string[]>([]);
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
        if (firstBarber) {
          setBarberId(firstBarber.id);
        }
        // Ningún servicio preseleccionado al iniciar: el cliente debe elegir al menos uno.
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

  const serviceIdsKey = serviceIds.join(",");

  useEffect(() => {
    let active = true;
    setSelected("");
    const primaryServiceId = serviceIds[0];
    if (!barberId || !primaryServiceId || !date) {
      setSlots([]);
      return;
    }
    setSlotsLoading(true);
    setNotice(null);
    api
      .availability(barberId, primaryServiceId, date, serviceIds)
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
  }, [barberId, serviceIdsKey, date]);

  const selectedBarberIndex = barbers.findIndex((item) => item.id === barberId);
  const selectedBarber = selectedBarberIndex >= 0 ? (barbers[selectedBarberIndex] ?? null) : null;
  const selectedServices = useMemo(
    () =>
      serviceIds
        .map((id) => services.find((item) => item.id === id))
        .filter((item): item is ServiceDto => item !== undefined),
    [serviceIds, services],
  );
  const totalDurationMin = useMemo(
    () => selectedServices.reduce((sum, item) => sum + item.durationMin, 0),
    [selectedServices],
  );
  const totalPriceCents = useMemo(
    () => selectedServices.reduce((sum, item) => sum + item.priceCents, 0),
    [selectedServices],
  );
  const selectedService = useMemo<ServiceDto | null>(() => {
    if (selectedServices.length === 0) {
      return null;
    }
    return {
      id: selectedServices[0]!.id,
      name: selectedServices.map((item) => item.name).join(" + "),
      durationMin: totalDurationMin,
      priceCents: totalPriceCents,
      active: true,
    };
  }, [selectedServices, totalDurationMin, totalPriceCents]);

  function toggleService(id: string) {
    setServiceIds((current) => {
      if (current.includes(id)) {
        return current.filter((item) => item !== id);
      }
      if (current.length >= 6) {
        return current;
      }
      return [...current, id];
    });
  }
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

  function goToStep(next: 1 | 2 | 3 | 4) {
    setNotice(null);
    setStep(next);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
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
        {
          barberId,
          serviceId: selectedService.id,
          serviceIds: serviceIds.length > 1 ? serviceIds : undefined,
          startsAt: selected,
        },
        idempotencyKey,
      );
      setConfirmed({
        appointment: response.appointment,
        barberName: selectedBarber.name,
        barberIndex: selectedBarberIndex,
        serviceName: response.appointment.serviceName || selectedService.name,
        durationMin: response.appointment.durationMin,
        priceCents: response.appointment.priceCents,
      });
      setStep("confirmed");
      setSelected("");
      onBooked();
      // M-01: un fallo en el refresco secundario no debe marcar error tras un 201.
      try {
        const refreshed = await api.availability(barberId, selectedService.id, date, serviceIds);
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
          const refreshed = await api.availability(barberId, selectedService.id, date, serviceIds);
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

  // ---- Pantalla de confirmación tipo pase/ticket (Lovable) ----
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
      <div className="min-h-[calc(100vh-3.75rem)]">
        <main className="motion-step mx-auto w-full max-w-md px-4 pb-12 pt-8">
          <div className="text-center">
            <span className="motion-pop mx-auto grid size-14 -rotate-6 place-items-center rounded-2xl bg-brand-blue text-brand-white shadow-[var(--shadow-cta)]">
              <Check className="size-7" strokeWidth={3} aria-hidden="true" />
            </span>
            <h2 className="titular mt-5 text-4xl text-brand-ink">
              {`¡Listo, ${firstNameOf(clientName)}!`}
            </h2>
            <p className="mt-2 text-sm text-brand-ink/70">
              {whatsappSummaryUrl
                ? "Tu cita quedó agendada. Envíate el resumen por WhatsApp para tenerla a mano."
                : "Tu cita quedó agendada."}
            </p>
          </div>

          <article className="mt-7 overflow-hidden rounded-3xl border border-brand-border bg-brand-white shadow-[var(--shadow-card)]">
            <div aria-hidden="true" className="barber-stripe h-1.5 w-full" />
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-5">
              <div className="min-w-0">
                <p className="m-0 text-xs font-semibold text-brand-ink/65 first-letter:uppercase">
                  {formatLongBusinessDate(confirmed.appointment.startsAt)}
                </p>
                <p className="titular m-0 mt-1 text-5xl tabular-nums text-brand-ink">
                  {formatTime(confirmed.appointment.startsAt)}
                </p>
                <div className="mt-3">
                  <Badge variant="blue">
                    <span className="size-1.5 rounded-full bg-brand-blue" aria-hidden="true" />
                    Confirmada
                  </Badge>
                </div>
              </div>
              <BarberAvatar
                name={confirmed.barberName}
                index={confirmed.barberIndex}
                className="size-20 rounded-2xl border border-brand-border"
                fallbackClassName="bg-brand-ink text-2xl font-black italic text-brand-white"
              />
            </div>

            {/* Perforación de ticket */}
            <div className="relative border-t border-dashed border-brand-border" aria-hidden="true">
              <span className="absolute -left-3 -top-3 size-6 rounded-full border border-brand-border bg-brand-surface" />
              <span className="absolute -right-3 -top-3 size-6 rounded-full border border-brand-border bg-brand-surface" />
            </div>

            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-4 p-5 text-sm">
              <div>
                <dt className="text-xs text-brand-ink/60">Barbero</dt>
                <dd className="m-0 mt-0.5 font-bold text-brand-ink">{confirmed.barberName}</dd>
              </div>
              <div>
                <dt className="text-xs text-brand-ink/60">Servicio</dt>
                <dd className="m-0 mt-0.5 font-bold text-brand-ink">{confirmed.serviceName}</dd>
              </div>
              <div>
                <dt className="text-xs text-brand-ink/60">Duración</dt>
                <dd className="m-0 mt-0.5 font-bold tabular-nums text-brand-ink">
                  {`${confirmed.durationMin} min`}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-brand-ink/60">Total a pagar</dt>
                <dd className="m-0 mt-0.5 text-lg font-black italic tabular-nums text-brand-blue">
                  {formatMoney(confirmed.priceCents)}
                </dd>
              </div>
            </dl>

            {shop.shopAddress && (
              <p className="m-0 flex items-center gap-2 border-t border-brand-border bg-brand-surface px-5 py-3 text-xs text-brand-ink/70">
                <MapPin className="size-3.5 shrink-0 text-brand-red" aria-hidden="true" />
                <span>{shop.shopAddress}</span>
              </p>
            )}
          </article>

          <div className="mt-6 space-y-2">
            {whatsappSummaryUrl && (
              <a
                href={whatsappSummaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tactile-press cta-shine flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-brand-blue px-5 text-base font-extrabold text-brand-white no-underline shadow-[var(--shadow-cta)] hover:bg-brand-blue-dark"
              >
                <MessageCircle className="size-5" aria-hidden="true" />
                <span>Enviar por WhatsApp</span>
                <span className="rounded-md bg-brand-white/15 px-1.5 py-0.5 text-[11px] font-semibold">
                  wa.me
                </span>
              </a>
            )}
            {onGoToAppointments && (
              <button
                type="button"
                onClick={onGoToAppointments}
                className={`tactile-press flex h-12 w-full cursor-pointer items-center justify-center rounded-xl border-0 text-sm font-bold ${
                  whatsappSummaryUrl
                    ? "bg-transparent text-brand-ink underline-offset-4 hover:underline"
                    : "bg-brand-blue text-brand-white shadow-[var(--shadow-cta)] hover:bg-brand-blue-dark"
                }`}
              >
                Ver mis citas
              </button>
            )}
            <Button variant="secondary" fullWidth onClick={startOver}>
              Agendar otra cita
            </Button>
          </div>
        </main>
      </div>
    );
  }

  const activeStep: 1 | 2 | 3 | 4 = step === "confirmed" ? 4 : step;

  const canContinue =
    activeStep === 1
      ? selectedBarber !== null
      : activeStep === 2
        ? selectedService !== null
        : activeStep === 3
          ? selected !== ""
          : selectedBarber !== null && selectedService !== null && selected !== "";

  const footerHint =
    activeStep === 1 && selectedBarber
      ? `Con ${selectedBarber.name}`
      : activeStep === 2
        ? selectedService
          ? `${selectedService.name} · ${formatMoney(selectedService.priceCents)}`
          : "Selecciona al menos un servicio para continuar"
        : activeStep === 3 && selected
          ? `${formatLongBusinessDate(selected)} · ${formatTime(selected)}`
          : activeStep === 4
            ? "Podrás cancelar sin costo hasta 4 h antes desde Mis citas."
            : "";

  function handleContinue() {
    if (activeStep === 1) {
      goToStep(2);
    } else if (activeStep === 2) {
      goToStep(3);
    } else if (activeStep === 3) {
      goToStep(4);
    } else {
      void reserve();
    }
  }

  return (
    <>
      <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 pb-40 pt-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:pt-8">
        <div className="mx-auto w-full max-w-xl lg:mx-0">
          {/* Progreso compacto en 1 fila (Lovable) */}
          <div className="flex items-center gap-3">
            {activeStep > 1 && (
              <button
                type="button"
                onClick={() => goToStep((activeStep - 1) as 1 | 2 | 3)}
                aria-label="Paso anterior"
                className="tactile-press -ml-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-brand-ink hover:bg-brand-surface"
              >
                <ArrowLeft className="size-5" aria-hidden="true" />
              </button>
            )}
            <p className="m-0 shrink-0 text-xs font-black italic tracking-wide tabular-nums text-brand-ink">
              {`Paso ${activeStep}/4`}
            </p>
            <ol className="m-0 flex flex-1 list-none gap-1.5 p-0" aria-label="Progreso de reserva">
              {STEP_LABELS.map((label, index) => (
                <li
                  key={label}
                  aria-label={label}
                  aria-current={index + 1 === activeStep ? "step" : undefined}
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                    index + 1 <= activeStep ? "bg-brand-blue" : "bg-brand-border"
                  }`}
                />
              ))}
            </ol>
          </div>

          {/* Tarjeta de selección previa en pasos 2 y 3 */}
          {activeStep > 1 && activeStep < 4 && selectedBarber && (
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-l-4 border-brand-border border-l-brand-blue bg-brand-white p-2.5 shadow-[var(--shadow-card)]">
              <div className="flex min-w-0 items-center gap-3">
                <BarberAvatar
                  name={selectedBarber.name}
                  index={selectedBarberIndex}
                  className="size-11 rounded-lg border border-brand-border"
                  fallbackClassName="bg-brand-ink text-sm font-black italic text-brand-white"
                />
                <div className="min-w-0">
                  <p className="m-0 truncate text-xs tabular-nums text-brand-ink/65">
                    {activeStep === 3 && selectedService
                      ? `${selectedService.name} · ${selectedService.durationMin} min`
                      : "Tu barbero"}
                  </p>
                  <p className="titular m-0 truncate text-lg text-brand-ink">
                    {selectedBarber.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => goToStep(activeStep === 3 ? 2 : 1)}
                className="h-10 cursor-pointer rounded-lg border-0 bg-transparent px-3 text-sm font-bold text-brand-blue transition-colors hover:bg-brand-blue/10"
              >
                Cambiar
              </button>
            </div>
          )}

          {notice && (
            <div className="mt-4">
              <Alert
                variant={notice.kind === "error" ? "error" : "success"}
                details={notice.details}
              >
                {notice.text}
              </Alert>
            </div>
          )}

          {catalogLoading ? (
            <div className="mt-6 space-y-3" role="status" aria-live="polite">
              <span className="sr-only">Cargando barberos y servicios...</span>
              <Skeleton className="h-9 w-56" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : (
            <div key={step} className="motion-step">
              {/* PASO 1: Barbero */}
              {step === 1 && (
                <section className="mt-6">
                  <h2 className="titular m-0 text-3xl text-brand-ink sm:text-4xl">
                    Elige tu barbero
                  </h2>
                  <p className="m-0 mt-2 text-sm text-brand-ink/65">
                    Selecciona con quién deseas atenderte en los próximos 30 días.
                  </p>

                  {barbers.length === 0 ? (
                    <p className="mt-5 rounded-2xl border border-dashed border-brand-border bg-brand-surface p-6 text-center text-sm text-brand-ink/70">
                      No hay barberos disponibles en este momento.
                    </p>
                  ) : (
                    <div
                      className="stagger-list mt-5 grid gap-3"
                      role="radiogroup"
                      aria-label="Barbero"
                    >
                      {barbers.map((barber, index) => {
                        const active = barber.id === barberId;
                        return (
                          <button
                            key={barber.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setBarberId(barber.id);
                              setSelected("");
                            }}
                            className={`${CARD_BASE} group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-3 ${
                              active ? CARD_ACTIVE : ""
                            }`}
                          >
                            <span
                              className={`size-20 shrink-0 overflow-hidden rounded-xl border transition-colors ${
                                active ? "border-brand-blue" : "border-brand-border"
                              }`}
                            >
                              <BarberAvatar
                                name={barber.name}
                                index={index}
                                className="size-full rounded-none transition-transform duration-300 group-hover:scale-105"
                                fallbackClassName={`text-2xl font-black italic ${
                                  active
                                    ? "bg-brand-blue text-brand-white"
                                    : "bg-brand-ink text-brand-white"
                                }`}
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="titular block truncate text-2xl text-brand-ink">
                                {barber.name}
                              </span>
                              <span className="mt-1.5 block text-xs font-bold uppercase tracking-wider text-brand-blue">
                                {`Barbero ${String(index + 1).padStart(2, "0")}`}
                              </span>
                              <span className="block truncate text-xs text-brand-ink/60">
                                Agenda disponible
                              </span>
                            </span>
                            <SelectionCheck active={active} />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {helpUrl && (
                    <a
                      href={helpUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tactile-press mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-surface px-4 text-sm font-semibold text-brand-ink no-underline hover:bg-brand-white"
                    >
                      <MessageCircle className="size-4 text-brand-blue" aria-hidden="true" />
                      <span>Ayuda por WhatsApp</span>
                    </a>
                  )}
                </section>
              )}

              {/* PASO 2: Servicios (multi-selección) */}
              {step === 2 && (
                <section className="mt-6">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h2 className="titular m-0 text-3xl text-brand-ink sm:text-4xl">
                        Elige tus servicios
                      </h2>
                      <p className="m-0 mt-1.5 text-sm text-brand-ink/65">
                        Puedes seleccionar uno o varios arreglos para tu misma visita.
                      </p>
                    </div>
                    {selectedServices.length > 0 && (
                      <Badge variant="dark">{`${selectedServices.length} selec.`}</Badge>
                    )}
                  </div>

                  {services.length === 0 ? (
                    <p className="mt-5 rounded-2xl border border-dashed border-brand-border bg-brand-surface p-6 text-center text-sm text-brand-ink/70">
                      No hay servicios activos disponibles.
                    </p>
                  ) : (
                    <div
                      className="stagger-list mt-5 grid gap-3"
                      role="group"
                      aria-label="Servicios"
                    >
                      {services.map((service) => {
                        const active = serviceIds.includes(service.id);
                        return (
                          <button
                            key={service.id}
                            type="button"
                            role="checkbox"
                            aria-checked={active}
                            onClick={() => toggleService(service.id)}
                            className={`${CARD_BASE} grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-3 p-4 ${
                              active ? CARD_ACTIVE : ""
                            }`}
                          >
                            <SelectionCheck active={active} />
                            <ServiceIcon name={service.name} active={active} />
                            <span className="min-w-0">
                              <span className="line-clamp-2 block text-base font-extrabold uppercase leading-snug tracking-tight text-brand-ink">
                                {service.name}
                              </span>
                              <span className="mt-0.5 block text-xs tabular-nums text-brand-ink/60">
                                {`${service.durationMin} min de atención`}
                              </span>
                            </span>
                            <span className="shrink-0 text-right tabular-nums">
                              <span
                                className={`block text-xl font-black italic ${
                                  active ? "text-brand-blue" : "text-brand-ink"
                                }`}
                              >
                                {formatMoney(service.priceCents)}
                              </span>
                              <span className="block text-xs text-brand-ink/60">
                                {`${service.durationMin} min`}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedService && (
                    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-surface px-4 py-3 text-xs tabular-nums">
                      <span className="font-bold text-brand-ink/75">
                        {`${selectedServices.length} ${selectedServices.length === 1 ? "servicio" : "servicios"} · ${totalDurationMin} min en total`}
                      </span>
                      <span className="text-base font-black italic text-brand-blue">
                        {formatMoney(totalPriceCents)}
                      </span>
                    </div>
                  )}
                </section>
              )}

              {/* PASO 3: Fecha y hora */}
              {step === 3 && (
                <section className="mt-6">
                  <h2 className="titular m-0 text-3xl text-brand-ink sm:text-4xl">
                    ¿Cuándo vienes?
                  </h2>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="m-0 text-xs font-black italic uppercase tracking-wide text-brand-blue">
                      {visibleDays[0]?.monthLabel ?? ""}
                    </p>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-brand-ink/70">
                        <Calendar className="size-3.5" aria-hidden="true" />
                        <span className="sr-only">Elegir fecha exacta</span>
                        <input
                          type="date"
                          value={date}
                          min={today}
                          max={maxDate}
                          onChange={(event) => handleDateInput(event.target.value)}
                          className="rounded-lg border border-brand-border bg-brand-surface px-2 py-1 text-xs text-brand-ink"
                        />
                      </label>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Semana anterior"
                        disabled={!canPrevWeek}
                        onClick={() => shiftWeek(-7)}
                        className="px-2 py-1"
                      >
                        ‹
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Semana siguiente"
                        disabled={!canNextWeek}
                        onClick={() => shiftWeek(7)}
                        className="px-2 py-1"
                      >
                        ›
                      </Button>
                    </div>
                  </div>

                  {/* Tira horizontal de días (Lovable: 56×72px) */}
                  <div
                    className="-mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 pb-2"
                    role="radiogroup"
                    aria-label="Día"
                  >
                    {visibleDays.map((day) => {
                      const active = day.date === date;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={formatLongBusinessDate(day.date)}
                          onClick={() => setDate(day.date)}
                          className={`selectable-tile grid h-[72px] w-14 shrink-0 cursor-pointer place-content-center rounded-xl border text-center ${
                            active
                              ? "border-brand-blue bg-brand-blue text-brand-white shadow-[var(--shadow-cta)]"
                              : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-ink/25"
                          }`}
                        >
                          <span className="text-[10px] font-bold tracking-wider">
                            {day.weekdayShort}
                          </span>
                          <span className="text-2xl font-black italic leading-tight tabular-nums">
                            {day.dayNumber}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="m-0 mt-1 text-xs text-brand-ink/60">
                    Elige una hora y pulsa Continuar para revisar tu resumen antes de confirmar.
                  </p>

                  {slotsLoading ? (
                    <div className="mt-6 space-y-4" role="status" aria-live="polite">
                      <span className="sr-only">Buscando horarios disponibles...</span>
                      <Skeleton className="h-3.5 w-24 rounded-full" />
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {Array.from({ length: 8 }).map((_, index) => (
                          <Skeleton key={index} className="h-12 rounded-xl" />
                        ))}
                      </div>
                    </div>
                  ) : slots.length === 0 ? (
                    <p className="mt-6 rounded-xl border border-dashed border-brand-border bg-brand-surface p-5 text-center text-sm text-brand-ink/70">
                      No hay horarios disponibles para esa fecha. Prueba otro día.
                    </p>
                  ) : (
                    <>
                      {(
                        [
                          { title: "MAÑANA", items: groupedSlots.morning },
                          { title: "TARDE", items: groupedSlots.afternoon },
                        ] as const
                      )
                        .filter((group) => group.items.length > 0)
                        .map((group) => (
                          <div key={group.title} className="mt-6">
                            <h3 className="m-0 flex items-center gap-2 text-xs font-black italic tracking-wider text-brand-ink">
                              <span className="h-0.5 w-4 bg-brand-red" aria-hidden="true" />
                              <span>{group.title}</span>
                            </h3>
                            <div
                              className="stagger-list mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4"
                              role="radiogroup"
                              aria-label={`Horas de la ${group.title.toLowerCase()}`}
                            >
                              {group.items.map((slot) => {
                                const active = selected === slot.startsAt;
                                return (
                                  <button
                                    key={slot.startsAt}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() => setSelected(slot.startsAt)}
                                    className={`selectable-tile h-12 cursor-pointer rounded-xl border text-base font-extrabold tabular-nums ${
                                      active
                                        ? "border-brand-blue bg-brand-blue text-brand-white shadow-[var(--shadow-cta)]"
                                        : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-ink/25"
                                    }`}
                                  >
                                    {formatTime(slot.startsAt)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                    </>
                  )}
                </section>
              )}

              {/* PASO 4: Resumen (cliente desde sesión por regla A8) */}
              {step === 4 && selectedBarber && selectedService && selected && (
                <section className="mt-6">
                  <h2 className="titular m-0 text-3xl text-brand-ink sm:text-4xl">
                    Revisa tu cita
                  </h2>
                  <div className="mt-5 overflow-hidden rounded-2xl border border-brand-border bg-brand-white shadow-[var(--shadow-card)]">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 bg-brand-ink p-4 text-brand-white">
                      <div className="min-w-0">
                        <p className="m-0 text-xs opacity-70">Tu barbero</p>
                        <p className="titular m-0 mt-0.5 truncate text-2xl">
                          {selectedBarber.name}
                        </p>
                        <p className="titular m-0 mt-4 text-5xl tabular-nums">
                          {formatTime(selected)}
                        </p>
                      </div>
                      <BarberAvatar
                        name={selectedBarber.name}
                        index={selectedBarberIndex}
                        className="size-24 rounded-xl border border-brand-white/15"
                        fallbackClassName="bg-brand-white/10 text-3xl font-black italic text-brand-white"
                      />
                    </div>

                    <dl className="m-0 divide-y divide-brand-border px-4 text-sm">
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-brand-ink/60">Día</dt>
                        <dd className="m-0 text-right font-bold capitalize text-brand-ink">
                          {formatLongBusinessDate(selected)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-brand-ink/60">Servicio</dt>
                        <dd className="m-0 text-right font-bold text-brand-ink">
                          {selectedService.name}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-brand-ink/60">Duración</dt>
                        <dd className="m-0 text-right font-bold tabular-nums text-brand-ink">
                          {`${selectedService.durationMin} min`}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-brand-ink/60">A nombre de</dt>
                        <dd className="m-0 text-right font-bold text-brand-ink">{clientName}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <dt className="text-brand-ink/60">Total</dt>
                        <dd className="m-0 text-xl font-black italic tabular-nums text-brand-blue">
                          {formatMoney(selectedService.priceCents)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Resumen lateral sticky en escritorio (Lovable) */}
        <aside className="hidden lg:block" aria-label="Resumen de reserva">
          <div className="sticky top-24 rounded-2xl border border-brand-border bg-brand-surface p-5">
            <h3 className="m-0 text-xs font-black italic uppercase tracking-wider text-brand-ink/60">
              Tu reserva
            </h3>
            <dl className="m-0 mt-3 divide-y divide-brand-border text-sm">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-brand-ink/60">Barbero</dt>
                <dd
                  className={`m-0 text-right font-bold ${
                    selectedBarber ? "text-brand-ink" : "text-brand-border"
                  }`}
                >
                  {selectedBarber?.name ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-brand-ink/60">Servicio</dt>
                <dd
                  className={`m-0 text-right font-bold ${
                    selectedService ? "text-brand-ink" : "text-brand-border"
                  }`}
                >
                  {selectedService?.name ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-brand-ink/60">Día</dt>
                <dd
                  className={`m-0 text-right font-bold capitalize ${
                    selected ? "text-brand-ink" : "text-brand-border"
                  }`}
                >
                  {selected ? formatLongBusinessDate(selected) : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-brand-ink/60">Hora</dt>
                <dd
                  className={`m-0 text-right font-bold tabular-nums ${
                    selected ? "text-brand-ink" : "text-brand-border"
                  }`}
                >
                  {selected ? formatTime(selected) : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 pt-3">
                <dt className="font-bold text-brand-ink">Total</dt>
                <dd className="m-0 text-2xl font-black italic tabular-nums text-brand-blue">
                  {selectedService ? formatMoney(selectedService.priceCents) : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </main>

      {/* Barra fija inferior de acción principal (Lovable) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-border bg-brand-white/95 backdrop-blur-sm">
        <div className="mx-auto w-full max-w-xl px-4 pb-4 pt-2.5">
          <p className="m-0 mb-2 h-4 truncate text-center text-xs tabular-nums text-brand-ink/65 first-letter:uppercase">
            {footerHint}
          </p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={busy}
            disabled={!canContinue || catalogLoading}
            onClick={handleContinue}
            className="cta-shine h-14 justify-between rounded-xl px-5 text-base font-extrabold italic shadow-[var(--shadow-cta)] disabled:shadow-none"
          >
            <span>{step === 4 ? (busy ? "Reservando..." : "Confirmar cita") : "Continuar"}</span>
            {!busy && <ArrowRight className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      </div>
    </>
  );
}
