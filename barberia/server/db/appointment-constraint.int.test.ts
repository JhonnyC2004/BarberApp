import "dotenv/config";
import { AppointmentStatus, Prisma, PrismaClient, Role, UserStatus } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const prisma = new PrismaClient();

const BARBER_ID = "it-barber";
const OTHER_BARBER_ID = "it-barber-2";
const CLIENT_ID = "it-client";
const SERVICE_ID = "it-service";
const BUFFER_MINUTES = 5;

function at(hour: number, minute = 0): Date {
  return new Date(Date.UTC(2026, 11, 10, hour, minute, 0, 0));
}

function appointment(
  startHour: number,
  startMinute: number,
  durationMin: number,
  status: AppointmentStatus = AppointmentStatus.CONFIRMED,
  barberId: string = BARBER_ID,
): Prisma.AppointmentUncheckedCreateInput {
  const startsAt = at(startHour, startMinute);
  const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
  const blockedUntil = new Date(endsAt.getTime() + BUFFER_MINUTES * 60_000);

  return {
    clientId: CLIENT_ID,
    barberId,
    serviceId: SERVICE_ID,
    startsAt,
    endsAt,
    blockedUntil,
    durationMin,
    priceCents: 800,
    status,
  };
}

beforeAll(async () => {
  await prisma.user.upsert({
    where: { id: BARBER_ID },
    update: {},
    create: {
      id: BARBER_ID,
      username: "it-barber",
      name: "Barbero IT",
      email: "it-barber@barberia.local",
      role: Role.BARBER,
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.user.upsert({
    where: { id: OTHER_BARBER_ID },
    update: {},
    create: {
      id: OTHER_BARBER_ID,
      username: "it-barber-2",
      name: "Barbero IT 2",
      email: "it-barber-2@barberia.local",
      role: Role.BARBER,
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.user.upsert({
    where: { id: CLIENT_ID },
    update: {},
    create: {
      id: CLIENT_ID,
      username: "it-client",
      name: "Cliente IT",
      email: "it-client@barberia.local",
      role: Role.CLIENT,
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.service.upsert({
    where: { id: SERVICE_ID },
    update: {},
    create: {
      id: SERVICE_ID,
      name: "Servicio IT",
      durationMin: 30,
      priceCents: 800,
    },
  });
});

beforeEach(async () => {
  await prisma.appointment.deleteMany({
    where: { barberId: { in: [BARBER_ID, OTHER_BARBER_ID] } },
  });
});

afterAll(async () => {
  await prisma.appointment.deleteMany({
    where: { barberId: { in: [BARBER_ID, OTHER_BARBER_ID] } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: [BARBER_ID, OTHER_BARBER_ID, CLIENT_ID] } },
  });
  await prisma.service.deleteMany({ where: { id: SERVICE_ID } });
  await prisma.$disconnect();
});

describe("restriccion de exclusion en appointments", () => {
  it("permite citas contiguas en el limite del buffer", async () => {
    await prisma.appointment.create({ data: appointment(9, 0, 30) });

    await expect(
      prisma.appointment.create({ data: appointment(9, 35, 30) }),
    ).resolves.toBeDefined();
  });

  it("rechaza un solapamiento exacto", async () => {
    await prisma.appointment.create({ data: appointment(9, 0, 30) });

    await expect(prisma.appointment.create({ data: appointment(9, 0, 30) })).rejects.toThrow(
      /exclusion|no_overlap/i,
    );
  });

  it("rechaza un solapamiento provocado por el buffer", async () => {
    await prisma.appointment.create({ data: appointment(9, 0, 30) });

    await expect(prisma.appointment.create({ data: appointment(9, 20, 30) })).rejects.toThrow(
      /exclusion|no_overlap/i,
    );
  });

  it("no bloquea el horario cuando la cita esta cancelada", async () => {
    await prisma.appointment.create({
      data: appointment(9, 0, 30, AppointmentStatus.CANCELLED),
    });

    await expect(prisma.appointment.create({ data: appointment(9, 0, 30) })).resolves.toBeDefined();
  });

  it("permite el mismo horario con otro barbero", async () => {
    await prisma.appointment.create({ data: appointment(9, 0, 30) });

    await expect(
      prisma.appointment.create({
        data: appointment(9, 0, 30, AppointmentStatus.CONFIRMED, OTHER_BARBER_ID),
      }),
    ).resolves.toBeDefined();
  });
});
