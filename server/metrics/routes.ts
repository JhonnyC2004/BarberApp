import { Router } from "express";
import type { AdminMetricsResponse } from "../../shared/contracts.js";
import { findAppointmentsForMetrics } from "../appointments/queries.js";
import { requireRole } from "../auth/session.js";
import { businessDateFromUtcDate, businessDateInTimeZone } from "../calendar/calendar.js";
import { findCalendarExceptionsInRange } from "../calendar/queries.js";
import type { AppConfig } from "../shared/config.js";
import { validateQuery } from "../shared/validation.js";
import { listActiveBarbers } from "../users/queries.js";
import { computeMetrics, resolveMetricsRange } from "./metrics.js";
import { metricsQuerySchema, type MetricsQuery } from "./schemas.js";

export interface AdminMetricsRouterOptions {
  config: AppConfig;
}

/**
 * Endpoint de metricas basicas de solo lectura, exclusivo `ADMIN` (INC-17).
 * No consulta tablas de otros modulos directamente: usa las interfaces publicas
 * de `appointments`, `calendar` y `users` (AGENTS §6).
 */
export function createAdminMetricsRouter(options: AdminMetricsRouterOptions): Router {
  const router = Router();
  const { config } = options;

  router.get(
    "/metrics",
    requireRole("ADMIN"),
    validateQuery(metricsQuerySchema),
    async (_req, res) => {
      const query = res.locals.query as MetricsQuery;
      const anchorDate = query.anchorDate ?? businessDateInTimeZone(new Date(), config.timezone);
      const range = resolveMetricsRange(query.period, anchorDate, config.timezone);

      const [appointments, exceptions, activeBarbers] = await Promise.all([
        findAppointmentsForMetrics(range.startsAt, range.endsAt),
        findCalendarExceptionsInRange(range.startDate, range.endDateExclusive),
        listActiveBarbers(),
      ]);

      const metrics = computeMetrics({
        range,
        businessHours: config.business,
        exceptions: exceptions.map((item) => ({
          date: businessDateFromUtcDate(item.date),
          closed: item.closed,
          openTime: item.openTime,
          closeTime: item.closeTime,
        })),
        appointments,
        activeBarbersCount: activeBarbers.length,
      });

      const body: AdminMetricsResponse = { metrics };
      res.status(200).json(body);
    },
  );

  return router;
}
