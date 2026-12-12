import type { CalendarException, Prisma } from "@prisma/client";
import { prisma } from "../db/prisma.js";
import { businessDateToUtcDate } from "./calendar.js";

export async function findCalendarExceptionByDate(
  date: string,
  client: Prisma.TransactionClient = prisma,
): Promise<CalendarException | null> {
  return client.calendarException.findUnique({ where: { date: businessDateToUtcDate(date) } });
}
