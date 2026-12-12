import type { Service } from "@prisma/client";
import { prisma } from "../db/prisma.js";

/** Interfaz publica del modulo de servicios para consumidores de solo lectura. */
export async function findActiveServiceById(id: string): Promise<Service | null> {
  return prisma.service.findFirst({ where: { id, active: true } });
}
