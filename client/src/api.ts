import type {
  ApiErrorResponse,
  AppointmentListResponse,
  AppointmentResponse,
  CloseAppointmentRequest,
  AuthResponse,
  AvailabilityResponse,
  BarberListResponse,
  CreateAppointmentRequest,
  LoginRequest,
  RegisterRequest,
  ServiceListResponse,
} from "../../shared/contracts";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/** M-03: la SPA registra aqui su transicion a login cuando una llamada da 401. */
export function onUnauthorized(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

function query(params: Record<string, string>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    search.set(key, value);
  }
  return `?${search.toString()}`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (!response.ok) {
    if (response.status === 401) {
      unauthorizedHandler?.();
    }

    let body: ApiErrorResponse | null = null;
    try {
      body = (await response.json()) as ApiErrorResponse;
    } catch {
      // Un proxy o error de red puede no devolver JSON; se usa un code generico.
    }
    throw new ApiClientError(
      response.status,
      body?.error.code ?? "REQUEST_FAILED",
      body?.error.message ?? `HTTP ${response.status}`,
    );
  }

  return (await response.json()) as T;
}

function jsonBody(method: string, body: object, headers?: HeadersInit): RequestInit {
  return { method, body: JSON.stringify(body), headers };
}

export const api = {
  me: () => request<AuthResponse>("/api/me"),

  register: (body: RegisterRequest) =>
    request<AuthResponse>("/api/register", jsonBody("POST", body)),

  login: (body: LoginRequest) => request<AuthResponse>("/api/login", jsonBody("POST", body)),

  logout: async (): Promise<void> => {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      credentials: "same-origin",
    });
    if (!response.ok) {
      throw new ApiClientError(response.status, "LOGOUT_FAILED", "No se pudo cerrar sesion");
    }
  },

  barbers: () => request<BarberListResponse>("/api/barbers"),

  services: () => request<ServiceListResponse>("/api/services"),

  availability: (barberId: string, serviceId: string, date: string) =>
    request<AvailabilityResponse>(`/api/availability${query({ barberId, serviceId, date })}`),

  appointments: () => request<AppointmentListResponse>("/api/appointments?limit=50"),

  /** Agenda del barbero por dia de negocio (el servidor filtra por propietario). */
  agenda: (date: string) =>
    request<AppointmentListResponse>(`/api/appointments${query({ date, limit: "100" })}`),

  /** Cierre manual: el servidor valida la ventana y responde 409 si es temprano. */
  closeAppointment: (id: string, body: CloseAppointmentRequest) =>
    request<AppointmentResponse>(
      `/api/appointments/${encodeURIComponent(id)}/close`,
      jsonBody("POST", body),
    ),

  /** La clave de idempotencia se genera por intento en la UI. */
  createAppointment: (body: CreateAppointmentRequest, idempotencyKey: string) =>
    request<AppointmentResponse>(
      "/api/appointments",
      jsonBody("POST", body, { "Idempotency-Key": idempotencyKey }),
    ),

  /** Body JSON explicito: `{}` o `{ reason }` (INC-10 M-01 quedo diferido). */
  cancelAppointment: (id: string, reason?: string) =>
    request<AppointmentResponse>(
      `/api/appointments/${encodeURIComponent(id)}/cancel`,
      jsonBody("POST", reason ? { reason } : {}),
    ),
};
