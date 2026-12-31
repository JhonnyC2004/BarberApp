import type {
  AdminAppointmentQuery,
  AdminClientDetailResponse,
  AdminClientListResponse,
  AdminMetricsResponse,
  AdminUserListResponse,
  AdminUserResponse,
  ApiErrorDetail,
  ApiErrorResponse,
  AppointmentListResponse,
  AppointmentResponse,
  AppointmentScope,
  AppointmentSortOrder,
  AuthResponse,
  AvailabilityResponse,
  BarberBlockListResponse,
  BarberBlockResponse,
  BarberListResponse,
  CalendarExceptionListResponse,
  CalendarExceptionResponse,
  CloseAppointmentRequest,
  CreateAppointmentRequest,
  CreateBarberBlockRequest,
  CreateCalendarExceptionRequest,
  CreateExpenseRequest,
  CreateServiceRequest,
  DuplicateExpensesResponse,
  ExpenseCategory,
  ExpenseListResponse,
  ExpenseResponse,
  LoginRequest,
  MetricsPeriod,
  PublicConfigResponse,
  RegisterRequest,
  ServiceListResponse,
  ServiceResponse,
  UpdateBarberBlockRequest,
  UpdateCalendarExceptionRequest,
  UpdateExpenseRequest,
  UpdateServiceRequest,
  UpdateUserCommissionRequest,
  UpdateUserStatusRequest,
  UserStatusDto,
} from "../../shared/contracts";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  /** D6: el servidor devuelve detalles en conflictos 409 (p. ej. citas en conflicto). */
  readonly details?: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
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

async function send(path: string, init: RequestInit = {}): Promise<Response> {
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
      body?.error.details,
    );
  }

  return response;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init);
  return (await response.json()) as T;
}

