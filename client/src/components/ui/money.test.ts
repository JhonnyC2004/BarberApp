import { describe, expect, it } from "vitest";
import { formatCentsToUsdInput, parseUsdToCents } from "./money";

describe("parseUsdToCents", () => {
  it("convierte montos USD válidos a centavos enteros exactos (sin coma flotante)", () => {
    expect(parseUsdToCents("0")).toBe(0);
    expect(parseUsdToCents("0.05")).toBe(5);
    expect(parseUsdToCents("8")).toBe(800);
    expect(parseUsdToCents("8.5")).toBe(850);
    expect(parseUsdToCents("8.50")).toBe(850);
    expect(parseUsdToCents("  12.34  ")).toBe(1234);
    expect(parseUsdToCents("8.1")).toBe(810);
    expect(parseUsdToCents("19.99")).toBe(1999);
    expect(parseUsdToCents("1000.00")).toBe(100000);
  });

  it("rechaza entradas vacías, negativas, con más de 2 decimales o formato inválido", () => {
    for (const raw of [
      "",
      "   ",
      "-1",
      "-0.50",
      "+8.00",
      "8.501",
      "8.123",
      "8.",
      ".50",
      "8,50",
      "$8.00",
      "abc",
      "1e2",
      "99999999999999999",
    ]) {
      expect(parseUsdToCents(raw), raw).toBeNull();
    }
  });
});

describe("formatCentsToUsdInput", () => {
  it("formatea centavos enteros a string decimal USD editable", () => {
    expect(formatCentsToUsdInput(0)).toBe("0.00");
    expect(formatCentsToUsdInput(5)).toBe("0.05");
    expect(formatCentsToUsdInput(800)).toBe("8.00");
    expect(formatCentsToUsdInput(850)).toBe("8.50");
    expect(formatCentsToUsdInput(1234)).toBe("12.34");
  });

  it("devuelve cadena vacía para valores negativos o no enteros", () => {
    expect(formatCentsToUsdInput(-1)).toBe("");
    expect(formatCentsToUsdInput(8.5)).toBe("");
    expect(formatCentsToUsdInput(Number.NaN)).toBe("");
  });
});
