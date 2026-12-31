export interface HealthResponse {
  status: "ok";
  timestamp: string;
}

/** Parámetros públicos de reserva y cancelación consumidos por la SPA (DC-5 / I-03). */
export interface PublicConfigResponse {
  bookingHorizonDays: number;
  minLeadMinutes: number;
  cancellationWindowHours: number;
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

export const APPOINTMENT_SORT_ORDERS = ["asc", "desc"] as const;
export type AppointmentSortOrder = (typeof APPOINTMENT_SORT_ORDERS)[number];

export const APPOINTMENT_SCOPES = ["upcoming", "past"] as const;
export type AppointmentScope = (typeof APPOINTMENT_SCOPES)[number];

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
  /** Lista opcional cuando el cliente selecciona más de un servicio en la misma visita. */
  serviceIds?: string[];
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

/** Módulo admin (INC-14 / Fase B): nunca expone email ni credenciales. */
export interface AdminUserDto {
  id: string;
  username: string | null;
  name: string;
  role: AppRole;
  status: UserStatusDto;
  /** Porcentaje de comisión configurable para barberos (`0..100` o `null`). */
  commissionPercent?: number | null;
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

export interface UpdateUserCommissionRequest {
  commissionPercent: number | null;
}

/** Módulo clientes exclusivo ADMIN (INC-25): teléfono solo visible aquí, nunca en logs. */
export type ClientSegmentTag = "VIP" | "FREQUENT" | "NEW" | "AT_RISK" | "INACTIVE" | "REGULAR";

export interface AdminClientSummaryDto {
  id: string;
  username: string | null;
  name: string;
  phone: string | null;
  status: UserStatusDto;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  totalSpentCents: number;
  lastVisitAt: string | null;
  hasUpcomingAppointment: boolean;
  tag: ClientSegmentTag;
  // Fase A — Fidelización accionable y perfil de consumo
  avgDaysBetweenVisits: number | null;
  daysSinceLastVisit: number | null;
  isOverdueByCadence: boolean;
  avgTicketCents: number;
  favoriteServiceName: string | null;
  favoriteServiceSharePercent: number | null;
  preferredBarberId: string | null;
  preferredBarberName: string | null;
  preferredSlotLabel: string | null;
  isSingleServiceCandidate: boolean;
  isSecondVisitCandidate: boolean;
  reliabilityCancelPercent: number;
  reliabilityNoShowPercent: number;
}

export interface AdminClientListResponse {
  clients: AdminClientSummaryDto[];
}

export interface AdminClientAppointmentDto {
  id: string;
  startsAt: string;
  durationMin: number;
  priceCents: number;
  status: AppointmentStatusDto;
  barberName: string;
  serviceName: string;
}

export interface AdminClientDetailDto extends AdminClientSummaryDto {
  appointments: AdminClientAppointmentDto[];
}

export interface AdminClientDetailResponse {
  client: AdminClientDetailDto;
}

/** Módulo de gastos del local exclusivo ADMIN (INC-26). */
export const EXPENSE_CATEGORIES = [
  "RENT",
  "UTILITIES",
  "INTERNET",
  "PAYROLL",
  "TOOLS",
  "SUPPLIES",
  "MARKETING",
  "OTHER",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface ExpenseDto {
  id: string;
  category: ExpenseCategory;
  description: string;
  amountCents: number;
  expenseDate: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseListResponse {
  expenses: ExpenseDto[];
  totalAmountCents: number;
}

export interface ExpenseResponse {
  expense: ExpenseDto;
}

export interface CreateExpenseRequest {
  category: ExpenseCategory;
  description: string;
  amountCents: number;
  expenseDate: string;
  note?: string | null;
}

export type UpdateExpenseRequest = Partial<CreateExpenseRequest>;

export interface DuplicateExpensesRequest {
  /** Mes destino en formato `YYYY-MM`. */
  targetMonth: string;
}

export interface DuplicateExpensesResponse {
  createdCount: number;
  expenses: ExpenseDto[];
}

/** Metricas basicas solo lectura para ADMIN (INC-17 / A6) + extension M10 (INC-27/28). */
export const METRICS_PERIODS = ["week", "month", "year"] as const;
export type MetricsPeriod = (typeof METRICS_PERIODS)[number];

export interface MetricsSeriesPointDto {
  label: string;
  revenueCents: number;
  expensesCents: number;
  /** `true` cuando el inicio del tramo es estrictamente posterior a hoy (`F11`). */
  isFuture?: boolean;
}

export interface MetricsExpenseCategoryDto {
  category: ExpenseCategory;
  amountCents: number;
}

export interface MetricsTopServiceDto {
  serviceId: string;
  serviceName: string;
  count: number;
  revenueCents: number;
}

export interface MetricsBarberPerformanceDto {
  barberId: string;
  barberName: string;
  completedCount: number;
  noShowCount: number;
  revenueCents: number;
  occupancyPercent: number;
  /** `true` para barberos activos; `false` para históricos con citas en el rango (`F3`). */
  active?: boolean;
  /** Comisión configurada del barbero (`0..100` o `null` si aún no se configura, Fase B). */
  commissionPercent?: number | null;
  /** Comisión estimada en centavos sobre `revenueCents` (`null` si no hay comisión configurada). */
  estimatedCommissionCents?: number | null;
}

/** Cliente con citas productivas en una celda del mapa de demanda (Fase C). */
export interface MetricsHeatmapClientDto {
  clientId: string;
  clientName: string;
  /** Número de citas productivas del cliente en esta franja dentro del periodo. */
  visitsCount: number;
  /** Fecha/hora ISO de la cita más reciente en esta franja. */
  lastStartsAt: string;
  /** Servicio (o combo resumido) de la cita más reciente en esta franja. */
  lastServiceName?: string;
  /** Barbero de la cita más reciente en esta franja. */
  lastBarberName?: string;
}

/** Celda del mapa de horas pico y huecos muertos (Fase C). */
export interface MetricsHeatmapCellDto {
  /** Día de semana JS (`1` = Lun .. `6` = Sáb, `0` = Dom). */
  dayOfWeek: number;
  /** Hora local (`0..23`) en `America/Guayaquil`. */
  hour: number;
  /** Citas productivas (`COMPLETED` + `CONFIRMED`) en esa franja. */
  count: number;
  /** Clientes que tuvieron citas en esa franja, ordenados por visitas y recencia. */
  clients?: MetricsHeatmapClientDto[];
  /** Total de clientes distintos en la franja (útil cuando la lista se acota). */
  totalClientsCount?: number;
}

export interface MetricsDemandHeatmapDto {
  days: number[];
  hours: number[];
  maxCount: number;
  cells: MetricsHeatmapCellDto[];
  peakCell: MetricsHeatmapCellDto | null;
  quietCell: MetricsHeatmapCellDto | null;
}

/** Resumen operativo «Cierre de hoy» cuando el rango activo incluye la fecha actual (Fase B). */
export interface MetricsTodayClosingDto {
  date: string;
  collectedCents: number;
  completedCount: number;
  pendingCloseCount: number;
  pendingCloseCents: number;
  upcomingCount: number;
  upcomingCents: number;
  noShowCount: number;
  noShowCents: number;
}

export interface MetricsTopClientDto {
  clientId: string;
  clientName: string;
  visitsCount: number;
  totalSpentCents: number;
}

export interface MetricsAtRiskClientDto {
  clientId: string;
  clientName: string;
  lastVisitAt: string;
  /** Teléfono exclusivo para contacto operativo ADMIN; nunca se registra en logs (`F2`). */
  clientPhone?: string | null;
}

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
  // M10 (INC-27 / INC-28): analítica financiera, operativa y de clientes.
  previousRevenueCents: number;
  revenueDeltaPercent: number | null;
  projectedRevenueCents: number;
  totalExpensesCents: number;
  netProfitCents: number;
  profitMarginPercent: number | null;
  averageTicketCents: number;
  noShowRatePercent: number;
  cancellationRatePercent: number;
  newClientsCount: number;
  returningClientsCount: number;
  atRiskClientsCount: number;
  atRiskClients: MetricsAtRiskClientDto[];
  topClients: MetricsTopClientDto[];
  expensesByCategory: MetricsExpenseCategoryDto[];
  topServices: MetricsTopServiceDto[];
  barberPerformance: MetricsBarberPerformanceDto[];
  series: MetricsSeriesPointDto[];
  // Clarify / analítica honesta (`F5`, `F7`) + Fase B («Cierre de hoy») + Fase C (heatmap).
  pendingCloseCount?: number;
  pendingCloseRevenueCents?: number;
  isPartialPeriod?: boolean;
  previousCompareLabel?: string;
  todayClosing?: MetricsTodayClosingDto;
  demandHeatmap?: MetricsDemandHeatmapDto;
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
  scope?: AppointmentScope;
  order?: AppointmentSortOrder;
  limit?: number;
  offset?: number;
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
