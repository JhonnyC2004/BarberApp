import "dotenv/config";
import { AppointmentStatus, Role, UserStatus, type Appointment } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  addBusinessDays,
  businessDateInTimeZone,
  zonedDateTimeToUtc,
} from "../calendar/calendar.js";
import { prisma } from "../db/prisma.js";
import { loadConfig } from "../shared/config.js";
import type { AvailabilityResponse } from "../../shared/contracts.js";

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
const PREFIX = "itta_";
const PASSWORD = "password123";
const TZ = "America/Guayaquil";
const HOUR = 60 * 60 * 1000;

type Agent = ReturnType<typeof request.agent>;

let barberOneId = "";
let barberTwoId = "";
let clientOneId = "";
let clientTwoId = "";
let serviceId = "";
let clientOne: Agent;
let clientTwo: Agent;
let barberOneAgent: Agent;
let adminAgent: Agent;

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function nextPhone(): string {
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const random = String(Math.floor(Math.random() * 10_000)).padStart(4, "0");
  return `+59372${time}${random}`;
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

async function createAppointment(options: {
  startsAt: Date;
  barberId?: string;
  clientId?: string;
  status?: AppointmentStatus;
}): Promise<Appointment> {
  const endsAt = new Date(options.startsAt.getTime() + 30 * 60_000);
  const blockedUntil = new Date(endsAt.getTime() + 5 * 60_000);

  return prisma.appointment.create({
    data: {
      clientId: options.clientId ?? clientOneId,
      barberId: options.barberId ?? barberOneId,
      serviceId,
      startsAt: options.startsAt,
      endsAt,
      blockedUntil,
      durationMin: 30,
      priceCents: 1250,
      status: options.status ?? AppointmentStatus.CONFIRMED,
    },
  });
}

/** Slot de rejilla en el futuro, en una fecha no usada por otros tests de integracion. */
function futureGridStart(): Date {
  const date = addBusinessDays(businessDateInTimeZone(new Date(), TZ), 6);
  return zonedDateTimeToUtc(date, "09:00", TZ);
}

function cancel(id: string, agent: Agent, body: object = {}) {
  return agent.post(`/api/appointments/${id}/cancel`).set("Origin", ORIGIN).send(body);
}

function close(id: string, agent: Agent, status: "COMPLETED" | "NO_SHOW") {
  return agent.post(`/api/appointments/${id}/close`).set("Origin", ORIGIN).send({ status });
}

function reopen(id: string, agent: Agent) {
  return agent.post(`/api/appointments/${id}/reopen`).set("Origin", ORIGIN).send({});
}

function reassign(id: string, agent: Agent, barberId: string) {
  return agent.post(`/api/appointments/${id}/reassign`).set("Origin", ORIGIN).send({ barberId });
}

function book(agent: Agent, startsAt: Date) {
  return agent
    .post("/api/appointments")
    .set("Origin", ORIGIN)
    .send({ barberId: barberOneId, serviceId, startsAt: startsAt.toISOString() });
}

const APPOINTMENT_DTO_KEYS = [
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
];

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);

  if (userIds.length > 0) {
    await prisma.appointment.deleteMany({
      where: {
        OR: [{ barberId: { in: userIds } }, { clientId: { in: userIds } }],
      },
    });
    await prisma.barberBlock.deleteMany({ where: { barberId: { in: userIds } } });
  }

  await prisma.service.deleteMany({ where: { id: { startsWith: PREFIX } } });

  if (userIds.length === 0) {
    return;
  }

  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

beforeAll(async () => {
  await cleanup();

  const firstBarber = await registerUser("b1");
  barberOneId = firstBarber.id;
  barberOneAgent = firstBarber.agent;
  await prisma.user.update({ where: { id: barberOneId }, data: { role: Role.BARBER } });

  const secondBarber = await registerUser("b2");
  barberTwoId = secondBarber.id;
  await prisma.user.update({ where: { id: barberTwoId }, data: { role: Role.BARBER } });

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
    data: { id: serviceId, name: `Servicio ${serviceId}`, durationMin: 30, priceCents: 1250 },
  });
});

