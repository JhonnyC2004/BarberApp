import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { prisma } from "./db/prisma.js";

const ORIGIN = "http://localhost:3000";
const app = createApp({
  loginRateLimit: { max: 2, windowMs: 60_000 },
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("middleware transversal", () => {
  it("rechaza un payload invalido con detalle de campos", async () => {
    const response = await request(app)
      .post("/api/register")
      .set("Origin", ORIGIN)
      .send({ username: "x", password: "123" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "username" }),
        expect.objectContaining({ field: "fullName" }),
        expect.objectContaining({ field: "password" }),
      ]),
    );
  });

  it("rechaza JSON invalido sin filtrar el error interno", async () => {
    const response = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .set("Content-Type", "application/json")
      .send('{"identifier":');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: "INVALID_JSON", message: "JSON invalido" },
    });
    expect(response.text).not.toContain("SyntaxError");
  });

  it("rechaza peticiones de un origen no confiable", async () => {
    const response = await request(app)
      .post("/api/login")
      .set("Origin", "http://evil.example")
      .send({ identifier: "cliente_1", password: "password123" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_ORIGIN_FORBIDDEN");
  });

  it("limita los intentos de login y responde 429 con Retry-After", async () => {
    const identifier = `limit_${Date.now().toString(36)}`;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await request(app)
        .post("/api/login")
        .set("Origin", ORIGIN)
        .send({ identifier, password: "wrong-password" });
      expect(response.status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/login")
      .set("Origin", ORIGIN)
      .send({ identifier, password: "wrong-password" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(blocked.headers["retry-after"]).toBeDefined();
  });

  it("responde 404 estable para rutas /api desconocidas", async () => {
    const response = await request(app).get("/api/inexistente");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
