export interface HealthResponse {
  status: "ok";
  timestamp: string;
}

export const APP_ROLES = ["ADMIN", "BARBER", "CLIENT"] as const;

export type AppRole = (typeof APP_ROLES)[number];

export interface AuthUser {
  id: string;
  username: string | null;
  name: string;
  role: AppRole;
}

export interface AuthResponse {
  user: AuthUser;
}

export interface RegisterRequest {
  username: string;
  fullName: string;
  phone?: string;
  password: string;
}

export interface LoginRequest {
  identifier: string;
  password: string;
}

export interface ServiceDto {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  active: boolean;
}

export interface ServiceResponse {
  service: ServiceDto;
}

export interface ServiceListResponse {
  services: ServiceDto[];
}

export interface CalendarExceptionDto {
  id: string;
  date: string;
  closed: boolean;
  openTime: string | null;
  closeTime: string | null;
  note: string | null;
}

export interface CalendarExceptionResponse {
  exception: CalendarExceptionDto;
}

export interface CalendarExceptionListResponse {
  exceptions: CalendarExceptionDto[];
}

export interface BarberBlockDto {
  id: string;
  barberId: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

export interface BarberBlockResponse {
  block: BarberBlockDto;
}

export interface BarberBlockListResponse {
  blocks: BarberBlockDto[];
}

export interface BarberDto {
  id: string;
  name: string;
}

export interface BarberListResponse {
  barbers: BarberDto[];
}

export interface AvailabilitySlotDto {
  startsAt: string;
  endsAt: string;
  blockedUntil: string;
}

export interface AvailabilityResponse {
  slots: AvailabilitySlotDto[];
}

export const APPOINTMENT_STATUSES = ["CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"] as const;

export type AppointmentStatusDto = (typeof APPOINTMENT_STATUSES)[number];

export interface AppointmentDto {
  id: string;
  clientId: string;
  barberId: string;
  serviceId: string;
  clientName?: string;
  barberName?: string;
  serviceName?: string;
  startsAt: string;
  endsAt: string;
  blockedUntil: string;
  durationMin: number;
  priceCents: number;
  status: AppointmentStatusDto;
}

export interface AppointmentResponse {
  appointment: AppointmentDto;
}

/** Paginacion simple de las lecturas de INC-11. */
export interface PaginationDto {
  limit: number;
  offset: number;
  total: number;
}

export interface AppointmentListResponse {
  appointments: AppointmentDto[];
  pagination: PaginationDto;
}

/** Body de reserva de INC-09 consumido por la UI cliente (INC-12). */
export interface CreateAppointmentRequest {
  barberId: string;
  serviceId: string;
  startsAt: string;
}

/** Bodies de las transiciones de estado de INC-10 (todos validados con Zod estricto). */
export interface CancelAppointmentRequest {
  reason?: string;
}

export interface CloseAppointmentRequest {
  status: Extract<AppointmentStatusDto, "COMPLETED" | "NO_SHOW">;
}

/** Sin campos: cualquier payload se rechaza como mass-assignment. */
export type ReopenAppointmentRequest = Record<string, never>;

export interface ReassignAppointmentRequest {
  barberId: string;
}

/** Estado de cuenta en el dominio (fuente de verdad; distinto de `banned` de auth). */
export const USER_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type UserStatusDto = (typeof USER_STATUSES)[number];

/** Módulo admin (INC-14): nunca expone email ni credenciales. */
export interface AdminUserDto {
  id: string;
  username: string | null;
  name: string;
  role: AppRole;
  status: UserStatusDto;
}

export interface AdminUserListResponse {
  users: AdminUserDto[];
}

export interface AdminUserResponse {
  user: AdminUserDto;
}

export interface UpdateUserStatusRequest {
  status: UserStatusDto;
}

/** Metricas basicas solo lectura para ADMIN (INC-17 / A6). */
export const METRICS_PERIODS = ["week", "month", "year"] as const;
export type MetricsPeriod = (typeof METRICS_PERIODS)[number];

export interface AdminMetricsDto {
  period: MetricsPeriod;
  anchorDate: string;
  startDate: string;
  endDate: string;
  startsAt: string;
  endsAt: string;
  totalAppointments: number;
  confirmedCount: number;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  distinctClients: number;
  estimatedRevenueCents: number;
  occupiedMinutes: number;
  availableMinutes: number;
  occupancyPercent: number;
  activeBarbersCount: number;
}

export interface AdminMetricsResponse {
  metrics: AdminMetricsDto;
}

/** Bodies del panel admin (INC-14); el servidor los valida con Zod estricto. */
export interface CreateServiceRequest {
  name: string;
  durationMin: number;
  priceCents: number;
  active?: boolean;
}

export type UpdateServiceRequest = Partial<CreateServiceRequest>;

export interface CreateCalendarExceptionRequest {
  date: string;
  closed: boolean;
  openTime?: string | null;
  closeTime?: string | null;
  note?: string | null;
}

export interface UpdateCalendarExceptionRequest {
  closed?: boolean;
  openTime?: string | null;
  closeTime?: string | null;
  note?: string | null;
}

export interface CreateBarberBlockRequest {
  barberId: string;
  startsAt: string;
  endsAt: string;
  reason?: string | null;
}

export interface UpdateBarberBlockRequest {
  startsAt?: string;
  endsAt?: string;
  reason?: string | null;
}

export interface AdminAppointmentQuery {
  date?: string;
  status?: AppointmentStatusDto;
  pendingClose?: boolean;
  limit?: number;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}
