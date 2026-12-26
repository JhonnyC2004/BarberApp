import { CalendarPlus, Check, Copy, MapPin, MessageCircle } from "lucide-react";
import type { RefObject } from "react";
import {
  buildWhatsAppBookingUrl,
  downloadAppointmentIcs,
  firstNameOf,
  formatBookingSummaryText,
  formatLongBusinessDate,
  shortAppointmentCode,
  type ShopConfig,
} from "../../booking";
import { Badge, BarberAvatar, Button } from "../../components/ui";
import { formatMoney, formatTime } from "../../format";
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

  return (
    <div className="min-h-[calc(100vh-3.9375rem)]">
      <main className="motion-step mx-auto w-full max-w-md px-4 pb-12 pt-8">
        <div className="text-center">
          <span className="motion-pop mx-auto grid size-14 -rotate-6 place-items-center rounded-2xl bg-brand-blue text-brand-white shadow-[var(--shadow-cta)]">
            <Check className="size-7" strokeWidth={3} aria-hidden="true" />
          </span>
          <h2
            ref={headingRef}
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
              barberId={confirmed.appointment.barberId}
              name={confirmed.barberName}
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
              {`Pago en el local. Puedes cancelar sin costo hasta ${cancellationLabel} antes desde Mis citas.`}
            </p>
          </div>
        </article>

        <div className="mt-6 space-y-2">
          {whatsappSummaryUrl && (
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
          )}
          <div className="grid grid-cols-2 gap-2">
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
          <Button variant="secondary" fullWidth onClick={onStartOver}>
            Agendar otra cita
          </Button>
        </div>
      </main>
    </div>
  );
}
