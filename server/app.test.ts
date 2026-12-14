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
  it("expone nosniff, DENY, Referrer-Policy y CSP compatible con la SPA", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(response.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(response.headers["strict-transport-security"]).toBeUndefined();
  });

  it("añade HSTS solo cuando la URL base es HTTPS", async () => {
    const config = loadConfig({ BETTER_AUTH_URL: "https://barberia.example" });
    const response = await request(createApp({ config })).get("/health");

    expect(response.headers["strict-transport-security"]).toContain("max-age=31536000");
  });
});
