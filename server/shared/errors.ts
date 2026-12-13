import type { ApiErrorDetail, ApiErrorResponse } from "../../shared/contracts.js";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ResolvedError {
  status: number;
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function resolveError(error: unknown): ResolvedError {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  // M-04: Express lanza URIError al decodificar un path malformado (p. ej. %FF).
  if (error instanceof URIError) {
    return { status: 400, code: "VALIDATION_ERROR", message: "Datos invalidos" };
  }

  if (isRecord(error)) {
    if (error.type === "entity.parse.failed") {
      return { status: 400, code: "INVALID_JSON", message: "JSON invalido" };
    }

    if (error.type === "entity.too.large") {
      return {
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        message: "Carga demasiado grande",
      };
    }
  }

  return { status: 500, code: "INTERNAL_ERROR", message: "Error interno" };
}

export function toErrorBody(resolved: ResolvedError): ApiErrorResponse {
  return {
    error: {
      code: resolved.code,
      message: resolved.message,
      ...(resolved.details ? { details: resolved.details } : {}),
    },
  };
}
