import type { AppointmentDto } from "../../shared/contracts";

export type CloseTarget = "COMPLETED" | "NO_SHOW";

type AppointmentWindow = Pick<AppointmentDto, "status" | "startsAt" | "endsAt">;

/**
 * B8: "pendiente de cierre" = `CONFIRMED` con `ends_at <= now`, sin dejar
 * hueco por el buffer (`blocked_until` no se usa). Filtro solo de UI: la API
 * del barbero no se modifica.
 */
export function isPendingClose(appointment: AppointmentWindow, now: Date): boolean {
  return appointment.status === "CONFIRMED" && Date.parse(appointment.endsAt) <= now.getTime();
}

/**
 * B5: `NO_SHOW` se habilita desde `starts_at` y `COMPLETED` desde `ends_at`.
 * Es solo una ayuda visual: si el reloj del navegador está desfasado, el
 * servidor sigue siendo la verdad y responde `409 CLOSE_TOO_EARLY`.
 */
export function canCloseAt(
  appointment: AppointmentWindow,
  target: CloseTarget,
  now: Date,
): boolean {
  const threshold = target === "COMPLETED" ? appointment.endsAt : appointment.startsAt;
  return now.getTime() >= Date.parse(threshold);
}
