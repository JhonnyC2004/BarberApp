import type { Prisma } from "@prisma/client";

export function barberLockKey(barberId: string): string {
  return `barber:${barberId}`;
}

export function dateLockKey(date: string): string {
  return `date:${date}`;
}

export async function lockAdvisory(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export async function lockBarber(tx: Prisma.TransactionClient, barberId: string): Promise<void> {
  await lockAdvisory(tx, barberLockKey(barberId));
}

export async function lockDate(tx: Prisma.TransactionClient, date: string): Promise<void> {
  await lockAdvisory(tx, dateLockKey(date));
}
