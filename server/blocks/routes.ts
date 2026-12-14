import { Router, type Request, type RequestHandler } from "express";
import { Prisma, Role, UserStatus, type BarberBlock } from "@prisma/client";
import type { AuthUser, BarberBlockDto } from "../../shared/contracts.js";
import { requireRole } from "../auth/session.js";
import { prisma } from "../db/prisma.js";
import { ApiError } from "../shared/errors.js";
import { lockBarber } from "../shared/locks.js";
import { validateBody } from "../shared/validation.js";
import { findBarberAccount } from "../users/queries.js";
import { findBarberBlockConflicts, toConflictDetails } from "../calendar/conflicts.js";
import {
  createBarberBlockSchema,
  updateBarberBlockSchema,
  type CreateBarberBlockInput,
  type UpdateBarberBlockInput,
} from "./schemas.js";

function toBarberBlockDto(block: BarberBlock): BarberBlockDto {
  return {
    id: block.id,
    barberId: block.barberId,
    startsAt: block.startsAt.toISOString(),
    endsAt: block.endsAt.toISOString(),
    reason: block.reason,
  };
}

function parseBlockId(req: Request): string {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos");
  }

  return id;
}

function resolveTargetBarberId(user: AuthUser, requested: string | undefined): string {
  if (user.role !== "ADMIN") {
    return user.id;
  }

  if (!requested) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", [
      { field: "barberId", message: "Requerido" },
    ]);
  }

  return requested;
}

async function ensureBarber(tx: Prisma.TransactionClient, barberId: string): Promise<void> {
  const barber = await findBarberAccount(tx, barberId);

  if (!barber || barber.role !== Role.BARBER) {
    throw new ApiError(404, "NOT_FOUND", "Barbero no encontrado");
  }

  if (barber.status !== UserStatus.ACTIVE) {
    throw new ApiError(409, "BARBER_INACTIVE", "El barbero no esta activo");
  }
}

function assertBlockAccess(user: AuthUser, block: BarberBlock): void {
  if (user.role === "BARBER" && block.barberId !== user.id) {
    throw new ApiError(404, "NOT_FOUND", "Bloqueo no encontrado");
  }
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

function parseBarberFilter(req: Request): string | undefined {
  const raw = req.query.barberId;
  if (typeof raw !== "string") {
    return undefined;
  }

  const value = raw.trim();
  return value.length > 0 ? value : undefined;
}

export function createBlocksRouter(writeGuard: RequestHandler): Router {
  const router = Router();

  router.use(requireRole("BARBER", "ADMIN"));

  router.get("/", async (req, res) => {
    const user = res.locals.user as AuthUser;
    const barberId = user.role === "ADMIN" ? parseBarberFilter(req) : user.id;

    const blocks = await prisma.barberBlock.findMany({
      where: barberId ? { barberId } : {},
      orderBy: { startsAt: "asc" },
    });

    res.status(200).json({ blocks: blocks.map(toBarberBlockDto) });
  });

  router.post("/", writeGuard, validateBody(createBarberBlockSchema), async (req, res) => {
    const input = req.body as CreateBarberBlockInput;
    const user = res.locals.user as AuthUser;
    const barberId = resolveTargetBarberId(user, input.barberId);

    const block = await prisma.$transaction(async (tx) => {
      await lockBarber(tx, barberId);
      await ensureBarber(tx, barberId);

      const conflicts = await findBarberBlockConflicts(tx, {
        barberId,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      });

      if (conflicts.length > 0) {
        throw new ApiError(
          409,
          "APPOINTMENT_CONFLICT",
          "Existen citas confirmadas en conflicto",
          toConflictDetails(conflicts),
        );
      }

      return tx.barberBlock.create({
        data: {
          barberId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          reason: input.reason ?? null,
        },
      });
    });

    res.status(201).json({ block: toBarberBlockDto(block) });
  });

  router.patch("/:id", writeGuard, validateBody(updateBarberBlockSchema), async (req, res) => {
    const id = parseBlockId(req);
    const input = req.body as UpdateBarberBlockInput;
    const user = res.locals.user as AuthUser;

    const existing = await prisma.barberBlock.findUnique({ where: { id } });
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Bloqueo no encontrado");
    }
    assertBlockAccess(user, existing);

    const block = await prisma.$transaction(async (tx) => {
      await lockBarber(tx, existing.barberId);

      const current = await tx.barberBlock.findUnique({ where: { id } });
      if (!current) {
        throw new ApiError(404, "NOT_FOUND", "Bloqueo no encontrado");
      }
      assertBlockAccess(user, current);

      const startsAt = input.startsAt ?? current.startsAt;
      const endsAt = input.endsAt ?? current.endsAt;
      if (startsAt >= endsAt) {
        throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", [
          { field: "endsAt", message: "Debe ser posterior a startsAt" },
        ]);
      }

      const reason = input.reason === undefined ? current.reason : input.reason;

      const conflicts = await findBarberBlockConflicts(tx, {
        barberId: current.barberId,
        startsAt,
        endsAt,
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
        return await tx.barberBlock.update({
          where: { id },
          data: { startsAt, endsAt, reason },
        });
      } catch (error) {
        if (isRecordNotFound(error)) {
          throw new ApiError(404, "NOT_FOUND", "Bloqueo no encontrado");
        }
        throw error;
      }
    });

    res.status(200).json({ block: toBarberBlockDto(block) });
  });

  router.delete("/:id", writeGuard, async (req, res) => {
    const id = parseBlockId(req);
    const user = res.locals.user as AuthUser;

    const existing = await prisma.barberBlock.findUnique({ where: { id } });
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Bloqueo no encontrado");
    }
    assertBlockAccess(user, existing);

    await prisma.$transaction(async (tx) => {
      await lockBarber(tx, existing.barberId);

      try {
        await tx.barberBlock.delete({ where: { id } });
      } catch (error) {
        if (isRecordNotFound(error)) {
          throw new ApiError(404, "NOT_FOUND", "Bloqueo no encontrado");
        }
        throw error;
      }
    });

    res.status(204).end();
  });

  return router;
}
