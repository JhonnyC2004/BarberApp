import { Router } from "express";
import type { AdminMetricsResponse } from "../../shared/contracts.js";
import {
  findAllAppointmentsForClientStats,
  findAppointmentsForMetrics,
} from "../appointments/queries.js";
import { requireRole } from "../auth/session.js";
import { findAllBarberBlocksInRange } from "../blocks/queries.js";
import { businessDateFromUtcDate, businessDateInTimeZone } from "../calendar/calendar.js";
import { findCalendarExceptionsInRange } from "../calendar/queries.js";
import { findExpensesInRange } from "../expenses/queries.js";
import type { AppConfig } from "../shared/config.js";
import { validateQuery } from "../shared/validation.js";
import { listActiveBarbers, listBarberCommissions } from "../users/queries.js";
import { computeMetrics, resolveMetricsRange, resolvePreviousComparisonRange } from "./metrics.js";
import { metricsQuerySchema, type MetricsQuery } from "./schemas.js";

export interface AdminMetricsRouterOptions {
  config: AppConfig;
}

/**
 * Endpoint de metricas y dashboard financiero/operativo exclusivo `ADMIN`
 * (INC-17 / INC-27 / INC-28). Usa unicamente interfaces publicas de otros modulos.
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
      const now = new Date();
      const anchorDate = query.anchorDate ?? businessDateInTimeZone(now, config.timezone);
      const range = resolveMetricsRange(query.period, anchorDate, config.timezone);
      const prevComparison = resolvePreviousComparisonRange(range, now, config.timezone);

      const [
        appointments,
        prevAppointments,
        exceptions,
        activeBarbers,
        barberCommissions,
        barberBlocks,
        expenses,
        clientHistory,
      ] = await Promise.all([
        findAppointmentsForMetrics(range.startsAt, range.endsAt),
        findAppointmentsForMetrics(prevComparison.startsAt, prevComparison.endsAt),
        findCalendarExceptionsInRange(range.startDate, range.endDateExclusive),
        listActiveBarbers(),
        listBarberCommissions(),
        findAllBarberBlocksInRange(range.startsAt, range.endsAt),
        findExpensesInRange(range.startDate, range.endDateExclusive),
        findAllAppointmentsForClientStats(),
      ]);

      const previousRevenueCents = prevAppointments.reduce(
        (sum, item) => (item.status === "COMPLETED" ? sum + item.priceCents : sum),
        0,
      );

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
        activeBarbers: activeBarbers.map((barber) => ({ id: barber.id, name: barber.name })),
        barberCommissions,
        barberBlocks,
        timeZone: config.timezone,
        now,
        previousRevenueCents,
        previousCompareLabel: prevComparison.compareLabel,
        expenses,
        allClientHistory: clientHistory,
      });

      const body: AdminMetricsResponse = { metrics };
      res.status(200).json(body);
    },
  );

  return router;
}
