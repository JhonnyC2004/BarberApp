import path from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import type { ApiErrorResponse, HealthResponse } from "../shared/contracts.js";
import { createAdminUsersRouter } from "./admin/routes.js";
import { auth } from "./auth/auth.js";
import { createAdminRouter, createAuthRouter } from "./auth/routes.js";
import { rejectInactiveSession, restrictAuthEndpoints } from "./auth/session.js";
import { createAppointmentsRouter } from "./appointments/routes.js";
import { createAvailabilityRouter } from "./availability/routes.js";
import { createBlocksRouter } from "./blocks/routes.js";
import { createAdminCalendarRouter } from "./calendar/routes.js";
import { createAdminExpensesRouter } from "./expenses/routes.js";
import { createAdminMetricsRouter } from "./metrics/routes.js";
import { createAdminServicesRouter, createPublicServicesRouter } from "./services/routes.js";
import { isHttpsUrl, loadConfig, type AppConfig } from "./shared/config.js";
import { ApiError, resolveError, toErrorBody } from "./shared/errors.js";
import { requestLogger } from "./shared/http.js";
import { logger } from "./shared/logger.js";
import { createPublicConfigRouter } from "./shared/public-config.js";
import {
  InMemoryRateLimiter,
  type RateLimitOptions,
  userRateLimitMiddleware,
} from "./shared/rate-limit.js";
import { originGuard, securityHeaders } from "./shared/security.js";
import { createPublicUsersRouter } from "./users/routes.js";

export interface CreateAppOptions {
  config?: AppConfig;
  loginRateLimit?: RateLimitOptions;
  readRateLimit?: RateLimitOptions;
  writeRateLimit?: RateLimitOptions;
  checkDb?: () => Promise<void>;
  clientDir?: string;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? loadConfig();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.nodeEnv === "production" ? 1 : false);

  app.use(requestLogger());
  app.use(securityHeaders(isHttpsUrl(config.auth.baseUrl)));

  // M-02: originGuard antes de /api/auth/* para que POST /api/auth/sign-out
  // reciba la misma protección CSRF (403 CSRF_ORIGIN_FORBIDDEN) en todos los
  // entornos, incluyendo test y trustedOrigins inyectados.
  app.use("/api", originGuard(config.auth.trustedOrigins));

  // F-1/F-2/F-4: Better Auth se gestiona solo; se exponen por HTTP únicamente
  // los endpoints de la lista blanca y se filtran sesiones INACTIVE antes de
  // llegar a su handler (ADR-0003).
  app.all(
    "/api/auth/*splat",
    restrictAuthEndpoints(),
    rejectInactiveSession(),
    toNodeHandler(auth),
  );

  app.use(express.json({ limit: "100kb" }));

  app.get("/health", async (_req, res, next) => {
    try {
      if (options.checkDb) {
        await options.checkDb();
      }
      const body: HealthResponse = {
        status: "ok",
        timestamp: new Date().toISOString(),
      };
      res.status(200).json(body);
    } catch {
      next(new ApiError(503, "SERVICE_UNAVAILABLE", "Servicio no disponible"));
    }
  });

  const loginLimiter = new InMemoryRateLimiter(options.loginRateLimit ?? config.rateLimit.login);
  const readLimiter = new InMemoryRateLimiter(options.readRateLimit ?? config.rateLimit.read);
  const writeLimiter = new InMemoryRateLimiter(options.writeRateLimit ?? config.rateLimit.write);
  const writeGuard = userRateLimitMiddleware(writeLimiter);

  app.use("/api", createAuthRouter({ loginLimiter, writeGuard }));
  app.use("/api", createPublicConfigRouter(config, readLimiter));
  app.use("/api", createPublicServicesRouter(readLimiter));
  app.use("/api", createPublicUsersRouter({ readLimiter }));
  app.use("/api", createAvailabilityRouter({ config, readLimiter }));
  app.use("/api", createAppointmentsRouter({ config, writeGuard }));
  app.use("/api/admin", createAdminRouter(writeGuard));
  app.use("/api/admin", createAdminUsersRouter(writeGuard));
  app.use("/api/admin", createAdminServicesRouter(writeGuard));
  app.use("/api/admin", createAdminCalendarRouter({ config, writeGuard }));
  app.use("/api/admin", createAdminExpensesRouter(writeGuard));
  app.use("/api/admin", createAdminMetricsRouter({ config }));
  app.use("/api/blocks", createBlocksRouter(writeGuard));

  app.use("/api", (_req, _res, next) => {
    next(new ApiError(404, "NOT_FOUND", "Recurso no encontrado"));
  });

  if (options.clientDir) {
    const indexHtml = path.join(options.clientDir, "index.html");
    app.use(express.static(options.clientDir));
    app.use((req, res, next) => {
      if (req.method !== "GET") {
        next();
        return;
      }
      res.sendFile(indexHtml, (err) => {
        if (err) {
          next(err);
        }
      });
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const resolved = resolveError(error);
    const requestId = typeof res.locals.requestId === "string" ? res.locals.requestId : undefined;

    if (resolved.status >= 500) {
      logger.error("request_failed", {
        requestId,
        status: resolved.status,
        code: resolved.code,
        errorName: error instanceof Error ? error.name : typeof error,
        ...(config.nodeEnv === "production" || !(error instanceof Error)
          ? {}
          : { stack: error.stack }),
      });
    } else if (resolved.status === 429) {
      logger.warn("request_rate_limited", {
        requestId,
        code: resolved.code,
      });
    }

    const body: ApiErrorResponse = toErrorBody(resolved);
    res.status(resolved.status).json(body);
  });

  return app;
}
