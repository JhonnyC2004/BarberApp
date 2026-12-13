import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { ApiErrorDetail } from "../../shared/contracts.js";
import { ApiError } from "./errors.js";

export function formatZodIssues(error: z.ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    field:
      issue.path.length > 0 ? issue.path.map((segment) => String(segment)).join(".") : "(root)",
    message: issue.message,
  }));
}

export function validateBody(schema: z.ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", formatZodIssues(result.error)));
      return;
    }

    req.body = result.data;
    next();
  };
}

/** Valida `req.params` y deja el resultado tipado en `res.locals.params`. */
export function validateParams(schema: z.ZodType) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", formatZodIssues(result.error)));
      return;
    }

    res.locals.params = result.data;
    next();
  };
}

/**
 * Valida `req.query` y deja el resultado tipado en `res.locals.query`.
 * En Express 5 `req.query` es de solo lectura, por eso no se reasigna.
 */
export function validateQuery(schema: z.ZodType) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", formatZodIssues(result.error)));
      return;
    }

    res.locals.query = result.data;
    next();
  };
}
