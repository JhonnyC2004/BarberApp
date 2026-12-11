import "dotenv/config";
import { Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";

const app = createApp();
const ORIGIN = "http://localhost:3000";
const USERNAME_PREFIX = "ita_";
const PASSWORD = "password123";

let phoneSequence = 0;

function nextPhone(): string {
  phoneSequence += 1;
  const time = String(Date.now() % 100_000).padStart(5, "0");
  const seq = String(phoneSequence).padStart(4, "0");
  return `+5939${time}${seq}`;
}

function uniqueUsername(label: string): string {
  return `${USERNAME_PREFIX}${label}_${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function registerBody(
  username: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    username,
    fullName: "Usuario IT",
    phone: nextPhone(),
    password: PASSWORD,
    ...overrides,
  };
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: USERNAME_PREFIX } },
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

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("autenticacion", () => {
  it("registra un cliente y crea una sesion valida", async () => {
    const agent = request.agent(app);
    const username = uniqueUsername("reg");

    const response = await agent
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(username));

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      username,
      name: "Usuario IT",
      role: "CLIENT",
    });
    expect(response.body.user.email).toBeUndefined();

    const setCookie = response.headers["set-cookie"] as string | string[] | undefined;
    expect(setCookie).toBeDefined();
    const cookieHeader = Array.isArray(setCookie) ? setCookie.join(";") : String(setCookie);
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("SameSite=Lax");

    const me = await agent.get("/api/me").set("Origin", ORIGIN);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe("CLIENT");

    const dbUser = await prisma.user.findUnique({ where: { username } });
    expect(dbUser?.email).toBe(`${username}@barberia.local`);
    expect(dbUser?.role).toBe(Role.CLIENT);
  });

  it("ignora el rol enviado en el payload (mass assignment)", async () => {
    const agent = request.agent(app);
    const username = uniqueUsername("mass");

    const response = await agent
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(username, { role: "ADMIN" }));

    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe("CLIENT");

    const dbUser = await prisma.user.findUnique({ where: { username } });
    expect(dbUser?.role).toBe(Role.CLIENT);
  });

  it("inicia sesion por usuario y por telefono", async () => {
    const username = uniqueUsername("login");
    const body = registerBody(username);

    await request(app).post("/api/register").set("Origin", ORIGIN).send(body).expect(201);

    const byUsername = request.agent(app);
    const usernameLogin = await byUsername
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: username, password: PASSWORD });
    expect(usernameLogin.status).toBe(200);
    expect(usernameLogin.body.user.username).toBe(username);

    const byPhone = request.agent(app);
    const phoneLogin = await byPhone
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: body.phone as string, password: PASSWORD });
    expect(phoneLogin.status).toBe(200);
    expect(phoneLogin.body.user.username).toBe(username);

    const wrong = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: username, password: "wrong-password" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rechaza peticiones sin sesion y logout invalida la sesion", async () => {
    const anonymous = await request(app).get("/api/me").set("Origin", ORIGIN);
    expect(anonymous.status).toBe(401);

    const agent = request.agent(app);
    const username = uniqueUsername("logout");

    await agent
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(username))
      .expect(201);
    await agent.get("/api/me").set("Origin", ORIGIN).expect(200);

    const signOut = await agent.post("/api/auth/sign-out").set("Origin", ORIGIN).send({});
    expect(signOut.status).toBe(200);

    const me = await agent.get("/api/me").set("Origin", ORIGIN);
    expect(me.status).toBe(401);
  });

  it("rechaza una sesion expirada", async () => {
    const agent = request.agent(app);
    const username = uniqueUsername("expired");

    const response = await agent
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(username));
    expect(response.status).toBe(201);

    await prisma.session.updateMany({
      where: { userId: response.body.user.id as string },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const me = await agent.get("/api/me").set("Origin", ORIGIN);
    expect(me.status).toBe(401);
  });

  it("permite al admin resetear contrasena y revoca las sesiones", async () => {
    const target = request.agent(app);
    const targetUsername = uniqueUsername("target");
    const targetResponse = await target
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(targetUsername));
    expect(targetResponse.status).toBe(201);
    const targetId = targetResponse.body.user.id as string;

    const adminUsername = uniqueUsername("admin");
    const adminResponse = await request(app)
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(adminUsername));
    expect(adminResponse.status).toBe(201);
    const adminId = adminResponse.body.user.id as string;

    await prisma.user.update({
      where: { id: adminId },
      data: { role: Role.ADMIN },
    });

    const admin = request.agent(app);
    await admin
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: adminUsername, password: PASSWORD })
      .expect(200);

    const reset = await admin
      .post(`/api/admin/users/${targetId}/reset-password`)
      .set("Origin", ORIGIN)
      .send({ newPassword: "newpassword123" });
    expect(reset.status).toBe(204);

    const targetMe = await target.get("/api/me").set("Origin", ORIGIN);
    expect(targetMe.status).toBe(401);

    const oldLogin = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: targetUsername, password: PASSWORD });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: targetUsername, password: "newpassword123" });
    expect(newLogin.status).toBe(200);
  });

  it("rechaza login y sesiones existentes de un usuario INACTIVE", async () => {
    const agent = request.agent(app);
    const username = uniqueUsername("inactive");
    const body = registerBody(username);

    const registered = await agent.post("/api/register").set("Origin", ORIGIN).send(body);
    expect(registered.status).toBe(201);
    const userId = registered.body.user.id as string;

    await agent.get("/api/me").set("Origin", ORIGIN).expect(200);

    await prisma.user.update({
      where: { id: userId },
      data: { status: UserStatus.INACTIVE },
    });

    const me = await agent.get("/api/me").set("Origin", ORIGIN);
    expect(me.status).toBe(401);

    const login = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: username, password: PASSWORD });
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe("INVALID_CREDENTIALS");

    const phoneLogin = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: body.phone as string, password: PASSWORD });
    expect(phoneLogin.status).toBe(401);

    await prisma.user.update({
      where: { id: userId },
      data: { status: UserStatus.ACTIVE },
    });

    const reactivated = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: username, password: PASSWORD });
    expect(reactivated.status).toBe(200);
  });

  it("prohibe el reset de contrasena a un cliente", async () => {
    const client = request.agent(app);
    const username = uniqueUsername("client");

    const response = await client
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send(registerBody(username));
    expect(response.status).toBe(201);

    const reset = await client
      .post(`/api/admin/users/${response.body.user.id as string}/reset-password`)
      .set("Origin", ORIGIN)
      .send({ newPassword: "newpassword123" });
    expect(reset.status).toBe(403);
  });
});
