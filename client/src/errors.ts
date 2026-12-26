import type { ApiErrorDetail } from "../../shared/contracts";
import { ApiClientError } from "./api";

export interface Notice {
  kind: "error" | "success";
  text: string;
  /** D6: detalles de un 409 (p. ej. la lista de citas en conflicto). */
  details?: ApiErrorDetail[];
}

export type Operation = "reserve" | "cancel" | "close" | "auth" | "generic";

/** Codigos del API (AGENTS §6): mensaje especifico en vez de un texto unico. */
const CODE_MESSAGES: Record<string, string> = {
  SLOT_UNAVAILABLE: "Ese horario ya no está disponible. Elige otro.",
  IDEMPOTENCY_CONFLICT: "Ya enviaste esta reserva con otros datos. Revisa tus citas.",
  CANCELLATION_WINDOW_CLOSED: "Ya no es posible cancelar: faltan menos de 4 horas.",
  CANCEL_WINDOW_CLOSED: "Ya no es posible cancelar: faltan menos de 4 horas.",
  INVALID_STATE: "La cita cambió de estado. Actualiza la lista.",
  CLOSE_TOO_EARLY: "La cita aún no está lista para cerrar.",
  APPOINTMENT_CONFLICT: "Hay citas confirmadas en el rango. Resuélvelas antes.",
  CALENDAR_EXCEPTION_EXISTS: "Ya existe una excepción para esa fecha.",
  REASSIGN_NOT_ALLOWED: "Esa cita no se puede reasignar.",
  BARBER_INACTIVE: "El barbero no está activo.",
  FORBIDDEN: "Tu sesión no permite realizar esta acción.",
  UNAUTHENTICATED: "Tu sesión terminó. Ingresa de nuevo.",
  INVALID_CREDENTIALS: "Usuario, teléfono o contraseña incorrectos.",
  USER_EXISTS: "Ese usuario o teléfono ya está registrado.",
  VALIDATION_ERROR: "Revisa los datos enviados.",
  RATE_LIMITED: "Demasiados intentos. Espera un momento.",
};

function cancellationWindowClosedMessage(hours: number): string {
  const unit = hours === 1 ? "hora" : "horas";
  return `Ya no es posible cancelar: faltan menos de ${hours} ${unit}.`;
}

/** M-01: un 409 significa cosas distintas segun la operacion y el error.code. */
export function errorMessage(
  error: unknown,
  fallback: string,
  operation: Operation = "generic",
  cancellationWindowHours = 4,
): string {
  if (error instanceof ApiClientError) {
    if (error.code === "SLOT_UNAVAILABLE" && operation === "cancel") {
      return "No se pudo cancelar la cita. Vuelve a intentarlo.";
    }
    if (error.code === "SLOT_UNAVAILABLE" && operation === "close") {
      return "No se pudo cerrar la cita. Vuelve a intentarlo.";
    }
    if (error.code === "CANCELLATION_WINDOW_CLOSED" || error.code === "CANCEL_WINDOW_CLOSED") {
      return cancellationWindowClosedMessage(cancellationWindowHours);
    }
    return CODE_MESSAGES[error.code] ?? (error.message || fallback);
  }

  return fallback;
}

/** D6: convierte un error del API en aviso, conservando `error.details`. */
export function noticeFromError(
  error: unknown,
  fallback: string,
  operation: Operation = "generic",
  cancellationWindowHours = 4,
): Notice {
  const details = error instanceof ApiClientError ? error.details : undefined;
  return {
    kind: "error",
    text: errorMessage(error, fallback, operation, cancellationWindowHours),
    ...(details && details.length > 0 ? { details } : {}),
  };
}
