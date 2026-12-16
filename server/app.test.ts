import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./shared/config";

describe("GET /health", () => {
  it("responde 200 con estado ok", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok" });
    expect(typeof response.body.timestamp).toBe("string");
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