beforeEach(async () => {
  await prisma.appointment.deleteMany({
    where: {
      OR: [
        { barberId: { in: [barberOneId, barberTwoId] } },
        { clientId: { in: [clientOneId, clientTwoId] } },
      ],
    },
  });
  await prisma.barberBlock.deleteMany({ where: { barberId: { in: [barberOneId, barberTwoId] } } });
  await prisma.user.updateMany({
    where: { id: { in: [barberOneId, barberTwoId] } },
    data: { status: UserStatus.ACTIVE },
  });
  await prisma.user.update({ where: { id: clientOneId }, data: { status: UserStatus.ACTIVE } });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("POST /api/appointments/:id/cancel", () => {
  it("exige sesion, rol CLIENT/ADMIN, Origin valido y propiedad del cliente", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });

    const anonymous = await request(app)
      .post(`/api/appointments/${appointment.id}/cancel`)
      .set("Origin", ORIGIN)
      .send({});
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");

    expect((await cancel(appointment.id, barberOneAgent)).status).toBe(403);
    expect((await cancel(appointment.id, clientTwo)).status).toBe(404);

    const crossOrigin = await clientOne
      .post(`/api/appointments/${appointment.id}/cancel`)
      .set("Origin", "https://evil.example")
      .send({});
    expect(crossOrigin.status).toBe(403);
  });

  it("cancela dentro de ventana, guarda el motivo y libera el cupo", async () => {
    const startsAt = futureGridStart();
    const appointment = await createAppointment({ startsAt });

    const response = await cancel(appointment.id, clientOne, { reason: "  ya no puedo  " });

    expect(response.status).toBe(200);
    expect(Object.keys(response.body.appointment).sort()).toEqual(APPOINTMENT_DTO_KEYS);
    expect(response.body.appointment).toMatchObject({
      id: appointment.id,
      status: "CANCELLED",
      clientId: clientOneId,
      barberId: barberOneId,
    });

    const stored = await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    expect(stored.cancellationReason).toBe("ya no puedo");
    expect(stored.cancelledAt).not.toBeNull();

    expect((await book(clientTwo, startsAt)).status).toBe(201);
  });

  it("rechaza cancelar fuera de ventana para el CLIENTE y permite override del ADMIN", async () => {
    const appointment = await createAppointment({ startsAt: new Date(Date.now() + 2 * HOUR) });

    const denied = await cancel(appointment.id, clientOne);
    expect(denied.status).toBe(409);
    expect(denied.body.error.code).toBe("CANCELLATION_WINDOW_CLOSED");

    const override = await cancel(appointment.id, adminAgent);
    expect(override.status).toBe(200);
    expect(override.body.appointment.status).toBe("CANCELLED");
  });

  it("rechaza cancelar una cita cerrada, ya cancelada o inexistente", async () => {
    const closed = await createAppointment({
      startsAt: new Date(Date.now() - 2 * HOUR),
      status: AppointmentStatus.COMPLETED,
    });
    const closedResponse = await cancel(closed.id, adminAgent);
    expect(closedResponse.status).toBe(409);
    expect(closedResponse.body.error.code).toBe("INVALID_STATE");

    const cancelled = await createAppointment({
      startsAt: futureGridStart(),
      status: AppointmentStatus.CANCELLED,
    });
    expect((await cancel(cancelled.id, clientOne)).status).toBe(409);

    const missing = await cancel("no-existe", adminAgent);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
  });

  it("rechaza payload desconocido con 400", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });
    const response = await cancel(appointment.id, clientOne, { status: "CANCELLED" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/appointments/:id/close", () => {
  it("exige sesion y rol BARBER/ADMIN; el barbero solo cierra las suyas", async () => {
    const appointment = await createAppointment({ startsAt: new Date(Date.now() - 2 * HOUR) });

    const anonymous = await request(app)
      .post(`/api/appointments/${appointment.id}/close`)
      .set("Origin", ORIGIN)
      .send({ status: "COMPLETED" });
    expect(anonymous.status).toBe(401);

    expect((await close(appointment.id, clientOne, "COMPLETED")).status).toBe(403);

    const foreign = await createAppointment({
      startsAt: new Date(Date.now() - 4 * HOUR),
      barberId: barberTwoId,
      clientId: clientTwoId,
    });
    const foreignResponse = await close(foreign.id, barberOneAgent, "COMPLETED");
    expect(foreignResponse.status).toBe(404);
    expect(foreignResponse.body.error.code).toBe("NOT_FOUND");
  });

  it("NO_SHOW se permite desde startsAt y COMPLETED recien desde endsAt", async () => {
    const ongoing = await createAppointment({ startsAt: new Date(Date.now() - 10 * 60_000) });

    const tooEarly = await close(ongoing.id, barberOneAgent, "COMPLETED");
    expect(tooEarly.status).toBe(409);
    expect(tooEarly.body.error.code).toBe("CLOSE_TOO_EARLY");

    const noShow = await close(ongoing.id, barberOneAgent, "NO_SHOW");
    expect(noShow.status).toBe(200);
    expect(Object.keys(noShow.body.appointment).sort()).toEqual(APPOINTMENT_DTO_KEYS);
    expect(noShow.body.appointment.status).toBe("NO_SHOW");

    const finished = await createAppointment({ startsAt: new Date(Date.now() - 2 * HOUR) });
    const completed = await close(finished.id, barberOneAgent, "COMPLETED");
    expect(completed.status).toBe(200);
    expect(completed.body.appointment.status).toBe("COMPLETED");
  });

  it("NO_SHOW no libera el cupo y CANCELLED si lo libera (B7)", async () => {
    const startsAt = new Date(Date.now() - 2 * HOUR);
    const noShow = await createAppointment({ startsAt });
    expect((await close(noShow.id, barberOneAgent, "NO_SHOW")).status).toBe(200);

    // La restriccion de exclusion sigue rechazando un solape: solo CANCELLED
    // sale de la restriccion parcial (ADR-0002).
    await expect(
      createAppointment({ startsAt: new Date(startsAt.getTime() + 15 * 60_000) }),
    ).rejects.toThrow();

    // El override del ADMIN permite cancelar incluso una cita pasada: es la
    // unica transicion que libera la franja (B7).
    const cancelledStart = new Date(Date.now() - 6 * HOUR);
    const cancelled = await createAppointment({ startsAt: cancelledStart });
    expect((await cancel(cancelled.id, adminAgent)).status).toBe(200);
    await expect(createAppointment({ startsAt: cancelledStart })).resolves.toBeDefined();
  });

  it("rechaza un estado invalido, una cita no confirmada y un id inexistente", async () => {
    const upcoming = await createAppointment({ startsAt: new Date(Date.now() + HOUR) });

    const invalidStatus = await adminAgent
      .post(`/api/appointments/${upcoming.id}/close`)
      .set("Origin", ORIGIN)
      .send({ status: "CANCELLED" });
    expect(invalidStatus.status).toBe(400);
    expect(invalidStatus.body.error.code).toBe("VALIDATION_ERROR");

    const early = await close(upcoming.id, adminAgent, "NO_SHOW");
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("CLOSE_TOO_EARLY");

    const cancelled = await createAppointment({
      startsAt: new Date(Date.now() + 2 * HOUR),
      status: AppointmentStatus.CANCELLED,
    });
    expect((await close(cancelled.id, adminAgent, "NO_SHOW")).status).toBe(409);

    expect((await close("no-existe", adminAgent, "COMPLETED")).status).toBe(404);
  });

  it("el ADMIN cierra citas de cualquier barbero", async () => {
    const foreign = await createAppointment({
      startsAt: new Date(Date.now() - 2 * HOUR),
      barberId: barberTwoId,
      clientId: clientTwoId,
    });

    const response = await close(foreign.id, adminAgent, "COMPLETED");
    expect(response.status).toBe(200);
    expect(response.body.appointment.barberId).toBe(barberTwoId);
  });
});

