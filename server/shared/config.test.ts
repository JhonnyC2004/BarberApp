import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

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
    expect(config.rateLimit.login).toEqual({
      max: 5,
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
      RATE_LIMIT_LOGIN_MAX: "3",
      RATE_LIMIT_LOGIN_WINDOW_MS: "30000",
    });

    expect(config.port).toBe(4000);
    expect(config.business.bufferMinutes).toBe(10);
    expect(config.business.cancellationWindowHours).toBe(2);
    expect(config.rateLimit.login).toEqual({
      max: 3,
      windowMs: 30000,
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
});
