import { MessageCircle, Users } from "lucide-react";
import type { KeyboardEvent, MutableRefObject, RefObject } from "react";
import type { BarberDto } from "../../../../shared/contracts";
import { BarberAvatar, Button, Link001 } from "../../components/ui";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../components/ui/shadcn/empty";
import { FOCUS_RING, SelectionCheck } from "./shared";

export interface BookingStepBarberProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  barbers: ReadonlyArray<BarberDto>;
  barberId: string;
  selectedBarberIndex: number;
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
  helpUrl,
  radioRefs,
  cardClasses,
  rovingTabIndex,
  onSelectBarber,
  onKeyDown,
  onReload,
}: BookingStepBarberProps) {
  const isSingle = barbers.length === 1;
  const gridColsClass = isSingle
    ? "grid-cols-1"
    : barbers.length === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2";

  return (
    <section className="mt-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="titular m-0 text-3xl text-brand-ink outline-none sm:text-4xl"
      >
        Elige tu barbero
      </h2>

      {barbers.length === 0 ? (
        <Empty className="mt-4 rounded-2xl border border-dashed border-brand-border bg-brand-surface">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="border border-brand-border bg-brand-white">
              <Users />
            </EmptyMedia>
            <EmptyTitle className="font-bold text-brand-ink">
              No hay barberos disponibles.
            </EmptyTitle>
            <EmptyDescription className="text-xs text-brand-ink/70">
              Intenta actualizar en unos segundos.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="secondary" size="sm" onClick={onReload}>
              Actualizar
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div
          className={`mt-4 grid gap-3.5 ${gridColsClass}`}
          role="radiogroup"
          aria-label="Barbero"
        >
          {barbers.map((barber, index) => {
            const active = barber.id === barberId;
            return (
              <button
                key={barber.id}
                data-booking-item=""
                ref={(el) => {
                  radioRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={rovingTabIndex(index, selectedBarberIndex)}
                onKeyDown={(event) => onKeyDown(event, index)}
                onClick={() => onSelectBarber(barber.id)}
                className={`${cardClasses(active)} group flex items-center gap-4 p-3 ${
                  isSingle ? "" : "sm:flex-col sm:items-stretch sm:gap-3 sm:p-3"
                } ${active ? "ring-2 ring-brand-blue/25" : ""}`}
              >
                <span
                  className={`relative size-24 shrink-0 overflow-hidden rounded-xl border bg-brand-surface transition-colors ${
                    isSingle ? "" : "sm:aspect-[4/4] sm:h-auto sm:w-full"
                  } ${
                    active
                      ? "border-brand-blue"
                      : "border-brand-border group-hover:border-brand-ink/35"
                  }`}
                >
                  <BarberAvatar
                    barberId={barber.id}
                    name={barber.name}
                    loading="eager"
                    className="size-full rounded-none transition-transform duration-300 ease-[var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-[1.03]"
                    fallbackClassName={`text-3xl font-black italic ${
                      active ? "bg-brand-blue text-brand-white" : "bg-brand-ink text-brand-white"
                    }`}
                  />
                </span>
                <span className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:px-0.5">
                  <span className="min-w-0">
                    <span className="titular block truncate pr-1 text-xl text-brand-ink sm:text-[1.35rem]">
                      {barber.name}
                    </span>
                    {active && (
                      <span className="mt-0.5 block text-xs font-bold text-brand-blue">
                        Seleccionado
                      </span>
                    )}
                  </span>
                  <SelectionCheck active={active} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {helpUrl && (
        <div className="mt-4 flex justify-center">
          <Link001
            href={helpUrl}
            className={`tactile-press min-h-11 gap-2 rounded-xl border border-brand-border bg-brand-white px-4 text-sm font-bold text-brand-ink shadow-[var(--shadow-card)] hover:border-brand-ink/40 hover:text-brand-blue ${FOCUS_RING}`}
          >
            <MessageCircle className="size-4 text-brand-blue" aria-hidden="true" />
            <span>Ayuda por WhatsApp</span>
            <span className="sr-only"> (se abre en una nueva pestaña)</span>
          </Link001>
        </div>
      )}
    </section>
  );
}
