import "dotenv/config";
import { AppointmentStatus, Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  addBusinessDays,
  businessDateInTimeZone,
  businessDateToUtcDate,
  zonedDateTimeToUtc,
} from "../calendar/calendar.js";
import { prisma } from "../db/prisma.js";
import { loadConfig } from "../shared/config.js";

const app = createApp({
  config: loadConfig({
    ...process.env,
    TZ: "America/Guayaquil",
    BUSINESS_OPEN_TIME: "08:00",
    BUSINESS_CLOSE_TIME: "17:00",
    BUSINESS_BUFFER_MINUTES: "5",
    BOOKING_MIN_LEAD_MINUTES: "60",
    BOOKING_HORIZON_DAYS: "30",
  }),
  writeRateLimit: { max: 1000, windowMs: 60_000 },
});
const ORIGIN = "http://localhost:3000";
const PREFIX = "itbk_";
const PASSWORD = "password123";
const TZ = "America/Guayaquil";
const BUSINESS_DATE = addBusinessDays(businessDateInTimeZone(new Date(), TZ), 8);

let phoneSequence = 0;
let barberId = "";
let inactiveBarberId = "";
let clientOneId = "";
let clientTwoId = "";
let serviceId = "";
let secondServiceId = "";
let inactiveServiceId = "";
let clientOne: ReturnType<typeof request.agent>;
let clientTwo: ReturnType<typeof request.agent>;
let barberAgent: ReturnType<typeof request.agent>;
let adminAgent: ReturnType<typeof request.agent>;

