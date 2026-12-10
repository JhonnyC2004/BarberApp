import type { NextFunction, Request, Response } from "express";
import { ApiError } from "./errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/$/, "");
}

export function originGuard(trustedOrigins: string[]) {
  const allowed = new Set(trustedOrigins.map(normalizeOrigin));

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const origin = req.get("origin");
    if (!origin) {
      next();
      return;
    }

    if (allowed.has(normalizeOrigin(origin))) {
      next();
      return;
    }

    next(new ApiError(403, "CSRF_ORIGIN_FORBIDDEN", "Origen no permitido"));
  };
}
