import { Calendar, CalendarX2, Check } from "lucide-react";
import { useRef, type KeyboardEvent, type MutableRefObject, type RefObject } from "react";
import type { AvailabilitySlotDto } from "../../../../shared/contracts";
import {
  formatLongBusinessDate,
  formatVisibleDaysMonthLabel,
  type BookingDayOption,
  type GroupedSlotBlocks,
} from "../../booking";
import { Alert, Button, Skeleton } from "../../components/ui";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../components/ui/shadcn/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../components/ui/shadcn/tooltip";
import { formatTime, shiftBusinessDate } from "../../format";
import { CSP_SAFE_CLEAR_PROPS, MOTION_EASE, useEditorialMotion } from "../../motion";
import { FOCUS_RING } from "./shared";

export interface BookingStepScheduleProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  visibleDays: ReadonlyArray<BookingDayOption>;
  date: string;
  today: string;
  maxDate: string;
  selectedDayIndex: number;
  canPrevWeek: boolean;
  canNextWeek: boolean;
  showDatePicker: boolean;
  dateInputError: string | null;
  slots: ReadonlyArray<AvailabilitySlotDto>;
  slotsLoading: boolean;
  slotsError: string | null;
  groupedSlotBlocks: GroupedSlotBlocks;
  slotIndexByStart: Map<string, number>;
  selected: string;
  selectedSlotIndex: number;
  selectedServicesCount: number;
  dayRadioRefs: MutableRefObject<Array<HTMLButtonElement | null>>;
  slotRadioRefs: MutableRefObject<Array<HTMLButtonElement | null>>;
  rovingTabIndex: (index: number, activeIndex: number) => 0 | -1;
  onToggleDatePicker: () => void;
  onDateInput: (value: string) => void;
  onShiftWeek: (delta: number) => void;
  onSelectDate: (date: string) => void;
  onDayKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
  onSelectSlot: (startsAt: string) => void;
  onSlotKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
  onRetryAvailability: () => void;
  onGoToStep: (step: 1 | 2) => void;
}

