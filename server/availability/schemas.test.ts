import { describe, expect, it } from "vitest";
import { formatZodIssues } from "../shared/validation.js";
import { availabilityQuerySchema } from "./schemas.js";

const VALID = {
  barberId: "barber_1",
  serviceId: "service_1",
  date: "2026-12-11",
};

function fieldsOf(input: unknown): string[] {
  const result = availabilityQuerySchema.safeParse(input);
  return result.success ? [] : formatZodIssues(result.error).map((detail) => detail.field);
}

describe("availabilityQuerySchema", () => {
  it("acepta una query valida, normaliza con trim y descarta parametros desconocidos", () => {
    const result = availabilityQuerySchema.safeParse({
      barberId: "  barber_1  ",
      serviceId: " service_1 ",
      date: " 2026-12-11 ",
      extra: "ignorado",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(VALID);
    }
  });

  it("exige barberId, serviceId y date", () => {
    expect(fieldsOf({})).toEqual(expect.arrayContaining(["barberId", "serviceId", "date"]));
  });

  it("rechaza fechas que no son de negocio reales", () => {
    for (const date of [
      "",
      "2026-02-30",
      "2026-13-01",
      "2026-1-1",
      "11-12-2026",
      "2026-12-11T00:00",
    ]) {
      expect(fieldsOf({ ...VALID, date })).toContain("date");
    }

    expect(fieldsOf({ ...VALID, date: "2024-02-29" })).toEqual([]);
  });

  it("rechaza identificadores vacios, demasiado largos, con bytes NUL o que no son string", () => {
    expect(fieldsOf({ ...VALID, barberId: "   " })).toContain("barberId");
    expect(fieldsOf({ ...VALID, serviceId: "x".repeat(101) })).toContain("serviceId");
    expect(fieldsOf({ ...VALID, barberId: "a\0b" })).toContain("barberId");
    expect(fieldsOf({ ...VALID, serviceId: "svc/bad" })).toContain("serviceId");
    expect(fieldsOf({ ...VALID, barberId: ["a", "b"] })).toContain("barberId");
    expect(fieldsOf({ ...VALID, date: ["2026-12-11"] })).toContain("date");
  });

  it("valida serviceIds CSV, deduplica y exige coherencia con serviceId (DC-2 / P-02)", () => {
    const valid = availabilityQuerySchema.safeParse({
      ...VALID,
      serviceIds: "service_2, service_1, service_1",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.serviceIds).toEqual(["service_2", "service_1"]);
    }

    expect(
      fieldsOf({
        ...VALID,
        serviceIds: "service_2,service_3",
      }),
    ).toContain("serviceIds");

    expect(
      fieldsOf({
        ...VALID,
        serviceIds: "service_1,s2,s3,s4,s5,s6,s7",
      }),
    ).toContain("serviceIds");

    expect(
      fieldsOf({
        ...VALID,
        serviceIds: `service_1,${"x".repeat(101)}`,
      }),
    ).toContain("serviceIds");

    expect(
      fieldsOf({
        ...VALID,
        serviceIds: "service_1,svc/bad",
      }),
    ).toContain("serviceIds");
  });
});
