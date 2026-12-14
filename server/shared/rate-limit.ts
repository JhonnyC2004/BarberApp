import type { NextFunction, Request, Response } from "express";
import type { AuthUser } from "../../shared/contracts.js";
import { ApiError } from "./errors.js";

export interface RateLimitOptions {
  max: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export class InMemoryRateLimiter {
  private readonly entries = new Map<string, RateLimitEntry>();

  constructor(private readonly options: RateLimitOptions) {
    if (
      !Number.isInteger(options.max) ||
      options.max < 1 ||
      !Number.isInteger(options.windowMs) ||
      options.windowMs < 1
    ) {
      throw new Error("Opciones de rate limit invalidas");
    }
  }

  consume(key: string, now = Date.now()): RateLimitDecision {
    this.prune(now);

    const entry = this.entries.get(key);
    if (!entry || now >= entry.resetAt) {
      const resetAt = now + this.options.windowMs;
      this.entries.set(key, { count: 1, resetAt });
      return {
        allowed: true,
        retryAfterSeconds: this.secondsUntil(resetAt, now),
        remaining: this.options.max - 1,
      };
    }

    if (entry.count >= this.options.max) {
      return {
        allowed: false,
        retryAfterSeconds: this.secondsUntil(entry.resetAt, now),
        remaining: 0,
      };
    }

    entry.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: this.secondsUntil(entry.resetAt, now),
      remaining: this.options.max - entry.count,
    };
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  private prune(now: number): void {
    if (this.entries.size < 1000) {
      return;
    }

    for (const [key, entry] of this.entries) {
      if (now >= entry.resetAt) {
        this.entries.delete(key);
      }
    }
  }

  private secondsUntil(resetAt: number, now: number): number {
    return Math.max(1, Math.ceil((resetAt - now) / 1000));
  }
}

/** Clave por IP para limites globales (login ya usa IP + identificador). */
export function ipRateLimitKey(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? "desconocido";
}

/** S1: clave por usuario autenticado; para anónimos se usa la IP. */
export function userRateLimitKey(req: Request, res: Response): string {
  const user = res.locals.user as AuthUser | undefined;
  return user?.id ? `user:${user.id}` : ipRateLimitKey(req);
}

/** Middleware de escrituras por usuario (o IP si no hay sesión). */
export function userRateLimitMiddleware(
  limiter: InMemoryRateLimiter,
  message = "Demasiadas escrituras. Intenta de nuevo mas tarde.",
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const decision = limiter.consume(userRateLimitKey(req, res));
    if (!decision.allowed) {
      res.setHeader("Retry-After", String(decision.retryAfterSeconds));
      next(new ApiError(429, "RATE_LIMITED", message));
      return;
    }
    next();
  };
}

/**
 * Middleware de rate limit por IP. Responde 429 con `Retry-After` y el mismo
 * formato de error uniforme que el resto de la API.
 */
export function rateLimitMiddleware(
  limiter: InMemoryRateLimiter,
  message = "Demasiadas solicitudes. Intenta de nuevo mas tarde.",
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const decision = limiter.consume(ipRateLimitKey(req));

    if (!decision.allowed) {
      res.setHeader("Retry-After", String(decision.retryAfterSeconds));
      next(new ApiError(429, "RATE_LIMITED", message));
      return;
    }

    next();
  };
}
