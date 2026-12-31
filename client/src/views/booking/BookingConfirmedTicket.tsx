import { CalendarPlus, Check, Copy, MapPin, MessageCircle } from "lucide-react";
import { useRef, type RefObject } from "react";
import {
  buildWhatsAppBookingUrl,
  downloadAppointmentIcs,
  firstNameOf,
  formatBookingSummaryText,
  formatLongBusinessDate,
  shortAppointmentCode,
  type ShopConfig,
} from "../../booking";
import { SpotlightCard } from "../../components/SpotlightCard";
import { ActionLink003, BarberAvatar, Button } from "../../components/ui";
import { formatMoney, formatTime } from "../../format";
import {
  CSP_SAFE_CLEAR_PROPS,
  MOTION_DURATION,
  MOTION_EASE,
  useEditorialMotion,
} from "../../motion";
import { FOCUS_RING, type ConfirmedBooking } from "./shared";

export interface BookingConfirmedTicketProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  clientName: string;
  confirmed: ConfirmedBooking;
  shop: ShopConfig;
  cancellationWindowHours: number;
  cancellationLabel: string;
  copyState: "idle" | "copied" | "error";
  onCopySummary: (text: string) => void;
  onGoToAppointments?: () => void;
  onStartOver: () => void;
}

export function BookingConfirmedTicket({
  headingRef,
  clientName,
  confirmed,
  shop,
  cancellationWindowHours,
  cancellationLabel,
  copyState,
  onCopySummary,
  onGoToAppointments,
  onStartOver,
}: BookingConfirmedTicketProps) {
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
    cancellationWindowHours,
  };
  const summaryText = formatBookingSummaryText(summaryParams);
  const whatsappSummaryUrl = buildWhatsAppBookingUrl(shop, summaryParams);
  const ticketScopeRef = useRef<HTMLElement | null>(null);

  // Coreografía de celebración (nivel Rare / Delight según Emil Kowalski):
  // Lead (sello check desde scale 0.88, nunca scale 0) → Support (titular + pase + acciones
  // sin bloquear interacción ni alargar en cola los detalles internos del ticket).
  useEditorialMotion(
    (gsap) => {
      const tl = gsap.timeline({
        defaults: {
          ease: MOTION_EASE.editorial,
          overwrite: "auto",
          clearProps: CSP_SAFE_CLEAR_PROPS,
        },
      });
      tl.from(
        "[data-ticket-badge]",
        {
          scale: 0.88,
          rotation: -14,
          opacity: 0,
          duration: 0.28,
          ease: MOTION_EASE.pop,
        },
        0,
      )
        .from(
          "[data-ticket-heading]",
          {
            y: 10,
            opacity: 0,
            duration: MOTION_DURATION.base,
          },
          0.05,
        )
        .from(
          "[data-ticket-card]",
          {
            y: 14,
            scale: 0.97,
            opacity: 0,
            duration: MOTION_DURATION.hero,
          },
          0.1,
        )
        .from(
          "[data-ticket-actions]",
          {
            y: 8,
            opacity: 0,
            duration: MOTION_DURATION.fast,
          },
          0.16,
        );
    },
    { scope: ticketScopeRef, dependencies: [confirmed.appointment.id] },
  );

  return (
    <div className="min-h-[calc(100vh-3.9375rem)]">
      <main ref={ticketScopeRef} className="mx-auto w-full max-w-md px-4 pb-12 pt-6">
        <div className="text-center">
          <span
            data-ticket-badge=""
            className="mx-auto grid size-14 -rotate-6 place-items-center rounded-2xl bg-brand-blue text-brand-white shadow-[var(--shadow-cta)] ring-4 ring-brand-blue/15"
          >
            <Check className="size-7" strokeWidth={3} aria-hidden="true" />
          </span>
          <div data-ticket-heading="">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="titular m-0 mt-4 text-4xl text-brand-ink outline-none"
            >
              {`¡Listo, ${firstNameOf(clientName)}!`}
            </h2>
            <p className="mt-1.5 text-sm text-brand-ink/70">Tu turno quedó reservado.</p>
          </div>
        </div>

        <article data-ticket-card="" className="mt-5">
          <SpotlightCard
            theme="light"
            intensity={0.07}
            borderGlow={0.35}
            spotlightSize={280}
            className="ticket-surface"
          >
            <div aria-hidden="true" className="barber-stripe h-1.5 w-full" />
            <div className="hero-ink-surface grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-5 text-brand-white">
              <div className="min-w-0">
                <p className="m-0 text-xs font-semibold text-brand-white/75 first-letter:uppercase">
                  {formatLongBusinessDate(confirmed.appointment.startsAt)}
                </p>
                <p className="titular m-0 mt-1 text-5xl tabular-nums text-brand-white">
                  {formatTime(confirmed.appointment.startsAt)}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-white/25 bg-brand-white/15 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-brand-white">
                    <span className="size-1.5 rounded-full bg-brand-white" aria-hidden="true" />
                    Confirmada
                  </span>
                  <span className="text-xs font-bold tabular-nums text-brand-white/80">
                    {`Ref. #${referenceCode}`}
                  </span>
                </div>
              </div>
              <BarberAvatar
                barberId={confirmed.appointment.barberId}
                name={confirmed.barberName}
                className="size-20 rounded-2xl border-2 border-brand-white/20"
                fallbackClassName="bg-brand-white/10 text-2xl font-black italic text-brand-white"
              />
            </div>

            {/* Perforación de ticket */}
            <div
              className="relative border-t border-dashed border-brand-control-border bg-brand-white"
              aria-hidden="true"
            >
              <span className="absolute -left-3 -top-3 size-6 rounded-full border border-brand-border bg-brand-surface" />
              <span className="absolute -right-3 -top-3 size-6 rounded-full border border-brand-border bg-brand-surface" />
            </div>

            <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-4 p-5 text-sm sm:grid-cols-2">
              <div data-ticket-detail="" className="min-w-0">
                <dt className="text-xs text-brand-ink/60">Barbero</dt>
                <dd className="m-0 mt-0.5 break-words font-bold text-brand-ink">
                  {confirmed.barberName}
                </dd>
              </div>
              <div data-ticket-detail="" className="min-w-0">
                <dt className="text-xs text-brand-ink/60">Servicio</dt>
                <dd className="m-0 mt-0.5 break-words font-bold text-brand-ink">
                  {confirmed.serviceName}
                </dd>
              </div>
              <div data-ticket-detail="">
                <dt className="text-xs text-brand-ink/60">Duración</dt>
                <dd className="m-0 mt-0.5 font-bold tabular-nums text-brand-ink">
                  {`${confirmed.durationMin} min`}
                </dd>
              </div>
              <div data-ticket-detail="">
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
                {`Pago en el local. Puedes cancelar sin costo hasta ${cancellationLabel} antes desde Mis citas.`}
              </p>
            </div>
          </SpotlightCard>
        </article>

        <div data-ticket-actions="" className="mt-6 space-y-2.5">
          {whatsappSummaryUrl && (
            <div data-ticket-action="">
              <a
                href={whatsappSummaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`tactile-press flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-brand-blue px-5 text-base font-extrabold text-brand-white no-underline shadow-[var(--shadow-cta)] hover:bg-brand-blue-dark ${FOCUS_RING}`}
              >
                <MessageCircle className="size-5" aria-hidden="true" />
                <span>Enviar resumen por WhatsApp</span>
                <span className="sr-only"> (se abre en una nueva pestaña)</span>
              </a>
            </div>
          )}
          <div data-ticket-action="" className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => onCopySummary(summaryText)}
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
            <div data-ticket-action="">
              {whatsappSummaryUrl ? (
                <ActionLink003
                  onClick={onGoToAppointments}
                  className={`tactile-press h-12 w-full justify-center rounded-xl text-sm font-bold text-brand-ink hover:text-brand-blue ${FOCUS_RING}`}
                >
                  Ver mis citas
                </ActionLink003>
              ) : (
                <button
                  type="button"
                  onClick={onGoToAppointments}
                  className={`tactile-press flex h-12 w-full cursor-pointer items-center justify-center rounded-xl border-0 bg-brand-blue text-sm font-bold text-brand-white shadow-[var(--shadow-cta)] hover:bg-brand-blue-dark ${FOCUS_RING}`}
                >
                  Ver mis citas
                </button>
              )}
            </div>
          )}
          <div data-ticket-action="">
            <Button variant="secondary" fullWidth onClick={onStartOver}>
              Agendar otra cita
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
