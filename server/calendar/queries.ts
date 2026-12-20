import type { CalendarException, Prisma } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { businessDateToUtcDate } from "./calendar.js";

export async function findCalendarExceptionByDate(
  date: string,
  client: Prisma.TransactionClient = prisma,
): Promise<CalendarException | null> {
  return client.calendarException.findUnique({ where: { date: businessDateToUtcDate(date) } });
}

export interface CalendarExceptionRecord {
  date: Date;
  closed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

/** Interfaz publica de solo lectura para consumidores de calendario (INC-17). */
export async function findCalendarExceptionsInRange(
  startDate: string,
  endDateExclusive: string,
  client: Prisma.TransactionClient = prisma,
): Promise<CalendarExceptionRecord[]> {
  return client.calendarException.findMany({
    where: {
      date: {
        gte: businessDateToUtcDate(startDate),
        lt: businessDateToUtcDate(endDateExclusive),
      },
    },
    select: {
      date: true,
      closed: true,
      openTime: true,
      closeTime: true,
    },
  });
}
