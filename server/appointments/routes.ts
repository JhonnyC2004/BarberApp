import { Router, type Request, type RequestHandler } from "express";
import { Prisma, Role, UserStatus, type Appointment } from "@prisma/client";
import type {
  AppointmentDto,
  AppointmentListResponse,
  AppointmentResponse,
  AuthUser,
  PaginationDto,
} from "../../shared/contracts.js";
import { requireRole } from "../auth/session.js";
import { getAvailableSlots } from "../availability/availability.js";
import { findBarberBlocksInRange } from "../blocks/queries.js";
import { businessDateInTimeZone, businessDayRange } from "../calendar/calendar.js";
import { findCalendarExceptionByDate } from "../calendar/queries.js";
import { prisma } from "../db/prisma.js";
import { findActiveServicesByIds } from "../services/queries.js";
import type { AppConfig } from "../shared/config.js";
import { ApiError } from "../shared/errors.js";
import { lockBarber, lockDate } from "../shared/locks.js";
import { validateBody, validateParams, validateQuery } from "../shared/validation.js";
import { findBarberAccount } from "../users/queries.js";
import { bookingFingerprintHash } from "./idempotency.js";
import {
  APPOINTMENT_NAMES_INCLUDE,
  cancelConfirmedAppointment,
  closeConfirmedAppointment,
  findAllForAdmin,
  findAppointmentById,
  findAppointmentByClientAndIdempotencyKey,
  findAppointmentForActor,
  findForBarber,
  findForClient,
  findOccupyingAppointmentsForBarber,
  reassignConfirmedAppointment,
  reopenClosedAppointment,
  type AppointmentListFilters,
  type AppointmentReader,
  type AppointmentWithNames,
} from "./queries.js";
import {
  appointmentIdParamsSchema,
  appointmentQuerySchema,
  cancelAppointmentSchema,
  closeAppointmentSchema,
  createAppointmentSchema,
  idempotencyKeySchema,
  reassignAppointmentSchema,
  reopenAppointmentSchema,
  type AppointmentIdParams,
  type AppointmentQuery,
  type CancelAppointmentInput,
  type CloseAppointmentInput,
  type CreateAppointmentInput,
  type ReassignAppointmentInput,
} from "./schemas.js";
import {
  canCancelFrom,
  canCloseAt,
  canCloseFrom,
  canReassignFrom,
  canReopenFrom,
  isFuture,
  isWithinCancellationWindow,
  type CloseStatus,
} from "./status.js";

export interface AppointmentsRouterOptions {
  config: AppConfig;
  writeGuard: RequestHandler;
}

interface BookingOutcome {
  created: boolean;
  appointment: AppointmentWithNames;
}

