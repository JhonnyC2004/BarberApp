import { describe, expect, it } from "vitest";
import { InMemoryRateLimiter } from "./rate-limit.js";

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
