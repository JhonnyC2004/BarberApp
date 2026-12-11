export interface BusinessHours {
  openTime: string;
  closeTime: string;
}

export interface CalendarExceptionLike {
  closed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export type ResolvedBusinessDay =
  { closed: true } | { closed: false; openTime: string; closeTime: string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

export function isBusinessDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === (month ?? 1) - 1 &&
    date.getUTCDate() === day
  );
}

export function businessDateToUtcDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
}

export function businessDateFromUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function businessDateInTimeZone(instant: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }

  const year = values.year ?? 0;
  const month = values.month ?? 1;
  const day = values.day ?? 1;

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addBusinessDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return businessDateFromUtcDate(date);
}

export function resolveBusinessDay(
  base: BusinessHours,
  exception: CalendarExceptionLike | null,
): ResolvedBusinessDay {
  if (!exception) {
    return { closed: false, openTime: base.openTime, closeTime: base.closeTime };
  }

  if (exception.closed) {
    return { closed: true };
  }

  return {
    closed: false,
    openTime: exception.openTime ?? base.openTime,
    closeTime: exception.closeTime ?? base.closeTime,
  };
}

function timeZoneOffsetMs(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }

  const asUtc = Date.UTC(
    values.year ?? 0,
    (values.month ?? 1) - 1,
    values.day ?? 1,
    values.hour ?? 0,
    values.minute ?? 0,
    values.second ?? 0,
  );

  return asUtc - instant.getTime();
}

export function zonedDateTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);

  const wallClockUtc = Date.UTC(
    year ?? 0,
    (month ?? 1) - 1,
    day ?? 1,
    hour ?? 0,
    minute ?? 0,
    0,
    0,
  );

  let offset = timeZoneOffsetMs(new Date(wallClockUtc), timeZone);
  let instant = wallClockUtc - offset;

  const adjustedOffset = timeZoneOffsetMs(new Date(instant), timeZone);
  if (adjustedOffset !== offset) {
    offset = adjustedOffset;
    instant = wallClockUtc - offset;
  }

  return new Date(instant);
}

export function businessDayRange(date: string, timeZone: string): { start: Date; end: Date } {
  return {
    start: zonedDateTimeToUtc(date, "00:00", timeZone),
    end: zonedDateTimeToUtc(addBusinessDays(date, 1), "00:00", timeZone),
  };
}
