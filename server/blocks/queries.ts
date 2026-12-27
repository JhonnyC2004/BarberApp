import type { Prisma } from "@prisma/client";
import { prisma } from "../db/prisma.js";

export interface BarberBlockRange {
  startsAt: Date;
  endsAt: Date;
}

export interface BarberBlockWithBarber extends BarberBlockRange {
  barberId: string;
}

/** Interfaz publica del modulo de bloqueos para consumidores de solo lectura. */
export async function findBarberBlocksInRange(
  barberId: string,
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
): Promise<BarberBlockRange[]> {
  return client.barberBlock.findMany({
    where: {
      barberId,
      startsAt: { lt: rangeEnd },
      endsAt: { gt: rangeStart },
    },
    select: { startsAt: true, endsAt: true },
  });
}

/** Todos los bloqueos de barberos que solapan `[rangeStart, rangeEnd)` (metricas F3). */
export async function findAllBarberBlocksInRange(
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
): Promise<BarberBlockWithBarber[]> {
  return client.barberBlock.findMany({
    where: {
      startsAt: { lt: rangeEnd },
      endsAt: { gt: rangeStart },
    },
    select: { barberId: true, startsAt: true, endsAt: true },
  });
}
