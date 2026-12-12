import { Router, type Request } from "express";
import { Prisma, Role, UserStatus, type Appointment } from "@prisma/client";
import type { AppointmentDto, AppointmentResponse, AuthUser } from "../../shared/contracts.js";
import { requireRole } from "../auth/session.js";
import { getAvailableSlots } from "../availability/availability.js";
import { findBarberBlocksInRange } from "../blocks/queries.js";
import { businessDateInTimeZone, businessDayRange } from "../calendar/calendar.js";
import { findCalendarExceptionByDate } from "../calendar/queries.js";
import { prisma } from "../db/prisma.js";
import { findActiveServiceById } from "../services/queries.js";
import type { AppConfig } from "../shared/config.js";
import { ApiError } from "../shared/errors.js";
import { lockBarber, lockDate } from "../shared/locks.js";
import { validateBody } from "../shared/validation.js";
import { findBarberAccount } from "../users/queries.js";
import { bookingFingerprintHash } from "./idempotency.js";
import {
  findAppointmentByClientAndIdempotencyKey,
  findOccupyingAppointmentsForBarber,
} from "./queries.js";
import {
  createAppointmentSchema,
  idempotencyKeySchema,
  type CreateAppointmentInput,
} from "./schemas.js";

export interface AppointmentsRouterOptions {
  config: AppConfig;
}

interface BookingOutcome {
  created: boolean;
  appointment: Appointment;
}

function toAppointmentDto(appointment: Appointment): AppointmentDto {
  return {
    id: appointment.id,
    clientId: appointment.clientId,
    barberId: appointment.barberId,
    serviceId: appointment.serviceId,
    startsAt: appointment.startsAt.toISOString(),
    endsAt: appointment.endsAt.toISOString(),
    blockedUntil: appointment.blockedUntil.toISOString(),
    durationMin: appointment.durationMin,
    priceCents: appointment.priceCents,
    status: appointment.status,
  };
}

function parseIdempotencyKey(req: Request): string | null {
  const raw = req.get("Idempotency-Key");
  if (raw === undefined) {
    return null;
  }

  const result = idempotencyKeySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", [
      {
        field: "Idempotency-Key",
        message: result.error.issues[0]?.message ?? "Invalido",
      },
    ]);
  }

  return result.data;
}

function replayOutcome(existing: Appointment, fingerprintHash: string): BookingOutcome {
  if (existing.idempotencyHash !== fingerprintHash) {
    throw new ApiError(
      409,
      "IDEMPOTENCY_CONFLICT",
      "La clave de idempotencia ya fue usada con otra solicitud",
    );
  }

  return { created: false, appointment: existing };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isExclusionViolation(error: unknown): boolean {
  if (isRecord(error) && error.code === "23P01") {
    return true;
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2004" || error.code === "P2010")
  ) {
    const meta = isRecord(error.meta) ? JSON.stringify(error.meta) : "";
    return `${error.message} ${meta}`.includes("appointments_no_overlap");
  }

  return error instanceof Error && error.message.includes("appointments_no_overlap");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function bookAppointment(
  user: AuthUser,
  input: CreateAppointmentInput,
  idempotencyKey: string | null,
  config: AppConfig,
): Promise<BookingOutcome> {
  const fingerprintHash = bookingFingerprintHash(input);
  const businessDate = businessDateInTimeZone(input.startsAt, config.timezone);

  return prisma.$transaction(async (tx) => {
    if (idempotencyKey) {
      const existing = await findAppointmentByClientAndIdempotencyKey(tx, user.id, idempotencyKey);
      if (existing) {
        return replayOutcome(existing, fingerprintHash);
      }
    }

    await lockBarber(tx, input.barberId);
    await lockDate(tx, businessDate);

    // Dos reintentos concurrentes con la misma clave se serializan por el lock.
    if (idempotencyKey) {
      const existing = await findAppointmentByClientAndIdempotencyKey(tx, user.id, idempotencyKey);
      if (existing) {
        return replayOutcome(existing, fingerprintHash);
      }
    }

    const barber = await findBarberAccount(tx, input.barberId);
    if (!barber || barber.role !== Role.BARBER || barber.status !== UserStatus.ACTIVE) {
      throw new ApiError(404, "NOT_FOUND", "Barbero no encontrado");
    }

    const service = await findActiveServiceById(input.serviceId, tx);
    if (!service) {
      throw new ApiError(404, "NOT_FOUND", "Servicio no encontrado");
    }

    const { start, end } = businessDayRange(businessDate, config.timezone);
    const [exception, appointments, blocks] = await Promise.all([
      findCalendarExceptionByDate(businessDate, tx),
      findOccupyingAppointmentsForBarber(input.barberId, start, end, tx),
      findBarberBlocksInRange(input.barberId, start, end, tx),
    ]);

    const slots = getAvailableSlots({
      date: businessDate,
      timeZone: config.timezone,
      businessHours: config.business,
      exception,
      bufferMinutes: config.business.bufferMinutes,
      durationMin: service.durationMin,
      appointments,
      blocks,
      window: config.bookingWindow,
      now: new Date(),
    });

    const slot = slots.find(
      (candidate) => candidate.startsAt.getTime() === input.startsAt.getTime(),
    );
    if (!slot) {
      throw new ApiError(409, "SLOT_UNAVAILABLE", "El horario no esta disponible");
    }

    const appointment = await tx.appointment.create({
      data: {
        clientId: user.id,
        barberId: input.barberId,
        serviceId: input.serviceId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        blockedUntil: slot.blockedUntil,
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        idempotencyKey,
        idempotencyHash: idempotencyKey ? fingerprintHash : null,
      },
    });

    return { created: true, appointment };
  });
}

async function resolveCreationFailure(
  error: unknown,
  user: AuthUser,
  idempotencyKey: string | null,
  fingerprintHash: string,
): Promise<BookingOutcome | null> {
  if (idempotencyKey && isUniqueViolation(error)) {
    const existing = await findAppointmentByClientAndIdempotencyKey(
      prisma,
      user.id,
      idempotencyKey,
    );
    if (existing) {
      return replayOutcome(existing, fingerprintHash);
    }
  }

  if (isExclusionViolation(error)) {
    throw new ApiError(409, "SLOT_UNAVAILABLE", "El horario no esta disponible");
  }

  return null;
}

export function createAppointmentsRouter(options: AppointmentsRouterOptions): Router {
  const router = Router();
  const { config } = options;

  router.post(
    "/appointments",
    requireRole("CLIENT"),
    validateBody(createAppointmentSchema),
    async (req, res) => {
      const input = req.body as CreateAppointmentInput;
      const user = res.locals.user as AuthUser;
      const idempotencyKey = parseIdempotencyKey(req);
      const fingerprintHash = bookingFingerprintHash(input);

      let outcome: BookingOutcome;
      try {
        outcome = await bookAppointment(user, input, idempotencyKey, config);
      } catch (error) {
        const resolved = await resolveCreationFailure(error, user, idempotencyKey, fingerprintHash);
        if (!resolved) {
          throw error;
        }
        outcome = resolved;
      }

      const body: AppointmentResponse = { appointment: toAppointmentDto(outcome.appointment) };
      res.status(outcome.created ? 201 : 200).json(body);
    },
  );

  return router;
}
