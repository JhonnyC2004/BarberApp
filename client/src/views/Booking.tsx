import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  Copy,
  MapPin,
  MessageCircle,
} from "lucide-react";
import { GiBeard, GiEyelashes, GiRazor, GiScissors } from "react-icons/gi";
import { TbRazorElectric } from "react-icons/tb";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type {
  AppointmentDto,
  AvailabilitySlotDto,
  BarberDto,
  ServiceDto,
} from "../../../shared/contracts";
import { api, ApiClientError } from "../api";
import {
  buildAppointmentIcs,
  buildBookingDays,
  buildWhatsAppBookingUrl,
  buildWhatsAppHelpUrl,
  DEFAULT_BOOKING_HORIZON_DAYS,
  firstNameOf,
  formatBookingSummaryText,
  formatLongBusinessDate,
  formatTimeRange,
  formatVisibleDaysMonthLabel,
  getShopConfig,
  groupSlotsByTimeBlocks,
  MAX_BOOKING_SERVICES,
  shiftBookingWeek,
  shortAppointmentCode,
  windowStartForDate,
} from "../booking";
import { Alert, Badge, BarberAvatar, Button, Skeleton } from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import { formatMoney, formatTime, shiftBusinessDate, toBusinessDate } from "../format";

export type WizardStep = 1 | 2 | 3 | 4 | "confirmed";

export interface IdempotencyAttempt {
  fingerprint: string;
  key: string;
}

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
  "selectable-tile w-full rounded-2xl border text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";

/**
 * Clases mutuamente excluyentes para tarjetas de barbero y servicio (F2/F8):
 * sin `tailwind-merge`, concatenar `border-brand-border`/`bg-brand-white` con
 * `border-brand-blue`/`bg-brand-blue/[0.06]` dejaba ganar siempre el estado inactivo.
 */
export function bookingCardClasses(active: boolean, disabled = false): string {
  if (active) {
    return `${CARD_BASE} cursor-pointer border-brand-blue bg-brand-blue/[0.06] shadow-[var(--shadow-card)] hover:border-brand-blue`;
  }
  if (disabled) {
    // A-02: evita opacity en el contenedor para preservar contraste WCAG >= 4.5:1.
    return `${CARD_BASE} cursor-not-allowed border-brand-border bg-brand-surface`;
  }
  return `${CARD_BASE} cursor-pointer border-brand-border bg-brand-white hover:border-brand-ink/50`;
}

/** Calcula el siguiente índice en un `radiogroup` WAI-ARIA con flechas, `Home` y `End` (F9). */
export function nextRadioIndex(currentIndex: number, key: string, count: number): number | null {
  if (count <= 0) {
    return null;
  }
  if (key === "ArrowRight" || key === "ArrowDown") {
    return (currentIndex + 1) % count;
  }
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return (currentIndex - 1 + count) % count;
  }
  if (key === "Home") {
    return 0;
  }
  if (key === "End") {
    return count - 1;
  }
  return null;
}

/** Roving `tabIndex` (F9): solo el elemento activo (o el primero si no hay selección) entra en Tab. */
export function rovingTabIndex(index: number, activeIndex: number): 0 | -1 {
  const target = activeIndex >= 0 ? activeIndex : 0;
  return index === target ? 0 : -1;
}

/**
 * Genera UUID v4 compatible con contextos HTTP sin `crypto.randomUUID()` (F4).
 * Debe invocarse dentro de `try/finally` para nunca dejar `busy` bloqueado.
 */
export function generateIdempotencyKey(
  cryptoApi:
    Partial<Pick<Crypto, "randomUUID" | "getRandomValues">> | undefined = globalThis.crypto,
): string {
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error("No se pudo generar la clave de idempotencia");
}

/** Reutiliza la misma `Idempotency-Key` si el intento repite exactamente la misma reserva (F5). */
export function resolveIdempotencyAttempt(
  current: IdempotencyAttempt | null,
  fingerprint: string,
  cryptoApi?: Partial<Pick<Crypto, "randomUUID" | "getRandomValues">>,
): IdempotencyAttempt {
  if (current && current.fingerprint === fingerprint) {
    return current;
  }
  return { fingerprint, key: generateIdempotencyKey(cryptoApi) };
}

/** Conserva la clave solo ante fallos de red/timeout o 5xx; rota tras errores 4xx de negocio (F5). */
export function shouldKeepIdempotencyKey(error: unknown): boolean {
  if (error instanceof ApiClientError) {
    return error.status >= 500;
  }
  return true;
}

/** Solo consulta `/api/availability` cuando el usuario ya está en el Paso 3 (F6). */
export function shouldFetchAvailability(
  step: WizardStep,
  barberId: string,
  serviceIds: ReadonlyArray<string>,
  date: string,
): boolean {
  return step === 3 && Boolean(barberId && serviceIds[0] && date);
}

/** Ante error de disponibilidad siempre limpia slots y selección previa (F1). */
export function availabilityErrorState(error: unknown): {
  slots: AvailabilitySlotDto[];
  selected: string;
  error: string;
} {
  return {
    slots: [],
    selected: "",
    error: errorMessage(error, "No se pudo cargar la disponibilidad"),
  };
}

