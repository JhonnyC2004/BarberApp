import "dotenv/config";
import { Role } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { MAX_PRICE_CENTS } from "./schemas.js";

const app = createApp();
const ORIGIN = "http://localhost:3000";
const PREFIX = "itsvc_";
const PASSWORD = "password123";

let phoneSequence = 0;

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+5938${time}${seq}`;
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function uniqueName(label: string): string {
  return `${PREFIX}${label}_${uniqueSuffix()}`;
}

async function registerUser(label: string) {
  const agent = request.agent(app);
  const username = `${PREFIX}${label}_${uniqueSuffix()}`;

  const response = await agent.post("/api/register").set("Origin", ORIGIN).send({
    username,
    fullName: "Usuario IT Servicios",
    phone: nextPhone(),
    password: PASSWORD,
  });

  expect(response.status).toBe(201);
  return { agent, id: response.body.user.id as string, username };
}

let admin: Awaited<ReturnType<typeof registerUser>>["agent"];
let barber: Awaited<ReturnType<typeof registerUser>>["agent"];
let client: Awaited<ReturnType<typeof registerUser>>["agent"];

async function cleanup(): Promise<void> {
  await prisma.service.deleteMany({ where: { name: { startsWith: PREFIX } } });

  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);

  if (ids.length === 0) {
    return;
  }

  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.account.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  await cleanup();

  const adminUser = await registerUser("admin");
  await prisma.user.update({ where: { id: adminUser.id }, data: { role: Role.ADMIN } });

  admin = request.agent(app);
  const login = await admin
    .post("/api/login")
    .set("Origin", ORIGIN)
    .send({ identifier: adminUser.username, password: PASSWORD });
  expect(login.status).toBe(200);

  const clientUser = await registerUser("client");
  client = clientUser.agent;

  const barberUser = await registerUser("barber");
  await prisma.user.update({ where: { id: barberUser.id }, data: { role: Role.BARBER } });

  barber = request.agent(app);
  const barberLogin = await barber
    .post("/api/login")
    .set("Origin", ORIGIN)
    .send({ identifier: barberUser.username, password: PASSWORD });
  expect(barberLogin.status).toBe(200);
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("catalogo de servicios", () => {
  it("el admin crea un servicio y aparece en el listado publico", async () => {
    const name = uniqueName("crear");

    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name, durationMin: 30, priceCents: 800 });

    expect(created.status).toBe(201);
    expect(created.body.service).toMatchObject({
      name,
      durationMin: 30,
      priceCents: 800,
      active: true,
    });
    expect(typeof created.body.service.id).toBe("string");

    const publicList = await request(app).get("/api/services").set("Origin", ORIGIN);
    expect(publicList.status).toBe(200);
    expect(publicList.body.services).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: created.body.service.id, name })]),
    );

    const listed = (publicList.body.services as Array<Record<string, unknown>>).find(
      (service) => service.id === created.body.service.id,
    );
    expect(listed).toBeDefined();
    expect(Object.keys(listed ?? {}).sort()).toEqual(
      ["active", "durationMin", "id", "name", "priceCents"].sort(),
    );
  });

  it("rechaza duraciones fuera del rango 15-30", async () => {
    for (const durationMin of [10, 31]) {
      const response = await admin
        .post("/api/admin/services")
        .set("Origin", ORIGIN)
        .send({ name: uniqueName("dur"), durationMin, priceCents: 500 });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(response.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: "durationMin" })]),
      );
    }
  });

  it("rechaza precios negativos", async () => {
    const response = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("precio"), durationMin: 15, priceCents: -100 });

    expect(response.status).toBe(400);
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "priceCents" })]),
    );
  });

  it("prohibe a un cliente gestionar el catalogo y exige sesion", async () => {
    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("rbac"), durationMin: 15, priceCents: 500 });
    const id = created.body.service.id as string;

    const create = await client
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("no"), durationMin: 15, priceCents: 500 });
    expect(create.status).toBe(403);

    const update = await client
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ priceCents: 600 });
    expect(update.status).toBe(403);

    const remove = await client.delete(`/api/admin/services/${id}`).set("Origin", ORIGIN);
    expect(remove.status).toBe(403);

    const anonymous = await request(app).get("/api/admin/services").set("Origin", ORIGIN);
    expect(anonymous.status).toBe(401);
  });

  it("edita, desactiva con baja logica y oculta del listado publico", async () => {
    const name = uniqueName("editar");

    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name, durationMin: 30, priceCents: 800 });
    const id = created.body.service.id as string;

    const updated = await admin
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ name: `${name}_v2`, durationMin: 15, priceCents: 500 });
    expect(updated.status).toBe(200);
    expect(updated.body.service).toMatchObject({
      id,
      name: `${name}_v2`,
      durationMin: 15,
      priceCents: 500,
      active: true,
    });

    const empty = await admin.patch(`/api/admin/services/${id}`).set("Origin", ORIGIN).send({});
    expect(empty.status).toBe(400);

    const removed = await admin.delete(`/api/admin/services/${id}`).set("Origin", ORIGIN);
    expect(removed.status).toBe(204);

    const publicList = await request(app).get("/api/services").set("Origin", ORIGIN);
    expect(publicList.body.services).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );

    const adminList = await admin.get("/api/admin/services").set("Origin", ORIGIN);
    expect(adminList.status).toBe(200);
    expect(adminList.body.services).toEqual(
      expect.arrayContaining([expect.objectContaining({ id, active: false })]),
    );

    const inDb = await prisma.service.findUnique({ where: { id } });
    expect(inDb).not.toBeNull();

    const reactivated = await admin
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ active: true });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.service.active).toBe(true);

    const publicAgain = await request(app).get("/api/services").set("Origin", ORIGIN);
    expect(publicAgain.body.services).toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );
  });

  it("no expone servicios creados como inactivos", async () => {
    const name = uniqueName("inactivo");

    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name, durationMin: 15, priceCents: 500, active: false });
    const id = created.body.service.id as string;

    const publicList = await request(app).get("/api/services").set("Origin", ORIGIN);
    expect(publicList.body.services).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );
  });

  it("responde 404 al editar o dar de baja un servicio inexistente", async () => {
    const missingId = `missing_${uniqueSuffix()}`;

    const update = await admin
      .patch(`/api/admin/services/${missingId}`)
      .set("Origin", ORIGIN)
      .send({ priceCents: 500 });
    expect(update.status).toBe(404);

    const remove = await admin.delete(`/api/admin/services/${missingId}`).set("Origin", ORIGIN);
    expect(remove.status).toBe(404);
  });

  it("expone solo el DTO publico del servicio", async () => {
    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("dto"), durationMin: 15, priceCents: 500 });

    expect(created.status).toBe(201);
    expect(Object.keys(created.body.service).sort()).toEqual(
      ["active", "durationMin", "id", "name", "priceCents"].sort(),
    );
  });

  it("normaliza el nombre con trim", async () => {
    const raw = `  ${uniqueName("trim")}  `;

    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: raw, durationMin: 15, priceCents: 500 });

    expect(created.status).toBe(201);
    expect(created.body.service.name).toBe(raw.trim());
  });

  it("acepta los limites de precio y rechaza fuera de rango", async () => {
    for (const priceCents of [0, MAX_PRICE_CENTS]) {
      const response = await admin
        .post("/api/admin/services")
        .set("Origin", ORIGIN)
        .send({ name: uniqueName("limite"), durationMin: 15, priceCents });
      expect(response.status).toBe(201);
    }

    const tooHigh = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("limite"), durationMin: 15, priceCents: MAX_PRICE_CENTS + 1 });

    expect(tooHigh.status).toBe(400);
    expect(tooHigh.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "priceCents" })]),
    );
  });

  it("rechaza payloads invalidos al actualizar", async () => {
    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("patch"), durationMin: 30, priceCents: 800 });
    const id = created.body.service.id as string;

    const invalidDuration = await admin
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ durationMin: 14 });
    expect(invalidDuration.status).toBe(400);
    expect(invalidDuration.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "durationMin" })]),
    );

    const invalidPrice = await admin
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ priceCents: -1 });
    expect(invalidPrice.status).toBe(400);

    const unknownOnly = await admin
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ desconocido: true });
    expect(unknownOnly.status).toBe(400);

    const nullName = await admin
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ name: null });
    expect(nullName.status).toBe(400);
  });

  it("exige sesion para mutaciones y prohibe al barbero", async () => {
    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("auth"), durationMin: 15, priceCents: 500 });
    const id = created.body.service.id as string;

    const anonymousCreate = await request(app)
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("anon"), durationMin: 15, priceCents: 500 });
    expect(anonymousCreate.status).toBe(401);

    const anonymousUpdate = await request(app)
      .patch(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN)
      .send({ priceCents: 600 });
    expect(anonymousUpdate.status).toBe(401);

    const anonymousDelete = await request(app)
      .delete(`/api/admin/services/${id}`)
      .set("Origin", ORIGIN);
    expect(anonymousDelete.status).toBe(401);

    const barberCreate = await barber
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("barber"), durationMin: 15, priceCents: 500 });
    expect(barberCreate.status).toBe(403);
  });

  it("la baja logica es idempotente", async () => {
    const created = await admin
      .post("/api/admin/services")
      .set("Origin", ORIGIN)
      .send({ name: uniqueName("baja"), durationMin: 15, priceCents: 500 });
    const id = created.body.service.id as string;

    const first = await admin.delete(`/api/admin/services/${id}`).set("Origin", ORIGIN);
    expect(first.status).toBe(204);

    const second = await admin.delete(`/api/admin/services/${id}`).set("Origin", ORIGIN);
    expect(second.status).toBe(204);

    const inDb = await prisma.service.findUnique({ where: { id } });
    expect(inDb?.active).toBe(false);
  });
});
