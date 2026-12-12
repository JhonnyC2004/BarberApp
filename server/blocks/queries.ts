import { prisma } from "../db/prisma.js";

export interface BarberBlockRange {
  startsAt: Date;
  endsAt: Date;
}

/** Interfaz publica del modulo de bloqueos para consumidores de solo lectura. */
export async function findBarberBlocksInRange(
  barberId: string,
  rangeStart: Date,
  rangeEnd: Date,
): Promise<BarberBlockRange[]> {
  return prisma.barberBlock.findMany({
    where: {
      barberId,
      startsAt: { lt: rangeEnd },
      endsAt: { gt: rangeStart },
    },
    select: { startsAt: true, endsAt: true },
  });
}