type Agent = ReturnType<typeof request.agent>;

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+59371${time}${seq}`;
}

function at(time: string): Date {
  return zonedDateTimeToUtc(BUSINESS_DATE, time, TZ);
}

function payload(time: string) {
  return {
    barberId,
    serviceId,
    startsAt: at(time).toISOString(),
  };
}

async function registerUser(label: string): Promise<{ agent: Agent; id: string }> {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/register")
    .set("Origin", ORIGIN)
    .send({
      username: `${PREFIX}${label}_${uniqueSuffix()}`,
      fullName: `Usuario IT ${label}`,
      phone: nextPhone(),
      password: PASSWORD,
    });

  expect(response.status).toBe(201);
  return { agent, id: response.body.user.id as string };
}

function book(agent: Agent, body: object, idempotencyKey?: string) {
  const requestBuilder = agent.post("/api/appointments").set("Origin", ORIGIN).send(body);
  return idempotencyKey === undefined
    ? requestBuilder
    : requestBuilder.set("Idempotency-Key", idempotencyKey);
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);
  const serviceIds = [serviceId, secondServiceId, inactiveServiceId].filter(Boolean);

  if (userIds.length > 0 || serviceIds.length > 0) {
    await prisma.appointment.deleteMany({
      where: {
        OR: [
          { barberId: { in: userIds } },
          { clientId: { in: userIds } },
          { serviceId: { in: serviceIds } },
        ],
      },
    });
    await prisma.barberBlock.deleteMany({ where: { barberId: { in: userIds } } });
  }

  await prisma.barberBlock.deleteMany({
    where: { barberId: { in: [barberId, inactiveBarberId] } },
  });
  await prisma.calendarException.deleteMany({
    where: { date: businessDateToUtcDate(BUSINESS_DATE) },
  });
  await prisma.service.deleteMany({ where: { id: { in: serviceIds } } });

  if (userIds.length === 0) {
    return;
  }

  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

beforeAll(async () => {
  await cleanup();

  const barber = await registerUser("b");
  barberId = barber.id;
  barberAgent = barber.agent;
  await prisma.user.update({ where: { id: barberId }, data: { role: Role.BARBER } });

  const inactiveBarber = await registerUser("bi");
  inactiveBarberId = inactiveBarber.id;
  await prisma.user.update({
    where: { id: inactiveBarberId },
    data: { role: Role.BARBER, status: UserStatus.INACTIVE },
  });

  const admin = await registerUser("ad");
  adminAgent = admin.agent;
  await prisma.user.update({ where: { id: admin.id }, data: { role: Role.ADMIN } });

  const firstClient = await registerUser("c1");
  clientOneId = firstClient.id;
  clientOne = firstClient.agent;

  const secondClient = await registerUser("c2");
  clientTwoId = secondClient.id;
  clientTwo = secondClient.agent;

  serviceId = `${PREFIX}service_${uniqueSuffix()}`;
  await prisma.service.create({
    data: {
      id: serviceId,
      name: "Alfa Corte",
      durationMin: 30,
      priceCents: 1250,
    },
  });

  secondServiceId = `${PREFIX}service_b_${uniqueSuffix()}`;
  await prisma.service.create({
    data: {
      id: secondServiceId,
      name: "Zeta Barba",
      durationMin: 15,
      priceCents: 750,
    },
  });

  inactiveServiceId = `${PREFIX}service_inactive_${uniqueSuffix()}`;
  await prisma.service.create({
    data: {
      id: inactiveServiceId,
      name: `Servicio ${inactiveServiceId}`,
      durationMin: 30,
      priceCents: 800,
      active: false,
    },
  });
});

beforeEach(async () => {
  await prisma.appointment.deleteMany({
    where: {
      OR: [
        { barberId: { in: [barberId, inactiveBarberId] } },
        { serviceId: { in: [serviceId, secondServiceId, inactiveServiceId].filter(Boolean) } },
        { clientId: { in: [clientOneId, clientTwoId] } },
      ],
    },
  });
  await prisma.barberBlock.deleteMany({
    where: { barberId: { in: [barberId, inactiveBarberId] } },
  });
  await prisma.calendarException.deleteMany({
    where: { date: businessDateToUtcDate(BUSINESS_DATE) },
  });
  await prisma.service.update({
    where: { id: serviceId },
    data: { durationMin: 30, priceCents: 1250, active: true },
  });
  await prisma.service.update({
    where: { id: secondServiceId },
    data: { durationMin: 15, priceCents: 750, active: true },
  });
  await prisma.user.update({
    where: { id: clientOneId },
    data: { status: UserStatus.ACTIVE },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("POST /api/appointments", () => {
  it("responde 401 sin sesion y 403 para roles distintos de CLIENT", async () => {
    const anonymous = await request(app)
      .post("/api/appointments")
      .set("Origin", ORIGIN)
      .send(payload("09:00"));
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");

    const barber = await book(barberAgent, payload("09:00"));
    expect(barber.status).toBe(403);
    expect(barber.body.error.code).toBe("FORBIDDEN");

    const admin = await book(adminAgent, payload("09:00"));
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe("FORBIDDEN");
  });

  it("rechaza peticiones cross-origin (CSRF) y sesiones de cliente INACTIVE", async () => {
    const crossOrigin = await clientOne
      .post("/api/appointments")
      .set("Origin", "https://evil.example")
      .send(payload("09:00"));
    expect(crossOrigin.status).toBe(403);

    await prisma.user.update({
      where: { id: clientOneId },
      data: { status: UserStatus.INACTIVE },
    });

    const inactiveSession = await book(clientOne, payload("09:00"));
    expect(inactiveSession.status).toBe(401);
    expect(inactiveSession.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("crea una cita valida con snapshots y buffer congelados", async () => {
    const response = await book(clientOne, payload("09:00"));

    expect(response.status).toBe(201);
    expect(Object.keys(response.body.appointment).sort()).toEqual([
      "barberId",
      "barberName",
      "blockedUntil",
      "clientId",
      "clientName",
      "durationMin",
      "endsAt",
      "id",
      "priceCents",
      "serviceId",
      "serviceName",
      "startsAt",
      "status",
    ]);
    expect(response.body.appointment).toMatchObject({
      clientId: clientOneId,
      barberId,
      serviceId,
      status: "CONFIRMED",
      durationMin: 30,
      priceCents: 1250,
    });

    const stored = await prisma.appointment.findUniqueOrThrow({
      where: { id: response.body.appointment.id as string },
    });
    expect(stored.startsAt.getTime()).toBe(at("09:00").getTime());
    expect(stored.endsAt.getTime() - stored.startsAt.getTime()).toBe(30 * 60_000);
    expect(stored.blockedUntil.getTime() - stored.endsAt.getTime()).toBe(5 * 60_000);
    expect(stored.idempotencyKey).toBeNull();
    expect(stored.idempotencyHash).toBeNull();
  });

  it("congela durationMin y priceCents ante cambios posteriores del servicio", async () => {
    const key = `key_${uniqueSuffix()}`;
    const created = await book(clientOne, payload("09:00"), key);
    expect(created.status).toBe(201);

    await prisma.service.update({
      where: { id: serviceId },
      data: { durationMin: 15, priceCents: 2500, active: false },
    });

    const replay = await book(clientOne, payload("09:00"), key);
    expect(replay.status).toBe(200);
    expect(replay.body.appointment.durationMin).toBe(30);
    expect(replay.body.appointment.priceCents).toBe(1250);
  });

  it("rechaza un clientId en el payload (mass-assignment)", async () => {
    const response = await book(clientOne, { ...payload("09:00"), clientId: clientTwoId });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(await prisma.appointment.count({ where: { barberId } })).toBe(0);
  });

  it("exige startsAt ISO 8601 con offset explicito", async () => {
    const response = await book(clientOne, {
      barberId,
      serviceId,
      startsAt: "2027-01-01T09:00:00",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "startsAt" })]),
    );
  });

  it("responde 404 para barbero inexistente, no-BARBER, inactivo y servicio inexistente/inactivo sin consumir la clave", async () => {
    const key = `key_${uniqueSuffix()}`;

    const missingBarber = await book(
      clientOne,
      { barberId: "no-existe-barber", serviceId, startsAt: at("09:00").toISOString() },
      key,
    );
    expect(missingBarber.status).toBe(404);

    const clientAsBarber = await book(
      clientOne,
      { barberId: clientTwoId, serviceId, startsAt: at("09:00").toISOString() },
      key,
    );
    expect(clientAsBarber.status).toBe(404);

    const inactiveBarber = await book(
      clientOne,
      { barberId: inactiveBarberId, serviceId, startsAt: at("09:00").toISOString() },
      key,
    );
    expect(inactiveBarber.status).toBe(404);
    expect(inactiveBarber.body.error.code).toBe("NOT_FOUND");

    const missingService = await book(
      clientOne,
      { barberId, serviceId: "no-existe-service", startsAt: at("09:00").toISOString() },
      key,
    );
    expect(missingService.status).toBe(404);

    const inactiveService = await book(
      clientOne,
      { barberId, serviceId: inactiveServiceId, startsAt: at("09:00").toISOString() },
      key,
    );
    expect(inactiveService.status).toBe(404);

    const valid = await book(clientOne, payload("09:00"), key);
    expect(valid.status).toBe(201);
  });

  it("responde 409 fuera de rejilla, ocupado o dentro de un bloqueo", async () => {
    const offGrid = await book(clientOne, {
      barberId,
      serviceId,
      startsAt: at("09:07").toISOString(),
    });
    expect(offGrid.status).toBe(409);
    expect(offGrid.body.error.code).toBe("SLOT_UNAVAILABLE");

    const first = await book(clientOne, payload("09:00"));
    expect(first.status).toBe(201);
    const overlap = await book(clientTwo, payload("09:30"));
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe("SLOT_UNAVAILABLE");

    const nextValidAfterBuffer = await book(clientTwo, payload("09:45"));
    expect(nextValidAfterBuffer.status).toBe(201);

    await prisma.barberBlock.create({
      data: { barberId, startsAt: at("11:00"), endsAt: at("11:30") },
    });
    const blocked = await book(clientOne, payload("11:15"));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("SLOT_UNAVAILABLE");
  });

  it("permite reservar sobre una cita CANCELLED y respeta feriados, aperturas especiales y ventana", async () => {
    const first = await book(clientOne, payload("09:00"));
    expect(first.status).toBe(201);
    await prisma.appointment.update({
      where: { id: first.body.appointment.id as string },
      data: { status: AppointmentStatus.CANCELLED, cancelledAt: new Date() },
    });

    const rebooked = await book(clientTwo, payload("09:00"));
    expect(rebooked.status).toBe(201);

    await prisma.appointment.deleteMany({ where: { barberId } });
    await prisma.calendarException.create({
      data: {
        date: businessDateToUtcDate(BUSINESS_DATE),
        closed: true,
        note: "Feriado",
      },
    });
    const holidayKey = `key_${uniqueSuffix()}`;
    const closedDay = await book(clientOne, payload("09:00"), holidayKey);
    expect(closedDay.status).toBe(409);
    expect(closedDay.body.error.code).toBe("SLOT_UNAVAILABLE");

    await prisma.calendarException.update({
      where: { date: businessDateToUtcDate(BUSINESS_DATE) },
      data: { closed: false, openTime: "07:00", closeTime: "12:00" },
    });
    const earlySlot = await book(clientOne, payload("07:00"), holidayKey);
    expect(earlySlot.status).toBe(201);

    const pastClose = await book(clientTwo, payload("13:00"));
    expect(pastClose.status).toBe(409);

    const beyondHorizonDate = addBusinessDays(businessDateInTimeZone(new Date(), TZ), 31);
    const beyondHorizon = await book(clientTwo, {
      barberId,
      serviceId,
      startsAt: zonedDateTimeToUtc(beyondHorizonDate, "09:00", TZ).toISOString(),
    });
    expect(beyondHorizon.status).toBe(409);

    const pastDate = addBusinessDays(businessDateInTimeZone(new Date(), TZ), -1);
    const inPast = await book(clientTwo, {
      barberId,
      serviceId,
      startsAt: zonedDateTimeToUtc(pastDate, "09:00", TZ).toISOString(),
    });
    expect(inPast.status).toBe(409);
  });

  it("no consume la clave tras un 409", async () => {
    const key = `key_${uniqueSuffix()}`;

    const conflict = await book(
      clientOne,
      { barberId, serviceId, startsAt: at("09:07").toISOString() },
      key,
    );
    expect(conflict.status).toBe(409);

    const created = await book(clientOne, payload("09:00"), key);
    expect(created.status).toBe(201);
  });

  it("reproduce la cita existente con 200 y rechaza la misma clave con otro payload", async () => {
    const key = `key_${uniqueSuffix()}`;

    const created = await book(clientOne, payload("09:00"), key);
    expect(created.status).toBe(201);

    const replay = await book(clientOne, payload("09:00"), key);
    expect(replay.status).toBe(200);
    expect(replay.body.appointment.id).toBe(created.body.appointment.id);

    const mismatch = await book(clientOne, payload("10:00"), key);
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await prisma.appointment.count({ where: { clientId: clientOneId } })).toBe(1);
  });

  it("devuelve el estado actual en replay, incluso CANCELLED, sin revalidar disponibilidad", async () => {
    const key = `key_${uniqueSuffix()}`;
    const created = await book(clientOne, payload("09:00"), key);
    expect(created.status).toBe(201);
    const appointmentId = created.body.appointment.id as string;

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.CANCELLED, cancelledAt: new Date() },
    });

    const replay = await book(clientOne, payload("09:00"), key);
    expect(replay.status).toBe(200);
    expect(replay.body.appointment.id).toBe(appointmentId);
    expect(replay.body.appointment.status).toBe("CANCELLED");
  });

  it("aisla Idempotency-Key por cliente y normaliza offsets equivalentes en replay", async () => {
    const sharedKey = `shared_${uniqueSuffix()}`;
    const guayaquilOffset = `${BUSINESS_DATE}T09:00:00-05:00`;

    const firstClientRes = await book(
      clientOne,
      { barberId, serviceId, startsAt: guayaquilOffset },
      sharedKey,
    );
    expect(firstClientRes.status).toBe(201);

    const replayUtc = await book(clientOne, payload("09:00"), sharedKey);
    expect(replayUtc.status).toBe(200);
    expect(replayUtc.body.appointment.id).toBe(firstClientRes.body.appointment.id);

    const secondClientRes = await book(clientTwo, payload("10:00"), sharedKey);
    expect(secondClientRes.status).toBe(201);
    expect(secondClientRes.body.appointment.id).not.toBe(firstClientRes.body.appointment.id);
  });

  it("rechaza una Idempotency-Key invalida (vacia, espacios o >128) con 400", async () => {
    for (const badKey of ["", "   ", "x".repeat(129)]) {
      const response = await book(clientOne, payload("09:00"), badKey);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(response.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: "Idempotency-Key" })]),
      );
    }
  });

  it("serializa dos reservas concurrentes del mismo slot: solo una persiste", async () => {
    const [first, second] = await Promise.all([
      book(clientOne, payload("09:00")),
      book(clientTwo, payload("09:00")),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await prisma.appointment.count({ where: { barberId } })).toBe(1);
  });

  it("serializa dos reintentos concurrentes con la misma clave: una cita y un 200", async () => {
    const key = `key_${uniqueSuffix()}`;

    const [first, second] = await Promise.all([
      book(clientOne, payload("09:00"), key),
      book(clientOne, payload("09:00"), key),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.appointment.id).toBe(second.body.appointment.id);
    expect(await prisma.appointment.count({ where: { clientId: clientOneId } })).toBe(1);
  });

  it("serializa colision concurrente de misma clave con distinto payload en distinta fecha (P2002 -> 409)", async () => {
    const key = `key_${uniqueSuffix()}`;
    const otherDate = addBusinessDays(BUSINESS_DATE, 1);

    const [first, second] = await Promise.all([
      book(clientOne, payload("09:00"), key),
      book(
        clientOne,
        { barberId, serviceId, startsAt: zonedDateTimeToUtc(otherDate, "09:00", TZ).toISOString() },
        key,
      ),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const conflict = first.status === 409 ? first : second;
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await prisma.appointment.count({ where: { clientId: clientOneId } })).toBe(1);
  });

  it("crea reserva multi-servicio con snapshots en appointment_services y nombre determinista (P-02, P-03, T-01)", async () => {
    const key = `multi_${uniqueSuffix()}`;
    const created = await book(
      clientOne,
      {
        barberId,
        serviceId: secondServiceId,
        serviceIds: [secondServiceId, serviceId],
        startsAt: at("09:00").toISOString(),
      },
      key,
    );

    expect(created.status).toBe(201);
    expect(created.body.appointment).toMatchObject({
      durationMin: 45,
      priceCents: 2000,
      serviceName: "Alfa Corte + Zeta Barba",
    });

    const items = await prisma.appointmentService.findMany({
      where: { appointmentId: created.body.appointment.id as string },
      orderBy: { priceCents: "asc" },
    });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      serviceId: secondServiceId,
      durationMin: 15,
      priceCents: 750,
    });
    expect(items[1]).toMatchObject({ serviceId, durationMin: 30, priceCents: 1250 });

    // Replay idempotente con el mismo conjunto en orden inverso -> 200 (no falso 409)
    const replayReversed = await book(
      clientOne,
      {
        barberId,
        serviceId,
        serviceIds: [serviceId, secondServiceId],
        startsAt: at("09:00").toISOString(),
      },
      key,
    );
    expect(replayReversed.status).toBe(200);
    expect(replayReversed.body.appointment.id).toBe(created.body.appointment.id);
    expect(replayReversed.body.appointment.serviceName).toBe("Alfa Corte + Zeta Barba");
  });

  it("unifica hash de 1 servicio (serviceId vs serviceIds) y rechaza payload incoherente o servicio inactivo (DC-2)", async () => {
    const key = `single_${uniqueSuffix()}`;
    const created = await book(clientOne, payload("10:00"), key);
    expect(created.status).toBe(201);

    const replayAsArray = await book(
      clientOne,
      {
        barberId,
        serviceId,
        serviceIds: [serviceId],
        startsAt: at("10:00").toISOString(),
      },
      key,
    );
    expect(replayAsArray.status).toBe(200);
    expect(replayAsArray.body.appointment.id).toBe(created.body.appointment.id);

    const incoherentKey = `inc_${uniqueSuffix()}`;
    const incoherent = await book(
      clientOne,
      {
        barberId,
        serviceId,
        serviceIds: [secondServiceId],
        startsAt: at("12:00").toISOString(),
      },
      incoherentKey,
    );
    expect(incoherent.status).toBe(400);
    expect(incoherent.body.error.code).toBe("VALIDATION_ERROR");

    const inactiveInCombo = await book(
      clientOne,
      {
        barberId,
        serviceId,
        serviceIds: [serviceId, inactiveServiceId],
        startsAt: at("12:00").toISOString(),
      },
      incoherentKey,
    );
    expect(inactiveInCombo.status).toBe(404);
    expect(inactiveInCombo.body.error.code).toBe("NOT_FOUND");

    // Ninguno de los intentos rechazados consumio la clave
    const ok = await book(clientOne, payload("12:00"), incoherentKey);
    expect(ok.status).toBe(201);
  });
});
