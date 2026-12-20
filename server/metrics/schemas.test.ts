import { describe, expect, it } from "vitest";
import { metricsQuerySchema } from "./schemas.js";

describe("metricsQuerySchema (INC-17)", () => {
  it("acepta valores por defecto y combinaciones validas", () => {
    expect(metricsQuerySchema.parse({})).toEqual({ period: "week" });
    expect(metricsQuerySchema.parse({ period: "month", anchorDate: "2026-12-19" })).toEqual({
      period: "month",
      anchorDate: "2026-12-19",
    });
    expect(metricsQuerySchema.parse({ period: "year", anchorDate: "2026-01-01" })).toEqual({
      period: "year",
      anchorDate: "2026-01-01",
    });
  });

  it("rechaza periodo invalido, fecha inexistente y parametros desconocidos", () => {
    expect(metricsQuerySchema.safeParse({ period: "day" }).success).toBe(false);
    expect(metricsQuerySchema.safeParse({ anchorDate: "2026-02-30" }).success).toBe(false);
    expect(metricsQuerySchema.safeParse({ anchorDate: "19-12-2026" }).success).toBe(false);
    expect(metricsQuerySchema.safeParse({ period: "week", extra: "1" }).success).toBe(false);
  });
});
