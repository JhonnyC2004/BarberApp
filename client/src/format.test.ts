import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatTime,
  shiftBusinessDate,
  toBusinessDate,
} from "./format";

describe("formato de la UI cliente", () => {
  it("muestra dinero en USD con locale es-EC desde centavos", () => {
    expect(formatMoney(1250)).toBe("$12,50");
    expect(formatMoney(0)).toBe("$0,00");
    expect(formatMoney(100_000)).toBe("$1.000,00");
  });

  it("muestra fecha y hora en America/Guayaquil", () => {
    const instant = "2027-01-05T14:00:00.000Z";

    expect(formatTime(instant)).toBe("09:00");
    expect(formatDate(instant)).toContain("5 ene 2027");
    expect(formatDateTime(instant)).toContain("5 ene 2027");
    expect(formatDateTime(instant)).toContain("9:00 a. m.");
  });

  it("calcula la fecha de negocio en la zona del negocio, no en UTC", () => {
    // 2026-12-11T03:00Z ya es 2026-12-10 en Guayaquil.
    expect(toBusinessDate(new Date("2026-12-11T03:00:00.000Z"))).toBe("2026-12-10");
    expect(toBusinessDate(new Date("2027-01-05T14:00:00.000Z"))).toBe("2027-01-05");
  });

  it("resuelve el borde exacto de medianoche de la fecha de negocio", () => {
    expect(toBusinessDate(new Date("2026-12-11T05:00:00.000Z"))).toBe("2026-12-11");
    expect(toBusinessDate(new Date("2026-12-11T04:59:59.999Z"))).toBe("2026-12-10");
    expect(toBusinessDate(new Date("2026-12-31T23:00:00.000Z"))).toBe("2026-12-31");
    expect(toBusinessDate(new Date("2027-01-01T00:30:00.000Z"))).toBe("2026-12-31");
  });
});

describe("shiftBusinessDate (navegación por día de la agenda del barbero)", () => {
  it("suma y resta días sin salir de la zona del negocio", () => {
    expect(shiftBusinessDate("2026-12-12", 0)).toBe("2026-12-12");
    expect(shiftBusinessDate("2026-12-12", 1)).toBe("2026-12-13");
    expect(shiftBusinessDate("2026-12-12", -1)).toBe("2026-12-11");
    expect(shiftBusinessDate("2026-12-12", 30)).toBe("2027-01-11");
  });

  it("cruza mes y año", () => {
    expect(shiftBusinessDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftBusinessDate("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftBusinessDate("2027-01-31", 1)).toBe("2027-02-01");
  });

  it("respeta el fin de mes al restar", () => {
    expect(shiftBusinessDate("2026-12-01", -1)).toBe("2026-11-30");
    expect(shiftBusinessDate("2028-03-01", -1)).toBe("2028-02-29");
    expect(shiftBusinessDate("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("respeta años bisiestos", () => {
    expect(shiftBusinessDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftBusinessDate("2028-02-29", 1)).toBe("2028-03-01");
    expect(shiftBusinessDate("2027-02-28", 1)).toBe("2027-03-01");
  });
});
