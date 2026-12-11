import { describe, expect, it } from "vitest";
import { formatZodIssues } from "../shared/validation.js";
import { createBarberBlockSchema, updateBarberBlockSchema } from "./schemas.js";

const START = "2027-03-15T14:00:00.000Z";
const END = "2027-03-15T16:00:00.000Z";

describe("schemas de bloqueos de barbero", () => {
  it("acepta un bloqueo valido y convierte las fechas", () => {
    const result = createBarberBlockSchema.safeParse({
      startsAt: START,
      endsAt: END,
      reason: "Cita medica",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.startsAt).toBeInstanceOf(Date);
      expect(result.data.startsAt.toISOString()).toBe(START);
      expect(result.data.endsAt.toISOString()).toBe(END);
    }
  });

  it("rechaza un rango invertido o igual", () => {
    for (const [startsAt, endsAt] of [
      [END, START],
      [START, START],
    ]) {
      const result = createBarberBlockSchema.safeParse({ startsAt, endsAt });
      expect(result.success).toBe(false);
      if (!result.success) {
        const fields = formatZodIssues(result.error).map((detail) => detail.field);
        expect(fields).toContain("endsAt");
      }
    }
  });

  it("rechaza fechas invalidas y motivos demasiado largos", () => {
    expect(
      createBarberBlockSchema.safeParse({ startsAt: "no-es-fecha", endsAt: END }).success,
    ).toBe(false);
    expect(
      createBarberBlockSchema.safeParse({
        startsAt: START,
        endsAt: END,
        reason: "a".repeat(201),
      }).success,
    ).toBe(false);
  });

  it("exige offset explicito en los timestamps", () => {
    for (const value of ["2027-03-15", "2027-03-15T14:00:00", "2027-03-15T14:00"]) {
      expect(createBarberBlockSchema.safeParse({ startsAt: value, endsAt: END }).success).toBe(
        false,
      );
    }

    expect(
      createBarberBlockSchema.safeParse({
        startsAt: "2027-03-15T10:00:00-04:00",
        endsAt: "2027-03-15T12:00:00-04:00",
      }).success,
    ).toBe(true);
  });

  it("valida la actualizacion parcial", () => {
    expect(updateBarberBlockSchema.safeParse({}).success).toBe(false);
    expect(updateBarberBlockSchema.safeParse({ reason: null }).success).toBe(true);
    expect(updateBarberBlockSchema.safeParse({ startsAt: START }).success).toBe(true);
    expect(updateBarberBlockSchema.safeParse({ startsAt: END, endsAt: START }).success).toBe(false);
  });

  it("rechaza campos no editables al actualizar", () => {
    for (const payload of [
      { barberId: "otro-barbero" },
      { startsAt: START, barberId: "otro-barbero" },
      { endsAt: END, createdAt: START },
    ]) {
      expect(updateBarberBlockSchema.safeParse(payload).success).toBe(false);
    }
  });
});
