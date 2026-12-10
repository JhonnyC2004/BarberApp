import express, { type Express } from "express";
import type { HealthResponse } from "../shared/contracts";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());

  app.get("/health", (_req, res) => {
    const body: HealthResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(body);
  });

  return app;
}