describe("POST /api/appointments/:id/reopen", () => {
  it("solo el ADMIN puede revertir un cierre a CONFIRMED", async () => {
    const completed = await createAppointment({
      startsAt: new Date(Date.now() - 4 * HOUR),
      status: AppointmentStatus.COMPLETED,
    });

    expect((await reopen(completed.id, clientOne)).status).toBe(403);
    expect((await reopen(completed.id, barberOneAgent)).status).toBe(403);

    const response = await reopen(completed.id, adminAgent);
    expect(response.status).toBe(200);
    expect(Object.keys(response.body.appointment).sort()).toEqual(APPOINTMENT_DTO_KEYS);
    expect(response.body.appointment.status).toBe("CONFIRMED");

    const noShow = await createAppointment({
      startsAt: new Date(Date.now() - 8 * HOUR),
      status: AppointmentStatus.NO_SHOW,
    });
    expect((await reopen(noShow.id, adminAgent)).body.appointment.status).toBe("CONFIRMED");
  });

  it("rechaza revertir CONFIRMED/CANCELLED, payload e id inexistente", async () => {
    const confirmed = await createAppointment({ startsAt: futureGridStart() });
    expect((await reopen(confirmed.id, adminAgent)).status).toBe(409);

    const cancelled = await createAppointment({
      startsAt: new Date(Date.now() + 2 * HOUR),
      status: AppointmentStatus.CANCELLED,
    });
    const terminal = await reopen(cancelled.id, adminAgent);
    expect(terminal.status).toBe(409);
    expect(terminal.body.error.code).toBe("INVALID_STATE");

    const withPayload = await adminAgent
      .post(`/api/appointments/${confirmed.id}/reopen`)
      .set("Origin", ORIGIN)
      .send({ status: "CONFIRMED" });
    expect(withPayload.status).toBe(400);

    expect((await reopen("no-existe", adminAgent)).status).toBe(404);
  });
});

