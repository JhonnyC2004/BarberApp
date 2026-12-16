import "dotenv/config";
import { Role, UserStatus } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { auth } from "../server/auth/auth.js";
import { prisma } from "../server/db/prisma.js";

interface SeedUser {
  username: string;
  name: string;
  phone: string;
  role: Role;
  password: string;
}

const ADMIN_PASSWORD = "admin1234";
const BARBER_PASSWORD = "barbero1234";
const CLIENT_PASSWORD = "cliente1234";

const seedUsers: SeedUser[] = [
  {
    username: "admin",
    name: "Administrador",
    phone: "+593900000001",
    role: Role.ADMIN,
    password: ADMIN_PASSWORD,
  },
  {
    username: "barbero1",
    name: "Barbero Uno",
    phone: "+593900000011",
    role: Role.BARBER,
    password: BARBER_PASSWORD,
  },
  {
    username: "barbero2",
    name: "Barbero Dos",
    phone: "+593900000012",
    role: Role.BARBER,
    password: BARBER_PASSWORD,
  },
  {
    username: "barbero3",
    name: "Barbero Tres",
    phone: "+593900000013",
    role: Role.BARBER,
    password: BARBER_PASSWORD,
  },
  {
    username: "cliente1",
    name: "Cliente Uno",
    phone: "+593900000021",
    role: Role.CLIENT,
    password: CLIENT_PASSWORD,
  },
];

const seedServices = [
  { id: "svc-corte", name: "Corte de cabello", durationMin: 30, priceCents: 800 },
  { id: "svc-barba", name: "Arreglo de barba", durationMin: 15, priceCents: 500 },
];

async function ensureCredentialAccount(userId: string, password: string): Promise<void> {
  const existing = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
  });

  if (existing) {
    return;
  }

  const passwordHash = await hashPassword(password);
  await prisma.account.create({
    data: {
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    },
  });
}

async function ensureUser(seedUser: SeedUser): Promise<void> {
  const email = `${seedUser.username}@barberia.local`;
  const existing = await prisma.user.findUnique({
    where: { username: seedUser.username },
  });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        name: seedUser.name,
        phone: seedUser.phone,
        email: existing.email || email,
        role: seedUser.role,
        status: UserStatus.ACTIVE,
      },
    });
    await ensureCredentialAccount(existing.id, seedUser.password);
    return;
  }

  const result = await auth.api.signUpEmail({
    body: {
      email,
      password: seedUser.password,
      name: seedUser.name,
      username: seedUser.username,
      phone: seedUser.phone,
    },
  });

  await prisma.session.deleteMany({ where: { userId: result.user.id } });

  await prisma.user.update({
    where: { id: result.user.id },
    data: { role: seedUser.role, status: UserStatus.ACTIVE },
  });
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "prisma/seed.ts es solo para desarrollo; en produccion usa npm run db:bootstrap-admin",
    );
  }

  for (const seedUser of seedUsers) {
    await ensureUser(seedUser);
  }

  for (const service of seedServices) {
    await prisma.service.upsert({
      where: { id: service.id },
      update: {
        name: service.name,
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        active: true,
      },
      create: { ...service, active: true },
    });
  }

  console.log("[seed] datos base listos (admin, 3 barberos, 1 cliente, 2 servicios)");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("[seed] error:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
