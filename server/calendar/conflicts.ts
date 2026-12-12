import type { Prisma } from "@prisma/client";
import type { ApiErrorDetail } from "../../shared/contracts.js";
import { findConfirmedAppointmentsInRange } from "../appointments/queries.js";
import { businessDayRange, zonedDateTimeToUtc, type ResolvedBusinessDay } from "./calendar.js";

export interface AppointmentConflict {
  id: string;
  barberId: string;
  startsAt: Date;
  endsAt: Date;
}

interface CalendarConflictParams {
  date: string;
  resolved: ResolvedBusinessDay;
  timeZone: string;
}

interface BlockConflictParams {
  barberId: string;
  startsAt: Date;
  endsAt: Date;
}

export async function findCalendarConflicts(
  tx: Prisma.TransactionClient,
  params: CalendarConflictParams,
): Promise<AppointmentConflict[]> {
  const { start: dayStart, end: dayEnd } = businessDayRange(params.date, params.timeZone);

  const appointments = await findConfirmedAppointmentsInRange(dayStart, dayEnd, tx);

  if (params.resolved.closed) {
    return appointments.map((appointment) => ({
      id: appointment.id,
      barberId: appointment.barberId,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    }));
  }

  const allowedStart = zonedDateTimeToUtc(params.date, params.resolved.openTime, params.timeZone);
  const allowedEnd = zonedDateTimeToUtc(params.date, params.resolved.closeTime, params.timeZone);

  return appointments
    .filter(
      (appointment) => appointment.startsAt < allowedStart || appointment.blockedUntil > allowedEnd,
    )
    .map((appointment) => ({
      id: appointment.id,
      barberId: appointment.barberId,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    }));
}

export async function findBarberBlockConflicts(
  tx: Prisma.TransactionClient,
  params: BlockConflictParams,
): Promise<AppointmentConflict[]> {
  const appointments = await findConfirmedAppointmentsInRange(
    params.startsAt,
    params.endsAt,
    tx,
    params.barberId,
  );

  return appointments.map((appointment) => ({
    id: appointment.id,
    barberId: appointment.barberId,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
  }));
}

export function toConflictDetails(conflicts: AppointmentConflict[]): ApiErrorDetail[] {
  return conflicts.map((conflict) => ({
    field: "appointments",
    message: `Cita ${conflict.id} del barbero ${conflict.barberId} (${conflict.startsAt.toISOString()} - ${conflict.endsAt.toISOString()})`,
  }));
}
