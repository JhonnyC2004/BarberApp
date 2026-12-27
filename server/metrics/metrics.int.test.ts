import "dotenv/config";
import { AppointmentStatus, Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { businessDateToUtcDate, zonedDateTimeToUtc } from "../calendar/calendar.js";
import { prisma } from "../db/prisma.js";
import { loadConfig } from "../shared/config.js";

const TZ = "America/Guayaquil";
const ORIGIN = "http://localhost:3000";
const PREFIX = "itm_";
const PASSWORD = "password123";

const app = createApp({
  config: loadConfig({
    ...process.env,
    TZ,
    BUSINESS_OPEN_TIME: "08:00",
    BUSINESS_CLOSE_TIME: "17:00",
    BUSINESS_BUFFER_MINUTES: "5",
  }),
});

type Agent = ReturnType<typeof request.agent>;

let adminAgent: Agent;
let barberAgent: Agent;
let clientAgent: Agent;
let barberId = "";
let clientOneId = "";
let clientTwoId = "";
let clientCancelledOnlyId = "";
let serviceId = "";
let secondServiceId = "";

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

let phoneSeq = 0;

function nextPhone(): string {
  phoneSeq += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSeq).padStart(4, "0");
  return `+59378${time}${seq}`;
}

async function registerUser(label: string): Promise<{ agent: Agent; id: string }> {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/register")
    .set("Origin", ORIGIN)
    .send({
      username: `${PREFIX}${label}_${uniqueSuffix()}`,
      fullName: `Metrics IT ${label}`,
      phone: nextPhone(),
      password: PASSWORD,
    });
  expect(response.status).toBe(201);
  return { agent, id: response.body.user.id as string };
}

async function insertAppointment(options: {
  startsAt: Date;
  clientId: string;
  status: AppointmentStatus;
  priceCents: number;
  durationMin?: number;
}) {
  const durationMin = options.durationMin ?? 30;
  const endsAt = new Date(options.startsAt.getTime() + durationMin * 60_000);
  const blockedUntil = new Date(endsAt.getTime() + 5 * 60_000);

  return prisma.appointment.create({
    data: {
      clientId: options.clientId,
      barberId,
      serviceId,
      startsAt: options.startsAt,
      endsAt,
      blockedUntil,
      durationMin,
      priceCents: options.priceCents,
      status: options.status,
    },
  });
}

// Semana de prueba lejos del resto de suites (enero 2031: lunes 2031-01-06 a domingo 2031-01-12).
const TEST_WEEK_DATES = [
  "2031-01-06",
  "2031-01-07",
  "2031-01-08",
  "2031-01-09",
  "2031-01-10",
  "2031-01-11",
  "2031-01-12",
  "2031-01-13",
];

async function cleanupFixtures() {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);

  await prisma.calendarException.deleteMany({
    where: {
      date: { in: TEST_WEEK_DATES.map(businessDateToUtcDate) },
    },
  });

  if (userIds.length > 0) {
    await prisma.appointment.deleteMany({
      where: { OR: [{ barberId: { in: userIds } }, { clientId: { in: userIds } }] },
    });
  }

  await prisma.service.deleteMany({ where: { id: { startsWith: PREFIX } } });

  if (userIds.length > 0) {
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.account.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}

beforeAll(async () => {
  await cleanupFixtures();

  const admin = await registerUser("adm");
  adminAgent = admin.agent;
  await prisma.user.update({ where: { id: admin.id }, data: { role: Role.ADMIN } });

  const barber = await registerUser("bar");
  barberAgent = barber.agent;
  barberId = barber.id;
  await prisma.user.update({
    where: { id: barberId },
    data: { role: Role.BARBER, status: UserStatus.ACTIVE },
  });

  const c1 = await registerUser("c1");
  clientAgent = c1.agent;
  clientOneId = c1.id;

  const c2 = await registerUser("c2");
  clientTwoId = c2.id;

  const c3 = await registerUser("c3");
  clientCancelledOnlyId = c3.id;

  serviceId = `${PREFIX}svc_${uniqueSuffix()}`;
  await prisma.service.create({
    data: { id: serviceId, name: "Corte Metrics", durationMin: 30, priceCents: 1000 },
  });

  secondServiceId = `${PREFIX}svc2_${uniqueSuffix()}`;
  await prisma.service.create({
    data: { id: secondServiceId, name: "Barba Metrics", durationMin: 15, priceCents: 500 },
  });
});

