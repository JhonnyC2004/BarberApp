import "dotenv/config";
import { AppointmentStatus, Role } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { zonedDateTimeToUtc } from "./calendar.js";

const app = createApp();
const ORIGIN = "http://localhost:3000";
const PREFIX = "itcal_";
const PASSWORD = "password123";
const TZ = "America/Guayaquil";

const DATE_A = "2027-04-21";
const DATE_B = "2027-04-22";
const DATE_C = "2027-04-23";
const DATE_D = "2027-04-24";
const DATE_E = "2027-04-25";

let phoneSequence = 0;
let serviceId = "";
let adminId = "";
let barberId = "";
let clientId = "";

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+5937${time}${seq}`;
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function registerUser(label: string) {
  const agent = request.agent(app);
  const username = `${PREFIX}${label}_${uniqueSuffix()}`;

  const response = await agent.post("/api/register").set("Origin", ORIGIN).send({
    username,
    fullName: "Usuario IT Calendario",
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

async function createAppointment(date: string, time: string, minutes = 30): Promise<string> {
  const startsAt = zonedDateTimeToUtc(date, time, TZ);
  const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
  const blockedUntil = new Date(endsAt.getTime() + 5 * 60_000);

  const appointment = await prisma.appointment.create({
    data: {
      clientId,
      barberId,
      serviceId,
      startsAt,
      endsAt,
      blockedUntil,
      durationMin: minutes,
      priceCents: 800,
      status: AppointmentStatus.CONFIRMED,
    },
  });

  return appointment.id;
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);

  if (ids.length > 0) {
    await prisma.appointment.deleteMany({ where: { barberId: { in: ids } } });
    await prisma.calendarException.deleteMany({ where: { createdById: { in: ids } } });
  }

  await prisma.calendarException.deleteMany({
    where: {
      date: {
        in: [DATE_A, DATE_B, DATE_C, DATE_D, DATE_E].map(
          (date) => new Date(`${date}T00:00:00.000Z`),
        ),
      },
    },
  });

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
let barber: ReturnType<typeof request.agent>;
let client: ReturnType<typeof request.agent>;

beforeAll(async () => {
  await cleanup();

  const adminUser = await registerUser("admin");
  adminId = adminUser.id;
  await prisma.user.update({ where: { id: adminId }, data: { role: Role.ADMIN } });
  admin = request.agent(app);
  await login(admin, adminUser.username);

  const barberUser = await registerUser("barber");
  barberId = barberUser.id;
  await prisma.user.update({ where: { id: barberId }, data: { role: Role.BARBER } });
  barber = barberUser.agent;
  await login(barber, barberUser.username);

  const clientUser = await registerUser("client");
  clientId = clientUser.id;
  client = clientUser.agent;

  serviceId = `${PREFIX}service_${uniqueSuffix()}`;
  await prisma.service.create({
    data: { id: serviceId, name: `Servicio ${serviceId}`, durationMin: 30, priceCents: 800 },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("calendario de negocio", () => {
  it("crea, lista, actualiza y elimina una excepcion", async () => {
    const created = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_A, closed: true, note: "Feriado local" });

    expect(created.status).toBe(201);
    expect(created.body.exception).toMatchObject({
      date: DATE_A,
      closed: true,
      openTime: null,
      closeTime: null,
      note: "Feriado local",
    });
    const id = created.body.exception.id as string;

    const listed = await admin.get("/api/admin/calendar-exceptions").set("Origin", ORIGIN);
    expect(listed.status).toBe(200);
    expect(listed.body.exceptions).toEqual(
      expect.arrayContaining([expect.objectContaining({ id, date: DATE_A })]),
    );

    const updated = await admin
      .patch(`/api/admin/calendar-exceptions/${id}`)
      .set("Origin", ORIGIN)
      .send({ closed: false, openTime: "09:00", closeTime: "12:00" });

    expect(updated.status).toBe(200);
    expect(updated.body.exception).toMatchObject({
      id,
      date: DATE_A,
      closed: false,
      openTime: "09:00",
      closeTime: "12:00",
    });

    const removed = await admin
      .delete(`/api/admin/calendar-exceptions/${id}`)
      .set("Origin", ORIGIN);
    expect(removed.status).toBe(204);

    const afterDelete = await admin.get("/api/admin/calendar-exceptions").set("Origin", ORIGIN);
    expect(afterDelete.body.exceptions).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );
  });

  it("rechaza cerrar un dia con citas confirmadas", async () => {
    const appointmentId = await createAppointment(DATE_B, "10:00");

    const response = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_B, closed: true });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("APPOINTMENT_CONFLICT");
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "appointments",
          message: expect.stringContaining(appointmentId),
        }),
      ]),
    );

    const stored = await prisma.calendarException.findUnique({
      where: { date: new Date(`${DATE_B}T00:00:00.000Z`) },
    });
    expect(stored).toBeNull();
  });

  it("rechaza una apertura especial que deja citas fuera de horario", async () => {
    await createAppointment(DATE_C, "16:00");

    const rejected = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_C, closed: false, openTime: "09:00", closeTime: "12:00" });

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe("APPOINTMENT_CONFLICT");

    const accepted = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_C, closed: false, openTime: "08:00", closeTime: "17:00" });

    expect(accepted.status).toBe(201);
  });

  it("solo el admin gestiona el calendario", async () => {
    const asClient = await client
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_A, closed: true });
    expect(asClient.status).toBe(403);

    const asBarber = await barber
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_A, closed: true });
    expect(asBarber.status).toBe(403);

    const anonymous = await request(app).get("/api/admin/calendar-exceptions");
    expect(anonymous.status).toBe(401);
  });

  it("rechaza una segunda excepcion para la misma fecha", async () => {
    const first = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_A, closed: true });
    expect(first.status).toBe(201);

    const duplicate = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_A, closed: true });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("CALENDAR_EXCEPTION_EXISTS");
  });

  it("rechaza horas ambiguas en el borde", async () => {
    const response = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_D, closed: false, openTime: "9:00", closeTime: "17:00" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "openTime" })]),
    );
  });

  it("la base de datos rechaza formatos de hora fuera de HH:MM", async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO "calendar_exceptions" ("id", "date", "closed", "open_time", "close_time", "created_at")
        VALUES (
          ${`itcal_${uniqueSuffix()}`},
          ${new Date(`${DATE_E}T00:00:00.000Z`)},
          false,
          '09:00',
          '24:00',
          now()
        )
      `,
    ).rejects.toThrow();
  });

  it("rechaza campos no editables en PATCH", async () => {
    const created = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_D, closed: true });
    expect(created.status).toBe(201);

    const response = await admin
      .patch(`/api/admin/calendar-exceptions/${created.body.exception.id as string}`)
      .set("Origin", ORIGIN)
      .send({ date: DATE_E });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("evita lost update en PATCH concurrente de una excepcion", async () => {
    const created = await admin
      .post("/api/admin/calendar-exceptions")
      .set("Origin", ORIGIN)
      .send({ date: DATE_E, closed: true });
    expect(created.status).toBe(201);
    const id = created.body.exception.id as string;

    const [first, second] = await Promise.all([
      admin
        .patch(`/api/admin/calendar-exceptions/${id}`)
        .set("Origin", ORIGIN)
        .send({ closed: false, openTime: "09:00", closeTime: "12:00" }),
      admin
        .patch(`/api/admin/calendar-exceptions/${id}`)
        .set("Origin", ORIGIN)
        .send({ note: "Actualizado" }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const stored = await prisma.calendarException.findUnique({ where: { id } });
    expect(stored).toMatchObject({
      closed: false,
      openTime: "09:00",
      closeTime: "12:00",
      note: "Actualizado",
    });
  });
});
