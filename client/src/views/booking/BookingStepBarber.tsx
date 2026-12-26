import { MessageCircle } from "lucide-react";
import type { KeyboardEvent, MutableRefObject, RefObject } from "react";
import type { BarberDto } from "../../../../shared/contracts";
import { BarberAvatar, Button } from "../../components/ui";
import { FOCUS_RING, SelectionCheck } from "./shared";

export interface BookingStepBarberProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  barbers: ReadonlyArray<BarberDto>;
  barberId: string;
  selectedBarberIndex: number;
  horizonDays: number;
  helpUrl: string | null;
  radioRefs: MutableRefObject<Array<HTMLButtonElement | null>>;
  cardClasses: (active: boolean, disabled?: boolean) => string;
  rovingTabIndex: (index: number, activeIndex: number) => 0 | -1;
  onSelectBarber: (id: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
  onReload: () => void;
}

export function BookingStepBarber({
  headingRef,
  barbers,
  barberId,
  selectedBarberIndex,
  horizonDays,
  helpUrl,
  radioRefs,
  cardClasses,
  rovingTabIndex,
  onSelectBarber,
  onKeyDown,
  onReload,
}: BookingStepBarberProps) {
  return (
    <section className="mt-6">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
      >
        Elige tu barbero
      </h2>
      <p className="m-0 mt-2 text-sm text-brand-ink/65">
        {`Selecciona con quién deseas atenderte en los próximos ${horizonDays} días.`}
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
            <Button variant="secondary" size="sm" onClick={onReload}>
              Actualizar barberos
            </Button>
          </div>
        </div>
      ) : (
        <div className="stagger-list mt-5 grid gap-3" role="radiogroup" aria-label="Barbero">
          {barbers.map((barber, index) => {
            const active = barber.id === barberId;
            return (
              <button
                key={barber.id}
                ref={(el) => {
                  radioRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={rovingTabIndex(index, selectedBarberIndex)}
                onKeyDown={(event) => onKeyDown(event, index)}
                onClick={() => onSelectBarber(barber.id)}
                className={`${cardClasses(active)} group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-3`}
              >
                <span
                  className={`size-20 shrink-0 overflow-hidden rounded-xl border transition-colors ${
                    active ? "border-brand-blue" : "border-brand-border"
                  }`}
                >
                  <BarberAvatar
                    barberId={barber.id}
                    name={barber.name}
                    loading="eager"
                    className="size-full rounded-none transition-transform duration-300 group-hover:scale-105"
                    fallbackClassName={`text-2xl font-black italic ${
                      active ? "bg-brand-blue text-brand-white" : "bg-brand-ink text-brand-white"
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
  );
}
