import { MapPin } from "lucide-react";
import type { RefObject } from "react";
import type { BarberDto, ServiceDto } from "../../../../shared/contracts";
import { formatLongBusinessDate, formatTimeRange } from "../../booking";
import { ActionLink000, BarberAvatar, Button } from "../../components/ui";
import { formatMoney, formatTime } from "../../format";
import { FOCUS_RING } from "./shared";

export interface BookingStepSummaryProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  clientName: string;
  selectedBarber: BarberDto | null;
  selectedService: ServiceDto | null;
  selected: string;
  shopAddress: string | null;
  onGoToStep: (step: 1 | 2 | 3) => void;
}

export function BookingStepSummary({
  headingRef,
  clientName,
  selectedBarber,
  selectedService,
  selected,
  shopAddress,
  onGoToStep,
}: BookingStepSummaryProps) {
  if (!selectedBarber || !selectedService || !selected) {
    return (
      <section className="mt-4 space-y-3 rounded-2xl border border-dashed border-brand-border bg-brand-surface p-6 text-center">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="titular m-0 text-2xl text-brand-ink outline-none"
        >
          Falta completar tu reserva
        </h2>
        <p className="m-0 text-sm text-brand-ink/70">
          Revisa barbero, servicios y horario para continuar.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Button
            variant="secondary"
            size="md"
            onClick={() => onGoToStep(!selectedBarber ? 1 : !selectedService ? 2 : 3)}
            className="min-h-11"
          >
            Volver al paso pendiente
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
      >
        Revisa tu cita
      </h2>
      <div
        data-booking-item=""
        className="mt-4 overflow-hidden rounded-3xl border border-brand-border bg-brand-white shadow-[var(--shadow-card)]"
      >
        <div aria-hidden="true" className="barber-stripe h-1.5 w-full" />
        <div className="hero-ink-surface grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-5 text-brand-white">
          <div className="min-w-0">
            <p className="m-0 text-xs font-semibold text-brand-white/75 first-letter:uppercase">
              {formatLongBusinessDate(selected)}
            </p>
            <p className="titular m-0 mt-1 text-4xl tabular-nums sm:text-5xl">
              {formatTime(selected)}
            </p>
            <p className="m-0 mt-1.5 text-xs font-semibold tabular-nums text-brand-white/80">
              {`${formatTimeRange(selected, selectedService.durationMin)} · ${selectedService.durationMin} min`}
            </p>
          </div>
          <BarberAvatar
            barberId={selectedBarber.id}
            name={selectedBarber.name}
            className="size-20 rounded-2xl border-2 border-brand-white/20 sm:size-24"
            fallbackClassName="bg-brand-white/10 text-3xl font-black italic text-brand-white"
          />
        </div>

        {/* A-01: <dl> válido HTML5 (cada <div> contiene solo <dt> y <dd>). */}
        <dl className="m-0 divide-y divide-brand-border px-5 text-sm">
          <div className="py-2.5">
            <dt className="text-xs text-brand-ink/60">Barbero</dt>
            <dd className="m-0 flex items-center justify-between gap-3">
              <span className="min-w-0 flex-1 font-bold text-brand-ink">{selectedBarber.name}</span>
              <ActionLink000
                onClick={() => onGoToStep(1)}
                aria-label="Cambiar barbero"
                className={`min-h-11 min-w-11 shrink-0 rounded-lg px-3 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
              >
                Cambiar
              </ActionLink000>
            </dd>
          </div>
          <div className="py-2.5">
            <dt className="text-xs text-brand-ink/60">Servicios</dt>
            <dd className="m-0 flex items-center justify-between gap-3">
              <span className="min-w-0 flex-1 break-words font-bold text-brand-ink">
                {selectedService.name}
              </span>
              <ActionLink000
                onClick={() => onGoToStep(2)}
                aria-label="Cambiar servicios"
                className={`min-h-11 min-w-11 shrink-0 rounded-lg px-3 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
              >
                Cambiar
              </ActionLink000>
            </dd>
          </div>
          <div className="py-2.5">
            <dt className="text-xs text-brand-ink/60">Fecha y hora</dt>
            <dd className="m-0 flex items-center justify-between gap-3">
              <span className="min-w-0 flex-1 font-bold text-brand-ink first-letter:uppercase">
                {formatLongBusinessDate(selected)}
              </span>
              <ActionLink000
                onClick={() => onGoToStep(3)}
                aria-label="Cambiar fecha y hora"
                className={`min-h-11 min-w-11 shrink-0 rounded-lg px-3 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-blue/10 ${FOCUS_RING}`}
              >
                Cambiar
              </ActionLink000>
            </dd>
          </div>
          {shopAddress && (
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="shrink-0 text-brand-ink/60">Dirección</dt>
              <dd className="m-0 flex min-w-0 items-start justify-end gap-1.5 text-right font-semibold text-brand-ink">
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-brand-red" aria-hidden="true" />
                <span className="break-words">{shopAddress}</span>
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-4 py-3">
            <dt className="shrink-0 text-brand-ink/60">A nombre de</dt>
            <dd className="m-0 min-w-0 break-words text-right font-bold text-brand-ink">
              {clientName}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3 lg:hidden">
            <dt className="shrink-0 font-semibold text-brand-ink">Total</dt>
            <dd className="m-0 text-xl font-black italic tabular-nums text-brand-blue">
              {formatMoney(selectedService.priceCents)}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
