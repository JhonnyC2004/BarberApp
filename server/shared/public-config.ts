import { Router } from "express";
import type { PublicConfigResponse } from "../../shared/contracts.js";
import type { AppConfig } from "./config.js";
import { rateLimitMiddleware, type InMemoryRateLimiter } from "./rate-limit.js";

/**
 * Expone solo los parámetros operativos públicos necesarios para que la SPA no
 * replique constantes (`30 días`, `4 h`) ni filtre secretos o configuración interna.
 */
export function createPublicConfigRouter(
  config: AppConfig,
  readLimiter: InMemoryRateLimiter,
): Router {
  const router = Router();

  router.get("/config", rateLimitMiddleware(readLimiter), (_req, res) => {
    const body: PublicConfigResponse = {
      bookingHorizonDays: config.bookingWindow.horizonDays,
      minLeadMinutes: config.bookingWindow.minLeadMinutes,
      cancellationWindowHours: config.business.cancellationWindowHours,
    };
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(200).json(body);
  });

  return router;
}
