import "dotenv/config";
import { Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";

const app = createApp();
const ORIGIN = "http://localhost:3000";
const PREFIX = "itad_";
const PASSWORD = "password123";

let phoneSequence = 0;

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+5937${time}${seq}`;
}

function uniqueUsername(label: string): string {
  return `${PREFIX}${label}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function register(label: string) {
  const username = uniqueUsername(label);
  const response = await request(app).post("/api/register").set("Origin", ORIGIN).send({
    username,
    fullName: "Usuario IT Admin",
    phone: nextPhone(),
    password: PASSWORD,
  });
  expect(response.status).toBe(201);
  return { id: response.body.user.id as string, username };
}

async function loginAs(username: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/login")
    .set("Origin", ORIGIN)
    .send({ identifier: username, password: PASSWORD });
  expect(response.status).toBe(200);
  return agent;
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  if (ids.length === 0) {
    return;
  }
  await prisma.appointment.deleteMany({
    where: { OR: [{ clientId: { in: ids } }, { barberId: { in: ids } }] },
  });
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.account.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

let admin: Awaited<ReturnType<typeof loginAs>>;
let adminUser: Awaited<ReturnType<typeof register>>;
let barber: Awaited<ReturnType<typeof loginAs>>;
let barberUser: Awaited<ReturnType<typeof register>>;
let client: Awaited<ReturnType<typeof loginAs>>;
let clientUser: Awaited<ReturnType<typeof register>>;

beforeAll(async () => {
  await cleanup();

  adminUser = await register("admin");
  await prisma.user.update({
    where: { id: adminUser.id },
    data: { role: Role.ADMIN, status: UserStatus.ACTIVE },
  });
  admin = await loginAs(adminUser.username);

  barberUser = await register("barber");
  await prisma.user.update({
    where: { id: barberUser.id },
    data: { role: Role.BARBER, status: UserStatus.ACTIVE },
  });
  barber = await loginAs(barberUser.username);

  clientUser = await register("client");
  client = await loginAs(clientUser.username);
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("backend mínimo de staff (INC-14/D1)", () => {
  it("lista usuarios para ADMIN sin exponer email ni credenciales", async () => {
    const response = await admin.get("/api/admin/users").set("Origin", ORIGIN);

    expect(response.status).toBe(200);
    const found = response.body.users.find((user: { id: string }) => user.id === barberUser.id);
    expect(found).toMatchObject({
      id: barberUser.id,
      username: barberUser.username,
      name: "Usuario IT Admin",
      role: "BARBER",
      status: "ACTIVE",
    });
    expect(Object.keys(found).sort()).toEqual([
      "commissionPercent",
      "id",
      "name",
      "role",
      "status",
      "username",
    ]);
    expect(found.email).toBeUndefined();
    expect(found.banned).toBeUndefined();
  });

  it("rechaza a anónimo, CLIENT y BARBER (RBAC)", async () => {
    expect((await request(app).get("/api/admin/users").set("Origin", ORIGIN)).status).toBe(401);
    expect((await client.get("/api/admin/users").set("Origin", ORIGIN)).status).toBe(403);
    expect((await barber.get("/api/admin/users").set("Origin", ORIGIN)).status).toBe(403);
    expect(
      (
        await client
          .patch(`/api/admin/users/${barberUser.id}/status`)
          .set("Origin", ORIGIN)
          .send({ status: "INACTIVE" })
      ).status,
    ).toBe(403);
  });

  it("desactiva a un barbero con User.status y revoca sus sesiones sin usar ban", async () => {
    const before = await prisma.user.findUnique({
      where: { id: barberUser.id },
      select: { banned: true },
    });

    const response = await admin
      .patch(`/api/admin/users/${barberUser.id}/status`)
      .set("Origin", ORIGIN)
      .send({ status: "INACTIVE" });

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ id: barberUser.id, status: "INACTIVE" });

    const after = await prisma.user.findUnique({
      where: { id: barberUser.id },
      select: { status: true, banned: true },
    });
    expect(after?.status).toBe(UserStatus.INACTIVE);
    expect(after?.banned).toBe(before?.banned);

    // Sesión existente revocada / bloqueada por getCurrentUser.
    expect((await barber.get("/api/me").set("Origin", ORIGIN)).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/login")
          .set("Origin", ORIGIN)
          .send({ identifier: barberUser.username, password: PASSWORD })
      ).status,
    ).toBe(401);
  });

  it("reactiva la cuenta y permite iniciar sesión de nuevo", async () => {
    const response = await admin
      .patch(`/api/admin/users/${barberUser.id}/status`)
      .set("Origin", ORIGIN)
      .send({ status: "ACTIVE" });

    expect(response.status).toBe(200);
    expect(response.body.user.status).toBe("ACTIVE");
    expect(
      (
        await request
          .agent(app)
          .post("/api/login")
          .set("Origin", ORIGIN)
          .send({ identifier: barberUser.username, password: PASSWORD })
      ).status,
    ).toBe(200);
  });

  it("impide que el admin se desactive a sí mismo", async () => {
    const response = await admin
      .patch(`/api/admin/users/${adminUser.id}/status`)
      .set("Origin", ORIGIN)
      .send({ status: "INACTIVE" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");

    const current = await prisma.user.findUnique({ where: { id: adminUser.id } });
    expect(current?.status).toBe(UserStatus.ACTIVE);
  });

  it("valida payload, id de ruta y Origin en mutaciones", async () => {
    expect(
      (
        await admin
          .patch(`/api/admin/users/${clientUser.id}/status`)
          .set("Origin", ORIGIN)
          .send({ status: "ACTIVE", role: "ADMIN" })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin
          .patch("/api/admin/users/no%00id/status")
          .set("Origin", ORIGIN)
          .send({ status: "INACTIVE" })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin
          .patch(`/api/admin/users/${clientUser.id}/status`)
          .set("Origin", "http://evil.example")
          .send({ status: "INACTIVE" })
      ).status,
    ).toBe(403);
    expect(
      (
        await admin
          .patch("/api/admin/users/no-existe/status")
          .set("Origin", ORIGIN)
          .send({ status: "INACTIVE" })
      ).status,
    ).toBe(404);
  });

  it("exige ADMIN también en PATCH y valida el body", async () => {
    const path = `/api/admin/users/${clientUser.id}/status`;

    expect(
      (await request(app).patch(path).set("Origin", ORIGIN).send({ status: "INACTIVE" })).status,
    ).toBe(401);
    expect((await admin.patch(path).set("Origin", ORIGIN).send({})).status).toBe(400);
    expect((await admin.patch(path).set("Origin", ORIGIN).send({ status: "active" })).status).toBe(
      400,
    );
    expect(
      (await admin.patch(path).set("Origin", ORIGIN).send({ status: "ACTIVE", role: "ADMIN" }))
        .status,
    ).toBe(400);
  });

  it("desactiva a un cliente, revoca su sesión y no expone email en la respuesta", async () => {
    const path = `/api/admin/users/${clientUser.id}/status`;

    const response = await admin.patch(path).set("Origin", ORIGIN).send({ status: "INACTIVE" });
    expect(response.status).toBe(200);
    expect(Object.keys(response.body.user).sort()).toEqual([
      "id",
      "name",
      "role",
      "status",
      "username",
    ]);

    expect((await client.get("/api/me").set("Origin", ORIGIN)).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/login")
          .set("Origin", ORIGIN)
          .send({ identifier: clientUser.username, password: PASSWORD })
      ).status,
    ).toBe(401);

    const reactivated = await admin.patch(path).set("Origin", ORIGIN).send({ status: "ACTIVE" });
    expect(reactivated.status).toBe(200);
    expect(
      (
        await request
          .agent(app)
          .post("/api/login")
          .set("Origin", ORIGIN)
          .send({ identifier: clientUser.username, password: PASSWORD })
      ).status,
    ).toBe(200);
  });

  it("configura y limpia la comisión porcentual solo para barberos y exige rol ADMIN (Fase B)", async () => {
    const barberPath = `/api/admin/users/${barberUser.id}/commission`;
    const clientPath = `/api/admin/users/${clientUser.id}/commission`;

    // Tests previos revocaron las sesiones de `client` y `barber`; re-autenticamos para probar RBAC 403 real.
    await client
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: clientUser.username, password: PASSWORD });
    await barber
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: barberUser.username, password: PASSWORD });

    // RBAC: anónimo (401), cliente (403) y barbero (403) no pueden modificar comisiones
    expect(
      (await request(app).patch(barberPath).set("Origin", ORIGIN).send({ commissionPercent: 45 }))
        .status,
    ).toBe(401);
    expect(
      (await client.patch(barberPath).set("Origin", ORIGIN).send({ commissionPercent: 45 })).status,
    ).toBe(403);
    expect(
      (await barber.patch(barberPath).set("Origin", ORIGIN).send({ commissionPercent: 45 })).status,
    ).toBe(403);

    // Solo aplica a cuentas BARBER
    expect(
      (await admin.patch(clientPath).set("Origin", ORIGIN).send({ commissionPercent: 45 })).status,
    ).toBe(400);

    // Guarda 45% en BD y devuelve en DTO
    const updated = await admin
      .patch(barberPath)
      .set("Origin", ORIGIN)
      .send({ commissionPercent: 45 });
    expect(updated.status).toBe(200);
    expect(updated.body.user.commissionPercent).toBe(45);

    // Limpia comisión a null
    const cleared = await admin
      .patch(barberPath)
      .set("Origin", ORIGIN)
      .send({ commissionPercent: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.user.commissionPercent).toBeNull();
  });
});
