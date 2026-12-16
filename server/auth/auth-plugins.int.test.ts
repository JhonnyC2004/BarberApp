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
    const session = await agent.get("/api/auth/get-session");
    expect(session.status).toBe(200);
    expect(session.body).toBeNull();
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

describe("lista blanca de /api/auth/* (INC-15/F-4)", () => {
  it("sign-up/email directo responde 403 y no crea el usuario", async () => {
    const username = uniqueUsername("direct");
    const response = await request(app)
      .post("/api/auth/sign-up/email")
      .set("Origin", ORIGIN)
      .send({
        email: `${username}@example.com`,
        password: PASSWORD,
        name: "Alta directa",
        username,
      });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
    expect(await prisma.user.findFirst({ where: { username } })).toBeNull();
  });

  it("sign-in nativo responde 403 aunque las credenciales sean válidas", async () => {
    const target = await register("signin");
    const response = await request(app)
      .post("/api/auth/sign-in/username")
      .set("Origin", ORIGIN)
      .send({ username: target.username, password: PASSWORD });
    expect(response.status).toBe(403);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("update-user, change-password e is-username-available responden 403 con sesión", async () => {
    const update = await activeAgent
      .post("/api/auth/update-user")
      .set("Origin", ORIGIN)
      .send({ phone: "+593999999999" });
    expect(update.status).toBe(403);

    const change = await activeAgent
      .post("/api/auth/change-password")
      .set("Origin", ORIGIN)
      .send({ currentPassword: PASSWORD, newPassword: "otra-clave-123" });
    expect(change.status).toBe(403);

    const available = await request(app)
      .post("/api/auth/is-username-available")
      .set("Origin", ORIGIN)
      .send({ username: "admin" });
    expect(available.status).toBe(403);
  });

  it("un usuario INACTIVE puede cerrar sesión (sign-out exento)", async () => {
    const target = await register("signout");
    const agent = await loginAs(target.username);
    const sessionsBefore = await prisma.session.count({ where: { userId: target.id } });
    await prisma.user.update({
      where: { id: target.id },
      data: { status: UserStatus.INACTIVE },
    });

    const signOut = await agent.post("/api/auth/sign-out").set("Origin", ORIGIN).send({});
    expect(signOut.status).toBe(200);
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(sessionsBefore - 1);
    const sessionAfter = await agent.get("/api/auth/get-session");
    expect(sessionAfter.status).toBe(200);
    expect(sessionAfter.body).toBeNull();
  });

  it("bloquea variantes de mayúsculas, trailing slash y doble barra con 403", async () => {
    for (const path of [
      "/api/AUTH/sign-up/email",
      "/api/auth/SIGN-IN/username",
      "/api/auth/sign-out/",
      "/api/auth/get-session/",
      "/api/auth//sign-up/email",
    ]) {
      const response = await request(app).post(path).set("Origin", ORIGIN).send({});
      expect(response.status, path).toBe(403);
      expect(response.body.error.code, path).toBe("FORBIDDEN");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
    }

    const bareAuth = await request(app).post("/api/auth").set("Origin", ORIGIN).send({});
    expect(bareAuth.status).toBe(404);
    expect(bareAuth.body.error.code).toBe("NOT_FOUND");
  });

  it("permite query string en get-session para ACTIVE y la rechaza para INACTIVE", async () => {
    const active = await activeAgent.get("/api/auth/get-session?disableCookieCache=true");
    expect(active.status).toBe(200);
    expect(active.body.user.role).toBe("CLIENT");

    const inactive = await inactiveAgent.get("/api/auth/get-session?disableCookieCache=true");
    expect(inactive.status).toBe(401);
    expect(inactive.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rechaza Origin no confiable antes de consumir el cupo de writeRateLimit", async () => {
    const target = await register("csrforder");
    const limitedApp = createApp({ writeRateLimit: { max: 1, windowMs: 60_000 } });
    const agent = request.agent(limitedApp);
    const login = await agent
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: target.username, password: PASSWORD });
    expect(login.status).toBe(200);

    const evil = await agent
      .post("/api/appointments")
      .set("Origin", "http://evil.example")
      .send({});
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe("CSRF_ORIGIN_FORBIDDEN");

    // El intento cross-origin fue rechazado en originGuard sin gastar el cupo del usuario.
    const own = await agent.post("/api/appointments").set("Origin", ORIGIN).send({});
    expect(own.status).toBe(400);
  });

  it("rechaza con 403 uniforme métodos no permitidos sobre rutas de la lista blanca [C-01]", async () => {
    const postSession = await activeAgent
      .post("/api/auth/get-session")
      .set("Origin", ORIGIN)
      .send({});
    expect(postSession.status).toBe(403);
    expect(postSession.body.error.code).toBe("FORBIDDEN");
    expect(postSession.text).not.toContain("deferSessionRefresh");

    const getSignOut = await inactiveAgent.get("/api/auth/sign-out");
    expect(getSignOut.status).toBe(403);
    expect(getSignOut.body.error.code).toBe("FORBIDDEN");

    const deleteSignOut = await activeAgent.delete("/api/auth/sign-out").set("Origin", ORIGIN);
    expect(deleteSignOut.status).toBe(403);
    expect(deleteSignOut.body.error.code).toBe("FORBIDDEN");
  });

  it("protege POST /api/auth/sign-out con originGuard uniforme (403 CSRF_ORIGIN_FORBIDDEN) [M-02]", async () => {
    const target = await register("csrfso");
    const agent = await loginAs(target.username);

    const evilAuth = await agent
      .post("/api/auth/sign-out")
      .set("Origin", "http://evil.example")
      .send({});
    expect(evilAuth.status).toBe(403);
    expect(evilAuth.body.error.code).toBe("CSRF_ORIGIN_FORBIDDEN");

    // La sesión sigue activa tras el intento cross-origin.
    const me = await agent.get("/api/me");
    expect(me.status).toBe(200);

    // También rechaza sin cookie de sesión con el mismo formato uniforme.
    const evilAnon = await request(app)
      .post("/api/auth/sign-out")
      .set("Origin", "http://evil.example")
      .send({});
    expect(evilAnon.status).toBe(403);
    expect(evilAnon.body.error.code).toBe("CSRF_ORIGIN_FORBIDDEN");
  });
});

describe("rate limits en integración (INC-15/S1)", () => {
  it("limita GET /api/services con 429 y Retry-After y comparte bucket read con /api/barbers", async () => {
    const limitedApp = createApp({ readRateLimit: { max: 2, windowMs: 60_000 } });

    const first = await request(limitedApp).get("/api/services");
    expect(first.status).toBe(200);

    const second = await request(limitedApp).get("/api/barbers");
    expect(second.status).toBe(200);

    const blocked = await request(limitedApp).get("/api/services");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });

  it("aplica writeRateLimit por usuario autenticado, aísla entre usuarios y corre tras requireRole", async () => {
    const userA = await register("wlim_a");
    const userB = await register("wlim_b");
    const limitedApp = createApp({ writeRateLimit: { max: 2, windowMs: 60_000 } });

    const agentA = request.agent(limitedApp);
    const loginA = await agentA
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: userA.username, password: PASSWORD });
    expect(loginA.status).toBe(200);

    const agentB = request.agent(limitedApp);
    const loginB = await agentB
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier: userB.username, password: PASSWORD });
    expect(loginB.status).toBe(200);

    // Peticiones anónimas (401) no consumen el cupo de usuarios autenticados.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const anon = await request(limitedApp)
        .post("/api/appointments")
        .set("Origin", ORIGIN)
        .send({});
      expect(anon.status).toBe(401);
    }

    // Dos escrituras de userA (llegan a validateBody → 400) agotan su bucket de 2.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const res = await agentA.post("/api/appointments").set("Origin", ORIGIN).send({});
      expect(res.status).toBe(400);
    }

    const blockedA = await agentA.post("/api/appointments").set("Origin", ORIGIN).send({});
    expect(blockedA.status).toBe(429);
    expect(blockedA.body.error.code).toBe("RATE_LIMITED");
    expect(Number(blockedA.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    // userB desde la misma IP conserva su propio cupo intacto.
    const allowedB = await agentB.post("/api/appointments").set("Origin", ORIGIN).send({});
    expect(allowedB.status).toBe(400);
  });

  it("aplica writeRateLimit por IP en el registro anónimo POST /api/register", async () => {
    const limitedApp = createApp({ writeRateLimit: { max: 1, windowMs: 60_000 } });

    const first = await request(limitedApp)
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send({ username: "x", password: "123" });
    expect(first.status).toBe(400);

    const blocked = await request(limitedApp)
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send({ username: "x", password: "123" });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });
});