/** Alterna un servicio respetando el tope máximo y reportando cuando se intenta superar (F8). */
export function toggleServiceSelection(
  current: ReadonlyArray<string>,
  id: string,
  limit = MAX_BOOKING_SERVICES,
): { serviceIds: string[]; hitLimit: boolean } {
  if (current.includes(id)) {
    return {
      serviceIds: current.filter((item) => item !== id),
      hitLimit: false,
    };
  }
  if (current.length >= limit) {
    return {
      serviceIds: [...current],
      hitLimit: true,
    };
  }
  return {
    serviceIds: [...current, id],
    hitLimit: false,
  };
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

function isMissingResourceError(error: unknown): boolean {
  return (
    error instanceof ApiClientError && (error.status === 404 || error.code === "BARBER_INACTIVE")
  );
}

/**
 * Decide a qué paso regresar tras recargar el catálogo por un `404`/`BARBER_INACTIVE` (P-08):
 * - Si el barbero ya no está activo → Paso 1 sin barbero seleccionado.
 * - Si algún servicio dejó de estar activo → Paso 2 filtrando los activos.
 * - Si todo sigue activo → Paso 3 refrescando disponibilidad (no regresa al Paso 1 sin motivo).
 */
export function resolveMissingResourceTransition(
  refreshedCatalog: { barbers: ReadonlyArray<BarberDto>; services: ReadonlyArray<ServiceDto> },
  previousBarberId: string,
  previousServiceIds: ReadonlyArray<string>,
): { step: 1 | 2 | 3; barberId: string; serviceIds: string[]; retryAvailability: boolean } {
  const barberStillActive = refreshedCatalog.barbers.some((item) => item.id === previousBarberId);
  const activeServiceIds = previousServiceIds.filter((id) =>
    refreshedCatalog.services.some((item) => item.id === id),
  );
  if (!barberStillActive) {
    return { step: 1, barberId: "", serviceIds: activeServiceIds, retryAvailability: false };
  }
  if (activeServiceIds.length !== previousServiceIds.length) {
    return {
      step: 2,
      barberId: previousBarberId,
      serviceIds: activeServiceIds,
      retryAvailability: false,
    };
  }
  return {
    step: 3,
    barberId: previousBarberId,
    serviceIds: activeServiceIds,
    retryAvailability: true,
  };
}

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";

function SelectionCheck({ active, disabled = false }: { active: boolean; disabled?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors duration-200 ${
        active
          ? "border-brand-blue bg-brand-blue text-brand-white"
          : disabled
            ? "border-brand-ink/45 bg-brand-surface"
            : "border-brand-ink/50 bg-brand-white"
      }`}
    >
      {active && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

function ServiceIcon({
  name,
  active,
  disabled = false,
}: {
  name: string;
  active: boolean;
  disabled?: boolean;
}) {
  const normalized = name.toLowerCase();
  const boxClass = active
    ? "border border-brand-ink bg-brand-ink text-brand-white"
    : disabled
      ? "border border-brand-border bg-brand-surface text-brand-ink/65"
      : "border border-brand-border bg-brand-surface text-brand-ink";

  const isEyebrow = normalized.includes("ceja");
  const isBeard = normalized.includes("barba");
  const isMachine = normalized.includes("máquina") || normalized.includes("maquina");
  const isRazor =
    normalized.includes("fade") || normalized.includes("afeit") || normalized.includes("navaja");

  return (
    <span
      aria-hidden="true"
      className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-200 ${boxClass}`}
    >
      {isEyebrow ? (
        <GiEyelashes className="size-6" />
      ) : isBeard ? (
        <GiBeard className="size-6" />
      ) : isMachine ? (
        <TbRazorElectric className="size-6" />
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

  const [today, setToday] = useState(() => toBusinessDate(new Date()));
  const maxDate = useMemo(() => shiftBusinessDate(today, DEFAULT_BOOKING_HORIZON_DAYS), [today]);

  const [step, setStep] = useState<WizardStep>(1);
  const [barbers, setBarbers] = useState<BarberDto[]>([]);
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [barberId, setBarberId] = useState("");
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [serviceLimitHit, setServiceLimitHit] = useState(false);
  const [windowStart, setWindowStart] = useState(today);
  const [date, setDate] = useState(today);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateInputError, setDateInputError] = useState<string | null>(null);
  const [slots, setSlots] = useState<AvailabilitySlotDto[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [availabilityRetry, setAvailabilityRetry] = useState(0);
  const [selected, setSelected] = useState("");
  const [confirmed, setConfirmed] = useState<ConfirmedBooking | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const idempotencyRef = useRef<IdempotencyAttempt | null>(null);
  const catalogRequestRef = useRef(0);
  const availabilityRequestRef = useRef(0);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);
  const focusTargetRef = useRef<"heading" | "alert" | null>(null);
  const barberRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dayRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const slotRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const loadCatalog = useCallback(
    async (options?: {
      preserveSelection?: boolean;
    }): Promise<{ barbers: BarberDto[]; services: ServiceDto[] } | null> => {
      const requestId = ++catalogRequestRef.current;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const [barberList, serviceList] = await Promise.all([api.barbers(), api.services()]);
        if (requestId !== catalogRequestRef.current) {
          return null;
        }
        setBarbers(barberList.barbers);
        setServices(serviceList.services);
        if (!options?.preserveSelection) {
          // F25: sin preselección silenciosa del primer barbero; se conserva si sigue activo.
          setBarberId((current) =>
            current && barberList.barbers.some((item) => item.id === current) ? current : "",
          );
        }
        return { barbers: barberList.barbers, services: serviceList.services };
      } catch (error) {
        if (requestId === catalogRequestRef.current) {
          setCatalogError(errorMessage(error, "No se pudo cargar el catálogo"));
        }
        return null;
      } finally {
        if (requestId === catalogRequestRef.current) {
          setCatalogLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void loadCatalog();
    return () => {
      // Invalida respuestas tardías si el componente se desmonta.
      catalogRequestRef.current += 1;
    };
  }, [loadCatalog]);

  // I-04: refresca `today` y `maxDate` cuando la pestaña vuelve a ser visible tras medianoche.
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    function syncBusinessDate() {
      if (document.visibilityState !== "visible") {
        return;
      }
      const currentToday = toBusinessDate(new Date());
      setToday((prev) => (prev === currentToday ? prev : currentToday));
    }
    document.addEventListener("visibilitychange", syncBusinessDate);
    return () => document.removeEventListener("visibilitychange", syncBusinessDate);
  }, []);

  useEffect(() => {
    if (date < today) {
      setDate(today);
      setWindowStart((current) => (current < today ? today : current));
      setSelected("");
      setSlots([]);
      setSlotsError(null);
      idempotencyRef.current = null;
    } else if (windowStart < today) {
      setWindowStart(today);
    }
  }, [today, date, windowStart]);

  // F10: tras cambiar de paso o recibir un error de reserva, enfoca `<h2>` o `<Alert>` sin alterar el scroll.
  useEffect(() => {
    const target = focusTargetRef.current;
    if (!target) {
      return;
    }
    if (target === "alert" && notice) {
      alertRef.current?.focus({ preventScroll: true });
      focusTargetRef.current = null;
      return;
    }
    if (target === "heading" && !catalogLoading && !catalogError) {
      stepHeadingRef.current?.focus({ preventScroll: true });
      focusTargetRef.current = null;
    }
  }, [step, catalogLoading, catalogError, notice]);

  const serviceIdsKey = serviceIds.join(",");

  useEffect(() => {
    const primaryServiceId = serviceIds[0];
    if (!shouldFetchAvailability(step, barberId, serviceIds, date) || !primaryServiceId) {
      return;
    }

    const requestId = ++availabilityRequestRef.current;
    const controller = new AbortController();
    setSlots([]);
    setSlotsError(null);
    setSlotsLoading(true);

    api
      .availability(barberId, primaryServiceId, date, serviceIds, controller.signal)
      .then((result) => {
        if (requestId !== availabilityRequestRef.current) {
          return;
        }
        setSlots(result.slots);
        setSelected((current) =>
          current && result.slots.some((slot) => slot.startsAt === current) ? current : "",
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        if (requestId !== availabilityRequestRef.current) {
          return;
        }
        const failed = availabilityErrorState(error);
        setSlots(failed.slots);
        setSelected(failed.selected);
        setSlotsError(failed.error);
      })
      .finally(() => {
        if (requestId === availabilityRequestRef.current) {
          setSlotsLoading(false);
        }
      });

    return () => {
      availabilityRequestRef.current += 1;
      controller.abort();
    };
  }, [step, barberId, serviceIdsKey, date, availabilityRetry]);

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

  const atServiceLimit = selectedServices.length >= MAX_BOOKING_SERVICES;

  function clearSlotSelection() {
    setSelected("");
    setSlots([]);
    setSlotsError(null);
    idempotencyRef.current = null;
  }

  function toggleService(id: string) {
    const next = toggleServiceSelection(serviceIds, id, MAX_BOOKING_SERVICES);
    setServiceLimitHit(next.hitLimit);
    if (next.hitLimit) {
      return;
    }
    setServiceIds(next.serviceIds);
    clearSlotSelection();
  }
  const visibleDays = useMemo(
    () => buildBookingDays(windowStart, maxDate, 7),
    [windowStart, maxDate],
  );
  const groupedSlotBlocks = useMemo(() => groupSlotsByTimeBlocks(slots), [slots]);
  const orderedSlots = useMemo(
    () => [
      ...groupedSlotBlocks.morning.flatMap((block) => block.items),
      ...groupedSlotBlocks.afternoon.flatMap((block) => block.items),
    ],
    [groupedSlotBlocks],
  );
  const slotIndexByStart = useMemo(
    () => new Map(orderedSlots.map((slot, index) => [slot.startsAt, index])),
    [orderedSlots],
  );
  const selectedDayIndex = visibleDays.findIndex((day) => day.date === date);
  const selectedSlotIndex = orderedSlots.findIndex((slot) => slot.startsAt === selected);

  const canPrevWeek = windowStart > today;
  const nextWindowStart = shiftBusinessDate(windowStart, 7);
  const canNextWeek = nextWindowStart <= maxDate;

  function scrollToTopSafe() {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  function selectDate(nextDate: string) {
    setDateInputError(null);
    if (nextDate === date) {
      return;
    }
    setDate(nextDate);
    if (nextDate < windowStart || nextDate > shiftBusinessDate(windowStart, 6)) {
      setWindowStart(windowStartForDate(nextDate, today, maxDate, 7));
    }
    clearSlotSelection();
  }

  function shiftWeek(delta: number) {
    setDateInputError(null);
    const next = shiftBookingWeek(windowStart, date, delta, today, maxDate);
    setWindowStart(next.windowStart);
    if (next.date !== date) {
      setDate(next.date);
      clearSlotSelection();
    }
  }

  function handleDateInput(value: string) {
    if (!value) {
      setDateInputError("Selecciona una fecha válida dentro del rango disponible.");
      return;
    }
    if (value < today || value > maxDate) {
      setDateInputError(
        `Elige una fecha entre ${formatLongBusinessDate(today)} y ${formatLongBusinessDate(maxDate)}.`,
      );
      return;
    }
    setDateInputError(null);
    selectDate(value);
    setShowDatePicker(false);
  }

  function handleBarberKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = nextRadioIndex(index, event.key, barbers.length);
    if (nextIndex === null) {
      return;
    }
    const nextBarber = barbers[nextIndex];
    if (!nextBarber) {
      return;
    }
    event.preventDefault();
    if (nextBarber.id !== barberId) {
      setBarberId(nextBarber.id);
      clearSlotSelection();
    }
    barberRadioRefs.current[nextIndex]?.focus();
  }

  function handleDayKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = nextRadioIndex(index, event.key, visibleDays.length);
    if (nextIndex === null) {
      return;
    }
    const nextDay = visibleDays[nextIndex];
    if (!nextDay) {
      return;
    }
    event.preventDefault();
    selectDate(nextDay.date);
    dayRadioRefs.current[nextIndex]?.focus();
  }

  function handleSlotKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = nextRadioIndex(index, event.key, orderedSlots.length);
    if (nextIndex === null) {
      return;
    }
    const nextSlot = orderedSlots[nextIndex];
    if (!nextSlot) {
      return;
    }
    event.preventDefault();
    setSelected(nextSlot.startsAt);
    slotRadioRefs.current[nextIndex]?.focus();
  }

  function goToStep(next: 1 | 2 | 3 | 4) {
    setNotice(null);
    setShowDatePicker(false);
    setDateInputError(null);
    focusTargetRef.current = "heading";
    setStep(next);
    scrollToTopSafe();
  }

  async function reserve() {
    if (!selected || !selectedBarber || !selectedService || busy) {
      return;
    }
    setBusy(true);
    setNotice(null);
    const fingerprint = `${barberId}|${serviceIdsKey}|${selected}`;

    try {
      const attempt = resolveIdempotencyAttempt(idempotencyRef.current, fingerprint);
      idempotencyRef.current = attempt;

      const response = await api.createAppointment(
        {
          barberId,
          serviceId: selectedService.id,
          serviceIds: serviceIds.length > 1 ? serviceIds : undefined,
          startsAt: selected,
        },
        attempt.key,
      );
      idempotencyRef.current = null;
      setConfirmed({
        appointment: response.appointment,
        barberName: selectedBarber.name,
        barberIndex: selectedBarberIndex,
        serviceName: response.appointment.serviceName || selectedService.name,
        durationMin: response.appointment.durationMin,
        priceCents: response.appointment.priceCents,
      });
      focusTargetRef.current = "heading";
      setStep("confirmed");
      setSelected("");
      scrollToTopSafe();
      onBooked();
    } catch (error) {
      if (!shouldKeepIdempotencyKey(error)) {
        idempotencyRef.current = null;
      }

      if (isMissingResourceError(error)) {
        const previousBarberId = barberId;
        const previousServiceIds = serviceIds;
        clearSlotSelection();
        const refreshedCatalog = await loadCatalog({ preserveSelection: true });
        if (!refreshedCatalog) {
          // P-08: evita apilar una segunda alerta sobre `catalogError` (ya incluye Reintentar).
          setNotice(null);
          scrollToTopSafe();
          return;
        }
        const transition = resolveMissingResourceTransition(
          refreshedCatalog,
          previousBarberId,
          previousServiceIds,
        );
        setBarberId(transition.barberId);
        setServiceIds(transition.serviceIds);
        setServiceLimitHit(false);
        setStep(transition.step);
        if (transition.retryAvailability) {
          setAvailabilityRetry((current) => current + 1);
        }
        focusTargetRef.current = "alert";
        setNotice({
          kind: "error",
          text: "El barbero o uno de los servicios ya no está disponible. Actualizamos el catálogo para que elijas de nuevo.",
        });
        scrollToTopSafe();
        return;
      }

      focusTargetRef.current = "alert";
      setNotice({ kind: "error", text: errorMessage(error, "No se pudo reservar", "reserve") });
      scrollToTopSafe();
      // M-02: ante conflicto de slot, refresca disponibilidad y vuelve al Paso 3.
      if (error instanceof ApiClientError && error.code === "SLOT_UNAVAILABLE") {
        setSelected("");
        setStep(3);
        setSlots([]);
        setSlotsError(null);
        setAvailabilityRetry((current) => current + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    const currentToday = toBusinessDate(new Date());
    setToday(currentToday);
    setConfirmed(null);
    setCopyState("idle");
    setBarberId("");
    setServiceIds([]);
    setServiceLimitHit(false);
    setWindowStart(currentToday);
    setDate(currentToday);
    setDateInputError(null);
    clearSlotSelection();
    goToStep(1);
  }

  async function copyBookingSummary(text: string) {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopyState("error");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  function downloadAppointmentIcs(params: Parameters<typeof buildAppointmentIcs>[0]) {
    if (typeof document === "undefined" || typeof URL === "undefined") {
      return;
    }
    const ics = buildAppointmentIcs(params);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const businessDate = toBusinessDate(new Date(params.startsAt));
    link.href = url;
    link.download = `cita-barberia-${businessDate}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // P-07: diferir revokeObjectURL para no vaciar la descarga en Safari/iOS y Firefox.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- Pantalla de confirmación tipo pase/ticket (Lovable) ----
  if (step === "confirmed" && confirmed) {
    const referenceCode = shortAppointmentCode(confirmed.appointment.id);
    const summaryParams = {
      clientName,
      barberName: confirmed.barberName,
      serviceName: confirmed.serviceName,
      durationMin: confirmed.durationMin,
      priceCents: confirmed.priceCents,
      startsAt: confirmed.appointment.startsAt,
      shopName: shop.shopName,
      shopAddress: shop.shopAddress,
      referenceCode,
    };
    const summaryText = formatBookingSummaryText(summaryParams);
    const whatsappSummaryUrl = buildWhatsAppBookingUrl(shop, summaryParams);

    return (
      <div className="min-h-[calc(100vh-3.9375rem)]">
        <main className="motion-step mx-auto w-full max-w-md px-4 pb-12 pt-8">
          <div className="text-center">
            <span className="motion-pop mx-auto grid size-14 -rotate-6 place-items-center rounded-2xl bg-brand-blue text-brand-white shadow-[var(--shadow-cta)]">
              <Check className="size-7" strokeWidth={3} aria-hidden="true" />
            </span>
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="titular mt-5 text-4xl text-brand-ink outline-none"
            >
              {`¡Listo, ${firstNameOf(clientName)}!`}
            </h2>
            <p className="mt-2 text-sm text-brand-ink/70">
              {whatsappSummaryUrl
                ? "Tu cita quedó agendada. Envíate el resumen por WhatsApp o guárdalo en tu calendario."
                : "Tu cita quedó agendada. Copia el resumen o agrégala a tu calendario para tenerla a mano."}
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
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge variant="blue">
                    <span className="size-1.5 rounded-full bg-brand-blue" aria-hidden="true" />
                    Confirmada
                  </Badge>
                  <span className="text-xs font-bold tabular-nums text-brand-ink/65">
                    {`Ref. #${referenceCode}`}
                  </span>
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

            <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-4 p-5 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs text-brand-ink/60">Barbero</dt>
                <dd className="m-0 mt-0.5 break-words font-bold text-brand-ink">
                  {confirmed.barberName}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-brand-ink/60">Servicio</dt>
                <dd className="m-0 mt-0.5 break-words font-bold text-brand-ink">
                  {confirmed.serviceName}
                </dd>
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

            <div className="space-y-1.5 border-t border-brand-border bg-brand-surface px-5 py-3 text-xs text-brand-ink/75">
              {shop.shopAddress && (
                <p className="m-0 flex items-center gap-2">
                  <MapPin className="size-3.5 shrink-0 text-brand-red" aria-hidden="true" />
                  <span>{shop.shopAddress}</span>
                </p>
              )}
              <p className="m-0">
                Pago en el local. Puedes cancelar sin costo hasta 4 h antes desde Mis citas.
              </p>
            </div>
          </article>

          <div className="mt-6 space-y-2">
            {whatsappSummaryUrl && (
              <a
                href={whatsappSummaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`tactile-press cta-shine flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-brand-blue px-5 text-base font-extrabold text-brand-white no-underline shadow-[var(--shadow-cta)] hover:bg-brand-blue-dark ${FOCUS_RING}`}
              >
                <MessageCircle className="size-5" aria-hidden="true" />
                <span>Enviar resumen por WhatsApp</span>
                <span className="sr-only"> (se abre en una nueva pestaña)</span>
              </a>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => void copyBookingSummary(summaryText)}
                className="min-h-11"
              >
                {copyState === "copied" ? (
                  <Check className="size-4 text-brand-blue" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                <span>{copyState === "copied" ? "Copiado" : "Copiar resumen"}</span>
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() =>
                  downloadAppointmentIcs({
                    ...summaryParams,
                    appointmentId: confirmed.appointment.id,
                  })
                }
                className="min-h-11"
              >
                <CalendarPlus className="size-4" aria-hidden="true" />
                <span>Calendario</span>
              </Button>
            </div>
            <p className="sr-only" aria-live="polite">
              {copyState === "copied"
                ? "Resumen de la cita copiado al portapapeles."
                : copyState === "error"
                  ? "No se pudo copiar el resumen automáticamente."
                  : ""}
            </p>
            {copyState === "error" && (
              <p role="alert" className="m-0 text-center text-xs font-medium text-brand-red-dark">
                No se pudo copiar automáticamente. Usa «Calendario» o revisa Mis citas.
              </p>
            )}
            {onGoToAppointments && (
              <button
                type="button"
                onClick={onGoToAppointments}
                className={`tactile-press flex h-12 w-full cursor-pointer items-center justify-center rounded-xl border-0 text-sm font-bold ${FOCUS_RING} ${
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
    activeStep === 1 && selectedBarber ? (
      <p className="m-0 mb-2 min-h-4 text-center text-xs text-brand-ink/65">
        {`Con ${selectedBarber.name}`}
      </p>
    ) : activeStep === 2 ? (
      selectedService ? (
        <div className="mb-2 flex min-h-4 items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate text-left text-brand-ink/70">
            {selectedService.name}
          </span>
          <span className="shrink-0 font-bold tabular-nums text-brand-blue">
            {`${totalDurationMin} min · ${formatMoney(selectedService.priceCents)}`}
          </span>
        </div>
      ) : (
        <p className="m-0 mb-2 min-h-4 text-center text-xs text-brand-ink/65">
          Selecciona al menos un servicio para continuar
        </p>
      )
    ) : activeStep === 3 && selected ? (
      <div className="mb-2 flex min-h-4 items-center justify-center gap-1.5 text-xs">
        <span className="min-w-0 truncate text-brand-ink/65 first-letter:uppercase">
          {formatLongBusinessDate(selected)}
        </span>
        <span aria-hidden="true" className="shrink-0 text-brand-ink/50">
          ·
        </span>
        <span className="shrink-0 font-bold tabular-nums text-brand-ink">
          {formatTime(selected)}
        </span>
      </div>
    ) : activeStep === 4 ? (
      <p className="m-0 mb-2 min-h-4 text-center text-xs text-brand-ink/65">
        Podrás cancelar sin costo hasta 4 h antes desde Mis citas.
      </p>
    ) : (
      <div className="mb-2 min-h-4" aria-hidden="true" />
    );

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
      <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 pb-44 pt-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:pb-12 lg:pt-8">
        <div className="mx-auto w-full max-w-xl lg:mx-0">
          {/* Progreso compacto en 1 fila (Lovable) */}
          <div className="flex items-center gap-3">
            {activeStep > 1 && (
              <button
                type="button"
                onClick={() => goToStep((activeStep - 1) as 1 | 2 | 3)}
                aria-label="Paso anterior"
                className={`tactile-press -ml-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-brand-ink hover:bg-brand-surface ${FOCUS_RING}`}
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
                    index + 1 <= activeStep ? "bg-brand-blue" : "bg-brand-ink/45"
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
                  {activeStep === 3 && selectedService ? (
                    <>
                      <p className="m-0 truncate text-xs text-brand-ink/65">
                        {`${selectedBarber.name} · ${selectedService.durationMin} min`}
                      </p>
                      <p className="titular m-0 line-clamp-2 text-base leading-snug text-brand-ink">
                        {selectedService.name}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="m-0 text-xs text-brand-ink/65">Tu barbero</p>
                      <p className="titular m-0 truncate text-lg text-brand-ink">
                        {selectedBarber.name}
                      </p>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label={activeStep === 3 ? "Cambiar servicios" : "Cambiar barbero"}
                onClick={() => goToStep(activeStep === 3 ? 2 : 1)}
                className={`min-h-11 min-w-11 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border-0 bg-transparent px-3 text-sm font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
              >
                {activeStep === 3 ? "Cambiar servicio" : "Cambiar"}
              </button>
            </div>
          )}

          {notice && (
            <div ref={alertRef} tabIndex={-1} className="mt-4 rounded-lg outline-none">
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
          ) : catalogError ? (
            <section className="mt-6 space-y-3">
              <Alert variant="error" title="No pudimos cargar el catálogo">
                {catalogError}
              </Alert>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void loadCatalog()}>
                  Reintentar
                </Button>
              </div>
            </section>
          ) : (
            <div key={step} className="motion-step">
              {/* PASO 1: Barbero */}
              {step === 1 && (
                <section className="mt-6">
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
                  >
                    Elige tu barbero
                  </h2>
                  <p className="m-0 mt-2 text-sm text-brand-ink/65">
                    Selecciona con quién deseas atenderte en los próximos 30 días.
                  </p>

                  {barbers.length === 0 ? (
                    <div className="mt-5 space-y-3 rounded-2xl border border-dashed border-brand-border bg-brand-surface p-6 text-center">
                      <p className="m-0 text-sm font-bold text-brand-ink">
                        No hay barberos disponibles en este momento.
                      </p>
                      <p className="m-0 text-xs text-brand-ink/70">
                        Intenta recargar en unos segundos o consulta por WhatsApp si está activo.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <Button variant="secondary" size="sm" onClick={() => void loadCatalog()}>
                          Actualizar barberos
                        </Button>
                      </div>
                    </div>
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
                            ref={(el) => {
                              barberRadioRefs.current[index] = el;
                            }}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            tabIndex={rovingTabIndex(index, selectedBarberIndex)}
                            onKeyDown={(event) => handleBarberKeyDown(event, index)}
                            onClick={() => {
                              if (barber.id !== barberId) {
                                setBarberId(barber.id);
                                clearSlotSelection();
                              }
                            }}
                            className={`${bookingCardClasses(active)} group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-3`}
                          >
                            <span
                              className={`size-20 shrink-0 overflow-hidden rounded-xl border transition-colors ${
                                active ? "border-brand-blue" : "border-brand-border"
                              }`}
                            >
                              <BarberAvatar
                                name={barber.name}
                                index={index}
                                loading="eager"
                                className="size-full rounded-none transition-transform duration-300 group-hover:scale-105"
                                fallbackClassName={`text-2xl font-black italic ${
                                  active
                                    ? "bg-brand-blue text-brand-white"
                                    : "bg-brand-ink text-brand-white"
                                }`}
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="titular block truncate pr-1 text-2xl text-brand-ink">
                                {barber.name}
                              </span>
                              <span
                                className={`mt-1 block text-xs font-semibold ${
                                  active ? "text-brand-blue" : "text-brand-ink/60"
                                }`}
                              >
                                {active ? "Seleccionado" : "Ver horarios"}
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
                      className={`tactile-press mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-surface px-4 text-sm font-semibold text-brand-ink no-underline hover:bg-brand-white ${FOCUS_RING}`}
                    >
                      <MessageCircle className="size-4 text-brand-blue" aria-hidden="true" />
                      <span>Ayuda por WhatsApp</span>
                      <span className="sr-only"> (se abre en una nueva pestaña)</span>
                    </a>
                  )}
                </section>
              )}

              {/* PASO 2: Servicios (multi-selección) */}
              {step === 2 && (
                <section className="mt-6">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h2
                        ref={stepHeadingRef}
                        tabIndex={-1}
                        className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
                      >
                        Elige tus servicios
                      </h2>
                      <p className="m-0 mt-1.5 text-sm text-brand-ink/65">
                        Puedes seleccionar uno o varios arreglos para tu misma visita.
                      </p>
                    </div>
                    {selectedServices.length > 0 && (
                      <Badge variant="dark" className="tabular-nums">
                        {`${selectedServices.length}/${MAX_BOOKING_SERVICES} selec.`}
                      </Badge>
                    )}
                  </div>
                  <p className="sr-only" aria-live="polite">
                    {selectedServices.length === 0
                      ? "Ningún servicio seleccionado."
                      : `${selectedServices.length} ${selectedServices.length === 1 ? "servicio seleccionado" : "servicios seleccionados"}, ${totalDurationMin} minutos, ${formatMoney(totalPriceCents)}.`}
                  </p>

                  {atServiceLimit && (
                    <p
                      role="status"
                      aria-live="polite"
                      className={`m-0 mt-3 rounded-xl border border-brand-blue/30 bg-brand-blue/5 px-3 py-2 text-xs font-semibold text-brand-blue-dark ${
                        serviceLimitHit ? "ring-1 ring-brand-blue/30" : ""
                      }`}
                    >
                      {serviceLimitHit
                        ? `Ya alcanzaste el máximo de ${MAX_BOOKING_SERVICES} servicios por visita. Desmarca uno para agregar otro.`
                        : `Máximo ${MAX_BOOKING_SERVICES} servicios por visita. Puedes desmarcar uno para cambiarlo.`}
                    </p>
                  )}

                  {services.length === 0 ? (
                    <div className="mt-5 space-y-3 rounded-2xl border border-dashed border-brand-border bg-brand-surface p-6 text-center">
                      <p className="m-0 text-sm font-bold text-brand-ink">
                        No hay servicios activos disponibles.
                      </p>
                      <p className="m-0 text-xs text-brand-ink/70">
                        Actualiza el catálogo o vuelve para cambiar de barbero.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <Button variant="secondary" size="sm" onClick={() => void loadCatalog()}>
                          Actualizar servicios
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => goToStep(1)}>
                          Cambiar barbero
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="stagger-list mt-5 grid gap-3"
                      role="group"
                      aria-label="Servicios"
                    >
                      {services.map((service) => {
                        const active = serviceIds.includes(service.id);
                        const blocked = atServiceLimit && !active;
                        return (
                          <button
                            key={service.id}
                            type="button"
                            role="checkbox"
                            aria-checked={active}
                            aria-disabled={blocked || undefined}
                            onClick={() => toggleService(service.id)}
                            className={`${bookingCardClasses(active, blocked)} grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-3 p-4`}
                          >
                            <SelectionCheck active={active} disabled={blocked} />
                            <ServiceIcon name={service.name} active={active} disabled={blocked} />
                            <span className="min-w-0">
                              <span
                                className={`line-clamp-2 block text-base font-extrabold uppercase leading-snug tracking-tight ${
                                  blocked ? "text-brand-ink/70" : "text-brand-ink"
                                }`}
                              >
                                {service.name}
                              </span>
                              <span
                                className={`mt-0.5 block text-xs tabular-nums ${
                                  blocked ? "text-brand-ink/65" : "text-brand-ink/60"
                                }`}
                              >
                                {`${service.durationMin} min de atención`}
                              </span>
                            </span>
                            <span className="shrink-0 text-right tabular-nums">
                              <span
                                className={`block text-xl font-black italic ${
                                  active
                                    ? "text-brand-blue"
                                    : blocked
                                      ? "text-brand-ink/70"
                                      : "text-brand-ink"
                                }`}
                              >
                                {formatMoney(service.priceCents)}
                              </span>
                              <span
                                className={`block text-xs ${
                                  blocked ? "text-brand-ink/65" : "text-brand-ink/60"
                                }`}
                              >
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
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
                  >
                    ¿Cuándo vienes?
                  </h2>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="m-0 text-xs font-black italic uppercase tracking-wide text-brand-blue">
                      {formatVisibleDaysMonthLabel(visibleDays)}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-expanded={showDatePicker}
                        aria-controls="booking-exact-date"
                        onClick={() => {
                          setDateInputError(null);
                          setShowDatePicker((current) => !current);
                        }}
                        className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${FOCUS_RING} ${
                          showDatePicker
                            ? "border-brand-blue bg-brand-blue/10 text-brand-blue-dark"
                            : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-ink/50"
                        }`}
                      >
                        <Calendar className="size-4 shrink-0" aria-hidden="true" />
                        <span>Otra fecha</span>
                      </button>
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label="Semana anterior"
                        disabled={!canPrevWeek}
                        onClick={() => shiftWeek(-7)}
                      >
                        ‹
                      </Button>
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label="Semana siguiente"
                        disabled={!canNextWeek}
                        onClick={() => shiftWeek(7)}
                      >
                        ›
                      </Button>
                    </div>
                  </div>

                  {showDatePicker && (
                    <div className="mt-3 space-y-2 rounded-xl border border-brand-border bg-brand-white p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="booking-exact-date"
                          className="text-xs font-semibold text-brand-ink"
                        >
                          Elegir fecha exacta
                        </label>
                        <input
                          id="booking-exact-date"
                          type="date"
                          value={date}
                          min={today}
                          max={maxDate}
                          aria-invalid={dateInputError !== null || undefined}
                          aria-describedby={dateInputError ? "booking-exact-date-error" : undefined}
                          onChange={(event) => handleDateInput(event.target.value)}
                          className={`min-h-11 flex-1 rounded-lg border border-brand-ink/45 bg-brand-surface px-3 text-sm text-brand-ink ${FOCUS_RING}`}
                        />
                      </div>
                      {dateInputError && (
                        <p
                          id="booking-exact-date-error"
                          role="alert"
                          className="m-0 text-xs font-medium text-brand-red-dark"
                        >
                          {dateInputError}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Tira horizontal de días (56×72px) con pista sutil de scroll */}
                  <div className="relative -mx-4 mt-2.5">
                    <div
                      className={`flex gap-2 overflow-x-auto px-4 pb-2 ${
                        visibleDays.length > 4 ? "pr-10" : ""
                      }`}
                      role="radiogroup"
                      aria-label="Día"
                    >
                      {visibleDays.map((day, index) => {
                        const active = day.date === date;
                        return (
                          <button
                            key={day.date}
                            ref={(el) => {
                              dayRadioRefs.current[index] = el;
                            }}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            tabIndex={rovingTabIndex(index, selectedDayIndex)}
                            aria-label={formatLongBusinessDate(day.date)}
                            onKeyDown={(event) => handleDayKeyDown(event, index)}
                            onClick={() => selectDate(day.date)}
                            className={`selectable-tile relative grid h-[72px] w-14 shrink-0 cursor-pointer place-content-center rounded-xl border text-center ${FOCUS_RING} ${
                              active
                                ? "border-brand-blue bg-brand-blue text-brand-white shadow-[var(--shadow-cta)] ring-2 ring-brand-blue/35 ring-offset-1"
                                : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-ink/50"
                            }`}
                          >
                            {active && (
                              <Check
                                className="absolute right-1 top-1 size-3"
                                strokeWidth={3}
                                aria-hidden="true"
                              />
                            )}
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
                    {visibleDays.length > 4 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-brand-surface to-transparent"
                      />
                    )}
                  </div>

                  <p className="m-0 mt-1 text-xs text-brand-ink/60">
                    Elige una hora y pulsa Continuar para revisar tu resumen antes de confirmar.
                  </p>
                  <p className="sr-only" aria-live="polite">
                    {!slotsLoading && !slotsError
                      ? slots.length === 0
                        ? "No hay horarios disponibles para esa fecha."
                        : `${slots.length} ${slots.length === 1 ? "horario disponible" : "horarios disponibles"}.`
                      : ""}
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
                  ) : slotsError ? (
                    <div className="mt-6 space-y-3">
                      <Alert variant="error" title="No pudimos cargar los horarios">
                        {slotsError}
                      </Alert>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setAvailabilityRetry((current) => current + 1)}
                        >
                          Reintentar
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => goToStep(2)}>
                          Cambiar servicios
                        </Button>
                      </div>
                    </div>
                  ) : slots.length === 0 ? (
                    <div className="mt-6 space-y-3 rounded-xl border border-dashed border-brand-border bg-brand-surface p-5 text-center">
                      <p className="m-0 text-sm font-bold text-brand-ink">
                        No hay horarios disponibles para esa fecha.
                      </p>
                      <p className="m-0 text-xs text-brand-ink/70">
                        Prueba con el siguiente día, vuelve a hoy o ajusta tu selección.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        {shiftBusinessDate(date, 1) <= maxDate && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => selectDate(shiftBusinessDate(date, 1))}
                          >
                            Ver día siguiente
                          </Button>
                        )}
                        {date !== today && (
                          <Button variant="secondary" size="sm" onClick={() => selectDate(today)}>
                            Ir a Hoy
                          </Button>
                        )}
                        {selectedServices.length > 1 && (
                          <Button variant="secondary" size="sm" onClick={() => goToStep(2)}>
                            Quitar un servicio
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => goToStep(1)}>
                          Cambiar barbero
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div role="radiogroup" aria-label="Horarios disponibles">
                      {(
                        [
                          {
                            id: "slots-morning",
                            title: "MAÑANA",
                            blocks: groupedSlotBlocks.morning,
                          },
                          {
                            id: "slots-afternoon",
                            title: "TARDE",
                            blocks: groupedSlotBlocks.afternoon,
                          },
                        ] as const
                      )
                        .filter((period) => period.blocks.length > 0)
                        .map((period) => (
                          <div
                            key={period.title}
                            role="group"
                            aria-labelledby={period.id}
                            className="mt-6"
                          >
                            <h3
                              id={period.id}
                              className="m-0 flex items-center gap-2 text-xs font-black italic tracking-wider text-brand-ink"
                            >
                              <span className="h-0.5 w-4 bg-brand-red" aria-hidden="true" />
                              <span>{period.title}</span>
                            </h3>
                            <div className="mt-3 space-y-4">
                              {period.blocks.map((block) => (
                                <div key={block.key}>
                                  <p className="m-0 mb-2 text-xs font-semibold tabular-nums text-brand-ink/65">
                                    {block.label}
                                  </p>
                                  <div className="stagger-list grid grid-cols-3 gap-2 sm:grid-cols-4">
                                    {block.items.map((slot) => {
                                      const active = selected === slot.startsAt;
                                      const flatIndex = slotIndexByStart.get(slot.startsAt) ?? 0;
                                      return (
                                        <button
                                          key={slot.startsAt}
                                          ref={(el) => {
                                            slotRadioRefs.current[flatIndex] = el;
                                          }}
                                          type="button"
                                          role="radio"
                                          aria-checked={active}
                                          tabIndex={rovingTabIndex(flatIndex, selectedSlotIndex)}
                                          onKeyDown={(event) => handleSlotKeyDown(event, flatIndex)}
                                          onClick={() => setSelected(slot.startsAt)}
                                          className={`selectable-tile flex h-12 cursor-pointer items-center justify-center gap-1 rounded-xl border text-base font-extrabold tabular-nums ${FOCUS_RING} ${
                                            active
                                              ? "border-brand-blue bg-brand-blue text-brand-white shadow-[var(--shadow-cta)] ring-2 ring-brand-blue/35 ring-offset-1"
                                              : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-ink/50"
                                          }`}
                                        >
                                          {active && (
                                            <Check
                                              className="size-3.5 shrink-0"
                                              strokeWidth={3}
                                              aria-hidden="true"
                                            />
                                          )}
                                          <span>{formatTime(slot.startsAt)}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </section>
              )}

              {/* PASO 4: Resumen (cliente desde sesión por regla A8) */}
              {step === 4 &&
                (selectedBarber && selectedService && selected ? (
                  <section className="mt-6">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
                    >
                      Revisa tu cita
                    </h2>
                    <div className="mt-5 overflow-hidden rounded-2xl border border-brand-border bg-brand-white shadow-[var(--shadow-card)]">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 bg-brand-ink p-4 text-brand-white">
                        <div className="min-w-0">
                          <p className="m-0 text-xs opacity-70">Tu barbero</p>
                          <p className="titular m-0 mt-0.5 truncate text-2xl">
                            {selectedBarber.name}
                          </p>
                          <p className="titular m-0 mt-4 text-4xl tabular-nums sm:text-5xl">
                            {formatTime(selected)}
                          </p>
                          <p className="m-0 mt-1 text-xs font-semibold tabular-nums text-brand-white/80">
                            {`${formatTimeRange(selected, selectedService.durationMin)} · ${selectedService.durationMin} min`}
                          </p>
                        </div>
                        <BarberAvatar
                          name={selectedBarber.name}
                          index={selectedBarberIndex}
                          className="size-24 rounded-xl border border-brand-white/15"
                          fallbackClassName="bg-brand-white/10 text-3xl font-black italic text-brand-white"
                        />
                      </div>

                      {/* A-01: <dl> válido HTML5 (cada <div> contiene solo <dt> y <dd>). */}
                      <dl className="m-0 divide-y divide-brand-border px-4 text-sm">
                        <div className="py-2.5">
                          <dt className="text-xs text-brand-ink/60">Barbero</dt>
                          <dd className="m-0 flex items-center justify-between gap-3">
                            <span className="min-w-0 flex-1 font-bold text-brand-ink">
                              {selectedBarber.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => goToStep(1)}
                              aria-label="Cambiar barbero"
                              className={`min-h-11 min-w-11 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent px-3 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
                            >
                              Cambiar
                            </button>
                          </dd>
                        </div>
                        <div className="py-2.5">
                          <dt className="text-xs text-brand-ink/60">Día y hora</dt>
                          <dd className="m-0 flex items-center justify-between gap-3">
                            <span className="min-w-0 flex-1">
                              <span className="block font-bold text-brand-ink first-letter:uppercase">
                                {formatLongBusinessDate(selected)}
                              </span>
                              <span className="block text-xs font-semibold tabular-nums text-brand-ink/70">
                                {formatTimeRange(selected, selectedService.durationMin)}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => goToStep(3)}
                              aria-label="Cambiar fecha y hora"
                              className={`min-h-11 min-w-11 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent px-3 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
                            >
                              Cambiar
                            </button>
                          </dd>
                        </div>
                        <div className="py-2.5">
                          <dt className="text-xs text-brand-ink/60">Servicio</dt>
                          <dd className="m-0 flex items-center justify-between gap-3">
                            <span className="min-w-0 flex-1">
                              <span className="block break-words font-bold text-brand-ink">
                                {selectedService.name}
                              </span>
                              <span className="block text-xs tabular-nums text-brand-ink/70">
                                {`${selectedService.durationMin} min en total`}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => goToStep(2)}
                              aria-label="Cambiar servicios"
                              className={`min-h-11 min-w-11 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent px-3 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
                            >
                              Cambiar
                            </button>
                          </dd>
                        </div>
                        {shop.shopAddress && (
                          <div className="flex items-start justify-between gap-4 py-3">
                            <dt className="shrink-0 text-brand-ink/60">Dirección</dt>
                            <dd className="m-0 flex min-w-0 items-start justify-end gap-1.5 text-right font-semibold text-brand-ink">
                              <MapPin
                                className="mt-0.5 size-3.5 shrink-0 text-brand-red"
                                aria-hidden="true"
                              />
                              <span className="break-words">{shop.shopAddress}</span>
                            </dd>
                          </div>
                        )}
                        <div className="flex justify-between gap-4 py-3">
                          <dt className="shrink-0 text-brand-ink/60">Pago</dt>
                          <dd className="m-0 text-right font-bold text-brand-ink">
                            Pago en el local
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4 py-3">
                          <dt className="shrink-0 text-brand-ink/60">A nombre de</dt>
                          <dd className="m-0 min-w-0 break-words text-right font-bold text-brand-ink">
                            {clientName}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-3">
                          <dt className="shrink-0 font-semibold text-brand-ink">Total</dt>
                          <dd className="m-0 text-xl font-black italic tabular-nums text-brand-blue">
                            {formatMoney(selectedService.priceCents)}
                          </dd>
                        </div>
                      </dl>

                      <p className="m-0 border-t border-brand-border bg-brand-surface px-4 py-3 text-xs text-brand-ink/75">
                        Cancela sin costo hasta 4 h antes desde Mis citas.
                      </p>
                    </div>
                  </section>
                ) : (
                  <section className="mt-6 space-y-3 rounded-2xl border border-dashed border-brand-border bg-brand-surface p-6 text-center">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="titular m-0 text-2xl text-brand-ink outline-none"
                    >
                      Falta completar tu reserva
                    </h2>
                    <p className="m-0 text-sm text-brand-ink/70">
                      Vuelve a revisar tu barbero, servicios y horario para continuar.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => goToStep(!selectedBarber ? 1 : !selectedService ? 2 : 3)}
                        className="min-h-11"
                      >
                        Volver al paso pendiente
                      </Button>
                    </div>
                  </section>
                ))}
            </div>
          )}
        </div>

        {/* Resumen lateral sticky en escritorio con CTA alineado (F15, F23) */}
        <aside className="hidden lg:block" aria-label="Resumen de reserva">
          <div className="sticky top-24 rounded-2xl border border-brand-border bg-brand-surface p-5">
            <h3 className="m-0 text-xs font-black italic uppercase tracking-wider text-brand-ink/65">
              Tu reserva
            </h3>
            <dl className="m-0 mt-3 divide-y divide-brand-border text-sm">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-brand-ink/65">Barbero</dt>
                <dd
                  className={`m-0 min-w-0 break-words text-right font-bold ${
                    selectedBarber ? "text-brand-ink" : "text-brand-ink/60"
                  }`}
                >
                  {selectedBarber?.name ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-brand-ink/65">Servicio</dt>
                <dd
                  className={`m-0 min-w-0 break-words text-right font-bold ${
                    selectedService ? "text-brand-ink" : "text-brand-ink/60"
                  }`}
                >
                  {selectedService?.name ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-brand-ink/65">Día</dt>
                <dd
                  className={`m-0 min-w-0 text-right font-bold first-letter:uppercase ${
                    selected ? "text-brand-ink" : "text-brand-ink/60"
                  }`}
                >
                  {selected ? formatLongBusinessDate(selected) : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-brand-ink/65">Hora</dt>
                <dd
                  className={`m-0 min-w-0 text-right font-bold tabular-nums ${
                    selected ? "text-brand-ink" : "text-brand-ink/60"
                  }`}
                >
                  {selected && selectedService
                    ? formatTimeRange(selected, selectedService.durationMin)
                    : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 pt-3">
                <dt className="shrink-0 font-bold text-brand-ink">Total</dt>
                <dd
                  className={`m-0 text-2xl font-black italic tabular-nums ${
                    selectedService ? "text-brand-blue" : "text-brand-ink/60"
                  }`}
                >
                  {selectedService ? formatMoney(selectedService.priceCents) : "—"}
                </dd>
              </div>
            </dl>
            <div className="mt-5">
              <Button
                variant="primary"
                size="lg"
                shape="xl"
                align="between"
                weight="extrabold"
                elevation="cta"
                fullWidth
                loading={busy}
                disabled={!canContinue || catalogLoading || catalogError !== null}
                onClick={handleContinue}
                className="h-14 italic"
              >
                <span>
                  {step === 4 ? (busy ? "Reservando..." : "Confirmar cita") : "Continuar"}
                </span>
                {!busy && <ArrowRight className="size-5" aria-hidden="true" />}
              </Button>
              {activeStep === 4 && (
                <p className="m-0 mt-2.5 text-center text-xs text-brand-ink/65">
                  Pago en el local · Cancela hasta 4 h antes.
                </p>
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Barra fija inferior solo en móvil/tablet con safe-area-inset-bottom (F23) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-border bg-brand-white/95 backdrop-blur-sm lg:hidden">
        <div className="mx-auto w-full max-w-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2.5">
          {footerHint}
          <Button
            variant="primary"
            size="lg"
            shape="xl"
            align="between"
            weight="extrabold"
            elevation="cta"
            fullWidth
            loading={busy}
            disabled={!canContinue || catalogLoading || catalogError !== null}
            onClick={handleContinue}
            className="h-14 italic"
          >
            <span>{step === 4 ? (busy ? "Reservando..." : "Confirmar cita") : "Continuar"}</span>
            {!busy && <ArrowRight className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      </div>
    </>
  );
}
