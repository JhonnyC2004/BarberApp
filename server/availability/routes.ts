import { Router } from "express";
import type { AvailabilityResponse, AvailabilitySlotDto } from "../../shared/contracts.js";
import { resolveRequestedServiceIds } from "../appointments/idempotency.js";
import { findOccupyingAppointmentsForBarber } from "../appointments/queries.js";
import { findBarberBlocksInRange } from "../blocks/queries.js";
import { businessDayRange } from "../calendar/calendar.js";
import { findCalendarExceptionByDate } from "../calendar/queries.js";
import { findActiveServicesByIds } from "../services/queries.js";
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
      const { barberId, serviceId, serviceIds, date } = res.locals.query as AvailabilityQuery;
      const requestedServiceIds = resolveRequestedServiceIds({ serviceId, serviceIds });

      const [barber, services] = await Promise.all([
        findActiveBarber(barberId),
        findActiveServicesByIds(requestedServiceIds),
      ]);

      if (!barber) {
        throw new ApiError(404, "NOT_FOUND", "Barbero no encontrado");
      }

      if (services.length !== requestedServiceIds.length) {
        throw new ApiError(404, "NOT_FOUND", "Servicio no encontrado");
      }

      const totalDurationMin = services.reduce((sum, item) => sum + item.durationMin, 0);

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
        durationMin: totalDurationMin,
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
