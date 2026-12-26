import "dotenv/config";
import { AppointmentStatus, Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  addBusinessDays,
  businessDateInTimeZone,
  businessDateToUtcDate,
  zonedDateTimeToUtc,
} from "../calendar/calendar.js";
import { prisma } from "../db/prisma.js";
import { loadConfig } from "../shared/config.js";

// Config fijada para que las expectativas no dependan del `.env` de cada entorno.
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
const PREFIX = "itav_";
const PASSWORD = "password123";
const TZ = "America/Guayaquil";

function plusDays(days: number): string {
  return addBusinessDays(businessDateInTimeZone(new Date(), TZ), days);
}

const DATE_OPEN = plusDays(2);
const DATE_CLOSED = plusDays(3);
const DATE_SPECIAL = plusDays(4);
const DATE_CANCELLED = plusDays(5);

let phoneSequence = 0;
let barber1Id = "";
let barber2Id = "";
let inactiveBarberId = "";
let clientId = "";
let activeServiceId = "";
let secondServiceId = "";
let inactiveServiceId = "";

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+59394${time}${seq}`;
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function at(date: string, time: string): Date {
  return zonedDateTimeToUtc(date, time, TZ);
}

function localTime(instant: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

async function registerUser(label: string) {
  const agent = request.agent(app);
  const username = `${PREFIX}${label}_${uniqueSuffix()}`;

  const response = await agent
    .post("/api/register")
    .set("Origin", ORIGIN)
    .send({
      username,
      fullName: `Usuario IT ${label}`,
      phone: nextPhone(),
      password: PASSWORD,
    });

  expect(response.status).toBe(201);
  return { id: response.body.user.id as string, username };
}

async function createAppointment(
  barberId: string,
  date: string,
  time: string,
  minutes: number,
): Promise<void> {
  const startsAt = at(date, time);
  const endsAt = new Date(startsAt.getTime() + minutes * 60_000);

  await prisma.appointment.create({
    data: {
      clientId,
      barberId,
      serviceId: activeServiceId,
      startsAt,
      endsAt,
      blockedUntil: new Date(endsAt.getTime() + 5 * 60_000),
      durationMin: 30,
      priceCents: 800,
      status: AppointmentStatus.CONFIRMED,
    },
  });
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  const serviceIds = [activeServiceId, secondServiceId, inactiveServiceId].filter(Boolean);

  if (ids.length > 0 || serviceIds.length > 0) {
    await prisma.appointment.deleteMany({
      where: {
        OR: [
          { barberId: { in: ids } },
          { clientId: { in: ids } },
          { serviceId: { in: serviceIds } },
        ],
      },
    });
    await prisma.barberBlock.deleteMany({ where: { barberId: { in: ids } } });
  }

  await prisma.calendarException.deleteMany({
    where: {
      date: {
        in: [DATE_OPEN, DATE_CLOSED, DATE_SPECIAL].map((date) => businessDateToUtcDate(date)),
      },
    },
  });

  await prisma.service.deleteMany({ where: { id: { in: serviceIds } } });

  if (ids.length === 0) {
    return;
  }

  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.account.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  await cleanup();

  const barber1 = await registerUser("barber1");
  barber1Id = barber1.id;
  await prisma.user.update({ where: { id: barber1Id }, data: { role: Role.BARBER } });

  const barber2 = await registerUser("barber2");
  barber2Id = barber2.id;
  await prisma.user.update({ where: { id: barber2Id }, data: { role: Role.BARBER } });

  const inactiveBarber = await registerUser("inactive");
  inactiveBarberId = inactiveBarber.id;
  await prisma.user.update({
    where: { id: inactiveBarberId },
    data: { role: Role.BARBER, status: UserStatus.INACTIVE },
  });

  const client = await registerUser("client");
  clientId = client.id;

  activeServiceId = `${PREFIX}service_active_${uniqueSuffix()}`;
  await prisma.service.create({
    data: {
      id: activeServiceId,
      name: `Servicio ${activeServiceId}`,
      durationMin: 30,
      priceCents: 800,
    },
  });

  secondServiceId = `${PREFIX}service_second_${uniqueSuffix()}`;
  await prisma.service.create({
    data: {
      id: secondServiceId,
      name: `Servicio B ${secondServiceId}`,
      durationMin: 30,
      priceCents: 600,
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

  // Ocupacion de barber1 solo por la manana.
  await createAppointment(barber1Id, DATE_OPEN, "10:00", 30);

  // Una cita CANCELLED no debe ocupar la franja (solo CANCELLED libera cupo).
  const cancelledStart = at(DATE_CANCELLED, "10:00");
  const cancelledEnd = new Date(cancelledStart.getTime() + 30 * 60_000);
  await prisma.appointment.create({
    data: {
      clientId,
      barberId: barber1Id,
      serviceId: activeServiceId,
      startsAt: cancelledStart,
      endsAt: cancelledEnd,
      blockedUntil: new Date(cancelledEnd.getTime() + 5 * 60_000),
      durationMin: 30,
      priceCents: 800,
      status: AppointmentStatus.CANCELLED,
    },
  });

  // barber2 queda ocupado todo el dia: no debe afectar a barber1 (anti-IDOR).
  const fullDayStart = at(DATE_OPEN, "08:00");
  const fullDayEnd = at(DATE_OPEN, "17:00");
  await prisma.appointment.create({
    data: {
      clientId,
      barberId: barber2Id,
      serviceId: activeServiceId,
      startsAt: fullDayStart,
      endsAt: fullDayEnd,
      blockedUntil: fullDayEnd,
      durationMin: 30,
      priceCents: 800,
      status: AppointmentStatus.CONFIRMED,
    },
  });

  // Bloqueo de barber2 en la apertura especial: solo debe afectar a barber2.
  await prisma.barberBlock.create({
    data: {
      barberId: barber2Id,
      startsAt: at(DATE_SPECIAL, "10:00"),
      endsAt: at(DATE_SPECIAL, "12:00"),
    },
  });

  await prisma.calendarException.create({
    data: {
      date: businessDateToUtcDate(DATE_CLOSED),
      closed: true,
    },
  });

  await prisma.calendarException.create({
    data: {
      date: businessDateToUtcDate(DATE_SPECIAL),
      closed: false,
      openTime: "10:00",
      closeTime: "12:00",
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

function availability(query: Record<string, string>) {
  return request(app).get("/api/availability").query(query).set("Origin", ORIGIN);
}

describe("GET /api/barbers", () => {
  it("lista solo barberos activos con id y nombre", async () => {
    const response = await request(app).get("/api/barbers").set("Origin", ORIGIN);

    expect(response.status).toBe(200);
    expect(response.body.barbers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: barber1Id }),
        expect.objectContaining({ id: barber2Id }),
      ]),
    );
    expect(response.body.barbers).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: inactiveBarberId }),
        expect.objectContaining({ id: clientId }),
      ]),
    );

    const listed = (response.body.barbers as Array<Record<string, unknown>>).find(
      (barber) => barber.id === barber1Id,
    );
    expect(listed).toBeDefined();
    expect(Object.keys(listed ?? {}).sort()).toEqual(["id", "name"]);
  });
});

describe("GET /api/availability", () => {
  it("responde 404 si el barbero no existe, no es barbero o esta inactivo", async () => {
    for (const barberId of [clientId, inactiveBarberId, `missing_${uniqueSuffix()}`]) {
      const response = await availability({
        barberId,
        serviceId: activeServiceId,
        date: DATE_OPEN,
      });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("responde 404 si el servicio no existe o esta inactivo", async () => {
    for (const serviceId of [inactiveServiceId, `missing_${uniqueSuffix()}`]) {
      const response = await availability({
        barberId: barber1Id,
        serviceId,
        date: DATE_OPEN,
      });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("rechaza parametros invalidos con 400", async () => {
    const missing = await availability({ serviceId: activeServiceId, date: DATE_OPEN });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("VALIDATION_ERROR");
    expect(missing.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "barberId" })]),
    );

    const invalidDate = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: "2026-02-30",
    });
    expect(invalidDate.status).toBe(400);
    expect(invalidDate.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "date" })]),
    );

    const repeated = await request(app)
      .get("/api/availability?barberId=a&barberId=b&serviceId=s&date=2026-12-11")
      .set("Origin", ORIGIN);
    expect(repeated.status).toBe(400);
    expect(repeated.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "barberId" })]),
    );
  });

  it("devuelve una lista vacia en un dia cerrado", async () => {
    const response = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: DATE_CLOSED,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ slots: [] });
  });

  it("respeta la apertura especial de la excepcion", async () => {
    const response = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: DATE_SPECIAL,
    });

    expect(response.status).toBe(200);
    const times = (response.body.slots as Array<{ startsAt: string }>).map((slot) =>
      localTime(slot.startsAt),
    );
    expect(times[0]).toBe("10:00");
    expect(times).toContain("11:15");
    expect(times).not.toContain("11:30");
  });

  it("excluye los slots ocupados y no cruza datos entre barberos (anti-IDOR)", async () => {
    const barber1 = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: DATE_OPEN,
    });
    expect(barber1.status).toBe(200);

    const barber1Times = (barber1.body.slots as Array<{ startsAt: string }>).map((slot) =>
      localTime(slot.startsAt),
    );
    expect(barber1Times).not.toContain("10:00");
    expect(barber1Times).not.toContain("10:15");
    expect(barber1Times).toContain("10:45");
    expect(barber1Times).toContain("08:00");

    const barber2 = await availability({
      barberId: barber2Id,
      serviceId: activeServiceId,
      date: DATE_OPEN,
    });
    expect(barber2.status).toBe(200);
    expect(barber2.body).toEqual({ slots: [] });
  });

  it("aplica los bloqueos solo al barbero duenio", async () => {
    const barber2 = await availability({
      barberId: barber2Id,
      serviceId: activeServiceId,
      date: DATE_SPECIAL,
    });
    expect(barber2.status).toBe(200);
    expect(barber2.body).toEqual({ slots: [] });

    const barber1 = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: DATE_SPECIAL,
    });
    expect(barber1.status).toBe(200);
    expect((barber1.body.slots as unknown[]).length).toBe(6);
  });

  it("no ocupa la franja con citas CANCELLED", async () => {
    const response = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: DATE_CANCELLED,
    });

    expect(response.status).toBe(200);
    const times = (response.body.slots as Array<{ startsAt: string }>).map((slot) =>
      localTime(slot.startsAt),
    );
    expect(times).toContain("10:00");
  });

  it("devuelve lista vacia para fechas pasadas o fuera del horizonte", async () => {
    const past = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: plusDays(-1),
    });
    expect(past.status).toBe(200);
    expect(past.body).toEqual({ slots: [] });

    const shortHorizonApp = createApp({
      config: loadConfig({
        ...process.env,
        BOOKING_HORIZON_DAYS: "1",
        BOOKING_MIN_LEAD_MINUTES: "0",
      }),
    });
    const beyondHorizon = await request(shortHorizonApp)
      .get("/api/availability")
      .query({ barberId: barber1Id, serviceId: activeServiceId, date: DATE_OPEN })
      .set("Origin", ORIGIN);

    expect(beyondHorizon.status).toBe(200);
    expect(beyondHorizon.body).toEqual({ slots: [] });
  });

  it("aplica el rate limit de lectura inyectado", async () => {
    const limitedApp = createApp({ readRateLimit: { max: 1, windowMs: 60_000 } });

    const first = await request(limitedApp).get("/api/barbers").set("Origin", ORIGIN);
    expect(first.status).toBe(200);

    const second = await request(limitedApp).get("/api/barbers").set("Origin", ORIGIN);
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe("RATE_LIMITED");
    expect(second.headers["retry-after"]).toBeDefined();
  });

  it("aplica el rate limit tambien al endpoint de disponibilidad", async () => {
    const limitedApp = createApp({ readRateLimit: { max: 1, windowMs: 60_000 } });
    const query = { barberId: barber1Id, serviceId: activeServiceId, date: DATE_OPEN };

    const first = await request(limitedApp)
      .get("/api/availability")
      .query(query)
      .set("Origin", ORIGIN);
    expect(first.status).toBe(200);

    const second = await request(limitedApp)
      .get("/api/availability")
      .query(query)
      .set("Origin", ORIGIN);
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe("RATE_LIMITED");
    expect(second.headers["retry-after"]).toBeDefined();
  });

  it("suma duraciones en consultas multi-servicio, es independiente del orden y valida coherencia (DC-2 / T-01)", async () => {
    const single = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      date: DATE_OPEN,
    });
    expect(single.status).toBe(200);
    const singleTimes = (single.body.slots as Array<{ startsAt: string }>).map((slot) =>
      localTime(slot.startsAt),
    );
    expect(singleTimes).toContain("16:15");

    const comboAB = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      serviceIds: `${activeServiceId},${secondServiceId}`,
      date: DATE_OPEN,
    });
    expect(comboAB.status).toBe(200);
    const comboABTimes = (comboAB.body.slots as Array<{ startsAt: string }>).map((slot) =>
      localTime(slot.startsAt),
    );
    // Con 30 + 30 = 60 min (+ 5 buffer = 65), 16:15 no cabe antes de las 17:00; 15:45 si.
    expect(comboABTimes).not.toContain("16:15");
    expect(comboABTimes).not.toContain("16:00");
    expect(comboABTimes).toContain("15:45");

    const comboBA = await availability({
      barberId: barber1Id,
      serviceId: secondServiceId,
      serviceIds: `${secondServiceId},${activeServiceId}`,
      date: DATE_OPEN,
    });
    expect(comboBA.status).toBe(200);
    expect(comboBA.body.slots).toEqual(comboAB.body.slots);

    const incoherent = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      serviceIds: `${secondServiceId}`,
      date: DATE_OPEN,
    });
    expect(incoherent.status).toBe(400);
    expect(incoherent.body.error.code).toBe("VALIDATION_ERROR");

    const withInactive = await availability({
      barberId: barber1Id,
      serviceId: activeServiceId,
      serviceIds: `${activeServiceId},${inactiveServiceId}`,
      date: DATE_OPEN,
    });
    expect(withInactive.status).toBe(404);
    expect(withInactive.body.error.code).toBe("NOT_FOUND");
  });
});
