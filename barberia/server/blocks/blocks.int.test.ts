import "dotenv/config";
import { AppointmentStatus, Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { zonedDateTimeToUtc } from "../calendar/calendar.js";

const app = createApp();
const ORIGIN = "http://localhost:3000";
const PREFIX = "itblk_";
const PASSWORD = "password123";
const TZ = "America/Guayaquil";
const DATE = "2027-05-10";

let phoneSequence = 0;
let serviceId = "";
let barber1Id = "";
let barber2Id = "";
let inactiveBarberId = "";
let clientId = "";

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+5936${time}${seq}`;
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function at(date: string, time: string): string {
  return zonedDateTimeToUtc(date, time, TZ).toISOString();
}

async function registerUser(label: string) {
  const agent = request.agent(app);
  const username = `${PREFIX}${label}_${uniqueSuffix()}`;

  const response = await agent.post("/api/register").set("Origin", ORIGIN).send({
    username,
    fullName: "Usuario IT Bloqueos",
    phone: nextPhone(),
    password: PASSWORD,
  });

  expect(response.status).toBe(201);
  return { agent, id: response.body.user.id as string, username };
}

async function login(agent: ReturnType<typeof request.agent>, username: string): Promise<void> {
  const response = await agent
    .post("/api/login")
    .set("Origin", ORIGIN)
    .send({ identifier: username, password: PASSWORD });
  expect(response.status).toBe(200);
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);

  if (ids.length > 0) {
    await prisma.appointment.deleteMany({ where: { barberId: { in: ids } } });
    await prisma.barberBlock.deleteMany({ where: { barberId: { in: ids } } });
  }

  if (serviceId) {
    await prisma.appointment.deleteMany({ where: { serviceId } });
    await prisma.service.deleteMany({ where: { id: serviceId } });
  }

  if (ids.length === 0) {
    return;
  }

  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.account.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

let admin: ReturnType<typeof request.agent>;
let barber1: ReturnType<typeof request.agent>;
let barber2: ReturnType<typeof request.agent>;
let client: ReturnType<typeof request.agent>;

beforeAll(async () => {
  await cleanup();

  const adminUser = await registerUser("admin");
  await prisma.user.update({ where: { id: adminUser.id }, data: { role: Role.ADMIN } });
  admin = request.agent(app);
  await login(admin, adminUser.username);

  const barber1User = await registerUser("barber1");
  barber1Id = barber1User.id;
  await prisma.user.update({ where: { id: barber1Id }, data: { role: Role.BARBER } });
  barber1 = request.agent(app);
  await login(barber1, barber1User.username);

  const barber2User = await registerUser("barber2");
  barber2Id = barber2User.id;
  await prisma.user.update({ where: { id: barber2Id }, data: { role: Role.BARBER } });
  barber2 = request.agent(app);
  await login(barber2, barber2User.username);

  const inactiveUser = await registerUser("inactive");
  inactiveBarberId = inactiveUser.id;
  await prisma.user.update({
    where: { id: inactiveBarberId },
    data: { role: Role.BARBER, status: UserStatus.INACTIVE },
  });

  const clientUser = await registerUser("client");
  clientId = clientUser.id;
  client = clientUser.agent;

  serviceId = `${PREFIX}service_${uniqueSuffix()}`;
  await prisma.service.create({
    data: { id: serviceId, name: `Servicio ${serviceId}`, durationMin: 30, priceCents: 800 },
  });

  const startsAt = zonedDateTimeToUtc(DATE, "10:00", TZ);
  const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
  await prisma.appointment.create({
    data: {
      clientId,
      barberId: barber1Id,
      serviceId,
      startsAt,
      endsAt,
      blockedUntil: new Date(endsAt.getTime() + 5 * 60_000),
      durationMin: 30,
      priceCents: 800,
      status: AppointmentStatus.CONFIRMED,
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("bloqueos de barbero", () => {
  it("el barbero crea un bloqueo propio y el admin uno de otro barbero", async () => {
    const own = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "12:00"), endsAt: at(DATE, "13:00"), reason: "Almuerzo" });

    expect(own.status).toBe(201);
    expect(own.body.block).toMatchObject({
      barberId: barber1Id,
      startsAt: at(DATE, "12:00"),
      endsAt: at(DATE, "13:00"),
      reason: "Almuerzo",
    });

    const other = await admin
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({
        barberId: barber2Id,
        startsAt: at(DATE, "14:00"),
        endsAt: at(DATE, "15:00"),
      });

    expect(other.status).toBe(201);
    expect(other.body.block).toMatchObject({ barberId: barber2Id });
  });

  it("ignora el barberId enviado por un barbero (anti mass-assignment)", async () => {
    const response = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({
        barberId: barber2Id,
        startsAt: at(DATE, "13:00"),
        endsAt: at(DATE, "14:00"),
      });

    expect(response.status).toBe(201);
    expect(response.body.block.barberId).toBe(barber1Id);
  });

  it("rechaza al cliente y exige sesion", async () => {
    const asClient = await client
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "15:00"), endsAt: at(DATE, "16:00") });
    expect(asClient.status).toBe(403);

    const anonymous = await request(app).get("/api/blocks");
    expect(anonymous.status).toBe(401);
  });

  it("el barbero solo ve y gestiona sus propios bloqueos", async () => {
    const ownList = await barber1.get("/api/blocks").set("Origin", ORIGIN);
    expect(ownList.status).toBe(200);
    expect(
      ownList.body.blocks.every((block: { barberId: string }) => block.barberId === barber1Id),
    ).toBe(true);

    const otherBlock = await prisma.barberBlock.findFirst({ where: { barberId: barber2Id } });
    expect(otherBlock).not.toBeNull();

    const otherId = otherBlock?.id as string;
    const update = await barber1
      .patch(`/api/blocks/${otherId}`)
      .set("Origin", ORIGIN)
      .send({ reason: "No permitido" });
    expect(update.status).toBe(404);

    const remove = await barber1.delete(`/api/blocks/${otherId}`).set("Origin", ORIGIN);
    expect(remove.status).toBe(404);

    const adminFiltered = await admin
      .get(`/api/blocks?barberId=${barber2Id}`)
      .set("Origin", ORIGIN);
    expect(adminFiltered.status).toBe(200);
    expect(adminFiltered.body.blocks).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: otherId, barberId: barber2Id })]),
    );
  });

  it("rechaza un bloqueo que pisa una cita confirmada", async () => {
    const appointment = await prisma.appointment.findFirst({ where: { barberId: barber1Id } });
    expect(appointment).not.toBeNull();

    const response = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "10:15"), endsAt: at(DATE, "11:00") });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("APPOINTMENT_CONFLICT");
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "appointments",
          message: expect.stringContaining(appointment?.id as string),
        }),
      ]),
    );
  });

  it("permite un bloqueo contiguo a la cita", async () => {
    const response = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "09:00"), endsAt: at(DATE, "10:00") });

    expect(response.status).toBe(201);
  });

  it("actualiza y elimina un bloqueo propio", async () => {
    const created = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "16:00"), endsAt: at(DATE, "17:00") });
    expect(created.status).toBe(201);
    const id = created.body.block.id as string;

    const conflict = await barber1
      .patch(`/api/blocks/${id}`)
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "10:00"), endsAt: at(DATE, "11:00") });
    expect(conflict.status).toBe(409);

    const updated = await barber1
      .patch(`/api/blocks/${id}`)
      .set("Origin", ORIGIN)
      .send({ reason: "Actualizado" });
    expect(updated.status).toBe(200);
    expect(updated.body.block.reason).toBe("Actualizado");

    const removed = await barber1.delete(`/api/blocks/${id}`).set("Origin", ORIGIN);
    expect(removed.status).toBe(204);

    const second = await barber1.delete(`/api/blocks/${id}`).set("Origin", ORIGIN);
    expect(second.status).toBe(404);
  });

  it("rechaza un bloqueo sobre un barbero inactivo", async () => {
    const response = await admin
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({
        barberId: inactiveBarberId,
        startsAt: at(DATE, "08:00"),
        endsAt: at(DATE, "09:00"),
      });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("BARBER_INACTIVE");
    expect(await prisma.barberBlock.count({ where: { barberId: inactiveBarberId } })).toBe(0);
  });

  it("rechaza timestamps sin offset explicito", async () => {
    const response = await barber1.post("/api/blocks").set("Origin", ORIGIN).send({
      startsAt: "2027-05-10T10:00:00",
      endsAt: "2027-05-10T11:00:00",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("respeta el blocked_until de la cita al validar un bloqueo", async () => {
    const response = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "10:30"), endsAt: at(DATE, "11:00") });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("APPOINTMENT_CONFLICT");
  });

  it("rechaza campos no editables en PATCH", async () => {
    const created = await barber1
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "18:00"), endsAt: at(DATE, "19:00") });
    expect(created.status).toBe(201);

    const response = await barber1
      .patch(`/api/blocks/${created.body.block.id as string}`)
      .set("Origin", ORIGIN)
      .send({ barberId: barber2Id });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("evita lost update en PATCH concurrente", async () => {
    const created = await barber2
      .post("/api/blocks")
      .set("Origin", ORIGIN)
      .send({ startsAt: at(DATE, "10:00"), endsAt: at(DATE, "11:00") });
    expect(created.status).toBe(201);
    const id = created.body.block.id as string;

    const [first, second] = await Promise.all([
      barber2
        .patch(`/api/blocks/${id}`)
        .set("Origin", ORIGIN)
        .send({ startsAt: at(DATE, "09:00") }),
      barber2
        .patch(`/api/blocks/${id}`)
        .set("Origin", ORIGIN)
        .send({ endsAt: at(DATE, "12:00") }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const stored = await prisma.barberBlock.findUnique({ where: { id } });
    expect(stored?.startsAt.toISOString()).toBe(at(DATE, "09:00"));
    expect(stored?.endsAt.toISOString()).toBe(at(DATE, "12:00"));
  });
});
