import { AppointmentStatus, type Appointment, type Prisma } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import type { CloseStatus } from "./status.js";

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

export async function findAppointmentById(
  client: Prisma.TransactionClient,
  id: string,
): Promise<Appointment | null> {
  return client.appointment.findUnique({ where: { id } });
}

/**
 * Transiciones condicionales (INC-10): el `where` incluye el estado esperado,
 * de modo que una transicion concurrente gana y esta no la sobrescribe.
 * Devuelven `null` cuando la condicion no se cumplio (0 filas actualizadas).
 */
export async function cancelConfirmedAppointment(
  client: Prisma.TransactionClient,
  id: string,
  cancelledAt: Date,
  cancellationReason: string | null,
): Promise<Appointment | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: AppointmentStatus.CONFIRMED },
    data: { status: AppointmentStatus.CANCELLED, cancelledAt, cancellationReason },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}

export async function closeConfirmedAppointment(
  client: Prisma.TransactionClient,
  id: string,
  target: CloseStatus,
): Promise<Appointment | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: AppointmentStatus.CONFIRMED },
    data: { status: target },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}

export async function reopenClosedAppointment(
  client: Prisma.TransactionClient,
  id: string,
): Promise<Appointment | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: { in: [AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW] } },
    data: { status: AppointmentStatus.CONFIRMED },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}

/** B6: no se guarda `reassigned_from`; el rastro es `updatedAt` + nuevo `barberId`. */
export async function reassignConfirmedAppointment(
  client: Prisma.TransactionClient,
  id: string,
  barberId: string,
): Promise<Appointment | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: AppointmentStatus.CONFIRMED },
    data: { barberId },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}
