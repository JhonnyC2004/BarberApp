import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import type { ApiErrorResponse, HealthResponse } from "../shared/contracts.js";
import { createAdminUsersRouter } from "./admin/routes.js";
import { auth } from "./auth/auth.js";
import { createAdminRouter, createAuthRouter } from "./auth/routes.js";
import { blockAuthAdminEndpoints, rejectInactiveSession } from "./auth/session.js";
import { createAppointmentsRouter } from "./appointments/routes.js";
import { createAvailabilityRouter } from "./availability/routes.js";
import { createBlocksRouter } from "./blocks/routes.js";
import { createAdminCalendarRouter } from "./calendar/routes.js";
import { createAdminServicesRouter, createPublicServicesRouter } from "./services/routes.js";
import { loadConfig, type AppConfig } from "./shared/config.js";
import { ApiError, resolveError, toErrorBody } from "./shared/errors.js";
import { requestLogger } from "./shared/http.js";
import { logger } from "./shared/logger.js";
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
}

export function createApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? loadConfig();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.nodeEnv === "production" ? 1 : false);

  app.use(requestLogger());
  app.use(securityHeaders(config.auth.baseUrl.startsWith("https://")));

  // F-1/F-2: Better Auth se gestiona solo; se filtran sesiones INACTIVE y los
  // endpoints admin del plugin no deseados antes de llegar a su handler.
  app.all(
    "/api/auth/*splat",
    blockAuthAdminEndpoints(),
    rejectInactiveSession(),
    toNodeHandler(auth),
  );

  app.use("/api", originGuard(config.auth.trustedOrigins));
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_req, res) => {
    const body: HealthResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(body);
  });

  const loginLimiter = new InMemoryRateLimiter(options.loginRateLimit ?? config.rateLimit.login);
  const readLimiter = new InMemoryRateLimiter(options.readRateLimit ?? config.rateLimit.read);
  const writeLimiter = new InMemoryRateLimiter(options.writeRateLimit ?? config.rateLimit.write);
  const writeGuard = userRateLimitMiddleware(writeLimiter);

  app.use("/api", createAuthRouter({ loginLimiter, writeGuard }));
  app.use("/api", createPublicServicesRouter(readLimiter));
  app.use("/api", createPublicUsersRouter({ readLimiter }));
  app.use("/api", createAvailabilityRouter({ config, readLimiter }));
  app.use("/api", createAppointmentsRouter({ config, writeGuard }));
  app.use("/api/admin", createAdminRouter(writeGuard));
  app.use("/api/admin", createAdminUsersRouter(writeGuard));
  app.use("/api/admin", createAdminServicesRouter(writeGuard));
  app.use("/api/admin", createAdminCalendarRouter({ config, writeGuard }));
  app.use("/api/blocks", createBlocksRouter(writeGuard));

  app.use("/api", (_req, _res, next) => {
    next(new ApiError(404, "NOT_FOUND", "Recurso no encontrado"));
  });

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
