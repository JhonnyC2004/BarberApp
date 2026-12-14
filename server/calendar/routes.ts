import { Router, type Request, type RequestHandler } from "express";
import { Prisma, type CalendarException } from "@prisma/client";
import type { AuthUser, CalendarExceptionDto } from "../../shared/contracts.js";
import { requireRole } from "../auth/session.js";
import { prisma } from "../db/prisma.js";
import { ApiError } from "../shared/errors.js";
import { lockDate } from "../shared/locks.js";
import type { AppConfig } from "../shared/config.js";
import { validateBody } from "../shared/validation.js";
import {
  businessDateFromUtcDate,
  businessDateToUtcDate,
  resolveBusinessDay,
  timeToMinutes,
} from "./calendar.js";
import { findCalendarConflicts, toConflictDetails } from "./conflicts.js";
import {
  createCalendarExceptionSchema,
  updateCalendarExceptionSchema,
  type CreateCalendarExceptionInput,
  type UpdateCalendarExceptionInput,
} from "./schemas.js";

interface CalendarHours {
  openTime: string | null;
  closeTime: string | null;
}

function toCalendarExceptionDto(exception: CalendarException): CalendarExceptionDto {
  return {
    id: exception.id,
    date: businessDateFromUtcDate(exception.date),
    closed: exception.closed,
    openTime: exception.openTime,
    closeTime: exception.closeTime,
    note: exception.note,
  };
}

function parseExceptionId(req: Request): string {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos");
  }

  return id;
}

function normalizeHours(
  closed: boolean,
  openTime: string | null | undefined,
  closeTime: string | null | undefined,
): CalendarHours {
  if (closed) {
    return { openTime: null, closeTime: null };
  }

  if (!openTime || !closeTime) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", [
      { field: "openTime", message: "Requerido para apertura especial" },
      { field: "closeTime", message: "Requerido para apertura especial" },
    ]);
  }

  if (timeToMinutes(openTime) >= timeToMinutes(closeTime)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", [
      { field: "openTime", message: "Debe ser anterior a closeTime" },
    ]);
  }

  return { openTime, closeTime };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

export interface CalendarRouterOptions {
  config: AppConfig;
  writeGuard: RequestHandler;
}

export function createAdminCalendarRouter(options: CalendarRouterOptions): Router {
  const router = Router();
  const { config } = options;

  router.use(requireRole("ADMIN"));

  router.get("/calendar-exceptions", async (_req, res) => {
    const exceptions = await prisma.calendarException.findMany({ orderBy: { date: "asc" } });
    res.status(200).json({ exceptions: exceptions.map(toCalendarExceptionDto) });
  });

  router.post(
    "/calendar-exceptions",
    options.writeGuard,
    validateBody(createCalendarExceptionSchema),
    async (req, res) => {
      const input = req.body as CreateCalendarExceptionInput;
      const user = res.locals.user as AuthUser;
      const hours = normalizeHours(input.closed, input.openTime, input.closeTime);
      const date = input.date;

      const exception = await prisma.$transaction(async (tx) => {
        await lockDate(tx, date);

        const resolved = resolveBusinessDay(config.business, { closed: input.closed, ...hours });
        const conflicts = await findCalendarConflicts(tx, {
          date,
          resolved,
          timeZone: config.timezone,
        });

        if (conflicts.length > 0) {
          throw new ApiError(
            409,
            "APPOINTMENT_CONFLICT",
            "Existen citas confirmadas en conflicto",
            toConflictDetails(conflicts),
          );
        }

        try {
          return await tx.calendarException.create({
            data: {
              date: businessDateToUtcDate(date),
              closed: input.closed,
              ...hours,
              note: input.note ?? null,
              createdById: user.id,
            },
          });
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new ApiError(
              409,
              "CALENDAR_EXCEPTION_EXISTS",
              "Ya existe una excepcion para esa fecha",
            );
          }
          throw error;
        }
      });

      res.status(201).json({ exception: toCalendarExceptionDto(exception) });
    },
  );

  router.patch(
    "/calendar-exceptions/:id",
    options.writeGuard,
    validateBody(updateCalendarExceptionSchema),
    async (req, res) => {
      const id = parseExceptionId(req);
      const input = req.body as UpdateCalendarExceptionInput;

      const existing = await prisma.calendarException.findUnique({ where: { id } });
      if (!existing) {
        throw new ApiError(404, "NOT_FOUND", "Excepcion de calendario no encontrada");
      }

      const date = businessDateFromUtcDate(existing.date);

      const exception = await prisma.$transaction(async (tx) => {
        await lockDate(tx, date);

        const current = await tx.calendarException.findUnique({ where: { id } });
        if (!current) {
          throw new ApiError(404, "NOT_FOUND", "Excepcion de calendario no encontrada");
        }

        const closed = input.closed ?? current.closed;
        const openTime = input.openTime !== undefined ? input.openTime : current.openTime;
        const closeTime = input.closeTime !== undefined ? input.closeTime : current.closeTime;
        const note = input.note === undefined ? current.note : input.note;
        const hours = normalizeHours(closed, openTime, closeTime);

        const resolved = resolveBusinessDay(config.business, { closed, ...hours });
        const conflicts = await findCalendarConflicts(tx, {
          date,
          resolved,
          timeZone: config.timezone,
        });

        if (conflicts.length > 0) {
          throw new ApiError(
            409,
            "APPOINTMENT_CONFLICT",
            "Existen citas confirmadas en conflicto",
            toConflictDetails(conflicts),
          );
        }

        try {
          return await tx.calendarException.update({
            where: { id },
            data: { closed, ...hours, note },
          });
        } catch (error) {
          if (isRecordNotFound(error)) {
            throw new ApiError(404, "NOT_FOUND", "Excepcion de calendario no encontrada");
          }
          throw error;
        }
      });

      res.status(200).json({ exception: toCalendarExceptionDto(exception) });
    },
  );

  router.delete("/calendar-exceptions/:id", options.writeGuard, async (req, res) => {
    const id = parseExceptionId(req);

    const existing = await prisma.calendarException.findUnique({ where: { id } });
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Excepcion de calendario no encontrada");
    }

    const date = businessDateFromUtcDate(existing.date);

    await prisma.$transaction(async (tx) => {
      await lockDate(tx, date);

      const resolved = resolveBusinessDay(config.business, null);
      const conflicts = await findCalendarConflicts(tx, {
        date,
        resolved,
        timeZone: config.timezone,
      });

      if (conflicts.length > 0) {
        throw new ApiError(
          409,
          "APPOINTMENT_CONFLICT",
          "Existen citas confirmadas en conflicto",
          toConflictDetails(conflicts),
        );
      }

      try {
        await tx.calendarException.delete({ where: { id } });
      } catch (error) {
        if (isRecordNotFound(error)) {
          throw new ApiError(404, "NOT_FOUND", "Excepcion de calendario no encontrada");
        }
        throw error;
      }
    });

    res.status(204).end();
  });

  return router;
}
