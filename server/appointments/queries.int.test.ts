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
});

const ORIGIN = "http://localhost:3000";
const PREFIX = "itq_";
const PASSWORD = "password123";
const TZ = "America/Guayaquil";

type Agent = ReturnType<typeof request.agent>;

let barberOneId = "";
let barberTwoId = "";
let clientOneId = "";
let clientTwoId = "";
let serviceId = "";
let secondServiceId = "";
let clientOne: Agent;
let clientTwo: Agent;
let barberOne: Agent;
let barberTwo: Agent;
let admin: Agent;

interface Fixtures {
  ownFuture: Appointment;
  ownLater: Appointment;
  foreignFuture: Appointment;
  otherBarber: Appointment;
  pendingClose: Appointment;
  completed: Appointment;
  cancelled: Appointment;
}

let fixtures: Fixtures;

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function nextPhone(): string {
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const random = String(Math.floor(Math.random() * 10_000)).padStart(4, "0");
  return `+59373${time}${random}`;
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
  clientId: string;
  barberId: string;
  status?: AppointmentStatus;
  reason?: string;
}): Promise<Appointment> {
  const endsAt = new Date(options.startsAt.getTime() + 30 * 60_000);
  const blockedUntil = new Date(endsAt.getTime() + 5 * 60_000);

  return prisma.appointment.create({
    data: {
      clientId: options.clientId,
      barberId: options.barberId,
      serviceId,
      startsAt: options.startsAt,
      endsAt,
      blockedUntil,
      durationMin: 30,
      priceCents: 1250,
      status: options.status ?? AppointmentStatus.CONFIRMED,
      ...(options.reason ? { cancellationReason: options.reason, cancelledAt: new Date() } : {}),
    },
  });
}

function businessDate(days: number): string {
  return addBusinessDays(businessDateInTimeZone(new Date(), TZ), days);
}

function at(days: number, time: string): Date {
  return zonedDateTimeToUtc(businessDate(days), time, TZ);
}

async function seed(): Promise<Fixtures> {
  const [ownFuture, ownLater, foreignFuture, otherBarber, pendingClose, completed, cancelled] =
    await Promise.all([
      createAppointment({ startsAt: at(1, "09:00"), clientId: clientOneId, barberId: barberOneId }),
      createAppointment({ startsAt: at(2, "10:00"), clientId: clientOneId, barberId: barberOneId }),
      createAppointment({ startsAt: at(1, "11:00"), clientId: clientTwoId, barberId: barberOneId }),
      createAppointment({ startsAt: at(3, "09:00"), clientId: clientOneId, barberId: barberTwoId }),
      createAppointment({
        startsAt: new Date(Date.now() - 4 * 60 * 60_000),
        clientId: clientOneId,
        barberId: barberOneId,
      }),
      createAppointment({
        startsAt: new Date(Date.now() - 6 * 60 * 60_000),
        clientId: clientOneId,
        barberId: barberOneId,
        status: AppointmentStatus.COMPLETED,
      }),
      createAppointment({
        startsAt: new Date(Date.now() - 8 * 60 * 60_000),
        clientId: clientOneId,
        barberId: barberOneId,
        status: AppointmentStatus.CANCELLED,
        reason: "motivo privado del cliente",
      }),
    ]);

  return { ownFuture, ownLater, foreignFuture, otherBarber, pendingClose, completed, cancelled };
}

function list(agent: Agent, query = "") {
  return agent.get(`/api/appointments${query}`).set("Origin", ORIGIN);
}