describe("POST /api/appointments/:id/reassign", () => {
  it("solo ADMIN reasigna y actualiza barberId sin columna nueva", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });

    const anonymous = await request(app)
      .post(`/api/appointments/${appointment.id}/reassign`)
      .set("Origin", ORIGIN)
      .send({ barberId: barberTwoId });
    expect(anonymous.status).toBe(401);
    expect((await reassign(appointment.id, clientOne, barberTwoId)).status).toBe(403);
    expect((await reassign(appointment.id, barberOneAgent, barberTwoId)).status).toBe(403);

    const before = appointment.updatedAt.getTime();
    const response = await reassign(appointment.id, adminAgent, barberTwoId);
    expect(response.status).toBe(200);
    expect(Object.keys(response.body.appointment).sort()).toEqual(APPOINTMENT_DTO_KEYS);
    expect(response.body.appointment.barberId).toBe(barberTwoId);

    const stored = await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    expect(stored.barberId).toBe(barberTwoId);
    expect(stored.updatedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("rechaza destino inexistente, no barbero, inactivo y el mismo barbero", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });

    expect((await reassign(appointment.id, adminAgent, "no-existe")).status).toBe(404);
    expect((await reassign(appointment.id, adminAgent, clientTwoId)).status).toBe(404);

    await prisma.user.update({ where: { id: barberTwoId }, data: { status: UserStatus.INACTIVE } });
    const inactive = await reassign(appointment.id, adminAgent, barberTwoId);
    expect(inactive.status).toBe(409);
    expect(inactive.body.error.code).toBe("BARBER_INACTIVE");

    await prisma.user.update({ where: { id: barberTwoId }, data: { status: UserStatus.ACTIVE } });
    const same = await reassign(appointment.id, adminAgent, barberOneId);
    expect(same.status).toBe(409);
    expect(same.body.error.code).toBe("REASSIGN_NOT_ALLOWED");
  });

  it("rechaza reasignar citas pasadas y no CONFIRMED", async () => {
    const past = await createAppointment({ startsAt: new Date(Date.now() - HOUR) });
    const pastResponse = await reassign(past.id, adminAgent, barberTwoId);
    expect(pastResponse.status).toBe(409);
    expect(pastResponse.body.error.code).toBe("REASSIGN_NOT_ALLOWED");

    const cancelled = await createAppointment({
      startsAt: futureGridStart(),
      status: AppointmentStatus.CANCELLED,
    });
    const cancelledResponse = await reassign(cancelled.id, adminAgent, barberTwoId);
    expect(cancelledResponse.status).toBe(409);
    expect(cancelledResponse.body.error.code).toBe("INVALID_STATE");
  });

  it("rechaza el destino ocupado por otra cita o por un bloqueo con 409", async () => {
    const startsAt = futureGridStart();
    const appointment = await createAppointment({ startsAt });
    await createAppointment({ startsAt, barberId: barberTwoId, clientId: clientTwoId });

    const conflict = await reassign(appointment.id, adminAgent, barberTwoId);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("SLOT_UNAVAILABLE");

    await prisma.appointment.deleteMany({ where: { barberId: barberTwoId } });
    await prisma.barberBlock.create({
      data: {
        barberId: barberTwoId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR),
      },
    });

    const blocked = await reassign(appointment.id, adminAgent, barberTwoId);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("SLOT_UNAVAILABLE");
  });

  it("rechaza payload desconocido e id inexistente", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });
    const badPayload = await adminAgent
      .post(`/api/appointments/${appointment.id}/reassign`)
      .set("Origin", ORIGIN)
      .send({ barberId: barberTwoId, clientId: clientTwoId });
    expect(badPayload.status).toBe(400);

    expect((await reassign("no-existe", adminAgent, barberTwoId)).status).toBe(404);
  });
});

