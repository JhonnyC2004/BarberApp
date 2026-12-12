import { createHash } from "node:crypto";

export interface BookingFingerprint {
  barberId: string;
  serviceId: string;
  startsAt: Date;
}

/** Hash canonico del payload que define una reserva idempotente. */
export function bookingFingerprintHash(input: BookingFingerprint): string {
  const canonical = JSON.stringify({
    barberId: input.barberId,
    serviceId: input.serviceId,
    startsAt: input.startsAt.toISOString(),
  });

  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
