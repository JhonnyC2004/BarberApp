import type { AppointmentStatus } from "@prisma/client";
import {
  addBusinessDays,
  businessDateInTimeZone,
  businessDateToUtcDate,
  isBusinessDate,
  resolveBusinessDay,
  zonedDateTimeToUtc,
  type BusinessHours,
  type CalendarExceptionLike,
} from "../calendar/calendar.js";

/** La rejilla de inicio de turnos siempre avanza en pasos de 15 minutos desde la apertura. */
export const SLOT_GRID_MINUTES = 15;

/** Se deriva del enum de Prisma para que un estado nuevo no quede fuera del filtro. */
export type AvailabilityAppointmentStatus = AppointmentStatus;

/** Cita (o parte de ella) que ocupa `[startsAt, blockedUntil)`, buffer incluido. */
export interface AvailabilityAppointment {
  status: AvailabilityAppointmentStatus;
  startsAt: Date;
  blockedUntil: Date;
}

/** Bloqueo one-off del barbero: rango exacto, sin buffer adicional. */
export interface AvailabilityBlock {
  startsAt: Date;
  endsAt: Date;
}

export interface BookingWindow {
  minLeadMinutes: number;
  horizonDays: number;
}

export interface AvailabilitySlot {
  startsAt: Date;
  endsAt: Date;
  blockedUntil: Date;
}

export interface AvailabilityParams {
  /** Fecha de negocio (`YYYY-MM-DD`) en `timeZone`. */
  date: string;
  timeZone: string;
  businessHours: BusinessHours;
  exception?: CalendarExceptionLike | null;
  bufferMinutes: number;
  durationMin: number;
  /** Solo las citas del barbero consultado. */
  appointments?: readonly AvailabilityAppointment[];
  /** Solo los bloqueos del barbero consultado. */
  blocks?: readonly AvailabilityBlock[];
  window: BookingWindow;
  /** Instante de referencia inyectado para que el cálculo sea determinista. */
  now: Date;
}

function overlaps(start: Date, end: Date, rangeStart: Date, rangeEnd: Date): boolean {
  return rangeEnd.getTime() > start.getTime() && rangeStart.getTime() < end.getTime();
}

/**
 * Calcula los inicios de turno ofrecidos para un barbero en una fecha de negocio.
 *
 * Función pura: no consulta la BD. Contrato de entrada:
 * - `date` debe ser una fecha de negocio real (`YYYY-MM-DD`); si no, lanza
 *   `RangeError` (el borde HTTP la valida con Zod en INC-08).
 * - `durationMin` debe ser finito y mayor que 0; `bufferMinutes`, finito y ≥ 0.
 * - Las citas y bloqueos recibidos deben ser los del barbero consultado.
 *
 * Una cita ocupa `[startsAt, blockedUntil)`; un bloqueo ocupa
 * `[startsAt, endsAt)`. El candidato ocupa `[startsAt, blockedUntil)` y debe
 * caber entero en el horario hábil (con buffer incluido) y dentro de la ventana
 * de reserva.
 */
export function getAvailableSlots(params: AvailabilityParams): AvailabilitySlot[] {
  const {
    date,
    timeZone,
    businessHours,
    exception = null,
    bufferMinutes,
    durationMin,
    appointments = [],
    blocks = [],
    window,
    now,
  } = params;

  if (!isBusinessDate(date)) {
    throw new RangeError(`Invalid business date: ${date}`);
  }

  if (!Number.isFinite(durationMin) || durationMin <= 0) {
    throw new RangeError(`durationMin must be a positive finite number: ${durationMin}`);
  }

  if (!Number.isFinite(bufferMinutes) || bufferMinutes < 0) {
    throw new RangeError(`bufferMinutes must be a finite number >= 0: ${bufferMinutes}`);
  }

  const nowBusinessDate = businessDateInTimeZone(now, timeZone);
  const lastBusinessDate = addBusinessDays(nowBusinessDate, window.horizonDays);
  if (businessDateToUtcDate(date).getTime() > businessDateToUtcDate(lastBusinessDate).getTime()) {
    return [];
  }

  const resolved = resolveBusinessDay(businessHours, exception);
  if (resolved.closed) {
    return [];
  }

  const openAt = zonedDateTimeToUtc(date, resolved.openTime, timeZone);
  const closeAt = zonedDateTimeToUtc(date, resolved.closeTime, timeZone);
  const earliestStart = new Date(now.getTime() + window.minLeadMinutes * 60_000);
  const activeAppointments = appointments.filter(
    (appointment) => appointment.status !== "CANCELLED",
  );

  const stepMs = SLOT_GRID_MINUTES * 60_000;
  const durationMs = durationMin * 60_000;
  const bufferMs = bufferMinutes * 60_000;

  const slots: AvailabilitySlot[] = [];

  for (let startMs = openAt.getTime(); startMs < closeAt.getTime(); startMs += stepMs) {
    const endsAtMs = startMs + durationMs;
    const blockedUntilMs = endsAtMs + bufferMs;

    // La rejilla es monótona: si el buffer ya no cabe, ningún inicio posterior cabe.
    if (blockedUntilMs > closeAt.getTime()) {
      break;
    }

    // Borde de anticipación inclusivo: se permite `startsAt === now + minLead`.
    if (startMs < earliestStart.getTime()) {
      continue;
    }

    const startsAt = new Date(startMs);
    const endsAt = new Date(endsAtMs);
    const blockedUntil = new Date(blockedUntilMs);

    const overlapsAppointment = activeAppointments.some((appointment) =>
      overlaps(startsAt, blockedUntil, appointment.startsAt, appointment.blockedUntil),
    );
    if (overlapsAppointment) {
      continue;
    }

    const overlapsBlock = blocks.some((block) =>
      overlaps(startsAt, blockedUntil, block.startsAt, block.endsAt),
    );
    if (overlapsBlock) {
      continue;
    }

    slots.push({ startsAt, endsAt, blockedUntil });
  }

  return slots;
}
