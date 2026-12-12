import { AppointmentStatus, type CalendarException } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { businessDateToUtcDate } from "./calendar.js";

export async function findCalendarExceptionByDate(date: string): Promise<CalendarException | null> {
  return prisma.calendarException.findUnique({ where: { date: businessDateToUtcDate(date) } });
}

export interface OccupyingAppointment {
  status: AppointmentStatus;
  startsAt: Date;
  blockedUntil: Date;
}

/**
 * Citas que ocupan el rango del dia para un barbero (buffer incluido).
 * Deuda temporal documentada: `calendar` consulta `appointments` hasta que
 * exista el modulo `appointments` (INC-09/INC-11).
 */
export async function findOccupyingAppointmentsForBarber(
  barberId: string,
  rangeStart: Date,
  rangeEnd: Date,
): Promise<OccupyingAppointment[]> {
  return prisma.appointment.findMany({
    where: {
      barberId,
      status: { not: AppointmentStatus.CANCELLED },
      startsAt: { lt: rangeEnd },
      blockedUntil: { gt: rangeStart },
    },
    select: { status: true, startsAt: true, blockedUntil: true },
  });
}