describe("concurrencia", () => {
  it("serializa cancelar-vs-reservar sin doble ocupacion", async () => {
    const startsAt = futureGridStart();
    const appointment = await createAppointment({ startsAt });

    const [cancelled, booked] = await Promise.all([
      cancel(appointment.id, clientOne),
      book(clientTwo, startsAt),
    ]);

    expect(cancelled.status).toBe(200);
    expect([201, 409]).toContain(booked.status);

    const confirmed = await prisma.appointment.count({
      where: {
        barberId: barberOneId,
        status: AppointmentStatus.CONFIRMED,
        startsAt: { gte: startsAt },
        blockedUntil: { lte: new Date(startsAt.getTime() + 35 * 60_000) },
      },
    });
    expect(confirmed).toBeLessThanOrEqual(1);
  });

  it("serializa dos cierres concurrentes sin sobrescribir al primero", async () => {
    const appointment = await createAppointment({ startsAt: new Date(Date.now() - 2 * HOUR) });

    const [completed, noShow] = await Promise.all([
      close(appointment.id, barberOneAgent, "COMPLETED"),
      close(appointment.id, barberOneAgent, "NO_SHOW"),
    ]);

    expect([completed.status, noShow.status].sort()).toEqual([200, 409]);
    const stored = await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    expect(stored.status).toBe(completed.status === 200 ? "COMPLETED" : "NO_SHOW");
  });

  it("serializa reasignar-vs-reservar sobre el barbero destino", async () => {
    const startsAt = futureGridStart();
    const appointment = await createAppointment({ startsAt });

    const [reassigned, booked] = await Promise.all([
      reassign(appointment.id, adminAgent, barberTwoId),
      clientTwo
        .post("/api/appointments")
        .set("Origin", ORIGIN)
        .send({ barberId: barberTwoId, serviceId, startsAt: startsAt.toISOString() }),
    ]);

    expect(
      [reassigned.status, booked.status].filter((status) => [200, 201].includes(status)),
    ).toHaveLength(1);
    expect([reassigned.status, booked.status]).toContain(409);
    const onTarget = await prisma.appointment.count({
      where: { barberId: barberTwoId, status: AppointmentStatus.CONFIRMED, startsAt },
    });
    expect(onTarget).toBe(1);
  });
});

