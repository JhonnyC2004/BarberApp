import { Check } from "lucide-react";
import { GiBeard, GiEyelashes, GiRazor, GiScissors } from "react-icons/gi";
import { TbRazorElectric } from "react-icons/tb";
import type { AppointmentDto } from "../../../../shared/contracts";

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";

export interface ConfirmedBooking {
  appointment: AppointmentDto;
  barberName: string;
  serviceName: string;
  durationMin: number;
  priceCents: number;
}

export function SelectionCheck({
  active,
  disabled = false,
}: {
  active: boolean;
  disabled?: boolean;
}) {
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

export function ServiceIcon({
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
