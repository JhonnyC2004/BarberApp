import type { RefObject } from "react";
import type { ServiceDto } from "../../../../shared/contracts";
import { MAX_BOOKING_SERVICES } from "../../booking";
import { Badge, Button } from "../../components/ui";
import { formatMoney } from "../../format";
import { SelectionCheck, ServiceIcon } from "./shared";

export interface BookingStepServicesProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  services: ReadonlyArray<ServiceDto>;
  serviceIds: ReadonlyArray<string>;
  selectedServices: ReadonlyArray<ServiceDto>;
  totalDurationMin: number;
  totalPriceCents: number;
  atServiceLimit: boolean;
  serviceLimitHit: boolean;
  cardClasses: (active: boolean, disabled?: boolean) => string;
  onToggleService: (id: string) => void;
  onReload: () => void;
  onChangeBarber: () => void;
}

export function BookingStepServices({
  headingRef,
  services,
  serviceIds,
  selectedServices,
  totalDurationMin,
  totalPriceCents,
  atServiceLimit,
  serviceLimitHit,
  cardClasses,
  onToggleService,
  onReload,
  onChangeBarber,
}: BookingStepServicesProps) {
  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2
            ref={headingRef}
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
            <Button variant="secondary" size="sm" onClick={onReload}>
              Actualizar servicios
            </Button>
            <Button variant="ghost" size="sm" onClick={onChangeBarber}>
              Cambiar barbero
            </Button>
          </div>
        </div>
      ) : (
        <div className="stagger-list mt-5 grid gap-3" role="group" aria-label="Servicios">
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
                onClick={() => onToggleService(service.id)}
                className={`${cardClasses(active, blocked)} grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-3 p-4`}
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
                {/* F30 / M-02: duración mostrada una sola vez junto al título */}
                <span className="shrink-0 text-right tabular-nums">
                  <span
                    className={`block text-xl font-black italic ${
                      active ? "text-brand-blue" : blocked ? "text-brand-ink/70" : "text-brand-ink"
                    }`}
                  >
                    {formatMoney(service.priceCents)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selectedServices.length > 0 && (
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
  );
}