function toAppointmentDto(appointment: AppointmentWithNames): AppointmentDto {
  const combinedNames =
    appointment.items && appointment.items.length > 1
      ? appointment.items.map((item) => item.service.name).join(" + ")
      : appointment.service.name;

  return {
    id: appointment.id,
    clientId: appointment.clientId,
    barberId: appointment.barberId,
    serviceId: appointment.serviceId,
    clientName: appointment.client.name,
    barberName: appointment.barber.name,
    serviceName: combinedNames,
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

function replayOutcome(existing: AppointmentWithNames, fingerprintHash: string): BookingOutcome {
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

function parseAppointmentId(req: Request): string {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos");
  }

  return id;
}

type OwnershipScope = "client" | "barber" | "any";

/**
 * Toda lectura filtra por propietario ademas del rol (AGENTS §5): el `ADMIN`
 * es la unica excepcion y opera sobre cualquier cita.
 */
async function loadAppointmentForActor(
  id: string,
  user: AuthUser,
  scope: OwnershipScope,
): Promise<Appointment | null> {
  if (scope === "client" && user.role !== "ADMIN") {
    return prisma.appointment.findFirst({ where: { id, clientId: user.id } });
  }

  if (scope === "barber" && user.role !== "ADMIN") {
    return prisma.appointment.findFirst({ where: { id, barberId: user.id } });
  }

  return prisma.appointment.findUnique({ where: { id } });
}

function invalidState(): ApiError {
  return new ApiError(409, "INVALID_STATE", "La cita no permite esta transicion");
}

function toReader(user: AuthUser): AppointmentReader {
  if (user.role === "CLIENT") {
    return { role: "CLIENT", clientId: user.id };
  }
  if (user.role === "BARBER") {
    return { role: "BARBER", barberId: user.id };
  }
  return { role: "ADMIN" };
}

/**
 * Orden canonico de ADR-0005: todos los locks de barbero (ordenados
 * lexicograficamente, sin repetir) y despues el lock de la fecha de negocio.
 */
async function lockAppointmentContext(
  tx: Prisma.TransactionClient,
  startsAt: Date,
  barberIds: readonly string[],
  timeZone: string,
): Promise<void> {
  const ordered = [...new Set(barberIds)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const barberId of ordered) {
    await lockBarber(tx, barberId);
  }
  await lockDate(tx, businessDateInTimeZone(startsAt, timeZone));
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

    const requestedServiceIds = [
      ...new Set(
        input.serviceIds && input.serviceIds.length > 0 ? input.serviceIds : [input.serviceId],
      ),
    ];
    const services = await findActiveServicesByIds(requestedServiceIds, tx);
    if (services.length !== requestedServiceIds.length) {
      throw new ApiError(404, "NOT_FOUND", "Servicio no encontrado");
    }

    const totalDurationMin = services.reduce((sum, item) => sum + item.durationMin, 0);
    const totalPriceCents = services.reduce((sum, item) => sum + item.priceCents, 0);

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
      durationMin: totalDurationMin,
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
        serviceId: services[0]!.id,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        blockedUntil: slot.blockedUntil,
        durationMin: totalDurationMin,
        priceCents: totalPriceCents,
        idempotencyKey,
        idempotencyHash: idempotencyKey ? fingerprintHash : null,
        items: {
          create: services.map((item) => ({
            serviceId: item.id,
            durationMin: item.durationMin,
            priceCents: item.priceCents,
          })),
        },
      },
      include: APPOINTMENT_NAMES_INCLUDE,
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

  router.get(
    "/appointments",
    requireRole("CLIENT", "BARBER", "ADMIN"),
    validateQuery(appointmentQuerySchema),
    async (_req, res) => {
      const user = res.locals.user as AuthUser;
      const query = res.locals.query as AppointmentQuery;

      if (query.pendingClose && user.role !== "ADMIN") {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Sin permisos para filtrar citas pendientes de cierre",
        );
      }

      const filters: AppointmentListFilters = {
        date: query.date,
        status: query.status,
        pendingClose: query.pendingClose,
        now: new Date(),
        timeZone: config.timezone,
        limit: query.limit,
        offset: query.offset,
      };

      const reader = toReader(user);
      const page =
        reader.role === "CLIENT"
          ? await findForClient(reader.clientId, filters)
          : reader.role === "BARBER"
            ? await findForBarber(reader.barberId, filters)
            : await findAllForAdmin(filters);

      const pagination: PaginationDto = {
        limit: filters.limit,
        offset: filters.offset,
        total: page.total,
      };
      const body: AppointmentListResponse = {
        appointments: page.items.map(toAppointmentDto),
        pagination,
      };
      res.status(200).json(body);
    },
  );

  router.get(
    "/appointments/:id",
    requireRole("CLIENT", "BARBER", "ADMIN"),
    validateParams(appointmentIdParamsSchema),
    async (_req, res) => {
      const user = res.locals.user as AuthUser;
      const { id } = res.locals.params as AppointmentIdParams;

      const appointment = await findAppointmentForActor(prisma, id, toReader(user));
      if (!appointment) {
        throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
      }

      const body: AppointmentResponse = { appointment: toAppointmentDto(appointment) };
      res.status(200).json(body);
    },
  );

  router.post(
    "/appointments",
    requireRole("CLIENT"),
    options.writeGuard,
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

  router.post(
    "/appointments/:id/cancel",
    requireRole("CLIENT", "ADMIN"),
    options.writeGuard,
    validateBody(cancelAppointmentSchema),
    async (req, res) => {
      const id = parseAppointmentId(req);
      const user = res.locals.user as AuthUser;
      const input = req.body as CancelAppointmentInput;

      const appointment = await loadAppointmentForActor(id, user, "client");
      if (!appointment) {
        throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
      }
      if (!canCancelFrom(appointment.status)) {
        throw invalidState();
      }

      const updated = await prisma.$transaction(async (tx) => {
        await lockAppointmentContext(
          tx,
          appointment.startsAt,
          [appointment.barberId],
          config.timezone,
        );

        const current = await findAppointmentById(tx, id);
        if (!current) {
          throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
        }
        if (!canCancelFrom(current.status)) {
          throw invalidState();
        }

        const now = new Date();
        if (
          user.role === "CLIENT" &&
          !isWithinCancellationWindow({
            now,
            startsAt: current.startsAt,
            windowHours: config.business.cancellationWindowHours,
          })
        ) {
          throw new ApiError(
            409,
            "CANCELLATION_WINDOW_CLOSED",
            "Ya no es posible cancelar dentro de la ventana de cancelacion",
          );
        }

        const result = await cancelConfirmedAppointment(tx, id, now, input.reason ?? null);
        if (!result) {
          throw invalidState();
        }

        return result;
      });

      const body: AppointmentResponse = { appointment: toAppointmentDto(updated) };
      res.status(200).json(body);
    },
  );

  router.post(
    "/appointments/:id/close",
    requireRole("BARBER", "ADMIN"),
    options.writeGuard,
    validateBody(closeAppointmentSchema),
    async (req, res) => {
      const id = parseAppointmentId(req);
      const user = res.locals.user as AuthUser;
      const target: CloseStatus = (req.body as CloseAppointmentInput).status;

      const appointment = await loadAppointmentForActor(id, user, "barber");
      if (!appointment) {
        throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
      }
      if (!canCloseFrom(appointment.status)) {
        throw invalidState();
      }

      const updated = await prisma.$transaction(async (tx) => {
        await lockAppointmentContext(
          tx,
          appointment.startsAt,
          [appointment.barberId],
          config.timezone,
        );

        const current = await findAppointmentById(tx, id);
        if (!current || (user.role === "BARBER" && current.barberId !== user.id)) {
          throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
        }
        if (!canCloseFrom(current.status)) {
          throw invalidState();
        }
        if (
          !canCloseAt({
            target,
            now: new Date(),
            startsAt: current.startsAt,
            endsAt: current.endsAt,
          })
        ) {
          throw new ApiError(
            409,
            "CLOSE_TOO_EARLY",
            target === "COMPLETED"
              ? "La cita todavia no ha terminado"
              : "La cita todavia no ha comenzado",
          );
        }

        const result = await closeConfirmedAppointment(tx, id, target);
        if (!result) {
          throw invalidState();
        }

        return result;
      });

      const body: AppointmentResponse = { appointment: toAppointmentDto(updated) };
      res.status(200).json(body);
    },
  );

  router.post(
    "/appointments/:id/reopen",
    requireRole("ADMIN"),
    options.writeGuard,
    validateBody(reopenAppointmentSchema),
    async (req, res) => {
      const id = parseAppointmentId(req);

      const appointment = await findAppointmentById(prisma, id);
      if (!appointment) {
        throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
      }
      if (!canReopenFrom(appointment.status)) {
        throw invalidState();
      }

      const updated = await prisma.$transaction(async (tx) => {
        await lockAppointmentContext(
          tx,
          appointment.startsAt,
          [appointment.barberId],
          config.timezone,
        );

        const current = await findAppointmentById(tx, id);
        if (!current) {
          throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
        }
        if (!canReopenFrom(current.status)) {
          throw invalidState();
        }

        const result = await reopenClosedAppointment(tx, id);
        if (!result) {
          throw invalidState();
        }

        return result;
      });

      const body: AppointmentResponse = { appointment: toAppointmentDto(updated) };
      res.status(200).json(body);
    },
  );

  router.post(
    "/appointments/:id/reassign",
    requireRole("ADMIN"),
    options.writeGuard,
    validateBody(reassignAppointmentSchema),
    async (req, res) => {
      const id = parseAppointmentId(req);
      const targetBarberId = (req.body as ReassignAppointmentInput).barberId;

      const appointment = await findAppointmentById(prisma, id);
      if (!appointment) {
        throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
      }
      if (!canReassignFrom(appointment.status)) {
        throw invalidState();
      }
      if (!isFuture(appointment.startsAt, new Date()) || targetBarberId === appointment.barberId) {
        throw new ApiError(
          409,
          "REASSIGN_NOT_ALLOWED",
          "Solo se reasignan citas CONFIRMED futuras a otro barbero",
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        await lockAppointmentContext(
          tx,
          appointment.startsAt,
          [appointment.barberId, targetBarberId],
          config.timezone,
        );

        const current = await findAppointmentById(tx, id);
        if (!current) {
          throw new ApiError(404, "NOT_FOUND", "Cita no encontrada");
        }
        if (!canReassignFrom(current.status)) {
          throw invalidState();
        }
        if (!isFuture(current.startsAt, new Date()) || targetBarberId === current.barberId) {
          throw new ApiError(
            409,
            "REASSIGN_NOT_ALLOWED",
            "Solo se reasignan citas CONFIRMED futuras a otro barbero",
          );
        }

        const barber = await findBarberAccount(tx, targetBarberId);
        if (!barber || barber.role !== Role.BARBER) {
          throw new ApiError(404, "NOT_FOUND", "Barbero no encontrado");
        }
        if (barber.status !== UserStatus.ACTIVE) {
          throw new ApiError(409, "BARBER_INACTIVE", "El barbero destino no esta activo");
        }

        const [conflicts, blocks] = await Promise.all([
          findOccupyingAppointmentsForBarber(
            targetBarberId,
            current.startsAt,
            current.blockedUntil,
            tx,
          ),
          findBarberBlocksInRange(targetBarberId, current.startsAt, current.blockedUntil, tx),
        ]);
        if (conflicts.length > 0 || blocks.length > 0) {
          throw new ApiError(
            409,
            "SLOT_UNAVAILABLE",
            "El barbero destino no esta disponible en ese horario",
          );
        }

        let result: AppointmentWithNames | null;
        try {
          result = await reassignConfirmedAppointment(tx, id, targetBarberId);
        } catch (error) {
          if (isExclusionViolation(error)) {
            throw new ApiError(409, "SLOT_UNAVAILABLE", "El horario no esta disponible");
          }
          throw error;
        }
        if (!result) {
          throw invalidState();
        }

        return result;
      });

      const body: AppointmentResponse = { appointment: toAppointmentDto(updated) };
      res.status(200).json(body);
    },
  );

  return router;
}
