import { describe, expect, it } from "vitest";
import { isHttpsUrl, loadConfig } from "./config";

describe("loadConfig", () => {
  it("aplica valores por defecto", () => {
    const config = loadConfig({});

    expect(config.timezone).toBe("America/Guayaquil");
    expect(config.port).toBe(3000);
    expect(config.business).toEqual({
      openTime: "08:00",
      closeTime: "17:00",
      bufferMinutes: 5,
      cancellationWindowHours: 4,
    });
    expect(config.bookingWindow).toEqual({
      minLeadMinutes: 60,
      horizonDays: 30,
    });
    expect(config.rateLimit.login).toEqual({
      max: 5,
      windowMs: 60000,
    });
    expect(config.rateLimit.read).toEqual({
      max: 60,
      windowMs: 60000,
    });
    expect(config.rateLimit.write).toEqual({
      max: 30,
      windowMs: 60000,
    });
  });

  it("lee variables del entorno", () => {
    const config = loadConfig({
      PORT: "4000",
      BUSINESS_OPEN_TIME: "09:00",
      BUSINESS_CLOSE_TIME: "18:00",
      BUSINESS_BUFFER_MINUTES: "10",
      CANCELLATION_WINDOW_HOURS: "2",
      BOOKING_MIN_LEAD_MINUTES: "120",
      BOOKING_HORIZON_DAYS: "45",
      RATE_LIMIT_LOGIN_MAX: "3",
      RATE_LIMIT_LOGIN_WINDOW_MS: "30000",
      RATE_LIMIT_READ_MAX: "20",
      RATE_LIMIT_READ_WINDOW_MS: "15000",
      RATE_LIMIT_WRITE_MAX: "7",
      RATE_LIMIT_WRITE_WINDOW_MS: "12000",
    });

    expect(config.port).toBe(4000);
    expect(config.business.bufferMinutes).toBe(10);
    expect(config.business.cancellationWindowHours).toBe(2);
    expect(config.bookingWindow).toEqual({
      minLeadMinutes: 120,
      horizonDays: 45,
    });
    expect(config.rateLimit.login).toEqual({
      max: 3,
      windowMs: 30000,
    });
    expect(config.rateLimit.read).toEqual({
      max: 20,
      windowMs: 15000,
    });
    expect(config.rateLimit.write).toEqual({
      max: 7,
      windowMs: 12000,
    });
  });

  it("rechaza un puerto invalido", () => {
    expect(() => loadConfig({ PORT: "-1" })).toThrow();
  });

  it("rechaza un buffer fuera de rango", () => {
    expect(() => loadConfig({ BUSINESS_BUFFER_MINUTES: "999" })).toThrow();
  });

  it("rechaza un horario invertido", () => {
    expect(() =>
      loadConfig({ BUSINESS_OPEN_TIME: "18:00", BUSINESS_CLOSE_TIME: "09:00" }),
    ).toThrow();
  });

  it("rechaza valores no enteros en la ventana de reserva", () => {
    expect(() => loadConfig({ BOOKING_MIN_LEAD_MINUTES: "30.5" })).toThrow();
    expect(() => loadConfig({ BOOKING_HORIZON_DAYS: "abc" })).toThrow();
  });

  it("rechaza valores fuera de rango en la ventana de reserva", () => {
    expect(() => loadConfig({ BOOKING_MIN_LEAD_MINUTES: "-1" })).toThrow();
    expect(() => loadConfig({ BOOKING_MIN_LEAD_MINUTES: "10081" })).toThrow();
    expect(() => loadConfig({ BOOKING_HORIZON_DAYS: "0" })).toThrow();
    expect(() => loadConfig({ BOOKING_HORIZON_DAYS: "366" })).toThrow();
  });

  it("rechaza una anticipacion mayor que el horizonte", () => {
    expect(() =>
      loadConfig({ BOOKING_MIN_LEAD_MINUTES: "1441", BOOKING_HORIZON_DAYS: "1" }),
    ).toThrow();
    expect(() =>
      loadConfig({ BOOKING_MIN_LEAD_MINUTES: "1440", BOOKING_HORIZON_DAYS: "1" }),
    ).not.toThrow();
  });

  it("usa los valores por defecto cuando la ventana de reserva viene vacia", () => {
    const config = loadConfig({ BOOKING_MIN_LEAD_MINUTES: "", BOOKING_HORIZON_DAYS: "" });
    expect(config.bookingWindow).toEqual({ minLeadMinutes: 60, horizonDays: 30 });
  });

  it("exige HTTPS y orígenes públicos en producción (S3)", () => {
    const secret = "x".repeat(40);
    const valid = {
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: "https://barberia.example",
      TRUSTED_ORIGINS: "https://app.example,https://admin.example",
    };

    expect(() => loadConfig(valid)).not.toThrow();
    expect(() => loadConfig({ ...valid, BETTER_AUTH_URL: "http://barberia.example" })).toThrow();
    expect(() => loadConfig({ ...valid, BETTER_AUTH_URL: "https://localhost:3000" })).toThrow();
    expect(() => loadConfig({ ...valid, BETTER_AUTH_URL: "https://app.localhost" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "http://barberia.example" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "http://localhost:5173" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "http://127.0.0.1:3000" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "https://127.0.0.2:3000" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "https://0.0.0.0:3000" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "https://app.localhost" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "https://[::1]:3000" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: "https://LOCALHOST:3000" })).toThrow();
    expect(() => loadConfig({ ...valid, TRUSTED_ORIGINS: undefined })).toThrow();
    expect(() =>
      loadConfig({
        ...valid,
        BETTER_AUTH_URL: "HTTPS://barberia.example",
        TRUSTED_ORIGINS: "HTTPS://app.example",
      }),
    ).not.toThrow();
  });

  it("isHttpsUrl detecta el esquema sin distinguir mayúsculas [M-01]", () => {
    expect(isHttpsUrl("https://barberia.example")).toBe(true);
    expect(isHttpsUrl("HTTPS://barberia.example")).toBe(true);
    expect(isHttpsUrl("http://barberia.example")).toBe(false);
    expect(isHttpsUrl("no-es-url")).toBe(false);
  });

  it("permite HTTP y localhost fuera de producción", () => {
    expect(() =>
      loadConfig({
        BETTER_AUTH_URL: "http://localhost:3000",
        TRUSTED_ORIGINS: "http://localhost:5173",
      }),
    ).not.toThrow();
  });
});
