import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type {
  AvailabilitySlotDto,
  BarberDto,
  PublicConfigResponse,
  ServiceDto,
} from "../../../shared/contracts";
import { api, ApiClientError } from "../api";
import {
  buildBookingDays,
  buildWhatsAppHelpUrl,
  DEFAULT_PUBLIC_CONFIG,
  formatCancellationWindow,
  formatLongBusinessDate,
  formatTimeRange,
  getShopConfig,
  groupSlotsByTimeBlocks,
  MAX_BOOKING_SERVICES,
  shiftBookingWeek,
  windowStartForDate,
} from "../booking";
import { ActionLink000, Alert, BarberAvatar, Button, Skeleton } from "../components/ui";
import { errorMessage, type Notice } from "../errors";
import { formatMoney, formatTime, shiftBusinessDate, toBusinessDate } from "../format";
import {
  CSP_SAFE_CLEAR_PROPS,
  MOTION_DURATION,
  MOTION_EASE,
  scrollToTopSafe,
  useEditorialMotion,
} from "../motion";
import { BookingConfirmedTicket } from "./booking/BookingConfirmedTicket";
import { BookingStepBarber } from "./booking/BookingStepBarber";
import { BookingStepSchedule } from "./booking/BookingStepSchedule";
import { BookingStepServices } from "./booking/BookingStepServices";
import { BookingStepSummary } from "./booking/BookingStepSummary";
import { FOCUS_RING, type ConfirmedBooking } from "./booking/shared";

export type WizardStep = 1 | 2 | 3 | 4 | "confirmed";

export interface IdempotencyAttempt {
  fingerprint: string;
  key: string;
}

export interface BookingProps {
  clientName: string;
  config?: PublicConfigResponse;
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

/**
 * Orquestador del flujo de reserva en 4 pasos + ticket de confirmación (M-01).
 * Preserva: `A8` (cliente desde sesión), `Idempotency-Key` por intento, `M-01`/`M-02`
 * ante 409, sanitización `wa.me`, CSP `style-src 'self'` y compatibilidad Vitest SSR.
 */
export function Booking({
  clientName,
  config = DEFAULT_PUBLIC_CONFIG,
  onBooked,
  onGoToAppointments,
}: BookingProps) {
  const shop = useMemo(() => getShopConfig(), []);
  const helpUrl = useMemo(() => buildWhatsAppHelpUrl(shop), [shop]);
  const horizonDays = config.bookingHorizonDays;
  const cancellationLabel = formatCancellationWindow(config.cancellationWindowHours);

  const [today, setToday] = useState(() => toBusinessDate(new Date()));
  const maxDate = useMemo(() => shiftBusinessDate(today, horizonDays), [today, horizonDays]);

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
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyRequestRef = useRef(0);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);
  const focusTargetRef = useRef<"heading" | "alert" | null>(null);
  const barberRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dayRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const slotRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stepScopeRef = useRef<HTMLDivElement | null>(null);
  const summaryScopeRef = useRef<HTMLElement | null>(null);
  const stepDirectionRef = useRef<1 | -1>(1);
  const hasMountedStepRef = useRef(false);
  const prevPriceRef = useRef(0);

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
      catalogRequestRef.current += 1;
      copyRequestRef.current += 1;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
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

