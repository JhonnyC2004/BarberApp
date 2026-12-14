import { describe, expect, it } from "vitest";
import type { BarberBlockDto } from "../../shared/contracts";
import {
  blocksForBusinessDate,
  businessDayUtcRange,
  formatDate,
  formatDateTime,
  formatMoney,
  formatTime,
  isoToWallTime,
  shiftBusinessDate,
  toBusinessDate,
  wallTimeToIso,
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

describe("conversiones del panel admin (INC-14/D4)", () => {
  it("convierte datetime-local de Guayaquil a ISO con offset", () => {
    expect(wallTimeToIso("2027-01-05T09:00")).toBe("2027-01-05T14:00:00.000Z");
    expect(wallTimeToIso("2026-12-13T00:00")).toBe("2026-12-13T05:00:00.000Z");
    expect(() => wallTimeToIso("2027-01-05")).toThrow(RangeError);
    expect(() => wallTimeToIso("2027-01-05T09:00:00Z")).toThrow(RangeError);
  });

  it("convierte ISO UTC de vuelta a hora de pared", () => {
    expect(isoToWallTime("2027-01-05T14:00:00.000Z")).toBe("2027-01-05T09:00");
    expect(isoToWallTime("2026-12-13T05:00:00.000Z")).toBe("2026-12-13T00:00");
    expect(isoToWallTime("2026-12-13T04:59:00.000Z")).toBe("2026-12-12T23:59");
  });

  it("calcula el rango UTC semiabierto del día de negocio", () => {
    expect(businessDayUtcRange("2026-12-13")).toEqual({
      start: "2026-12-13T05:00:00.000Z",
      end: "2026-12-14T05:00:00.000Z",
    });
  });

  it("filtra bloqueos en cliente por el día de negocio", () => {
    function block(id: string, startsAt: string, endsAt: string): BarberBlockDto {
      return { id, barberId: "b1", startsAt, endsAt, reason: null };
    }
    const blocks = [
      block("hoy", "2026-12-13T14:00:00.000Z", "2026-12-13T15:00:00.000Z"),
      block("otro-dia", "2026-12-14T14:00:00.000Z", "2026-12-14T15:00:00.000Z"),
      block("cruza-media-noche", "2026-12-13T23:00:00.000Z", "2026-12-14T10:00:00.000Z"),
    ];

    expect(blocksForBusinessDate(blocks, "2026-12-13").map((item) => item.id)).toEqual([
      "hoy",
      "cruza-media-noche",
    ]);
    expect(blocksForBusinessDate(blocks, "2026-12-14").map((item) => item.id)).toEqual([
      "otro-dia",
      "cruza-media-noche",
    ]);
  });

  it("cruza el año en el rango UTC del día de negocio", () => {
    expect(businessDayUtcRange("2026-12-31")).toEqual({
      start: "2026-12-31T05:00:00.000Z",
      end: "2027-01-01T05:00:00.000Z",
    });
    expect(businessDayUtcRange("2028-02-28")).toEqual({
      start: "2028-02-28T05:00:00.000Z",
      end: "2028-02-29T05:00:00.000Z",
    });
  });

  it("usa un rango semiabierto [inicio, fin) al filtrar bloqueos", () => {
    function block(id: string, startsAt: string, endsAt: string): BarberBlockDto {
      return { id, barberId: "b1", startsAt, endsAt, reason: null };
    }
    const terminaAlIniciar = block("fin", "2026-12-13T04:00:00.000Z", "2026-12-13T05:00:00.000Z");
    const empiezaAlTerminar = block(
      "inicio",
      "2026-12-14T05:00:00.000Z",
      "2026-12-14T06:00:00.000Z",
    );
    const todoElDia = block("todo", "2026-12-13T05:00:00.000Z", "2026-12-14T05:00:00.000Z");

    expect(blocksForBusinessDate([terminaAlIniciar, empiezaAlTerminar], "2026-12-13")).toEqual([]);
    expect(blocksForBusinessDate([todoElDia], "2026-12-13").map((item) => item.id)).toEqual([
      "todo",
    ]);
    expect(blocksForBusinessDate([], "2026-12-13")).toEqual([]);
  });

  // C-01: al limpiar el input `type="date"` de BlocksPanel, `date` queda "" y
  // `businessDayUtcRange("")` lanza RangeError durante el render (pantalla en
  // blanco). El test debe pasar cuando el panel (o esta función) tolere vacío.
  it("[C-01] una fecha vacía no debe romper el render del panel admin", () => {
    expect(() => blocksForBusinessDate([], "")).not.toThrow();
  });
});
