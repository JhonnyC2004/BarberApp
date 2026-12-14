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
    expect(headers["retry-after"]).toBeDefined();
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
