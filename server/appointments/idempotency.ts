import { createHash } from "node:crypto";

export interface BookingServiceSelection {
  serviceId: string;
  serviceIds?: readonly string[];
}

export interface BookingFingerprint extends BookingServiceSelection {
  barberId: string;
  startsAt: Date;
}

/**
 * Resuelve la lista canonica de IDs de servicio solicitados (DC-2 / P-02):
 * sin duplicados y ordenada lexicograficamente para que disponibilidad,
 * creacion y hash idempotente operen siempre sobre el mismo conjunto.
 */
export function resolveRequestedServiceIds(input: BookingServiceSelection): string[] {
  const raw =
    input.serviceIds && input.serviceIds.length > 0 ? input.serviceIds : [input.serviceId];
  return [...new Set(raw)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Hash canonico del payload que define una reserva idempotente. */
export function bookingFingerprintHash(input: BookingFingerprint): string {
  const serviceIds = resolveRequestedServiceIds(input);
  const payload = {
    barberId: input.barberId,
    serviceIds,
    startsAt: input.startsAt.toISOString(),
  };

  return createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
}
