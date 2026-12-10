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
