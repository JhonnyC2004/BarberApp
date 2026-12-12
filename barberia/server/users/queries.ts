import { Role, UserStatus, type Prisma } from "@prisma/client";
import type { BarberDto } from "../../shared/contracts.js";
import { prisma } from "../db/prisma.js";

export interface BarberAccountStatus {
  role: Role;
  status: UserStatus;
}

/** Interfaz publica del modulo de usuarios para listados de barberos activos. */
export async function listActiveBarbers(): Promise<BarberDto[]> {
  return prisma.user.findMany({
    where: { role: Role.BARBER, status: UserStatus.ACTIVE },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function findActiveBarber(id: string): Promise<BarberDto | null> {
  return prisma.user.findFirst({
    where: { id, role: Role.BARBER, status: UserStatus.ACTIVE },
    select: { id: true, name: true },
  });
}

/** Estado de rol/cuenta de un barbero dentro de una transaccion de otro modulo. */
export async function findBarberAccount(
  client: Prisma.TransactionClient,
  barberId: string,
): Promise<BarberAccountStatus | null> {
  return client.user.findUnique({
    where: { id: barberId },
    select: { role: true, status: true },
  });
}
