import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  businessDateFromUtcDate,
  businessDateInTimeZone,
  businessDateToUtcDate,
  businessDayRange,
  isBusinessDate,
  resolveBusinessDay,
  zonedDateTimeToUtc,
} from "./calendar.js";

const BASE = { openTime: "08:00", closeTime: "17:00" };
const TZ = "America/Guayaquil";

describe("calendario de negocio", () => {
  it("usa el horario base cuando no hay excepcion", () => {
    expect(resolveBusinessDay(BASE, null)).toEqual({
      closed: false,
      openTime: "08:00",
      closeTime: "17:00",
    });
  });

  it("respeta un feriado/cierre", () => {
    expect(resolveBusinessDay(BASE, { closed: true, openTime: null, closeTime: null })).toEqual({
      closed: true,
    });
  });

  it("respeta una apertura especial", () => {
    expect(
      resolveBusinessDay(BASE, { closed: false, openTime: "10:00", closeTime: "14:00" }),
    ).toEqual({ closed: false, openTime: "10:00", closeTime: "14:00" });
  });

  it("valida fechas de negocio reales", () => {
    expect(isBusinessDate("2026-12-10")).toBe(true);
    expect(isBusinessDate("2026-02-30")).toBe(false);
    expect(isBusinessDate("2026-13-01")).toBe(false);
    expect(isBusinessDate("10/12/2026")).toBe(false);
  });

  it("convierte hora de pared de Guayaquil a UTC", () => {
    expect(zonedDateTimeToUtc("2026-12-10", "08:00", TZ).toISOString()).toBe(
      "2026-12-10T13:00:00.000Z",
    );
    expect(zonedDateTimeToUtc("2026-12-10", "17:00", TZ).toISOString()).toBe(
      "2026-12-10T22:00:00.000Z",
    );
  });

  it("obtiene la fecha de negocio de un instante en la zona del negocio", () => {
    expect(businessDateInTimeZone(new Date("2026-12-11T04:30:00.000Z"), TZ)).toBe("2026-12-10");
    expect(businessDateInTimeZone(new Date("2026-12-11T05:00:00.000Z"), TZ)).toBe("2026-12-11");
  });

  it("calcula la fecha de negocio en el cruce de anio", () => {
    expect(businessDateInTimeZone(new Date("2027-01-01T03:00:00.000Z"), TZ)).toBe("2026-12-31");
    expect(businessDateInTimeZone(new Date("2027-01-01T06:00:00.000Z"), TZ)).toBe("2027-01-01");
  });

  it("falla con una zona horaria desconocida en vez de devolver una fecha silenciosa", () => {
    expect(() => businessDateInTimeZone(new Date(), "Guayaquil")).toThrow(RangeError);
  });

  it("calcula el rango UTC de un dia de negocio", () => {
    const range = businessDayRange("2026-12-10", TZ);
    expect(range.start.toISOString()).toBe("2026-12-10T05:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-12-11T05:00:00.000Z");
  });

  it("convierte fechas de ida y vuelta y cruza limites", () => {
    const date = businessDateToUtcDate("2026-12-31");
    expect(date.toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(businessDateFromUtcDate(date)).toBe("2026-12-31");
    expect(addBusinessDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addBusinessDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
