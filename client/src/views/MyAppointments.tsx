import { CalendarDays, CalendarPlus, Check, Copy } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { AppointmentDto, AppointmentStatusDto } from "../../../shared/contracts";
import { api } from "../api";
import {
  canClientCancelAppointment,
  DEFAULT_CANCELLATION_WINDOW_HOURS,
  downloadAppointmentIcs,
  formatBookingSummaryText,
  formatCancellationWindow,
  formatTimeRange,
  getShopConfig,
  shortAppointmentCode,
} from "../booking";
import {
  ActionLink003,
  Alert,
  BarberAvatar,
  Button,
  ConfirmDialog,
  Skeleton,
} from "../components/ui";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../components/ui/shadcn/empty";
import { errorMessage, type Notice } from "../errors";
import { formatDateTime, formatMoney, formatTime, UI_LOCALE, UI_TIME_ZONE } from "../format";
import { CSP_SAFE_CLEAR_PROPS, MOTION_DURATION, MOTION_EASE, useEditorialMotion } from "../motion";

interface MyAppointmentsProps {
  refreshKey: number;
  clientName?: string;
  cancellationWindowHours?: number;
  isActive?: boolean;
  onNewBooking?: () => void;
}

type AppointmentTab = "upcoming" | "past";

const PAGE_LIMIT = 50;

const STATUS_META: Record<
  AppointmentStatusDto,
  { label: string; className: string; dotClass: string }
> = {
  CONFIRMED: {
    label: "Confirmada",
    className: "bg-brand-blue/10 text-brand-blue",
    dotClass: "bg-brand-blue",
  },
  COMPLETED: {
    label: "Completada",
    className: "border border-brand-border bg-brand-surface text-brand-ink/65",
    dotClass: "bg-brand-ink/50",
  },
  CANCELLED: {
    label: "Cancelada",
    className: "bg-brand-red/10 text-brand-red-dark",
    dotClass: "bg-brand-red-dark",
  },
  NO_SHOW: {
    label: "Inasistencia",
    className: "border border-brand-ink/15 bg-brand-white text-brand-ink",
    dotClass: "bg-brand-ink",
  },
};

const monthShortFmt = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  month: "short",
});
const dayNumFmt = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  day: "2-digit",
});
const weekdayShortFmt = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: UI_TIME_ZONE,
  weekday: "short",
});

function calendarParts(iso: string) {
  const date = new Date(iso);
  return {
    month: monthShortFmt.format(date).replace(".", "").toUpperCase(),
    day: dayNumFmt.format(date),
    weekday: weekdayShortFmt.format(date).replace(".", "").toUpperCase(),
  };
}

/** Navegación por teclado WAI-ARIA para los tabs `Próximas` / `Anteriores` (A-03). */
export function nextAppointmentTab(current: AppointmentTab, key: string): AppointmentTab | null {
  if (key === "Home") {
    return "upcoming";
  }
  if (key === "End") {
    return "past";
  }
  if (key === "ArrowRight" || key === "ArrowLeft") {
    return current === "upcoming" ? "past" : "upcoming";
  }
  return null;
}

/** Partición alineada con `GET /api/appointments?scope=upcoming|past` (Fase 1 / P-01). */
export function isUpcomingAppointment(appointment: AppointmentDto, nowMs: number): boolean {
  const endMs = Date.parse(appointment.endsAt);
  const referenceMs = Number.isNaN(endMs) ? Date.parse(appointment.startsAt) : endMs;
  return appointment.status === "CONFIRMED" && referenceMs > nowMs;
}

