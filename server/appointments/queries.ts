import { AppointmentStatus, type Prisma, type Role, type UserStatus } from "@prisma/client";
import type { AppointmentScope, AppointmentSortOrder } from "../../shared/contracts.js";
import { businessDayRange } from "../calendar/calendar.js";
import { prisma } from "../db/prisma.js";
import type { CloseStatus } from "./status.js";

/**
 * Q2 (INC-20) / P-03: incluye unicamente nombres de cliente, barbero y servicio
 * (nunca email, telefono ni credenciales) y ordena `items` de forma determinista.
 */
export const APPOINTMENT_NAMES_INCLUDE = {
  client: { select: { name: true } },
  barber: { select: { name: true } },
  service: { select: { name: true } },
  items: {
    include: { service: { select: { name: true } } },
    orderBy: [{ service: { name: "asc" } }, { serviceId: "asc" }],
  },
} as const satisfies Prisma.AppointmentInclude;

export type AppointmentWithNames = Prisma.AppointmentGetPayload<{
  include: typeof APPOINTMENT_NAMES_INCLUDE;
}>;

/** Cita (o parte de ella) que ocupa `[startsAt, blockedUntil)`, buffer incluido. */
export interface OccupyingAppointment {
  status: AppointmentStatus;
  startsAt: Date;
  blockedUntil: Date;
}

export interface AppointmentConflictRecord {
  id: string;
  barberId: string;
  startsAt: Date;
  endsAt: Date;
  blockedUntil: Date;
}

/**
 * Interfaz publica del modulo de citas para consumidores de solo lectura.
 * `calendar` la usa para validar citas contra feriados y bloqueos (AGENTS §6).
 */
export async function findOccupyingAppointmentsForBarber(
  barberId: string,
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
): Promise<OccupyingAppointment[]> {
  return client.appointment.findMany({
    where: {
      barberId,
      status: { not: AppointmentStatus.CANCELLED },
      startsAt: { lt: rangeEnd },
      blockedUntil: { gt: rangeStart },
    },
    select: { status: true, startsAt: true, blockedUntil: true },
  });
}

export async function findConfirmedAppointmentsInRange(
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
  barberId?: string,
): Promise<AppointmentConflictRecord[]> {
  return client.appointment.findMany({
    where: {
      ...(barberId ? { barberId } : {}),
      status: AppointmentStatus.CONFIRMED,
      startsAt: { lt: rangeEnd },
      blockedUntil: { gt: rangeStart },
    },
    select: {
      id: true,
      barberId: true,
      startsAt: true,
      endsAt: true,
      blockedUntil: true,
    },
  });
}

export async function findAppointmentByClientAndIdempotencyKey(
  client: Prisma.TransactionClient,
  clientId: string,
  idempotencyKey: string,
): Promise<AppointmentWithNames | null> {
  return client.appointment.findUnique({
    where: {
      clientId_idempotencyKey: { clientId, idempotencyKey },
    },
    include: APPOINTMENT_NAMES_INCLUDE,
  });
}

export async function findAppointmentById(
  client: Prisma.TransactionClient,
  id: string,
): Promise<AppointmentWithNames | null> {
  return client.appointment.findUnique({ where: { id }, include: APPOINTMENT_NAMES_INCLUDE });
}

/**
 * Transiciones condicionales (INC-10): el `where` incluye el estado esperado,
 * de modo que una transicion concurrente gana y esta no la sobrescribe.
 * Devuelven `null` cuando la condicion no se cumplio (0 filas actualizadas).
 */
export async function cancelConfirmedAppointment(
  client: Prisma.TransactionClient,
  id: string,
  cancelledAt: Date,
  cancellationReason: string | null,
): Promise<AppointmentWithNames | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: AppointmentStatus.CONFIRMED },
    data: { status: AppointmentStatus.CANCELLED, cancelledAt, cancellationReason },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}

export async function closeConfirmedAppointment(
  client: Prisma.TransactionClient,
  id: string,
  target: CloseStatus,
): Promise<AppointmentWithNames | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: AppointmentStatus.CONFIRMED },
    data: { status: target },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}

export async function reopenClosedAppointment(
  client: Prisma.TransactionClient,
  id: string,
): Promise<AppointmentWithNames | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: { in: [AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW] } },
    data: { status: AppointmentStatus.CONFIRMED },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}

/** Alcance de lectura de INC-11: el `ADMIN` es la unica excepcion a la propiedad. */
export type AppointmentReader =
  { role: "CLIENT"; clientId: string } | { role: "BARBER"; barberId: string } | { role: "ADMIN" };

