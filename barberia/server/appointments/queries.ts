import { AppointmentStatus, type Appointment, type Prisma } from "@prisma/client";
import { prisma } from "../db/prisma.js";

/** Cita (o parte de ella) que ocupa `[startsAt, blockedUntil)`, buffer incluido. */
export interface OccupyingAppointment {
  status: AppointmentStatus;
  startsAt: Date;
  blockedUntil: Date;
}

export interface AppointmentConflictRecord {
  id: string;
  barberId: string;
  startsAt: Date;
  endsAt: Date;
  blockedUntil: Date;
}

/**
 * Interfaz publica del modulo de citas para consumidores de solo lectura.
 * `calendar` la usa para validar citas contra feriados y bloqueos (AGENTS §6).
 */
export async function findOccupyingAppointmentsForBarber(
  barberId: string,
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
): Promise<OccupyingAppointment[]> {
  return client.appointment.findMany({
    where: {
      barberId,
      status: { not: AppointmentStatus.CANCELLED },
      startsAt: { lt: rangeEnd },
      blockedUntil: { gt: rangeStart },
    },
    select: { status: true, startsAt: true, blockedUntil: true },
  });
}

export async function findConfirmedAppointmentsInRange(
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
  barberId?: string,
): Promise<AppointmentConflictRecord[]> {
  return client.appointment.findMany({
    where: {
      ...(barberId ? { barberId } : {}),
      status: AppointmentStatus.CONFIRMED,
      startsAt: { lt: rangeEnd },
      blockedUntil: { gt: rangeStart },
    },
    select: {
      id: true,
      barberId: true,
      startsAt: true,
      endsAt: true,
      blockedUntil: true,
    },
  });
}

export async function findAppointmentByClientAndIdempotencyKey(
  client: Prisma.TransactionClient,
  clientId: string,
  idempotencyKey: string,
): Promise<Appointment | null> {
  return client.appointment.findUnique({
    where: {
      clientId_idempotencyKey: { clientId, idempotencyKey },
    },
  });
}
