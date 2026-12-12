import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError } from "./errors.js";
import { validateQuery } from "./validation.js";

const schema = z.object({
  id: z.string().min(1),
  page: z.coerce.number().int().min(1).default(1),
});

function run(query: unknown) {
  const req = { query } as unknown as Request;
  const res = { locals: {} } as unknown as Response;
  const next = vi.fn();

  validateQuery(schema)(req, res, next as unknown as NextFunction);

  return { res, next };
}

describe("validateQuery", () => {
  it("guarda la query parseada en res.locals.query y continua sin error", () => {
    const { res, next } = run({ id: "abc" });

    expect(next).toHaveBeenCalledWith();
    expect(res.locals.query).toEqual({ id: "abc", page: 1 });
  });

  it("corta con VALIDATION_ERROR y detalles por campo sin tocar res.locals", () => {
    const { res, next } = run({ page: 0 });

    const error = next.mock.calls[0]?.[0] as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "id" }),
        expect.objectContaining({ field: "page" }),
      ]),
    );
    expect(res.locals.query).toBeUndefined();
  });
});
