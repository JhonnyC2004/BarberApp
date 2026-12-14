import { Router, type Request, type RequestHandler } from "express";
import { Prisma, type Service } from "@prisma/client";
import type { ServiceDto, ServiceListResponse, ServiceResponse } from "../../shared/contracts.js";
import { requireRole } from "../auth/session.js";
import { prisma } from "../db/prisma.js";
import { ApiError } from "../shared/errors.js";
import { rateLimitMiddleware, type InMemoryRateLimiter } from "../shared/rate-limit.js";
import { validateBody } from "../shared/validation.js";
import {
  createServiceSchema,
  updateServiceSchema,
  type CreateServiceInput,
  type UpdateServiceInput,
} from "./schemas.js";

function toServiceDto(service: Service): ServiceDto {
  return {
    id: service.id,
    name: service.name,
    durationMin: service.durationMin,
    priceCents: service.priceCents,
    active: service.active,
  };
}

function parseServiceId(req: Request): string {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) {
    throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos");
  }

  return id;
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

export function createPublicServicesRouter(readLimiter: InMemoryRateLimiter): Router {
  const router = Router();

  router.get("/services", rateLimitMiddleware(readLimiter), async (_req, res) => {
    const services = await prisma.service.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
    });

    const body: ServiceListResponse = { services: services.map(toServiceDto) };
    res.status(200).json(body);
  });

  return router;
}

export function createAdminServicesRouter(writeGuard: RequestHandler): Router {
  const router = Router();

  router.use(requireRole("ADMIN"));

  router.get("/services", async (_req, res) => {
    const services = await prisma.service.findMany({ orderBy: { name: "asc" } });

    const body: ServiceListResponse = { services: services.map(toServiceDto) };
    res.status(200).json(body);
  });

  router.post("/services", writeGuard, validateBody(createServiceSchema), async (req, res) => {
    const input = req.body as CreateServiceInput;
    const service = await prisma.service.create({ data: input });

    const body: ServiceResponse = { service: toServiceDto(service) };
    res.status(201).json(body);
  });

  router.patch("/services/:id", writeGuard, validateBody(updateServiceSchema), async (req, res) => {
    const id = parseServiceId(req);
    const input = req.body as UpdateServiceInput;

    let service: Service;
    try {
      service = await prisma.service.update({ where: { id }, data: input });
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ApiError(404, "NOT_FOUND", "Servicio no encontrado");
      }
      throw error;
    }

    const body: ServiceResponse = { service: toServiceDto(service) };
    res.status(200).json(body);
  });

  router.delete("/services/:id", writeGuard, async (req, res) => {
    const id = parseServiceId(req);

    try {
      await prisma.service.update({ where: { id }, data: { active: false } });
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ApiError(404, "NOT_FOUND", "Servicio no encontrado");
      }
      throw error;
    }

    res.status(204).end();
  });

  return router;
}
