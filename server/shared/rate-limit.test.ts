import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./errors.js";
import {
  InMemoryRateLimiter,
  ipRateLimitKey,
  rateLimitMiddleware,
  userRateLimitKey,
  userRateLimitMiddleware,
} from "./rate-limit.js";

describe("InMemoryRateLimiter", () => {
  it("permite hasta el maximo y luego bloquea", () => {
    const limiter = new InMemoryRateLimiter({ max: 2, windowMs: 1000 });

    expect(limiter.consume("cliente", 0).allowed).toBe(true);
    expect(limiter.consume("cliente", 100).allowed).toBe(true);

    const blocked = limiter.consume("cliente", 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(1);
  });

  it("separa claves y reinicia al expirar la ventana", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 1000 });

    expect(limiter.consume("a", 0).allowed).toBe(true);
    expect(limiter.consume("a", 500).allowed).toBe(false);
    expect(limiter.consume("b", 500).allowed).toBe(true);
    expect(limiter.consume("a", 1000).allowed).toBe(true);
  });

  it("permite reiniciar una clave", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 1000 });

    expect(limiter.consume("a", 0).allowed).toBe(true);
    expect(limiter.consume("a", 1).allowed).toBe(false);

    limiter.reset("a");
    expect(limiter.consume("a", 2).allowed).toBe(true);
  });

  it("rechaza opciones invalidas", () => {
    expect(() => new InMemoryRateLimiter({ max: 0, windowMs: 1000 })).toThrow();
    expect(() => new InMemoryRateLimiter({ max: 1, windowMs: 0 })).toThrow();
    expect(() => new InMemoryRateLimiter({ max: 1, windowMs: 1000, maxEntries: 0 })).toThrow();
  });

  it("purga entradas expiradas al superar el umbral de 1000 claves", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 1000 });

    for (let index = 0; index < 1000; index += 1) {
      limiter.consume(`k-${index}`, 0);
    }
    expect(limiter.size).toBe(1000);

    limiter.consume("fresh", 1500);
    expect(limiter.size).toBe(1);
  });

  it("acota la memoria a maxEntries expulsando la clave más antigua [M-03]", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 60_000, maxEntries: 3 });

    limiter.consume("k1", 0);
    limiter.consume("k2", 1);
    limiter.consume("k3", 2);
    expect(limiter.size).toBe(3);

    limiter.consume("k4", 3);
    expect(limiter.size).toBe(3);
    // k1 fue expulsada; k2 y k3 siguen presentes y agotadas.
    expect(limiter.consume("k2", 4).allowed).toBe(false);
    expect(limiter.consume("k3", 4).allowed).toBe(false);
  });
});

function fakeRequest(ip?: string, remoteAddress?: string): Request {
  return { ip, socket: { remoteAddress } } as unknown as Request;
}

function fakeResponse(): { res: Response; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  const res = {
    setHeader: (name: string, value: string) => {
      headers[name.toLowerCase()] = value;
    },
  } as unknown as Response;

  return { res, headers };
}

describe("ipRateLimitKey", () => {
  it("prioriza req.ip y cae a socket.remoteAddress o a 'desconocido'", () => {
    expect(ipRateLimitKey(fakeRequest("1.2.3.4", "5.6.7.8"))).toBe("1.2.3.4");
    expect(ipRateLimitKey(fakeRequest(undefined, "5.6.7.8"))).toBe("5.6.7.8");
    expect(ipRateLimitKey(fakeRequest())).toBe("desconocido");
  });
});

describe("userRateLimitKey (S1)", () => {
  it("usa el usuario autenticado y cae a la IP si no hay sesión", () => {
    const req = fakeRequest("1.1.1.1");
    const { res } = fakeResponse();
    Object.assign(res, { locals: {} });

    expect(userRateLimitKey(req, res)).toBe("1.1.1.1");
    Object.assign(res, { locals: { user: { id: "user-1" } } });
    expect(userRateLimitKey(req, res)).toBe("user:user-1");
  });

  it("el guard de escrituras separa cupos por usuario", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 60_000 });
    const guard = userRateLimitMiddleware(limiter);
    const { res, headers } = fakeResponse();
    Object.assign(res, { locals: { user: { id: "user-1" } } });
    const next = vi.fn();

    guard(fakeRequest("1.1.1.1"), res, next as unknown as NextFunction);
    expect(next).toHaveBeenCalledWith();

    guard(fakeRequest("1.1.1.1"), res, next as unknown as NextFunction);
    const error = next.mock.calls[1]?.[0] as ApiError;
    expect(error.status).toBe(429);
    expect(error.code).toBe("RATE_LIMITED");
    expect(headers["retry-after"]).toBeDefined();

    // Otro usuario desde la misma IP conserva su propio cupo.
    const { res: resOther } = fakeResponse();
    Object.assign(resOther, { locals: { user: { id: "user-2" } } });
    const nextOther = vi.fn();
    guard(fakeRequest("1.1.1.1"), resOther, nextOther as unknown as NextFunction);
    expect(nextOther).toHaveBeenCalledWith();
  });
});

describe("rateLimitMiddleware", () => {
  it("deja pasar mientras hay cupo, sin cabeceras de bloqueo", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 60_000 });
    const { res, headers } = fakeResponse();
    const next = vi.fn();

    rateLimitMiddleware(limiter)(fakeRequest("1.1.1.1"), res, next as unknown as NextFunction);

    expect(next).toHaveBeenCalledWith();
    expect(headers["retry-after"]).toBeUndefined();
  });

  it("corta con 429 RATE_LIMITED y Retry-After al agotar el cupo", () => {
    const limiter = new InMemoryRateLimiter({ max: 1, windowMs: 60_000 });
    limiter.consume("1.1.1.1");

    const { res, headers } = fakeResponse();
    const next = vi.fn();

    rateLimitMiddleware(limiter)(fakeRequest("1.1.1.1"), res, next as unknown as NextFunction);

    const error = next.mock.calls[0]?.[0] as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(429);
    expect(error.code).toBe("RATE_LIMITED");
    expect(headers["retry-after"]).toBeDefined();
    expect(Number(headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });
});
