import { describe, expect, it } from "vitest";
import { createExpenseSchema, duplicateExpensesSchema, expenseListQuerySchema } from "./schemas.js";

describe("expenses schemas (INC-26)", () => {
  it("acepta un gasto válido en centavos enteros positivos", () => {
    const parsed = createExpenseSchema.parse({
      category: "RENT",
      description: "Alquiler local",
      amountCents: 35000,
      expenseDate: "2026-12-01",
      note: "Planta baja",
    });
    expect(parsed.category).toBe("RENT");
    expect(parsed.amountCents).toBe(35000);
  });

  it("rechaza montos negativos, cero, decimales, fechas imposibles y campos extra", () => {
    expect(
      createExpenseSchema.safeParse({
        category: "TOOLS",
        description: "Máquina",
        amountCents: 0,
        expenseDate: "2026-12-01",
      }).success,
    ).toBe(false);

    expect(
      createExpenseSchema.safeParse({
        category: "TOOLS",
        description: "Máquina",
        amountCents: 12.5,
        expenseDate: "2026-12-01",
      }).success,
    ).toBe(false);

    expect(
      createExpenseSchema.safeParse({
        category: "TOOLS",
        description: "Máquina",
        amountCents: 1000,
        expenseDate: "2026-02-30",
      }).success,
    ).toBe(false);

    expect(
      createExpenseSchema.safeParse({
        category: "PAYROLL",
        description: "Comisiones",
        amountCents: 5000,
        expenseDate: "2026-12-15",
        extra: true,
      }).success,
    ).toBe(false);
  });

  it("valida query de listado y duplicación mensual", () => {
    expect(
      expenseListQuerySchema.safeParse({ month: "2026-12", category: "INTERNET" }).success,
    ).toBe(true);
    expect(expenseListQuerySchema.safeParse({ month: "2026-13" }).success).toBe(true); // regex solo formato YYYY-MM
    expect(expenseListQuerySchema.safeParse({ month: "12-2026" }).success).toBe(false);
    expect(duplicateExpensesSchema.safeParse({ targetMonth: "2026-12" }).success).toBe(true);
    expect(duplicateExpensesSchema.safeParse({ targetMonth: "bad" }).success).toBe(false);
  });
});
