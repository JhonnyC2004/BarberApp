import { describe, expect, it } from "vitest";
import { formatZodIssues } from "../shared/validation.js";
import { createCalendarExceptionSchema, updateCalendarExceptionSchema } from "./schemas.js";

describe("schemas de calendario", () => {
  it("acepta un feriado cerrado", () => {
    const result = createCalendarExceptionSchema.safeParse({ date: "2026-12-25" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.closed).toBe(true);
    }
  });

  it("acepta una apertura especial valida", () => {
    expect(
      createCalendarExceptionSchema.safeParse({
        date: "2026-12-24",
        closed: false,
        openTime: "10:00",
        closeTime: "14:00",
      }).success,
    ).toBe(true);
  });

  it("rechaza apertura especial sin horas o con rango invertido", () => {
    const missing = createCalendarExceptionSchema.safeParse({
      date: "2026-12-24",
      closed: false,
    });
    expect(missing.success).toBe(false);
    if (!missing.success) {
      const fields = formatZodIssues(missing.error).map((detail) => detail.field);
      expect(fields).toEqual(expect.arrayContaining(["openTime", "closeTime"]));
    }

    expect(
      createCalendarExceptionSchema.safeParse({
        date: "2026-12-24",
        closed: false,
        openTime: "14:00",
        closeTime: "10:00",
      }).success,
    ).toBe(false);
  });

  it("rechaza fechas invalidas", () => {
    for (const date of ["2026-02-30", "24/12/2026", "2026-1-1"]) {
      expect(createCalendarExceptionSchema.safeParse({ date }).success).toBe(false);
    }
  });

  it("exige al menos un campo al actualizar", () => {
    expect(updateCalendarExceptionSchema.safeParse({}).success).toBe(false);
    expect(updateCalendarExceptionSchema.safeParse({ closed: false }).success).toBe(true);
    expect(updateCalendarExceptionSchema.safeParse({ note: "Cambio" }).success).toBe(true);
  });

  it("rechaza horas ambiguas o fuera de formato", () => {
    for (const time of ["9:00", "09:0", "24:00", "09:60", "0900"]) {
      expect(
        createCalendarExceptionSchema.safeParse({
          date: "2026-12-24",
          closed: false,
          openTime: time,
          closeTime: "17:00",
        }).success,
      ).toBe(false);
    }
  });

  it("rechaza campos no editables al actualizar", () => {
    for (const payload of [
      { date: "2026-12-25" },
      { closed: true, id: "otro-id" },
      { openTime: "10:00", createdById: "otro-admin" },
    ]) {
      expect(updateCalendarExceptionSchema.safeParse(payload).success).toBe(false);
    }
  });
});