/** Une páginas sin duplicar citas por `id`, preservando el orden del servidor. */
export function mergeUniqueAppointments(
  existing: ReadonlyArray<AppointmentDto>,
  incoming: ReadonlyArray<AppointmentDto>,
): AppointmentDto[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Vista "Mis citas" adaptada del diseño Lovable (`routes/mis-citas.tsx`):
 * cabecera `.titular` + acciones `Actualizar`/`Nueva`, tabs `Próximas`/`Anteriores`
 * alimentados con `scope`/`order`/`offset` de Fase 1 (P-01) sin pedir catálogos
 * redundantes (P-06), y tarjetas con botón destructivo outline (`ConfirmDialog`).
 */
export function MyAppointments({
  refreshKey,
  clientName = "Cliente",
  cancellationWindowHours = DEFAULT_CANCELLATION_WINDOW_HOURS,
  isActive = true,
  onNewBooking,
}: MyAppointmentsProps) {
  const shop = useMemo(() => getShopConfig(), []);
  const cancellationLabel = formatCancellationWindow(cancellationWindowHours);
  const cancellationWord = cancellationWindowHours === 1 ? "hora" : "horas";
  const [upcoming, setUpcoming] = useState<AppointmentDto[]>([]);
  const [upcomingTotal, setUpcomingTotal] = useState(0);
  const [past, setPast] = useState<AppointmentDto[]>([]);
  const [pastTotal, setPastTotal] = useState(0);
  const [tab, setTab] = useState<AppointmentTab>("upcoming");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pendingCancel, setPendingCancel] = useState<AppointmentDto | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyErrorId, setCopyErrorId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestIdRef = useRef(0);
  const lastLoadedRefreshRef = useRef<number | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const upcomingTabRef = useRef<HTMLButtonElement | null>(null);
  const pastTabRef = useRef<HTMLButtonElement | null>(null);
  const panelScopeRef = useRef<HTMLDivElement | null>(null);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextAppointmentTab(tab, event.key);
    if (!next) {
      return;
    }
    event.preventDefault();
    setTab(next);
    if (next === "upcoming") {
      upcomingTabRef.current?.focus();
    } else {
      pastTabRef.current?.focus();
    }
  }

  const reload = useCallback(async (options?: { silentError?: boolean }): Promise<boolean> => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const [upcomingPage, pastPage] = await Promise.all([
        api.appointments({ scope: "upcoming", order: "asc", limit: PAGE_LIMIT, offset: 0 }),
        api.appointments({ scope: "past", order: "desc", limit: PAGE_LIMIT, offset: 0 }),
      ]);
      if (requestId !== requestIdRef.current) {
        return false;
      }
      setUpcoming(upcomingPage.appointments);
      setUpcomingTotal(upcomingPage.pagination.total);
      setPast(pastPage.appointments);
      setPastTotal(pastPage.pagination.total);
      return true;
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return false;
      }
      setLoadFailed(true);
      if (!options?.silentError) {
        setNotice({
          kind: "error",
          text: errorMessage(error, "No se pudieron cargar tus citas"),
        });
      }
      return false;
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    if (lastLoadedRefreshRef.current === refreshKey) {
      return;
    }
    lastLoadedRefreshRef.current = refreshKey;
    void reload();
  }, [isActive, reload, refreshKey]);

  useEffect(() => {
    return () => {
      // Invalida respuestas tardías y limpia timers al desmontar.
      requestIdRef.current += 1;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function copyAppointmentSummary(appointmentId: string, text: string) {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopyErrorId(appointmentId);
      setCopiedId(null);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopyErrorId(null);
      setCopiedId(appointmentId);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedId((current) => (current === appointmentId ? null : current));
      }, 2500);
    } catch {
      setCopyErrorId(appointmentId);
      setCopiedId(null);
    }
  }

  async function loadMore(targetTab: AppointmentTab) {
    if (loadingMore || loading) {
      return;
    }
    const requestId = requestIdRef.current;
    const isUpcoming = targetTab === "upcoming";
    const currentItems = isUpcoming ? upcoming : past;
    setLoadingMore(true);
    setNotice(null);
    try {
      const page = await api.appointments({
        scope: targetTab,
        order: isUpcoming ? "asc" : "desc",
        limit: PAGE_LIMIT,
        offset: currentItems.length,
      });
      if (requestId !== requestIdRef.current) {
        return;
      }
      if (isUpcoming) {
        setUpcoming((prev) => mergeUniqueAppointments(prev, page.appointments));
        setUpcomingTotal(page.pagination.total);
      } else {
        setPast((prev) => mergeUniqueAppointments(prev, page.appointments));
        setPastTotal(page.pagination.total);
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      setNotice({
        kind: "error",
        text: errorMessage(error, "No se pudieron cargar más citas"),
      });
    } finally {
      setLoadingMore(false);
    }
  }

  async function confirmCancel() {
    if (!pendingCancel || cancelling) {
      return;
    }
    const target = pendingCancel;
    setCancelling(true);
    setNotice(null);
    try {
      await api.cancelAppointment(target.id);
      setPendingCancel(null);

      // P-06: actualiza el estado local tras 200 y aísla `reload()` para que un
      // fallo de red posterior nunca haga parecer que la cancelación falló.
      setUpcoming((prev) => prev.filter((item) => item.id !== target.id));
      setUpcomingTotal((prev) => Math.max(0, prev - 1));
      setPast((prev) =>
        mergeUniqueAppointments([{ ...target, status: "CANCELLED" }], prev).sort(
          (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt),
        ),
      );
      setPastTotal((prev) => prev + 1);

      const refreshed = await reload({ silentError: true });
      setNotice({
        kind: "success",
        text: refreshed
          ? "Cita cancelada correctamente."
          : "Cita cancelada correctamente. Los datos se actualizarán al volver a cargar.",
      });
    } catch (error) {
      setPendingCancel(null);
      setNotice({
        kind: "error",
        text: errorMessage(error, "No se pudo cancelar la cita", "cancel", cancellationWindowHours),
      });
    } finally {
      setCancelling(false);
    }
  }

  const nowMs = Date.now();
  const visible = tab === "upcoming" ? upcoming : past;
  const visibleTotal = tab === "upcoming" ? upcomingTotal : pastTotal;
  const hasMore = visible.length < visibleTotal;

  // Emil Kowalski (`choreograph` Regla 2): en cambios de pestaña de uso frecuente,
  // evitar stagger en cola; entrada simultánea y rápida (180ms) sobre el panel completo.
  useEditorialMotion(
    (gsap) => {
      if (!panelScopeRef.current) {
        return;
      }
      gsap.from(panelScopeRef.current, {
        y: 6,
        opacity: 0,
        duration: MOTION_DURATION.fast,
        ease: MOTION_EASE.snappy,
        overwrite: "auto",
        clearProps: CSP_SAFE_CLEAR_PROPS,
      });
    },
    {
      scope: panelScopeRef,
      dependencies: [tab, isActive],
      enabled: isActive && !loading,
    },
  );

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="titular m-0 text-3xl text-brand-ink sm:text-4xl">Mis citas</h2>
          <p className="m-0 mt-1 text-xs text-brand-ink/65">
            {`Cancelación hasta ${cancellationLabel} antes`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onNewBooking && (
            <button
              type="button"
              onClick={onNewBooking}
              className="tactile-press flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border-0 bg-brand-blue px-4 text-sm font-extrabold italic text-brand-white shadow-[var(--shadow-cta)] hover:bg-brand-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
            >
              <CalendarPlus className="size-4" aria-hidden="true" />
              <span>Nueva</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs segmentados editoriales Próximas / Anteriores */}
      <div
        className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1"
        role="tablist"
        aria-label="Filtrar mis citas"
      >
        <button
          ref={upcomingTabRef}
          id="tab-upcoming"
          type="button"
          role="tab"
          aria-selected={tab === "upcoming"}
          aria-controls="panel-appointments"
          tabIndex={tab === "upcoming" ? 0 : -1}
          onKeyDown={handleTabKeyDown}
          onClick={() => setTab("upcoming")}
          className={`tactile-press flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
            tab === "upcoming"
              ? "bg-brand-ink text-brand-white shadow-[var(--shadow-card)]"
              : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
          }`}
        >
          <span>Próximas</span>
          <span
            className={`rounded-full px-1.5 text-xs tabular-nums ${
              tab === "upcoming"
                ? "bg-brand-white/20 text-brand-white"
                : "bg-brand-blue/10 text-brand-blue"
            }`}
          >
            {upcomingTotal}
          </span>
        </button>
        <button
          ref={pastTabRef}
          id="tab-past"
          type="button"
          role="tab"
          aria-selected={tab === "past"}
          aria-controls="panel-appointments"
          tabIndex={tab === "past" ? 0 : -1}
          onKeyDown={handleTabKeyDown}
          onClick={() => setTab("past")}
          className={`tactile-press flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
            tab === "past"
              ? "bg-brand-ink text-brand-white shadow-[var(--shadow-card)]"
              : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
          }`}
        >
          <span>Anteriores</span>
          <span
            className={`rounded-full px-1.5 text-xs tabular-nums ${
              tab === "past"
                ? "bg-brand-white/20 text-brand-white"
                : "bg-brand-border text-brand-ink/75"
            }`}
          >
            {pastTotal}
          </span>
        </button>
      </div>

      {notice && (
        <div className="mt-4 space-y-2">
          <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
            {notice.text}
          </Alert>
          {loadFailed && (
            <Button
              variant="secondary"
              size="sm"
              loading={loading}
              onClick={() => {
                setNotice(null);
                void reload();
              }}
              className="min-h-11"
            >
              Reintentar
            </Button>
          )}
        </div>
      )}

      <div
        ref={panelScopeRef}
        id="panel-appointments"
        role="tabpanel"
        aria-labelledby={tab === "upcoming" ? "tab-upcoming" : "tab-past"}
        tabIndex={0}
        className="mt-4 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
      >
        {loading && upcoming.length === 0 && past.length === 0 ? (
          <div className="grid gap-3" role="status" aria-live="polite">
            <span className="sr-only">Cargando tus citas...</span>
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
          </div>
        ) : visible.length === 0 ? (
          <Empty className="rounded-2xl border border-dashed border-brand-border bg-brand-surface py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon" className="border border-brand-border bg-brand-white">
                <CalendarDays />
              </EmptyMedia>
              <EmptyTitle className="font-bold text-brand-ink">
                {loadFailed
                  ? "No pudimos mostrar tus citas."
                  : tab === "past"
                    ? "Aún no tienes historial."
                    : "No tienes citas próximas."}
              </EmptyTitle>
              {!loadFailed && (
                <EmptyDescription className="text-xs text-brand-ink/70">
                  {tab === "past"
                    ? "Aquí aparecerán tus citas completadas o canceladas."
                    : "Agenda tu próximo corte en pocos toques con tu barbero favorito."}
                </EmptyDescription>
              )}
            </EmptyHeader>
            {!loadFailed && onNewBooking && tab === "upcoming" && (
              <EmptyContent>
                <ActionLink003
                  onClick={onNewBooking}
                  className="min-h-11 rounded-lg px-3 text-sm font-bold text-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
                >
                  Reservar una cita
                </ActionLink003>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <>
            <ul key={tab} className="m-0 grid list-none gap-3 p-0">
              {visible.map((appointment) => {
                const meta = STATUS_META[appointment.status];
                const barberName = appointment.barberName?.trim() || "Barbero";
                const serviceName = appointment.serviceName?.trim() || "Servicio";
                const cal = calendarParts(appointment.startsAt);
                const active = isUpcomingAppointment(appointment, nowMs);
                const canCancel =
                  active &&
                  canClientCancelAppointment(appointment.startsAt, nowMs, cancellationWindowHours);
                const referenceCode = shortAppointmentCode(appointment.id);
                const timeRange = formatTimeRange(appointment.startsAt, appointment.durationMin);
                const summaryParams = {
                  clientName,
                  barberName,
                  serviceName,
                  durationMin: appointment.durationMin,
                  priceCents: appointment.priceCents,
                  startsAt: appointment.startsAt,
                  shopName: shop.shopName,
                  shopAddress: shop.shopAddress,
                  referenceCode,
                  cancellationWindowHours,
                };
                const cancelClosedId = `cancel-closed-${appointment.id}`;

                return (
                  <li
                    key={appointment.id}
                    data-appt-card=""
                    className={`rounded-2xl border p-4 transition-shadow duration-200 ${
                      active
                        ? "border-brand-border border-l-4 border-l-brand-blue bg-brand-white shadow-[var(--shadow-card)]"
                        : "border-brand-border bg-brand-surface"
                    }`}
                  >
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3.5">
                      {/* Bloque calendario lateral editorial */}
                      <div
                        className={`grid w-14 place-content-center self-start rounded-xl py-2.5 text-center ${
                          active
                            ? "hero-ink-surface text-brand-white"
                            : "border border-brand-border bg-brand-white text-brand-ink/70"
                        }`}
                      >
                        <span className="text-[10px] font-bold tracking-wider">{cal.month}</span>
                        <span className="text-2xl font-black italic leading-none tabular-nums">
                          {cal.day}
                        </span>
                        <span
                          className={`mt-0.5 text-[10px] font-semibold ${
                            active ? "text-brand-white/80" : "text-brand-ink/70"
                          }`}
                        >
                          {cal.weekday}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`titular m-0 text-2xl tabular-nums ${
                              appointment.status === "CANCELLED"
                                ? "text-brand-ink/65 line-through"
                                : "text-brand-ink"
                            }`}
                          >
                            {formatTime(appointment.startsAt)}
                          </p>
                          <span
                            className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${meta.className}`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${meta.dotClass}`}
                              aria-hidden="true"
                            />
                            {meta.label}
                          </span>
                        </div>
                        <p className="m-0 mt-1 line-clamp-2 text-sm font-bold leading-snug text-brand-ink">
                          {serviceName}
                        </p>
                        <p className="m-0 truncate text-xs tabular-nums text-brand-ink/65">
                          {`${timeRange} · ${appointment.durationMin} min · ${formatMoney(appointment.priceCents)}`}
                        </p>
                        <p className="m-0 mt-1 text-xs font-semibold tabular-nums text-brand-ink/65">
                          {`Ref. #${referenceCode}`}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2.5 border-t border-brand-border pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <BarberAvatar
                            barberId={appointment.barberId}
                            name={barberName}
                            className="size-7 rounded-full border border-brand-border"
                            fallbackClassName="bg-brand-ink text-[10px] font-black italic text-brand-white"
                          />
                          <span className="truncate text-sm text-brand-ink/80">
                            {"con "}
                            <span className="font-bold text-brand-ink">{barberName}</span>
                          </span>
                        </div>

                        {/* M-03 / I-03: solo citas próximas CONFIRMED muestran Cancelar; si ya venció la ventana se deshabilita con nota */}
                        {active && (
                          <button
                            type="button"
                            disabled={!canCancel}
                            aria-describedby={!canCancel ? cancelClosedId : undefined}
                            onClick={() => {
                              if (canCancel) {
                                setPendingCancel(appointment);
                              }
                            }}
                            className={`min-h-11 shrink-0 rounded-lg border px-3.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                              canCancel
                                ? "tactile-press cursor-pointer border-brand-red bg-transparent text-brand-red-dark hover:bg-brand-red/10"
                                : "cursor-not-allowed border-brand-border bg-brand-surface text-brand-ink/65"
                            }`}
                          >
                            Cancelar
                          </button>
                        )}
                      </div>

                      {active && !canCancel && (
                        <p
                          id={cancelClosedId}
                          className="m-0 text-xs font-medium text-brand-ink/65"
                        >
                          {`Plazo de cancelación vencido (menos de ${cancellationLabel} antes).`}
                        </p>
                      )}

                      {active && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void copyAppointmentSummary(
                                appointment.id,
                                formatBookingSummaryText(summaryParams),
                              )
                            }
                            className="min-h-11 min-w-[6.75rem]"
                          >
                            {copiedId === appointment.id ? (
                              <Check className="size-4 text-brand-blue" aria-hidden="true" />
                            ) : (
                              <Copy className="size-4" aria-hidden="true" />
                            )}
                            <span>{copiedId === appointment.id ? "Copiado" : "Copiar"}</span>
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              downloadAppointmentIcs({
                                ...summaryParams,
                                appointmentId: appointment.id,
                              })
                            }
                            className="min-h-11"
                          >
                            <CalendarPlus className="size-4" aria-hidden="true" />
                            <span>Calendario (.ics)</span>
                          </Button>
                          <span className="sr-only" aria-live="polite">
                            {copiedId === appointment.id
                              ? "Resumen de la cita copiado al portapapeles."
                              : ""}
                          </span>
                          {copyErrorId === appointment.id && (
                            <p
                              role="alert"
                              className="m-0 w-full text-xs font-medium text-brand-red-dark"
                            >
                              No se pudo copiar automáticamente. Usa «Calendario (.ics)».
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {hasMore && (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="secondary"
                  loading={loadingMore}
                  onClick={() => void loadMore(tab)}
                  className="min-h-11"
                >
                  {`Cargar más (${visibleTotal - visible.length} restantes)`}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={pendingCancel !== null}
        title="¿Cancelar esta cita?"
        description={
          pendingCancel
            ? `${pendingCancel.serviceName?.trim() || "Servicio"} con ${pendingCancel.barberName?.trim() || "Barbero"}, ${formatDateTime(pendingCancel.startsAt)}. El turno quedará libre para otro cliente. Recuerda que solo puedes cancelar hasta ${cancellationWindowHours} ${cancellationWord} antes.`
            : undefined
        }
        confirmLabel="Sí, cancelar"
        cancelLabel="Conservar cita"
        tone="danger"
        busy={cancelling}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setPendingCancel(null)}
      />
    </main>
  );
}
