import "dotenv/config";
import { Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";

const app = createApp();
const ORIGIN = "http://localhost:3000";
const PREFIX = "itsec_";
const PASSWORD = "password123";

let phoneSequence = 0;

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+5936${time}${seq}`;
}

function uniqueUsername(label: string): string {
  return `${PREFIX}${label}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function register(label: string) {
  const username = uniqueUsername(label);
  const response = await request(app).post("/api/register").set("Origin", ORIGIN).send({
    username,
    fullName: "Usuario IT Seguridad",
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

let activeAgent: Awaited<ReturnType<typeof loginAs>>;
let inactiveAgent: Awaited<ReturnType<typeof loginAs>>;
let inactiveUser: Awaited<ReturnType<typeof register>>;
let adminAgent: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  await cleanup();

  const active = await register("active");
  activeAgent = await loginAs(active.username);

  inactiveUser = await register("inactive");
  inactiveAgent = await loginAs(inactiveUser.username);

  const admin = await register("admin");
  await prisma.user.update({
    where: { id: admin.id },
    data: { role: Role.ADMIN, status: UserStatus.ACTIVE },
  });
  adminAgent = await loginAs(admin.username);
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("auditoría de /api/auth/* frente a User.status (INC-15/F-1)", () => {
  it("get-session funciona con una sesión ACTIVE", async () => {
    const response = await activeAgent.get("/api/auth/get-session");
    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe("CLIENT");
  });

  it("rechaza la sesión de un usuario INACTIVE aunque no se revocara", async () => {
    // F-1: el estado cambia en BD sin pasar por /api/admin/users (sin revoke).
    await prisma.user.update({
      where: { id: inactiveUser.id },
      data: { status: UserStatus.INACTIVE },
    });

    const me = await inactiveAgent.get("/api/me");
    expect(me.status).toBe(401);

    const session = await inactiveAgent.get("/api/auth/get-session");
    expect(session.status).toBe(401);
    expect(session.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("la baja por API sigue revocando sesiones (coherencia con INC-14)", async () => {
    const target = await register("revoke");
    const agent = await loginAs(target.username);

    const updated = await adminAgent
      .patch(`/api/admin/users/${target.id}/status`)
      .set("Origin", ORIGIN)
      .send({ status: "INACTIVE" });
    expect(updated.status).toBe(200);

    expect((await agent.get("/api/me")).status).toBe(401);
    expect((await agent.get("/api/auth/get-session")).status).toBe(401);
  });
});

describe("plugin admin de Better Auth bloqueado (INC-15/F-2)", () => {
  it("responde 403 aun con sesión de ADMIN", async () => {
    for (const path of ["list-users", "impersonate-user", "ban-user", "set-role", "remove-user"]) {
      const response = await adminAgent.get(`/api/auth/admin/${path}`);
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("responde 403 sin sesión", async () => {
    const response = await request(app).get("/api/auth/admin/list-users");
    expect(response.status).toBe(403);
  });

  it("la gestión propia de staff sigue disponible para ADMIN", async () => {
    const response = await adminAgent.get("/api/admin/users").set("Origin", ORIGIN);
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.users)).toBe(true);
  });
});