describe("auditoria INC-10: contrato y seguridad", () => {
  it("rechaza Origin cruzado en close, reopen y reassign", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });
    const cases = [
      { action: "close", body: { status: "COMPLETED" } },
      { action: "reopen", body: {} },
      { action: "reassign", body: { barberId: barberTwoId } },
    ] as const;

    for (const { action, body } of cases) {
      const response = await adminAgent
        .post(`/api/appointments/${appointment.id}/${action}`)
        .set("Origin", "https://evil.example")
        .send(body);
      expect(response.status, action).toBe(403);
      expect(response.body.error.code).toBe("CSRF_ORIGIN_FORBIDDEN");
    }
  });

  it("rechaza un cliente INACTIVE que intente cancelar", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });
    await prisma.user.update({ where: { id: clientOneId }, data: { status: UserStatus.INACTIVE } });

    const response = await cancel(appointment.id, clientOne);

    await prisma.user.update({ where: { id: clientOneId }, data: { status: UserStatus.ACTIVE } });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rechaza mass-assignment en las cuatro transiciones sin alterar la cita", async () => {
    const appointment = await createAppointment({ startsAt: futureGridStart() });
    const url = `/api/appointments/${appointment.id}`;

    const responses = [
      await cancel(appointment.id, clientOne, { clientId: clientTwoId }),
      await adminAgent.post(`${url}/close`).set("Origin", ORIGIN).send({
        status: "NO_SHOW",
        barberId: barberTwoId,
      }),
      await adminAgent.post(`${url}/reopen`).set("Origin", ORIGIN).send({ status: "CONFIRMED" }),
      await adminAgent.post(`${url}/reassign`).set("Origin", ORIGIN).send({
        barberId: barberTwoId,
        role: "ADMIN",
      }),
    ];
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }

    const stored = await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
    expect(stored).toMatchObject({
      status: AppointmentStatus.CONFIRMED,
      barberId: barberOneId,
      clientId: clientOneId,
    });
  });

  // M-01: el borde exige un objeto JSON (al menos `{}`); sin body Express
  // deja `req.body` indefinido y Zod responde 400 incluso en cancel/reopen.
  it("documenta que las cuatro transiciones exigen body JSON, aunque sea vacio", async () => {
    const toCancel = await createAppointment({ startsAt: futureGridStart() });
    const noBodyCancel = await clientOne
      .post(`/api/appointments/${toCancel.id}/cancel`)
      .set("Origin", ORIGIN);
    expect(noBodyCancel.status).toBe(400);
    expect(noBodyCancel.body.error.code).toBe("VALIDATION_ERROR");

    const closed = await createAppointment({
      startsAt: new Date(Date.now() - 2 * HOUR),
      status: AppointmentStatus.COMPLETED,
    });
    const noBodyReopen = await adminAgent
      .post(`/api/appointments/${closed.id}/reopen`)
      .set("Origin", ORIGIN);
    expect(noBodyReopen.status).toBe(400);

    const upcoming = await createAppointment({
      startsAt: new Date(futureGridStart().getTime() + HOUR),
    });
    const noBodyClose = await adminAgent
      .post(`/api/appointments/${upcoming.id}/close`)
      .set("Origin", ORIGIN);
    expect(noBodyClose.status).toBe(400);

    const noBodyReassign = await adminAgent
      .post(`/api/appointments/${upcoming.id}/reassign`)
      .set("Origin", ORIGIN);
    expect(noBodyReassign.status).toBe(400);

    // Con `{}` cancels/reopen funcionan (contrato actual, ver tests del Constructor).
    expect((await cancel(toCancel.id, clientOne)).status).toBe(200);
    expect((await reopen(closed.id, adminAgent)).status).toBe(200);
  });

  it("reabrir un cierre no libera ni duplica la franja", async () => {
    const startsAt = new Date(Date.now() - 2 * HOUR);
    const appointment = await createAppointment({
      startsAt,
      status: AppointmentStatus.NO_SHOW,
    });

    expect((await reopen(appointment.id, adminAgent)).status).toBe(200);
    await expect(createAppointment({ startsAt })).rejects.toThrow();
  });

  it("la disponibilidad vuelve a ofrecer el slot tras cancelar", async () => {
    const startsAt = futureGridStart();
    const query = { barberId: barberOneId, serviceId, date: businessDateInTimeZone(startsAt, TZ) };
    const slotsOf = async (): Promise<string[]> => {
      const response = await request(app).get("/api/availability").query(query);
      expect(response.status).toBe(200);
      return (response.body as AvailabilityResponse).slots.map((slot) => slot.startsAt);
    };

    expect(await slotsOf()).toContain(startsAt.toISOString());
    await createAppointment({ startsAt });
    expect(await slotsOf()).not.toContain(startsAt.toISOString());

    const appointment = await prisma.appointment.findFirstOrThrow({
      where: { barberId: barberOneId, startsAt, status: AppointmentStatus.CONFIRMED },
    });
    expect((await cancel(appointment.id, clientOne)).status).toBe(200);
    expect(await slotsOf()).toContain(startsAt.toISOString());
  });
});