  function selectBarber(nextId: string) {
    if (nextId !== barberId) {
      setBarberId(nextId);
      clearSlotSelection();
    }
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
    selectBarber(nextBarber.id);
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
    const currentNumeric = step === "confirmed" ? 4 : step;
    stepDirectionRef.current = next >= currentNumeric ? 1 : -1;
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
    copyRequestRef.current += 1;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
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
    const requestId = ++copyRequestRef.current;
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopyState("error");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      if (requestId !== copyRequestRef.current) {
        return;
      }
      setCopyState("copied");
      // M-04: restaura automáticamente el estado del botón tras 2.5 s.
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        if (requestId === copyRequestRef.current) {
          setCopyState("idle");
          copyTimerRef.current = null;
        }
      }, 2500);
    } catch {
      if (requestId === copyRequestRef.current) {
        setCopyState("error");
      }
    }
  }

  // Emil Kowalski (`choreograph` Regla 1): una sola entrada por contenedor (`Carry`).
  // El paso entra en la dirección de lectura (avance desde derecha, retroceso desde izquierda)
  // sin doble capa de stagger que obligue al usuario a esperar en cada paso.
  useEditorialMotion(
    (gsap) => {
      const scopeEl = stepScopeRef.current;
      if (!scopeEl) {
        return;
      }
      const isInitial = !hasMountedStepRef.current;
      hasMountedStepRef.current = true;
      const offsetX = isInitial ? 0 : stepDirectionRef.current * 16;
      const offsetY = isInitial ? 8 : 0;

      gsap.from(scopeEl, {
        x: offsetX,
        y: offsetY,
        opacity: 0,
        duration: MOTION_DURATION.base,
        ease: MOTION_EASE.editorial,
        overwrite: "auto",
        clearProps: CSP_SAFE_CLEAR_PROPS,
      });
    },
    {
      scope: stepScopeRef,
      dependencies: [step, catalogLoading],
      enabled: step !== "confirmed" && !catalogLoading && catalogError === null,
    },
  );

  // Pulso táctil corto en el total lateral al sumar/quitar servicios (< 200ms, interrumpible).
  useEditorialMotion(
    (gsap) => {
      if (prevPriceRef.current === totalPriceCents) {
        return;
      }
      prevPriceRef.current = totalPriceCents;
      if (totalPriceCents <= 0) {
        return;
      }
      gsap.fromTo(
        "[data-booking-total]",
        { scale: 1.07, y: -1 },
        {
          scale: 1,
          y: 0,
          duration: MOTION_DURATION.fast,
          ease: MOTION_EASE.pop,
          overwrite: "auto",
          clearProps: CSP_SAFE_CLEAR_PROPS,
        },
      );
    },
    {
      scope: summaryScopeRef,
      dependencies: [totalPriceCents],
      enabled: step !== "confirmed",
    },
  );

  if (step === "confirmed" && confirmed) {
    return (
      <BookingConfirmedTicket
        headingRef={stepHeadingRef}
        clientName={clientName}
        confirmed={confirmed}
        shop={shop}
        cancellationWindowHours={config.cancellationWindowHours}
        cancellationLabel={cancellationLabel}
        copyState={copyState}
        onCopySummary={(text) => void copyBookingSummary(text)}
        onGoToAppointments={onGoToAppointments}
        onStartOver={startOver}
      />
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
      <p className="m-0 mb-2 text-center text-xs text-brand-ink/65">{selectedBarber.name}</p>
    ) : activeStep === 2 && selectedService ? (
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-left text-brand-ink/70">{selectedService.name}</span>
        <span className="shrink-0 font-bold tabular-nums text-brand-blue">
          {`${totalDurationMin} min · ${formatMoney(selectedService.priceCents)}`}
        </span>
      </div>
    ) : activeStep === 3 && selected ? (
      <div className="mb-2 flex items-center justify-center gap-1.5 text-xs">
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
      <p className="m-0 mb-2 text-center text-xs text-brand-ink/65">
        {`Pago en el local · Cancela hasta ${cancellationLabel} antes.`}
      </p>
    ) : null;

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
      <main className="mx-auto grid w-full max-w-5xl gap-7 px-4 pb-32 pt-4 lg:grid-cols-[minmax(0,1fr)_310px] lg:pb-12 lg:pt-6">
        <div className="mx-auto w-full max-w-2xl lg:mx-0">
          {/* Progreso editorial compacto en 1 fila */}
          <div className="flex items-center gap-3">
            {activeStep > 1 && (
              <button
                type="button"
                onClick={() => goToStep((activeStep - 1) as 1 | 2 | 3)}
                aria-label="Paso anterior"
                className={`tactile-press -ml-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-brand-ink hover:bg-brand-white ${FOCUS_RING}`}
              >
                <ArrowLeft className="size-5" aria-hidden="true" />
              </button>
            )}
            <p className="m-0 shrink-0 text-xs font-black italic tracking-wide tabular-nums text-brand-ink">
              {`Paso ${activeStep}/4`}
              <span className="ml-1.5 hidden font-bold not-italic text-brand-ink/60 sm:inline">
                {`· ${STEP_LABELS[activeStep - 1]}`}
              </span>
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
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-l-4 border-brand-border border-l-brand-blue bg-brand-white p-3 shadow-[var(--shadow-card)]">
              <div className="flex min-w-0 items-center gap-3">
                <BarberAvatar
                  barberId={selectedBarber.id}
                  name={selectedBarber.name}
                  className="size-11 rounded-xl border border-brand-border"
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
              <ActionLink000
                aria-label={activeStep === 3 ? "Cambiar servicios" : "Cambiar barbero"}
                onClick={() => goToStep(activeStep === 3 ? 2 : 1)}
                className={`min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
              >
                {activeStep === 3 ? "Cambiar servicio" : "Cambiar"}
              </ActionLink000>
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
            <div ref={stepScopeRef} key={step}>
              {step === 1 && (
                <BookingStepBarber
                  headingRef={stepHeadingRef}
                  barbers={barbers}
                  barberId={barberId}
                  selectedBarberIndex={selectedBarberIndex}
                  helpUrl={helpUrl}
                  radioRefs={barberRadioRefs}
                  cardClasses={bookingCardClasses}
                  rovingTabIndex={rovingTabIndex}
                  onSelectBarber={selectBarber}
                  onKeyDown={handleBarberKeyDown}
                  onReload={() => void loadCatalog()}
                />
              )}

              {step === 2 && (
                <BookingStepServices
                  headingRef={stepHeadingRef}
                  services={services}
                  serviceIds={serviceIds}
                  selectedServices={selectedServices}
                  totalDurationMin={totalDurationMin}
                  totalPriceCents={totalPriceCents}
                  atServiceLimit={atServiceLimit}
                  serviceLimitHit={serviceLimitHit}
                  cardClasses={bookingCardClasses}
                  onToggleService={toggleService}
                  onReload={() => void loadCatalog()}
                  onChangeBarber={() => goToStep(1)}
                />
              )}

              {step === 3 && (
                <BookingStepSchedule
                  headingRef={stepHeadingRef}
                  visibleDays={visibleDays}
                  date={date}
                  today={today}
                  maxDate={maxDate}
                  selectedDayIndex={selectedDayIndex}
                  canPrevWeek={canPrevWeek}
                  canNextWeek={canNextWeek}
                  showDatePicker={showDatePicker}
                  dateInputError={dateInputError}
                  slots={slots}
                  slotsLoading={slotsLoading}
                  slotsError={slotsError}
                  groupedSlotBlocks={groupedSlotBlocks}
                  slotIndexByStart={slotIndexByStart}
                  selected={selected}
                  selectedSlotIndex={selectedSlotIndex}
                  selectedServicesCount={selectedServices.length}
                  dayRadioRefs={dayRadioRefs}
                  slotRadioRefs={slotRadioRefs}
                  rovingTabIndex={rovingTabIndex}
                  onToggleDatePicker={() => {
                    setDateInputError(null);
                    setShowDatePicker((current) => !current);
                  }}
                  onDateInput={handleDateInput}
                  onShiftWeek={shiftWeek}
                  onSelectDate={selectDate}
                  onDayKeyDown={handleDayKeyDown}
                  onSelectSlot={setSelected}
                  onSlotKeyDown={handleSlotKeyDown}
                  onRetryAvailability={() => setAvailabilityRetry((current) => current + 1)}
                  onGoToStep={goToStep}
                />
              )}

              {step === 4 && (
                <BookingStepSummary
                  headingRef={stepHeadingRef}
                  clientName={clientName}
                  selectedBarber={selectedBarber}
                  selectedService={selectedService}
                  selected={selected}
                  shopAddress={shop.shopAddress}
                  onGoToStep={goToStep}
                />
              )}
            </div>
          )}
        </div>

        {/* Panel lateral sticky en escritorio: resumen en pasos 1–3, checkout limpio en paso 4 */}
        <aside ref={summaryScopeRef} className="hidden lg:block" aria-label="Resumen de reserva">
          <div className="sticky top-24 overflow-hidden rounded-2xl border border-brand-border bg-brand-white shadow-[var(--shadow-card)]">
            <div aria-hidden="true" className="barber-stripe h-1 w-full" />
            <div className="hero-ink-surface px-5 py-3.5 text-brand-white">
              <h3 className="m-0 text-xs font-black italic uppercase tracking-wider text-brand-white">
                {activeStep === 4 ? "Confirmar reserva" : "Tu reserva"}
              </h3>
            </div>
            <div className="p-5">
              {activeStep === 4 ? (
                <div className="flex flex-col gap-1 border-b border-brand-border pb-4">
                  <span className="text-xs text-brand-ink/65">Total a pagar en el local</span>
                  <span
                    data-booking-total=""
                    className="text-3xl font-black italic tabular-nums text-brand-blue"
                  >
                    {selectedService ? formatMoney(selectedService.priceCents) : "—"}
                  </span>
                  {selectedService && (
                    <span className="text-xs tabular-nums text-brand-ink/65">
                      {`${selectedServices.length} ${selectedServices.length === 1 ? "servicio" : "servicios"} · ${totalDurationMin} min`}
                    </span>
                  )}
                </div>
              ) : (
                <dl className="m-0 divide-y divide-brand-border text-sm">
                  <div className="flex justify-between gap-4 py-2.5 first:pt-0">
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
                  <div className="flex items-center justify-between gap-4 pt-3.5">
                    <dt className="shrink-0 font-bold text-brand-ink">Total</dt>
                    <dd
                      data-booking-total=""
                      className={`m-0 text-2xl font-black italic tabular-nums ${
                        selectedService ? "text-brand-blue" : "text-brand-ink/60"
                      }`}
                    >
                      {selectedService ? formatMoney(selectedService.priceCents) : "—"}
                    </dd>
                  </div>
                </dl>
              )}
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
                  <p className="m-0 mt-3 text-center text-xs text-brand-ink/65">
                    {`Cancela sin costo hasta ${cancellationLabel} antes desde Mis citas.`}
                  </p>
                )}
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* Barra fija inferior solo en móvil/tablet con safe-area-inset-bottom */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-border bg-brand-white/95 shadow-[0_-10px_26px_-18px_rgb(11_13_18_/_22%)] backdrop-blur-md lg:hidden">
        <div className="mx-auto w-full max-w-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2.5">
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
