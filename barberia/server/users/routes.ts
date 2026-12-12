import { Router } from "express";
import type { BarberListResponse } from "../../shared/contracts.js";
import { rateLimitMiddleware, type InMemoryRateLimiter } from "../shared/rate-limit.js";
import { listActiveBarbers } from "./queries.js";

export interface UsersRouterOptions {
  readLimiter: InMemoryRateLimiter;
}

export function createPublicUsersRouter(options: UsersRouterOptions): Router {
  const router = Router();

  router.get("/barbers", rateLimitMiddleware(options.readLimiter), async (_req, res) => {
    const body: BarberListResponse = { barbers: await listActiveBarbers() };
    res.status(200).json(body);
  });

  return router;
}
