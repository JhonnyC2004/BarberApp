import { z } from "zod";
import { EXPENSE_CATEGORIES } from "../../shared/contracts.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) {
    return false;
  }
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

const dateField = z.string({ error: "Requerido" }).refine(isValidCalendarDate, {
  message: "Debe ser una fecha valida YYYY-MM-DD",
});

export const expenseIdParamsSchema = z
  .object({
    id: z
      .string({ error: "Requerido" })
      .trim()
      .min(1, "Requerido")
      .max(128, "Maximo 128 caracteres")
      .regex(/^[A-Za-z0-9_-]+$/, "Id invalido"),
  })
  .strict();

export const expenseListQuerySchema = z
  .object({
    month: z.string().regex(MONTH_RE, "Formato YYYY-MM").optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
  })
  .strict();

export const createExpenseSchema = z
  .object({
    category: z.enum(EXPENSE_CATEGORIES, { error: "Categoria invalida" }),
    description: z
      .string({ error: "Requerido" })
      .trim()
      .min(2, "Minimo 2 caracteres")
      .max(120, "Maximo 120 caracteres"),
    amountCents: z
      .number({ error: "Debe ser un numero entero en centavos" })
      .int("Debe ser entero")
      .positive("Debe ser mayor a 0")
      .max(100_000_000, "Monto fuera de rango"),
    expenseDate: dateField,
    note: z.string().trim().max(240, "Maximo 240 caracteres").nullable().optional(),
  })
  .strict();

export const updateExpenseSchema = createExpenseSchema.partial().strict();

export const duplicateExpensesSchema = z
  .object({
    targetMonth: z.string({ error: "Requerido" }).regex(MONTH_RE, "Formato YYYY-MM"),
  })
  .strict();

export type ExpenseIdParams = z.infer<typeof expenseIdParamsSchema>;
export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type DuplicateExpensesInput = z.infer<typeof duplicateExpensesSchema>;
