import { Role, UserStatus, type Prisma } from "@prisma/client";
import type { AdminUserDto, AppRole, BarberDto, UserStatusDto } from "../../shared/contracts.js";
import { prisma } from "../db/prisma.js";

export interface BarberAccountStatus {
  role: Role;
  status: UserStatus;
}

type AdminUserFields = {
  id: string;
  username: string | null;
  name: string;
  role: Role;
  status: UserStatus;
  commissionPercent: number | null;
};

const adminUserSelect = {
  id: true,
  username: true,
  name: true,
  role: true,
  status: true,
  commissionPercent: true,
} as const;

function toStatusDto(status: UserStatus): UserStatusDto {
  return status === UserStatus.INACTIVE ? "INACTIVE" : "ACTIVE";
}

function toRoleDto(role: Role): AppRole {
  if (role === Role.ADMIN) {
    return "ADMIN";
  }
  if (role === Role.BARBER) {
    return "BARBER";
  }
  return "CLIENT";
}

function toAdminUserDto(user: AdminUserFields): AdminUserDto {
  return {
    id: user.id,
    username: user.username ?? null,
    name: user.name,
    role: toRoleDto(user.role),
    status: toStatusDto(user.status),
    ...(user.role === Role.BARBER ? { commissionPercent: user.commissionPercent ?? null } : {}),
  };
}

/** Interfaz publica del modulo de usuarios para listados de barberos activos. */
export async function listActiveBarbers(): Promise<BarberDto[]> {
  return prisma.user.findMany({
    where: { role: Role.BARBER, status: UserStatus.ACTIVE },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function findActiveBarber(id: string): Promise<BarberDto | null> {
  return prisma.user.findFirst({
    where: { id, role: Role.BARBER, status: UserStatus.ACTIVE },
    select: { id: true, name: true },
  });
}

/** Estado de rol/cuenta de un barbero dentro de una transaccion de otro modulo. */
export async function findBarberAccount(
  client: Prisma.TransactionClient,
  barberId: string,
): Promise<BarberAccountStatus | null> {
  return client.user.findUnique({
    where: { id: barberId },
    select: { role: true, status: true },
  });
}

export interface AdminClientRecord {
  id: string;
  username: string | null;
  name: string;
  phone: string | null;
  status: UserStatusDto;
}

/** Interfaz publica del modulo de usuarios para el panel admin (INC-14 / INC-25). */
export async function listAllUsers(options?: { roles?: Role[] }): Promise<AdminUserDto[]> {
  const users = await prisma.user.findMany({
    where: options?.roles ? { role: { in: options.roles } } : undefined,
    select: adminUserSelect,
    orderBy: { name: "asc" },
  });
  return users.map(toAdminUserDto);
}

/**
 * Listado de clientes exclusivo de ADMIN (INC-25). Incluye `phone` para contacto
 * operativo (nunca `email` ni credenciales, y nunca se registra en logs).
 */
export async function listAdminClients(filters?: {
  status?: UserStatusDto;
  query?: string;
}): Promise<AdminClientRecord[]> {
  const search = filters?.query?.trim();
  const users = await prisma.user.findMany({
    where: {
      role: Role.CLIENT,
      ...(filters?.status
        ? { status: filters.status === "ACTIVE" ? UserStatus.ACTIVE : UserStatus.INACTIVE }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { username: { contains: search, mode: "insensitive" } },
              { phone: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      username: true,
      name: true,
      phone: true,
      status: true,
    },
    orderBy: { name: "asc" },
  });
  return users.map((user) => ({
    id: user.id,
    username: user.username ?? null,
    name: user.name,
    phone: user.phone ?? null,
    status: toStatusDto(user.status),
  }));
}

export async function findAdminClient(id: string): Promise<AdminClientRecord | null> {
  const user = await prisma.user.findFirst({
    where: { id, role: Role.CLIENT },
    select: {
      id: true,
      username: true,
      name: true,
      phone: true,
      status: true,
    },
  });
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    username: user.username ?? null,
    name: user.name,
    phone: user.phone ?? null,
    status: toStatusDto(user.status),
  };
}

export async function findUserAccount(
  id: string,
): Promise<{ id: string; role: AppRole; status: UserStatusDto } | null> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, status: true },
  });
  if (!user) {
    return null;
  }
  return { id: user.id, role: toRoleDto(user.role), status: toStatusDto(user.status) };
}

export async function setUserStatus(id: string, status: UserStatusDto): Promise<AdminUserDto> {
  const user = await prisma.user.update({
    where: { id },
    data: { status: status === "ACTIVE" ? UserStatus.ACTIVE : UserStatus.INACTIVE },
    select: adminUserSelect,
  });
  return toAdminUserDto(user);
}

/** Configura el porcentaje de comisión (`0..100` o `null`) de un barbero (Fase B). */
export async function setBarberCommission(
  id: string,
  commissionPercent: number | null,
): Promise<AdminUserDto> {
  const user = await prisma.user.update({
    where: { id },
    data: { commissionPercent },
    select: adminUserSelect,
  });
  return toAdminUserDto(user);
}

/** Mapa público `barberId -> commissionPercent` para el módulo de métricas (AGENTS §6). */
export async function listBarberCommissions(): Promise<Record<string, number | null>> {
  const barbers = await prisma.user.findMany({
    where: { role: Role.BARBER },
    select: { id: true, commissionPercent: true },
  });
  return Object.fromEntries(barbers.map((barber) => [barber.id, barber.commissionPercent ?? null]));
}