export function BookingStepSchedule({
  headingRef,
  visibleDays,
  date,
  today,
  maxDate,
  selectedDayIndex,
  canPrevWeek,
  canNextWeek,
  showDatePicker,
  dateInputError,
  slots,
  slotsLoading,
  slotsError,
  groupedSlotBlocks,
  slotIndexByStart,
  selected,
  selectedSlotIndex,
  selectedServicesCount,
  dayRadioRefs,
  slotRadioRefs,
  rovingTabIndex,
  onToggleDatePicker,
  onDateInput,
  onShiftWeek,
  onSelectDate,
  onDayKeyDown,
  onSelectSlot,
  onSlotKeyDown,
  onRetryAvailability,
  onGoToStep,
}: BookingStepScheduleProps) {
  const slotsContainerRef = useRef<HTMLDivElement | null>(null);

  // DC-6: asentamiento instantáneo (160ms) sin cascada por botón para cambiar de día sin retraso.
  useEditorialMotion(
    (gsap) => {
      if (!slotsContainerRef.current) {
        return;
      }
      gsap.from(slotsContainerRef.current, {
        y: 6,
        opacity: 0,
        duration: 0.16,
        ease: MOTION_EASE.snappy,
        clearProps: CSP_SAFE_CLEAR_PROPS,
      });
    },
    {
      scope: slotsContainerRef,
      dependencies: [date, slots.length],
      enabled: !slotsLoading && !slotsError && slots.length > 0,
    },
  );

  return (
    <section className="mt-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
      >
        ¿Cuándo vienes?
      </h2>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-xs font-black italic uppercase tracking-wide text-brand-blue">
          {formatVisibleDaysMonthLabel(visibleDays)}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={showDatePicker}
            aria-controls="booking-exact-date"
            onClick={onToggleDatePicker}
            className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${FOCUS_RING} ${
              showDatePicker
                ? "border-brand-blue bg-brand-blue/10 text-brand-blue-dark"
                : "border-brand-border bg-brand-white text-brand-ink hover:border-brand-ink/50"
            }`}
          >
            <Calendar className="size-4 shrink-0" aria-hidden="true" />
            <span>Otra fecha</span>
          </button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="icon"
                aria-label="Semana anterior"
                disabled={!canPrevWeek}
                onClick={() => onShiftWeek(-7)}
              >
                ‹
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Semana anterior</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="icon"
                aria-label="Semana siguiente"
                disabled={!canNextWeek}
                onClick={() => onShiftWeek(7)}
              >
                ›
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Semana siguiente</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {showDatePicker && (
        <div className="mt-3 space-y-2 rounded-xl border border-brand-border bg-brand-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="booking-exact-date" className="text-xs font-semibold text-brand-ink">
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
              onChange={(event) => onDateInput(event.target.value)}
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

      {/* Tira de días: scroll horizontal en móvil estrecho, rejilla completa de 7 columnas desde sm */}
      <div className="relative -mx-4 mt-2.5 sm:mx-0" data-lenis-prevent="">
        <div
          className={`flex gap-2 overflow-x-auto px-4 pb-2 sm:grid sm:grid-cols-7 sm:overflow-visible sm:px-0 sm:pb-0 ${
            visibleDays.length > 4 ? "pr-10 sm:pr-0" : ""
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
                onKeyDown={(event) => onDayKeyDown(event, index)}
                onClick={() => onSelectDate(day.date)}
                className={`selectable-tile relative grid h-[72px] w-14 shrink-0 cursor-pointer place-content-center rounded-xl border text-center sm:w-full ${FOCUS_RING} ${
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
                <span className="text-[10px] font-bold tracking-wider">{day.weekdayShort}</span>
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
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-brand-surface to-transparent sm:hidden"
          />
        )}
      </div>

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
            <Button variant="secondary" size="sm" onClick={onRetryAvailability}>
              Reintentar
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onGoToStep(2)}>
              Cambiar servicios
            </Button>
          </div>
        </div>
      ) : slots.length === 0 ? (
        <Empty className="mt-6 rounded-2xl border border-dashed border-brand-border bg-brand-surface">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="border border-brand-border bg-brand-white">
              <CalendarX2 />
            </EmptyMedia>
            <EmptyTitle className="font-bold text-brand-ink">
              No hay horarios disponibles para esa fecha.
            </EmptyTitle>
            <EmptyDescription className="text-xs text-brand-ink/70">
              Prueba con el siguiente día, vuelve a hoy o ajusta tu selección.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center gap-2">
            {shiftBusinessDate(date, 1) <= maxDate && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onSelectDate(shiftBusinessDate(date, 1))}
              >
                Ver día siguiente
              </Button>
            )}
            {date !== today && (
              <Button variant="secondary" size="sm" onClick={() => onSelectDate(today)}>
                Ir a Hoy
              </Button>
            )}
            {selectedServicesCount > 1 && (
              <Button variant="secondary" size="sm" onClick={() => onGoToStep(2)}>
                Quitar un servicio
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => onGoToStep(1)}>
              Cambiar barbero
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div ref={slotsContainerRef} role="radiogroup" aria-label="Horarios disponibles">
          {(
            [
              { id: "slots-morning", title: "MAÑANA", blocks: groupedSlotBlocks.morning },
              { id: "slots-afternoon", title: "TARDE", blocks: groupedSlotBlocks.afternoon },
            ] as const
          )
            .filter((period) => period.blocks.length > 0)
            .map((period) => {
              const periodCount = period.blocks.reduce((sum, block) => sum + block.items.length, 0);
              return (
                <div key={period.title} role="group" aria-labelledby={period.id} className="mt-6">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      id={period.id}
                      className="m-0 flex items-center gap-2 text-xs font-black italic tracking-wider text-brand-ink"
                    >
                      <span className="editorial-rule" aria-hidden="true" />
                      <span>{period.title}</span>
                    </h3>
                    <span className="text-[11px] font-bold tabular-nums text-brand-ink/60">
                      {`${periodCount} ${periodCount === 1 ? "turno" : "turnos"}`}
                    </span>
                  </div>
                  <div className="mt-3 space-y-4">
                    {period.blocks.map((block) => (
                      <div key={block.key}>
                        <p className="m-0 mb-2 text-xs font-semibold tabular-nums text-brand-ink/65">
                          {block.label}
                        </p>
                        {/* DC-6 / M-02: sin stagger por botón en rejillas de horarios */}
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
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
                                onKeyDown={(event) => onSlotKeyDown(event, flatIndex)}
                                onClick={() => onSelectSlot(slot.startsAt)}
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
              );
            })}
        </div>
      )}
    </section>
  );
}
