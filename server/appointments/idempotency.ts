import { createHash } from "node:crypto";

export interface BookingFingerprint {
  barberId: string;
  serviceId: string;
  serviceIds?: string[];
  startsAt: Date;
}

/** Hash canonico del payload que define una reserva idempotente. */
export function bookingFingerprintHash(input: BookingFingerprint): string {
  const uniqueExtra = input.serviceIds ? [...new Set(input.serviceIds)].sort() : null;
  const payload =
    uniqueExtra && uniqueExtra.length > 1
      ? {
          barberId: input.barberId,
          serviceId: input.serviceId,
          serviceIds: uniqueExtra,
          startsAt: input.startsAt.toISOString(),
        }
      : {
          barberId: input.barberId,
          serviceId: input.serviceId,
          startsAt: input.startsAt.toISOString(),
        };

  return createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
}
