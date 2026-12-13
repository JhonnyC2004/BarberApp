import type { AppointmentStatus } from "@prisma/client";

const MS_PER_HOUR = 60 * 60 * 1000;

/** Estados a los que se puede cerrar una cita (B7: nunca `CANCELLED`). */
export type CloseStatus = Extract<AppointmentStatus, "COMPLETED" | "NO_SHOW">;

/**
 * Maquina de estados explicita de una cita.
 * - `CANCELLED` es terminal: no se reactiva.
 * - Un cierre (`COMPLETED`/`NO_SHOW`) puede revertirse solo por `ADMIN`.
 * - Solo `CANCELLED` libera el cupo (ADR-0002).
 */
const ALLOWED_TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  CONFIRMED: ["CANCELLED", "COMPLETED", "NO_SHOW"],
  COMPLETED: ["CONFIRMED"],
  NO_SHOW: ["CONFIRMED"],
  CANCELLED: [],
};

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function canCancelFrom(status: AppointmentStatus): boolean {
  return canTransition(status, "CANCELLED");
}

export function canCloseFrom(status: AppointmentStatus): boolean {
  return canTransition(status, "COMPLETED") && canTransition(status, "NO_SHOW");
}

/** Solo los cierres son reversibles; una cita cancelada nunca se reactiva. */
export function canReopenFrom(status: AppointmentStatus): boolean {
  return canTransition(status, "CONFIRMED") && status !== "CANCELLED";
}

/** La reasignacion exige el estado inicial (B6: ademas debe ser futura). */
export function canReassignFrom(status: AppointmentStatus): boolean {
  return status === "CONFIRMED";
}

/** Unica fuente de verdad de "la cita ocupa su franja" (ADR-0002 / B7). */
export function occupiesSlot(status: AppointmentStatus): boolean {
  return status !== "CANCELLED";
}

export interface CancellationWindowInput {
  now: Date;
  startsAt: Date;
  /** Horas de anticipacion; el borde es inclusivo (`ahora <= inicio - horas`). */
  windowHours: number;
}

export function isWithinCancellationWindow(input: CancellationWindowInput): boolean {
  const deadline = input.startsAt.getTime() - input.windowHours * MS_PER_HOUR;
  return input.now.getTime() <= deadline;
}

export interface CloseTimingInput {
  target: CloseStatus;
  now: Date;
  startsAt: Date;
  endsAt: Date;
}

/** `COMPLETED` exige `ahora >= ends_at`; `NO_SHOW` exige `ahora >= starts_at`. */
export function closeEarliestAt(target: CloseStatus, startsAt: Date, endsAt: Date): Date {
  return target === "COMPLETED" ? endsAt : startsAt;
}

export function canCloseAt(input: CloseTimingInput): boolean {
  const earliest = closeEarliestAt(input.target, input.startsAt, input.endsAt);
  return input.now.getTime() >= earliest.getTime();
}

/** B6: solo se reasigna una cita futura (`starts_at > now`, estricto). */
export function isFuture(startsAt: Date, now: Date): boolean {
  return startsAt.getTime() > now.getTime();
}
