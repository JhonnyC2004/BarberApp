import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./shared/config";

describe("GET /health", () => {
  it("responde 200 con estado ok", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok" });
    expect(typeof response.body.timestamp).toBe("string");
  });

  it("responde 200 cuando checkDb tiene éxito y 503 sin internos cuando falla", async () => {
    const healthy = await request(createApp({ checkDb: async () => {} })).get("/health");
    expect(healthy.status).toBe(200);
    expect(healthy.body.status).toBe("ok");

    const unhealthy = await request(
      createApp({
        checkDb: async () => {
          throw new Error("ECONNREFUSED postgres://secret");
        },
      }),
    ).get("/health");
    expect(unhealthy.status).toBe(503);
    expect(unhealthy.body).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: "Servicio no disponible" },
    });
    expect(unhealthy.text).not.toContain("ECONNREFUSED");
    expect(unhealthy.text).not.toContain("secret");
  });
});

describe("servido estático de la SPA (INC-16)", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "barberia-spa-"));
  fs.writeFileSync(
    path.join(tempDir, "index.html"),
    "<!doctype html><html><body>SPA</body></html>",
  );

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("sirve index.html en rutas cliente con cabeceras S3 y mantiene 404 JSON en /api", async () => {
    const app = createApp({ clientDir: tempDir });

    const root = await request(app).get("/");
    expect(root.status).toBe(200);
    expect(root.text).toContain("SPA");
    expect(root.headers["x-content-type-options"]).toBe("nosniff");
    expect(root.headers["content-security-policy"]).toContain("default-src 'self'");

    const deepRoute = await request(app).get("/reservar");
    expect(deepRoute.status).toBe(200);
    expect(deepRoute.text).toContain("SPA");

    const apiMissing = await request(app).get("/api/inexistente");
    expect(apiMissing.status).toBe(404);
    expect(apiMissing.body.error.code).toBe("NOT_FOUND");

    const apiRoot = await request(app).get("/api");
    expect(apiRoot.status).toBe(404);
    expect(apiRoot.body.error.code).toBe("NOT_FOUND");
  });

  it("sirve HEAD / con cabeceras S3 y no entrega index.html en métodos no-GET", async () => {
    const app = createApp({ clientDir: tempDir });

    const headRoot = await request(app).head("/");
    expect(headRoot.status).toBe(200);
    expect(headRoot.headers["x-content-type-options"]).toBe("nosniff");
    expect(headRoot.headers["x-frame-options"]).toBe("DENY");
    expect(headRoot.headers["content-security-policy"]).toContain("default-src 'self'");

    const postSpa = await request(app).post("/reservar");
    expect(postSpa.status).toBe(404);
    expect(postSpa.text).not.toContain("SPA");
  });

  it("pasa errores de sendFile al error handler sin filtrar rutas del sistema de archivos", async () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "barberia-spa-empty-"));
    try {
      const app = createApp({ clientDir: emptyDir });

      const response = await request(app).get("/reservar");
      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: { code: "INTERNAL_ERROR", message: "Error interno" },
      });
      expect(response.text).not.toContain(emptyDir);
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});

describe("cabeceras de seguridad (S3)", () => {
  it("expone nosniff, DENY, Referrer-Policy y CSP compatible con la SPA, sin x-powered-by", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(response.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(response.headers["strict-transport-security"]).toBeUndefined();
  });

  it("aplica cabeceras de seguridad también en respuestas de error de /api y /api/auth", async () => {
    const app = createApp();

    const notFound = await request(app).get("/api/inexistente");
    expect(notFound.status).toBe(404);
    expect(notFound.headers["x-content-type-options"]).toBe("nosniff");
    expect(notFound.headers["x-frame-options"]).toBe("DENY");
    expect(notFound.headers["content-security-policy"]).toContain("frame-ancestors 'none'");

    const blockedAuth = await request(app).post("/api/auth/sign-up/email").send({});
    expect(blockedAuth.status).toBe(403);
    expect(blockedAuth.headers["x-content-type-options"]).toBe("nosniff");
    expect(blockedAuth.headers["x-frame-options"]).toBe("DENY");
    expect(blockedAuth.headers["content-security-policy"]).toContain("default-src 'self'");
  });

  it("añade HSTS solo cuando la URL base es HTTPS", async () => {
    const config = loadConfig({ BETTER_AUTH_URL: "https://barberia.example" });
    const response = await request(createApp({ config })).get("/health");

    expect(response.headers["strict-transport-security"]).toContain("max-age=31536000");
  });

  it("activa trust proxy = 1 solo en producción", () => {
    const devApp = createApp({ config: loadConfig({ NODE_ENV: "development" }) });
    expect(devApp.get("trust proxy")).toBe(false);

    const testApp = createApp({ config: loadConfig({ NODE_ENV: "test" }) });
    expect(testApp.get("trust proxy")).toBe(false);

    const prodConfig = loadConfig({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "x".repeat(40),
      BETTER_AUTH_URL: "https://barberia.example",
      TRUSTED_ORIGINS: "https://barberia.example",
    });
    const prodApp = createApp({ config: prodConfig });
    expect(prodApp.get("trust proxy")).toBe(1);
  });
});
