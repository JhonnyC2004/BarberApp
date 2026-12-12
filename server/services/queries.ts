import type { Prisma, Service } from "@prisma/client";
import { prisma } from "../db/prisma.js";

/** Interfaz publica del modulo de servicios para consumidores de solo lectura. */
export async function findActiveServiceById(
  id: string,
  client: Prisma.TransactionClient = prisma,
): Promise<Service | null> {
  return client.service.findFirst({ where: { id, active: true } });
}
