import type { Prisma, Service } from "@prisma/client";
import { prisma } from "../db/prisma.js";

/** Interfaz publica del modulo de servicios para consumidores de solo lectura. */
export async function findActiveServiceById(
  id: string,
  client: Prisma.TransactionClient = prisma,
): Promise<Service | null> {
  return client.service.findFirst({ where: { id, active: true } });
}

/** Obtiene varios servicios activos preservando el orden recibido sin duplicados. */
export async function findActiveServicesByIds(
  ids: readonly string[],
  client: Prisma.TransactionClient = prisma,
): Promise<Service[]> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) {
    return [];
  }
  const rows = await client.service.findMany({
    where: { id: { in: uniqueIds }, active: true },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return uniqueIds.map((id) => byId.get(id)).filter((row): row is Service => row !== undefined);
}