export interface AppointmentListFilters {
  /** Fecha de negocio `YYYY-MM-DD` convertida a rango UTC con `businessDayRange`. */
  date?: string;
  status?: AppointmentStatus;
  /** B8: `CONFIRMED` con `ends_at <= now` (sin hueco por buffer). Solo ADMIN. */
  pendingClose?: boolean;
  /** DC-1 (P-01): particion exacta `upcoming` vs `past` respecto a `now`. */
  scope?: AppointmentScope;
  /** DC-1 (P-01): orden por `startsAt` + desempate por `id`. Por defecto `asc`. */
  order?: AppointmentSortOrder;
  now: Date;
  timeZone: string;
  limit: number;
  offset: number;
}

export interface AppointmentPage {
  items: AppointmentWithNames[];
  total: number;
}

/** Constructor puro del `where`: toda lectura filtra por propietario primero. */
export function buildAppointmentWhere(
  reader: AppointmentReader,
  filters: AppointmentListFilters,
): Prisma.AppointmentWhereInput {
  const where: Prisma.AppointmentWhereInput = {};

  if (reader.role === "CLIENT") {
    where.clientId = reader.clientId;
  } else if (reader.role === "BARBER") {
    where.barberId = reader.barberId;
  }

  if (filters.date) {
    const { start, end } = businessDayRange(filters.date, filters.timeZone);
    where.startsAt = { gte: start, lt: end };
  }

  if (filters.pendingClose) {
    where.status = AppointmentStatus.CONFIRMED;
    where.endsAt = { lte: filters.now };
  } else if (filters.scope === "upcoming") {
    const scopeWhere: Prisma.AppointmentWhereInput = {
      status: AppointmentStatus.CONFIRMED,
      endsAt: { gt: filters.now },
    };
    where.AND = [...(filters.status ? [{ status: filters.status }] : []), scopeWhere];
  } else if (filters.scope === "past") {
    const scopeWhere: Prisma.AppointmentWhereInput = {
      OR: [{ status: { not: AppointmentStatus.CONFIRMED } }, { endsAt: { lte: filters.now } }],
    };
    where.AND = [...(filters.status ? [{ status: filters.status }] : []), scopeWhere];
  } else if (filters.status) {
    where.status = filters.status;
  }

  return where;
}

async function findPage(
  reader: AppointmentReader,
  filters: AppointmentListFilters,
  client: Prisma.TransactionClient,
): Promise<AppointmentPage> {
  const where = buildAppointmentWhere(reader, filters);
  const direction = filters.order ?? "asc";
  const [items, total] = await Promise.all([
    client.appointment.findMany({
      where,
      include: APPOINTMENT_NAMES_INCLUDE,
      // M-01 / P-01: desempate por id para que LIMIT/OFFSET sea determinista en empates.
      orderBy: [{ startsAt: direction }, { id: direction }],
      take: filters.limit,
      skip: filters.offset,
    }),
    client.appointment.count({ where }),
  ]);

  return { items, total };
}

export function findForClient(
  clientId: string,
  filters: AppointmentListFilters,
  client: Prisma.TransactionClient = prisma,
): Promise<AppointmentPage> {
  return findPage({ role: "CLIENT", clientId }, filters, client);
}

/**
 * La ruta solo lo invoca para barberos `ACTIVE`: `getCurrentUser` ya rechaza
 * cuentas `INACTIVE` (AGENTS §4).
 */
export function findForBarber(
  barberId: string,
  filters: AppointmentListFilters,
  client: Prisma.TransactionClient = prisma,
): Promise<AppointmentPage> {
  return findPage({ role: "BARBER", barberId }, filters, client);
}

/** Sin filtro de estado del barbero: incluye citas de barberos `INACTIVE`. */
export function findAllForAdmin(
  filters: AppointmentListFilters,
  client: Prisma.TransactionClient = prisma,
): Promise<AppointmentPage> {
  return findPage({ role: "ADMIN" }, filters, client);
}

/** Lectura individual con propiedad; una cita ajena se traduce a 404 en la ruta. */
export async function findAppointmentForActor(
  client: Prisma.TransactionClient,
  id: string,
  reader: AppointmentReader,
): Promise<AppointmentWithNames | null> {
  if (reader.role === "CLIENT") {
    return client.appointment.findFirst({
      where: { id, clientId: reader.clientId },
      include: APPOINTMENT_NAMES_INCLUDE,
    });
  }
  if (reader.role === "BARBER") {
    return client.appointment.findFirst({
      where: { id, barberId: reader.barberId },
      include: APPOINTMENT_NAMES_INCLUDE,
    });
  }
  return client.appointment.findUnique({ where: { id }, include: APPOINTMENT_NAMES_INCLUDE });
}

export interface AppointmentMetricsItemRecord {
  serviceId: string;
  serviceName: string;
  durationMin: number;
  priceCents: number;
}