function detail(agent: Agent, id: string) {
  return agent.get(`/api/appointments/${id}`).set("Origin", ORIGIN);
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
  barberOne = firstBarber.agent;
  await prisma.user.update({ where: { id: barberOneId }, data: { role: Role.BARBER } });

  const secondBarber = await registerUser("b2");
  barberTwoId = secondBarber.id;
  barberTwo = secondBarber.agent;
  await prisma.user.update({ where: { id: barberTwoId }, data: { role: Role.BARBER } });

  const adminUser = await registerUser("ad");
  admin = adminUser.agent;
  await prisma.user.update({ where: { id: adminUser.id }, data: { role: Role.ADMIN } });

  const firstClient = await registerUser("c1");
  clientOneId = firstClient.id;
  clientOne = firstClient.agent;

  const secondClient = await registerUser("c2");
  clientTwoId = secondClient.id;
  clientTwo = secondClient.agent;

  serviceId = `${PREFIX}service_${uniqueSuffix()}`;
  await prisma.service.create({
    data: { id: serviceId, name: "Alfa Corte", durationMin: 30, priceCents: 1250 },
  });

  secondServiceId = `${PREFIX}service_z_${uniqueSuffix()}`;
  await prisma.service.create({
    data: { id: secondServiceId, name: "Zeta Barba", durationMin: 15, priceCents: 750 },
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
  await prisma.user.updateMany({
    where: { id: { in: [barberOneId, barberTwoId] } },
    data: { status: UserStatus.ACTIVE },
  });
  fixtures = await seed();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("GET /api/appointments", () => {
  it("exige sesion y filtra estrictamente por propietario segun el rol", async () => {
    const anonymous = await request(app).get("/api/appointments").set("Origin", ORIGIN);
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");

    const asClient = await list(clientOne);
    expect(asClient.status).toBe(200);
    expect(asClient.body.appointments).toHaveLength(6);
    expect(
      asClient.body.appointments.every(
        (item: { clientId: string }) => item.clientId === clientOneId,
      ),
    ).toBe(true);
    // `otherBarber` tambien es del cliente uno (con otro barbero) y debe verse.
    expect(asClient.body.appointments.map((item: { id: string }) => item.id)).toContain(
      fixtures.otherBarber.id,
    );
    expect(asClient.body.appointments.map((item: { id: string }) => item.id)).not.toContain(
      fixtures.foreignFuture.id,
    );

    const asBarberOne = await list(barberOne);
    expect(asBarberOne.body.appointments).toHaveLength(6);
    expect(
      asBarberOne.body.appointments.every(
        (item: { barberId: string }) => item.barberId === barberOneId,
      ),
    ).toBe(true);
    expect(asBarberOne.body.appointments.map((item: { id: string }) => item.id)).not.toContain(
      fixtures.otherBarber.id,
    );

    const asBarberTwo = await list(barberTwo);
    expect(asBarberTwo.body.appointments.map((item: { id: string }) => item.id)).toEqual([
      fixtures.otherBarber.id,
    ]);

    // Con datos demo (>50 citas), orden=desc garantiza ver las fixtures recien creadas.
    const asAdmin = await list(admin, "?order=desc&limit=100");
    expect(asAdmin.body.appointments.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([
        fixtures.ownFuture.id,
        fixtures.ownLater.id,
        fixtures.foreignFuture.id,
        fixtures.otherBarber.id,
        fixtures.pendingClose.id,
        fixtures.completed.id,
        fixtures.cancelled.id,
      ]),
    );
  });

  it("el ADMIN ve citas futuras de un barbero INACTIVE y ese barbero no lista", async () => {
    await prisma.user.update({ where: { id: barberTwoId }, data: { status: UserStatus.INACTIVE } });

    const inactiveBarber = await list(barberTwo);
    expect(inactiveBarber.status).toBe(401);

    const asAdmin = await list(admin, `?date=${businessDate(3)}&order=desc&limit=100`);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.appointments.map((item: { id: string }) => item.id)).toContain(
      fixtures.otherBarber.id,
    );
  });

  it("filtra por dia de negocio convertido a UTC y ordena por inicio", async () => {
    const response = await list(admin, `?date=${businessDate(1)}`);

    expect(response.status).toBe(200);
    const ids = response.body.appointments.map((item: { id: string }) => item.id);
    expect(ids).toContain(fixtures.ownFuture.id);
    expect(ids).toContain(fixtures.foreignFuture.id);
    expect(ids.indexOf(fixtures.ownFuture.id)).toBeLessThan(ids.indexOf(fixtures.foreignFuture.id));
    expect(ids).not.toContain(fixtures.ownLater.id);
  });

  it("filtra por estado y por pendientes de cierre con ends_at <= now (B8)", async () => {
    const cancelled = await list(admin, "?status=CANCELLED");
    expect(cancelled.body.appointments.map((item: { id: string }) => item.id)).toContain(
      fixtures.cancelled.id,
    );
    expect(cancelled.body.appointments.map((item: { id: string }) => item.id)).not.toContain(
      fixtures.completed.id,
    );

    const pending = await list(admin, "?pendingClose=true");
    expect(pending.status).toBe(200);
    expect(pending.body.appointments.map((item: { id: string }) => item.id)).toContain(
      fixtures.pendingClose.id,
    );
    expect(pending.body.appointments.map((item: { id: string }) => item.id)).not.toContain(
      fixtures.completed.id,
    );

    const clientForbidden = await list(clientOne, "?pendingClose=true");
    expect(clientForbidden.status).toBe(403);
    expect(clientForbidden.body.error.code).toBe("FORBIDDEN");

    const barberForbidden = await list(barberOne, "?pendingClose=true");
    expect(barberForbidden.status).toBe(403);
  });

  it("pagina con limit/offset y devuelve total", async () => {
    const dayStart = at(1, "00:00");
    const dayEnd = at(2, "00:00");
    const orderedDayIds = (
      await prisma.appointment.findMany({
        where: { startsAt: { gte: dayStart, lt: dayEnd } },
        select: { id: true },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      })
    ).map((row) => row.id);
    const expectedTotal = orderedDayIds.length;
    const foreignOffset = orderedDayIds.indexOf(fixtures.foreignFuture.id);
    expect(foreignOffset).toBeGreaterThanOrEqual(0);

    const response = await list(admin, `?date=${businessDate(1)}&limit=1&offset=${foreignOffset}`);

    expect(response.status).toBe(200);
    expect(response.body.appointments).toHaveLength(1);
    expect(response.body.appointments[0].id).toBe(fixtures.foreignFuture.id);
    expect(response.body.pagination).toEqual({
      limit: 1,
      offset: foreignOffset,
      total: expectedTotal,
    });

    const beyond = await list(admin, `?date=${businessDate(1)}&offset=${expectedTotal + 100}`);
    expect(beyond.body.appointments).toEqual([]);
    expect(beyond.body.pagination.total).toBe(expectedTotal);
  });

  it("rechaza query invalida con 400", async () => {
    for (const query of [
      "?limit=0",
      "?limit=101",
      "?offset=-1",
      "?date=2026-02-30",
      "?status=PENDING",
      "?pendingClose=yes",
      "?pendingClose=true&status=CONFIRMED",
      "?unexpected=1",
    ]) {
      const response = await list(admin, query);
      expect(response.status, query).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("el DTO de lectura no expone cancellationReason", async () => {
    const response = await list(admin, "?status=CANCELLED");
    const item = response.body.appointments.find(
      (appointment: { id: string }) => appointment.id === fixtures.cancelled.id,
    );

    expect(item).toBeDefined();
    expect(Object.keys(item).sort()).toEqual(APPOINTMENT_DTO_KEYS);
    expect(JSON.stringify(item)).not.toContain("motivo privado del cliente");
    expect(item).not.toHaveProperty("cancellationReason");
  });
});

describe("GET /api/appointments/:id", () => {
  it("devuelve la cita propia y 404 para cita ajena (IDOR)", async () => {
    const owner = await detail(clientOne, fixtures.ownFuture.id);
    expect(owner.status).toBe(200);
    expect(Object.keys(owner.body.appointment).sort()).toEqual(APPOINTMENT_DTO_KEYS);

    const otherClient = await detail(clientTwo, fixtures.ownFuture.id);
    expect(otherClient.status).toBe(404);
    expect(otherClient.body.error.code).toBe("NOT_FOUND");

    const otherBarber = await detail(barberTwo, fixtures.ownFuture.id);
    expect(otherBarber.status).toBe(404);

    const ownerBarber = await detail(barberOne, fixtures.foreignFuture.id);
    expect(ownerBarber.status).toBe(200);

    const adminRead = await detail(admin, fixtures.ownFuture.id);
    expect(adminRead.status).toBe(200);
  });

  it("exige sesion, valida el id con Zod y no expone el motivo de cancelacion", async () => {
    const anonymous = await request(app)
      .get(`/api/appointments/${fixtures.ownFuture.id}`)
      .set("Origin", ORIGIN);
    expect(anonymous.status).toBe(401);

    const tooLong = await detail(admin, "x".repeat(129));
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe("VALIDATION_ERROR");

    const missing = await detail(admin, "no-existe");
    expect(missing.status).toBe(404);

    const cancelled = await detail(admin, fixtures.cancelled.id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.appointment).not.toHaveProperty("cancellationReason");
    expect(JSON.stringify(cancelled.body)).not.toContain("motivo privado del cliente");
  });
});

describe("auditoria INC-11: contrato, bordes y seguridad", () => {
  function idsOf(response: { body: { appointments: { id: string }[] } }): string[] {
    return response.body.appointments.map((item) => item.id);
  }

  it("usa limit 50 / offset 0 por defecto y acepta el maximo 100", async () => {
    const defaults = await list(admin);
    expect(defaults.status).toBe(200);
    expect(defaults.body.pagination).toMatchObject({ limit: 50, offset: 0 });
    expect(defaults.body.pagination.total).toBeGreaterThanOrEqual(7);

    const max = await list(admin, "?limit=100");
    expect(max.status).toBe(200);
    expect(max.body.pagination.limit).toBe(100);
    expect(max.body.pagination.offset).toBe(0);
  });

  it("pendingClose solo incluye CONFIRMED ya finalizadas, sin hueco por buffer (B8)", async () => {
    const justEnded = await createAppointment({
      startsAt: new Date(Date.now() - 32 * 60_000),
      clientId: clientOneId,
      barberId: barberOneId,
    });
    expect(justEnded.endsAt.getTime()).toBeLessThan(Date.now());
    expect(justEnded.blockedUntil.getTime()).toBeGreaterThan(Date.now());

    const response = await list(admin, "?pendingClose=true");
    expect(response.status).toBe(200);
    const ids = idsOf(response);
    expect(ids).toContain(fixtures.pendingClose.id);
    expect(ids).toContain(justEnded.id);
    expect(ids).not.toContain(fixtures.ownFuture.id);
    expect(ids).not.toContain(fixtures.completed.id);
    expect(ids).not.toContain(fixtures.cancelled.id);

    for (const item of response.body.appointments as {
      status: string;
      endsAt: string;
      blockedUntil: string;
    }[]) {
      expect(item.status).toBe("CONFIRMED");
      expect(new Date(item.endsAt).getTime()).toBeLessThanOrEqual(Date.now());
      expect(item.blockedUntil).toBeDefined();
    }
  });

  it("pendingClose=false permite combinar con status", async () => {
    const response = await list(admin, "?pendingClose=false&status=CANCELLED");

    expect(response.status).toBe(200);
    expect(idsOf(response)).toContain(fixtures.cancelled.id);
    for (const item of response.body.appointments as { status: string }[]) {
      expect(item.status).toBe("CANCELLED");
    }
  });

  it("rechaza intentos de inyectar filtros por query (mass-assignment)", async () => {
    for (const query of [
      `?clientId=${clientTwoId}`,
      `?barberId=${barberTwoId}`,
      "?role=ADMIN",
      "?where=1",
    ]) {
      const response = await list(clientOne, query);
      expect(response.status, query).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("el total respeta la propiedad y los filtros", async () => {
    const response = await list(clientOne, "?status=CANCELLED");

    expect(response.status).toBe(200);
    expect(response.body.pagination.total).toBe(1);
    expect(idsOf(response)).toEqual([fixtures.cancelled.id]);
  });

  it("el rango de fecha es semiabierto [00:00, 00:00 del dia siguiente)", async () => {
    const midnight = at(2, "00:00");
    const boundary = await createAppointment({
      startsAt: midnight,
      clientId: clientTwoId,
      barberId: barberTwoId,
    });

    expect(idsOf(await list(admin, `?date=${businessDate(1)}`))).not.toContain(boundary.id);
    expect(idsOf(await list(admin, `?date=${businessDate(2)}`))).toContain(boundary.id);
  });

  it("el ADMIN cancela con override una cita futura de un barbero INACTIVE", async () => {
    await prisma.user.update({ where: { id: barberTwoId }, data: { status: UserStatus.INACTIVE } });

    const response = await admin
      .post(`/api/appointments/${fixtures.otherBarber.id}/cancel`)
      .set("Origin", ORIGIN)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.appointment.status).toBe("CANCELLED");
  });

  it("un cliente INACTIVE no puede listar ni leer detalles", async () => {
    await prisma.user.update({ where: { id: clientOneId }, data: { status: UserStatus.INACTIVE } });

    const listResponse = await list(clientOne);
    const detailResponse = await detail(clientOne, fixtures.ownFuture.id);

    await prisma.user.update({ where: { id: clientOneId }, data: { status: UserStatus.ACTIVE } });
    expect(listResponse.status).toBe(401);
    expect(detailResponse.status).toBe(401);
  });

  it("acota el offset al rango entero seguro sin provocar 500", async () => {
    const tooLarge = await list(admin, "?offset=100000000000000000000");
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe("VALIDATION_ERROR");

    const safeMax = await list(admin, "?offset=9007199254740991");
    expect(safeMax.status).toBe(200);
    expect(safeMax.body.appointments).toEqual([]);
  });

  it("desempata por id para que la paginacion sea determinista (M-01)", async () => {
    const startsAt = at(4, "09:00");
    for (let index = 0; index < 3; index += 1) {
      await createAppointment({
        startsAt,
        clientId: clientOneId,
        barberId: barberOneId,
        status: AppointmentStatus.CANCELLED,
      });
    }

    const expected = (
      await prisma.appointment.findMany({
        where: { barberId: barberOneId, startsAt, status: AppointmentStatus.CANCELLED },
        select: { id: true },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      })
    ).map((row) => row.id);
    expect(expected).toHaveLength(3);

    const collected: string[] = [];
    for (let offset = 0; offset < 3; offset += 1) {
      const response = await list(
        admin,
        `?date=${businessDate(4)}&status=CANCELLED&limit=1&offset=${offset}`,
      );
      expect(response.status).toBe(200);
      collected.push(...response.body.appointments.map((item: { id: string }) => item.id));
    }

    expect(collected).toEqual(expected);
    expect(new Set(collected).size).toBe(3);
  });

  it("responde 400 VALIDATION_ERROR para params de ruta malformados (M-04)", async () => {
    for (const id of ["a%00b", "%FF"]) {
      const response = await detail(admin, id);
      expect(response.status, id).toBe(400);
      expect(response.body.error.code, id).toBe("VALIDATION_ERROR");
    }
  });

  it("incluye clientName, barberName y serviceName reales sin filtrar email ni telefono (Q2)", async () => {
    const response = await detail(barberOne, fixtures.ownFuture.id);
    expect(response.status).toBe(200);
    const dto = response.body.appointment as Record<string, unknown>;
    expect(dto.clientName).toBe("Usuario IT c1");
    expect(dto.barberName).toBe("Usuario IT b1");
    expect(typeof dto.serviceName).toBe("string");
    expect(String(dto.serviceName).length).toBeGreaterThan(0);
    expect(dto).not.toHaveProperty("email");
    expect(dto).not.toHaveProperty("phone");
  });

  it("no pierde citas futuras tras >50 citas historicas, ordena desc y mantiene anti-IDOR (DC-1 / P-01)", async () => {
    const basePastMs = Date.now() - 10 * 24 * 60 * 60_000;
    const bulkData = Array.from({ length: 55 }, (_, index) => {
      const startsAt = new Date(basePastMs - index * 60 * 60_000);
      const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
      return {
        clientId: clientOneId,
        barberId: barberOneId,
        serviceId,
        startsAt,
        endsAt,
        blockedUntil: new Date(endsAt.getTime() + 5 * 60_000),
        durationMin: 30,
        priceCents: 1250,
        status: AppointmentStatus.COMPLETED,
      };
    });
    await prisma.appointment.createMany({ data: bulkData });

    // Cita en curso (startsAt < now < endsAt) debe aparecer en upcoming.
    const inProgress = await createAppointment({
      startsAt: new Date(Date.now() - 10 * 60_000),
      clientId: clientOneId,
      barberId: barberOneId,
      status: AppointmentStatus.CONFIRMED,
    });

    const upcomingRes = await list(clientOne, "?scope=upcoming&order=asc&limit=50");
    expect(upcomingRes.status).toBe(200);
    const upcomingIds = idsOf(upcomingRes);
    expect(upcomingRes.body.pagination.total).toBe(4); // ownFuture, ownLater, otherBarber, inProgress
    expect(upcomingIds).toContain(fixtures.ownFuture.id);
    expect(upcomingIds).toContain(fixtures.ownLater.id);
    expect(upcomingIds).toContain(fixtures.otherBarber.id);
    expect(upcomingIds).toContain(inProgress.id);
    expect(upcomingIds).not.toContain(fixtures.foreignFuture.id);
    expect(upcomingIds).not.toContain(fixtures.pendingClose.id);

    // Past paginado en desc devuelve primero las mas recientes y cubre el total sin perdidas.
    const pastPage1 = await list(clientOne, "?scope=past&order=desc&limit=50&offset=0");
    const pastPage2 = await list(clientOne, "?scope=past&order=desc&limit=50&offset=50");
    expect(pastPage1.status).toBe(200);
    expect(pastPage2.status).toBe(200);
    expect(pastPage1.body.pagination.total).toBe(58); // 55 bulk + pendingClose + completed + cancelled
    expect(pastPage1.body.appointments).toHaveLength(50);
    expect(pastPage2.body.appointments).toHaveLength(8);
    const allPastIds = [...idsOf(pastPage1), ...idsOf(pastPage2)];
    expect(new Set(allPastIds).size).toBe(58);

    // Verificar orden descendente estricto
    const page1Starts = (pastPage1.body.appointments as Array<{ startsAt: string }>).map((item) =>
      Date.parse(item.startsAt),
    );
    for (let i = 1; i < page1Starts.length; i += 1) {
      expect(page1Starts[i - 1]!).toBeGreaterThanOrEqual(page1Starts[i]!);
    }

    // Anti-IDOR: clientTwo solo ve su propia cita futura
    const otherClientUpcoming = await list(clientTwo, "?scope=upcoming&order=asc&limit=50");
    expect(otherClientUpcoming.status).toBe(200);
    expect(idsOf(otherClientUpcoming)).toEqual([fixtures.foreignFuture.id]);

    // Combinacion invalida pendingClose + scope -> 400
    const badCombo = await list(admin, "?pendingClose=true&scope=upcoming");
    expect(badCombo.status).toBe(400);
    expect(badCombo.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("ordena appointment_services de forma determinista por nombre al leer citas multi-servicio (P-03)", async () => {
    const startsAt = at(6, "10:00");
    const endsAt = new Date(startsAt.getTime() + 45 * 60_000);
    const appointment = await prisma.appointment.create({
      data: {
        clientId: clientOneId,
        barberId: barberOneId,
        serviceId: secondServiceId,
        startsAt,
        endsAt,
        blockedUntil: new Date(endsAt.getTime() + 5 * 60_000),
        durationMin: 45,
        priceCents: 2000,
        status: AppointmentStatus.CONFIRMED,
        items: {
          create: [
            { serviceId: secondServiceId, durationMin: 15, priceCents: 750 },
            { serviceId, durationMin: 30, priceCents: 1250 },
          ],
        },
      },
    });

    const response = await detail(clientOne, appointment.id);
    expect(response.status).toBe(200);
    expect(response.body.appointment.serviceName).toBe("Alfa Corte + Zeta Barba");
  });
});
