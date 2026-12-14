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
};

const adminUserSelect = {
  id: true,
  username: true,
  name: true,
  role: true,
  status: true,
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

/** Interfaz publica del modulo de usuarios para el panel admin (INC-14). */
export async function listAllUsers(): Promise<AdminUserDto[]> {
  const users = await prisma.user.findMany({
    select: adminUserSelect,
    orderBy: { name: "asc" },
  });
  return users.map(toAdminUserDto);
}

export async function findUserAccount(
  id: string,
): Promise<{ id: string; status: UserStatusDto } | null> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!user) {
    return null;
  }
  return { id: user.id, status: toStatusDto(user.status) };
}

export async function setUserStatus(id: string, status: UserStatusDto): Promise<AdminUserDto> {
  const user = await prisma.user.update({
    where: { id },
    data: { status: status === "ACTIVE" ? UserStatus.ACTIVE : UserStatus.INACTIVE },
    select: adminUserSelect,
  });
  return toAdminUserDto(user);
}