export interface AppointmentMetricsRecord {
  id: string;
  clientId: string;
  clientName: string;
  barberId: string;
  barberName: string;
  serviceId: string;
  serviceName: string;
  items?: AppointmentMetricsItemRecord[];
  startsAt: Date;
  endsAt: Date;
  status: AppointmentStatus;
  durationMin: number;
  priceCents: number;
}

/**
 * Interfaz publica de solo lectura para metricas agregadas (INC-17 / M10 / P-03).
 * Filtra sobre `startsAt` en `[rangeStart, rangeEnd)` sin exponer email/telefono.
 */
export async function findAppointmentsForMetrics(
  rangeStart: Date,
  rangeEnd: Date,
  client: Prisma.TransactionClient = prisma,
): Promise<AppointmentMetricsRecord[]> {
  const rows = await client.appointment.findMany({
    where: {
      startsAt: { gte: rangeStart, lt: rangeEnd },
    },
    select: {
      id: true,
      clientId: true,
      barberId: true,
      serviceId: true,
      startsAt: true,
      endsAt: true,
      status: true,
      durationMin: true,
      priceCents: true,
      client: { select: { name: true } },
      barber: { select: { name: true } },
      service: { select: { name: true } },
      items: {
        select: {
          serviceId: true,
          durationMin: true,
          priceCents: true,
          service: { select: { name: true } },
        },
        orderBy: [{ service: { name: "asc" } }, { serviceId: "asc" }],
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    clientId: row.clientId,
    clientName: row.client.name,
    barberId: row.barberId,
    barberName: row.barber.name,
    serviceId: row.serviceId,
    serviceName: row.service.name,
    items: row.items.map((item) => ({
      serviceId: item.serviceId,
      serviceName: item.service.name,
      durationMin: item.durationMin,
      priceCents: item.priceCents,
    })),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status,
    durationMin: row.durationMin,
    priceCents: row.priceCents,
  }));
}

/** Resumen de citas por cliente para `ClientsPanel` y analítica de retención (INC-25/28 / Fase A). */
export interface ClientAppointmentAggregateRow {
  clientId: string;
  clientName: string;
  clientStatus?: UserStatus;
  clientRole?: Role;
  clientPhone?: string | null;
  status: AppointmentStatus;
  startsAt: Date;
  priceCents: number;
  barberId?: string;
  barberName?: string;
  serviceName?: string;
  serviceCount?: number;
}

export async function findAllAppointmentsForClientStats(
  clientIds?: string[],
  client: Prisma.TransactionClient = prisma,
): Promise<ClientAppointmentAggregateRow[]> {
  const rows = await client.appointment.findMany({
    where: clientIds ? { clientId: { in: clientIds } } : undefined,
    select: {
      clientId: true,
      barberId: true,
      status: true,
      startsAt: true,
      priceCents: true,
      client: { select: { name: true, status: true, role: true, phone: true } },
      barber: { select: { name: true } },
      service: { select: { name: true } },
      items: {
        select: {
          service: { select: { name: true } },
        },
        orderBy: [{ service: { name: "asc" } }, { serviceId: "asc" }],
      },
    },
  });
  return rows.map((row) => {
    const serviceCount = row.items.length > 0 ? row.items.length : 1;
    const serviceName =
      row.items.length > 1
        ? row.items.map((item) => item.service.name).join(" + ")
        : (row.items[0]?.service.name ?? row.service.name);

    return {
      clientId: row.clientId,
      clientName: row.client.name,
      clientStatus: row.client.status,
      clientRole: row.client.role,
      clientPhone: row.client.phone ?? null,
      status: row.status,
      startsAt: row.startsAt,
      priceCents: row.priceCents,
      barberId: row.barberId,
      barberName: row.barber.name,
      serviceName,
      serviceCount,
    };
  });
}

export async function findRecentAppointmentsForClient(
  clientId: string,
  limit = 20,
  client: Prisma.TransactionClient = prisma,
): Promise<AppointmentWithNames[]> {
  return client.appointment.findMany({
    where: { clientId },
    include: APPOINTMENT_NAMES_INCLUDE,
    orderBy: [{ startsAt: "desc" }, { id: "asc" }],
    take: limit,
  });
}

/** B6: no se guarda `reassigned_from`; el rastro es `updatedAt` + nuevo `barberId`. */
export async function reassignConfirmedAppointment(
  client: Prisma.TransactionClient,
  id: string,
  barberId: string,
): Promise<AppointmentWithNames | null> {
  const result = await client.appointment.updateMany({
    where: { id, status: AppointmentStatus.CONFIRMED },
    data: { barberId },
  });

  return result.count === 0 ? null : findAppointmentById(client, id);
}
