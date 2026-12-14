import type { NextFunction, Request, Response } from "express";
import { ApiError } from "./errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** CSP para una SPA servida desde el mismo origen, sin recursos externos. */
const SPA_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** S3: cabeceras básicas; HSTS solo cuando la URL base es HTTPS. */
export function securityHeaders(https: boolean) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Content-Security-Policy", SPA_CSP);
    if (https) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  };
}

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