/** Los DELETE del API responden 204 sin cuerpo. */
async function emptyRequest(path: string, init: RequestInit = {}): Promise<void> {
  await send(path, init);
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

  config: () => request<PublicConfigResponse>("/api/config"),

  services: () => request<ServiceListResponse>("/api/services"),

  availability: (
    barberId: string,
    serviceId: string,
    date: string,
    serviceIds?: string[],
    signal?: AbortSignal,
  ) => {
    const params: Record<string, string> = { barberId, serviceId, date };
    if (serviceIds && serviceIds.length > 1) {
      params.serviceIds = serviceIds.join(",");
    }
    return request<AvailabilityResponse>(
      `/api/availability${query(params)}`,
      signal ? { signal } : undefined,
    );
  },

  appointments: (options?: {
    scope?: AppointmentScope;
    order?: AppointmentSortOrder;
    limit?: number;
    offset?: number;
  }) => {
    const params: Record<string, string> = { limit: String(options?.limit ?? 50) };
    if (options?.scope) {
      params.scope = options.scope;
    }
    if (options?.order) {
      params.order = options.order;
    }
    if (options?.offset !== undefined) {
      params.offset = String(options.offset);
    }
    return request<AppointmentListResponse>(`/api/appointments${query(params)}`);
  },

  /** Agenda del barbero por dia de negocio (el servidor filtra por propietario). */
  agenda: (date: string) =>
    request<AppointmentListResponse>(`/api/appointments${query({ date, limit: "100" })}`),

  /** Agenda global del admin: filtros opcionales, el servidor no filtra por propietario. */
  adminAppointments: (filters: AdminAppointmentQuery = {}) => {
    const params: Record<string, string> = { limit: String(filters.limit ?? 100) };
    if (filters.date) {
      params.date = filters.date;
    }
    if (filters.status) {
      params.status = filters.status;
    }
    if (filters.pendingClose !== undefined) {
      params.pendingClose = String(filters.pendingClose);
    }
    return request<AppointmentListResponse>(`/api/appointments${query(params)}`);
  },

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

  /** Reapertura: `{}` explicito, cualquier otro campo sera rechazado (D5). */
  reopenAppointment: (id: string) =>
    request<AppointmentResponse>(
      `/api/appointments/${encodeURIComponent(id)}/reopen`,
      jsonBody("POST", {}),
    ),

  reassignAppointment: (id: string, barberId: string) =>
    request<AppointmentResponse>(
      `/api/appointments/${encodeURIComponent(id)}/reassign`,
      jsonBody("POST", { barberId }),
    ),

  // --- Panel admin: staff, clientes, gastos, servicios, calendario y bloqueos (INC-14/M10) ---

  adminUsers: (scope?: "all" | "staff" | "clients") =>
    request<AdminUserListResponse>(`/api/admin/users${scope ? query({ scope }) : ""}`),

  adminClients: (filters?: { q?: string; status?: UserStatusDto }) => {
    const params: Record<string, string> = {};
    if (filters?.q?.trim()) {
      params.q = filters.q.trim();
    }
    if (filters?.status) {
      params.status = filters.status;
    }
    const qs = Object.keys(params).length > 0 ? query(params) : "";
    return request<AdminClientListResponse>(`/api/admin/clients${qs}`);
  },

  adminClientDetail: (id: string) =>
    request<AdminClientDetailResponse>(`/api/admin/clients/${encodeURIComponent(id)}`),

  adminExpenses: (filters?: { month?: string; category?: ExpenseCategory }) => {
    const params: Record<string, string> = {};
    if (filters?.month) {
      params.month = filters.month;
    }
    if (filters?.category) {
      params.category = filters.category;
    }
    const qs = Object.keys(params).length > 0 ? query(params) : "";
    return request<ExpenseListResponse>(`/api/admin/expenses${qs}`);
  },

  createExpense: (body: CreateExpenseRequest) =>
    request<ExpenseResponse>("/api/admin/expenses", jsonBody("POST", body)),

  updateExpense: (id: string, body: UpdateExpenseRequest) =>
    request<ExpenseResponse>(
      `/api/admin/expenses/${encodeURIComponent(id)}`,
      jsonBody("PATCH", body),
    ),

  deleteExpense: (id: string) =>
    emptyRequest(`/api/admin/expenses/${encodeURIComponent(id)}`, { method: "DELETE" }),

  duplicatePreviousMonthExpenses: (targetMonth: string) =>
    request<DuplicateExpensesResponse>(
      "/api/admin/expenses/duplicate-month",
      jsonBody("POST", { targetMonth }),
    ),

  updateUserStatus: (id: string, status: UserStatusDto) =>
    request<AdminUserResponse>(
      `/api/admin/users/${encodeURIComponent(id)}/status`,
      jsonBody("PATCH", { status } satisfies UpdateUserStatusRequest),
    ),

  updateBarberCommission: (id: string, commissionPercent: number | null) =>
    request<AdminUserResponse>(
      `/api/admin/users/${encodeURIComponent(id)}/commission`,
      jsonBody("PATCH", { commissionPercent } satisfies UpdateUserCommissionRequest),
    ),

  adminServices: () => request<ServiceListResponse>("/api/admin/services"),

  createService: (body: CreateServiceRequest) =>
    request<ServiceResponse>("/api/admin/services", jsonBody("POST", body)),

  updateService: (id: string, body: UpdateServiceRequest) =>
    request<ServiceResponse>(
      `/api/admin/services/${encodeURIComponent(id)}`,
      jsonBody("PATCH", body),
    ),

  calendarExceptions: () =>
    request<CalendarExceptionListResponse>("/api/admin/calendar-exceptions"),

  createCalendarException: (body: CreateCalendarExceptionRequest) =>
    request<CalendarExceptionResponse>("/api/admin/calendar-exceptions", jsonBody("POST", body)),

  updateCalendarException: (id: string, body: UpdateCalendarExceptionRequest) =>
    request<CalendarExceptionResponse>(
      `/api/admin/calendar-exceptions/${encodeURIComponent(id)}`,
      jsonBody("PATCH", body),
    ),

  deleteCalendarException: (id: string) =>
    emptyRequest(`/api/admin/calendar-exceptions/${encodeURIComponent(id)}`, { method: "DELETE" }),

  blocks: (barberId?: string) =>
    request<BarberBlockListResponse>(`/api/blocks${barberId ? query({ barberId }) : ""}`),

  createBlock: (body: CreateBarberBlockRequest) =>
    request<BarberBlockResponse>("/api/blocks", jsonBody("POST", body)),

  updateBlock: (id: string, body: UpdateBarberBlockRequest) =>
    request<BarberBlockResponse>(`/api/blocks/${encodeURIComponent(id)}`, jsonBody("PATCH", body)),

  deleteBlock: (id: string) =>
    emptyRequest(`/api/blocks/${encodeURIComponent(id)}`, { method: "DELETE" }),

  adminMetrics: (period: MetricsPeriod, anchorDate?: string) => {
    const params: Record<string, string> = { period };
    if (anchorDate) {
      params.anchorDate = anchorDate;
    }
    return request<AdminMetricsResponse>(`/api/admin/metrics${query(params)}`);
  },
};