beforeEach(async () => {
  await prisma.appointment.deleteMany({ where: { barberId } });
  await prisma.calendarException.deleteMany({
    where: { date: { in: TEST_WEEK_DATES.map(businessDateToUtcDate) } },
  });
});

afterAll(async () => {
  await cleanupFixtures();
});

describe("GET /api/admin/metrics (INC-17)", () => {
  it("rechaza no autenticados (401) y roles CLIENT/BARBER (403) [S]", async () => {
    const anon = await request(app).get("/api/admin/metrics?period=week&anchorDate=2031-01-08");
    expect(anon.status).toBe(401);

    const asClient = await clientAgent
      .get("/api/admin/metrics?period=week&anchorDate=2031-01-08")
      .set("Origin", ORIGIN);
    expect(asClient.status).toBe(403);

    const asBarber = await barberAgent
      .get("/api/admin/metrics?period=week&anchorDate=2031-01-08")
      .set("Origin", ORIGIN);
    expect(asBarber.status).toBe(403);
  });

  it("valida query estricta y rechaza fechas o periodos invalidos con 400", async () => {
    const badPeriod = await adminAgent
      .get("/api/admin/metrics?period=day&anchorDate=2031-01-08")
      .set("Origin", ORIGIN);
    expect(badPeriod.status).toBe(400);
    expect(badPeriod.body.error.code).toBe("VALIDATION_ERROR");

    const badDate = await adminAgent
      .get("/api/admin/metrics?period=month&anchorDate=2031-02-30")
      .set("Origin", ORIGIN);
    expect(badDate.status).toBe(400);
    expect(badDate.body.error.code).toBe("VALIDATION_ERROR");

    const unknownParam = await adminAgent
      .get("/api/admin/metrics?period=week&foo=bar")
      .set("Origin", ORIGIN);
    expect(unknownParam.status).toBe(400);
    expect(unknownParam.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("respeta limites lunes–domingo en America/Guayaquil, A6 y excepciones de calendario [I]", async () => {
    // Domingo 2031-01-12 23:00 en Guayaquil = 2031-01-13T04:00:00Z (ya es lunes en UTC, pero aun pertenece a la semana 2031-01-06..12)
    await insertAppointment({
      startsAt: zonedDateTimeToUtc("2031-01-12", "23:00", TZ),
      clientId: clientOneId,
      status: AppointmentStatus.COMPLETED,
      priceCents: 1250,
    });
    // Mismo cliente c1 otra vez en la semana (COMPLETED)
    await insertAppointment({
      startsAt: zonedDateTimeToUtc("2031-01-06", "09:00", TZ),
      clientId: clientOneId,
      status: AppointmentStatus.COMPLETED,
      priceCents: 800,
    });
    // Cliente c2 en NO_SHOW (cuenta cliente distinto, pero NO suma minutos ocupados ni recaudacion; F3)
    await insertAppointment({
      startsAt: zonedDateTimeToUtc("2031-01-07", "10:00", TZ),
      clientId: clientTwoId,
      status: AppointmentStatus.NO_SHOW,
      priceCents: 1500,
    });
    // Cliente c3 solo CANCELLED (NO cuenta cliente distinto, NO ocupa minutos, NO suma recaudacion)
    await insertAppointment({
      startsAt: zonedDateTimeToUtc("2031-01-08", "11:00", TZ),
      clientId: clientCancelledOnlyId,
      status: AppointmentStatus.CANCELLED,
      priceCents: 900,
    });
    // Lunes siguiente 2031-01-13 00:00 en Guayaquil = 2031-01-13T05:00:00Z (FUERA de la semana)
    await insertAppointment({
      startsAt: zonedDateTimeToUtc("2031-01-13", "00:00", TZ),
      clientId: clientTwoId,
      status: AppointmentStatus.COMPLETED,
      priceCents: 5000,
    });

    // Feriado cerrado dentro de la semana (2031-01-09)
    await prisma.calendarException.create({
      data: {
        date: businessDateToUtcDate("2031-01-09"),
        closed: true,
        openTime: null,
        closeTime: null,
        note: "Feriado test",
      },
    });

    const weekResponse = await adminAgent
      .get("/api/admin/metrics?period=week&anchorDate=2031-01-08")
      .set("Origin", ORIGIN);

    expect(weekResponse.status).toBe(200);
    const { metrics } = weekResponse.body;
    expect(metrics.period).toBe("week");
    expect(metrics.startDate).toBe("2031-01-06");
    expect(metrics.endDate).toBe("2031-01-12");
    expect(metrics.totalAppointments).toBe(4);
    expect(metrics.completedCount).toBe(2);
    expect(metrics.noShowCount).toBe(1);
    expect(metrics.cancelledCount).toBe(1);
    expect(metrics.confirmedCount).toBe(0);
    expect(metrics.distinctClients).toBe(2);
    expect(metrics.estimatedRevenueCents).toBe(2050);
    expect(metrics.occupiedMinutes).toBe(60);
    // 6 dias abiertos * 540 min = 3240 min por barbero activo
    expect(metrics.availableMinutes).toBe(3240 * metrics.activeBarbersCount);
    expect(metrics.occupancyPercent).toBeGreaterThanOrEqual(0);
    expect(metrics.occupancyPercent).toBeLessThanOrEqual(100);

    // En el mes 2031-01 si entra la cita del 2031-01-13 (total 5, revenue 7050)
    const monthResponse = await adminAgent
      .get("/api/admin/metrics?period=month&anchorDate=2031-01-08")
      .set("Origin", ORIGIN);
    expect(monthResponse.status).toBe(200);
    expect(monthResponse.body.metrics.totalAppointments).toBe(5);
    expect(monthResponse.body.metrics.completedCount).toBe(3);
    expect(monthResponse.body.metrics.estimatedRevenueCents).toBe(7050);
  });

  it("desglosa combos en topServices usando appointment_services con fallback a service principal (DC-3 / P-03)", async () => {
    // Combo: Corte (1000) + Barba (500) = 1500
    const comboStart = zonedDateTimeToUtc("2031-01-07", "09:00", TZ);
    const comboEnd = new Date(comboStart.getTime() + 45 * 60_000);
    await prisma.appointment.create({
      data: {
        clientId: clientOneId,
        barberId,
        serviceId,
        startsAt: comboStart,
        endsAt: comboEnd,
        blockedUntil: new Date(comboEnd.getTime() + 5 * 60_000),
        durationMin: 45,
        priceCents: 1500,
        status: AppointmentStatus.COMPLETED,
        items: {
          create: [
            { serviceId, durationMin: 30, priceCents: 1000 },
            { serviceId: secondServiceId, durationMin: 15, priceCents: 500 },
          ],
        },
      },
    });

    // Cita heredada sin filas en appointment_services (1000)
    await insertAppointment({
      startsAt: zonedDateTimeToUtc("2031-01-08", "10:00", TZ),
      clientId: clientTwoId,
      status: AppointmentStatus.COMPLETED,
      priceCents: 1000,
    });

    const response = await adminAgent
      .get("/api/admin/metrics?period=week&anchorDate=2031-01-08")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(200);
    const { metrics } = response.body;
    expect(metrics.completedCount).toBe(2);
    expect(metrics.estimatedRevenueCents).toBe(2500);
    expect(metrics.topServices).toEqual([
      { serviceId, serviceName: "Corte Metrics", count: 2, revenueCents: 2000 },
      { serviceId: secondServiceId, serviceName: "Barba Metrics", count: 1, revenueCents: 500 },
    ]);
  });
});
