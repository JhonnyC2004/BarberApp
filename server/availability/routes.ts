import { Router } from "express";
import type { AvailabilityResponse, AvailabilitySlotDto } from "../../shared/contracts.js";
import { findOccupyingAppointmentsForBarber } from "../appointments/queries.js";
import { findBarberBlocksInRange } from "../blocks/queries.js";
import { businessDayRange } from "../calendar/calendar.js";
import { findCalendarExceptionByDate } from "../calendar/queries.js";
import { findActiveServiceById } from "../services/queries.js";
import type { AppConfig } from "../shared/config.js";
import { ApiError } from "../shared/errors.js";
import { rateLimitMiddleware, type InMemoryRateLimiter } from "../shared/rate-limit.js";
import { validateQuery } from "../shared/validation.js";
import { findActiveBarber } from "../users/queries.js";
import { getAvailableSlots } from "./availability.js";
import { availabilityQuerySchema, type AvailabilityQuery } from "./schemas.js";

export interface AvailabilityRouterOptions {
  config: AppConfig;
  readLimiter: InMemoryRateLimiter;
}

export function createAvailabilityRouter(options: AvailabilityRouterOptions): Router {
  const router = Router();
  const { config } = options;

  router.get(
    "/availability",
    rateLimitMiddleware(options.readLimiter),
    validateQuery(availabilityQuerySchema),
    async (_req, res) => {
      const { barberId, serviceId, date } = res.locals.query as AvailabilityQuery;

      const [barber, service] = await Promise.all([
        findActiveBarber(barberId),
        findActiveServiceById(serviceId),
      ]);

      if (!barber) {
        throw new ApiError(404, "NOT_FOUND", "Barbero no encontrado");
      }

      if (!service) {
        throw new ApiError(404, "NOT_FOUND", "Servicio no encontrado");
      }

      const { start, end } = businessDayRange(date, config.timezone);
      const [exception, appointments, blocks] = await Promise.all([
        findCalendarExceptionByDate(date),
        findOccupyingAppointmentsForBarber(barber.id, start, end),
        findBarberBlocksInRange(barber.id, start, end),
      ]);

      const slots = getAvailableSlots({
        date,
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

      const body: AvailabilityResponse = {
        slots: slots.map((slot): AvailabilitySlotDto => ({
          startsAt: slot.startsAt.toISOString(),
          endsAt: slot.endsAt.toISOString(),
          blockedUntil: slot.blockedUntil.toISOString(),
        })),
      };

      res.status(200).json(body);
    },
  );

  return router;
}
