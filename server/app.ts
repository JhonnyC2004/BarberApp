import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import type { ApiErrorResponse, HealthResponse } from "../shared/contracts.js";
import { auth } from "./auth/auth.js";
import { createAdminRouter, createAuthRouter } from "./auth/routes.js";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");

  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json());

  app.get("/health", (_req, res) => {
    const body: HealthResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(body);
  });

  app.use("/api", createAuthRouter());
  app.use("/api/admin", createAdminRouter());

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const body: ApiErrorResponse = {
      error: { code: "INTERNAL_ERROR", message: "Error interno" },
    };
    res.status(500).json(body);
  });

  return app;
}
