import { ExpenseCategory, type Expense } from "@prisma/client";
import type { ExpenseCategory as ExpenseCategoryDto, ExpenseDto } from "../../shared/contracts.js";
import { businessDateFromUtcDate } from "../calendar/calendar.js";
import { prisma } from "../db/prisma.js";

/** Categorías consideradas gastos fijos/recurrentes al duplicar el mes anterior. */
const FIXED_CATEGORIES: ExpenseCategory[] = [
  ExpenseCategory.RENT,
  ExpenseCategory.UTILITIES,
  ExpenseCategory.INTERNET,
  ExpenseCategory.PAYROLL,
];

function monthBounds(month: string): { start: Date; endExclusive: Date; daysInMonth: number } {
  const [yearPart, monthPart] = month.split("-").map(Number);
  const year = yearPart ?? 1970;
  const monthIndex = (monthPart ?? 1) - 1;
  const start = new Date(Date.UTC(year, monthIndex, 1));
  const endExclusive = new Date(Date.UTC(year, monthIndex + 1, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return { start, endExclusive, daysInMonth };
}

function previousMonthKey(month: string): string {
  const [yearPart, monthPart] = month.split("-").map(Number);
  const date = new Date(Date.UTC(yearPart ?? 1970, (monthPart ?? 1) - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function toExpenseDto(expense: Expense): ExpenseDto {
  return {
    id: expense.id,
    category: expense.category as ExpenseCategoryDto,
    description: expense.description,
    amountCents: expense.amountCents,
    expenseDate: businessDateFromUtcDate(expense.expenseDate),
    note: expense.note ?? null,
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}

function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

export async function listExpenses(filters: {
  month?: string;
  category?: ExpenseCategoryDto;
}): Promise<Expense[]> {
  const bounds = filters.month ? monthBounds(filters.month) : null;
  return prisma.expense.findMany({
    where: {
      ...(bounds ? { expenseDate: { gte: bounds.start, lt: bounds.endExclusive } } : {}),
      ...(filters.category ? { category: filters.category as ExpenseCategory } : {}),
    },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
  });
}

/** Interfaz publica de solo lectura para metricas financieras (INC-27). */
export async function findExpensesInRange(
  startDate: string,
  endDateExclusive: string,
): Promise<Array<{ category: ExpenseCategoryDto; amountCents: number; expenseDate: string }>> {
  const rows = await prisma.expense.findMany({
    where: {
      expenseDate: {
        gte: parseDateOnly(startDate),
        lt: parseDateOnly(endDateExclusive),
      },
    },
    select: {
      category: true,
      amountCents: true,
      expenseDate: true,
    },
  });
  return rows.map((row) => ({
    category: row.category as ExpenseCategoryDto,
    amountCents: row.amountCents,
    expenseDate: businessDateFromUtcDate(row.expenseDate),
  }));
}

export async function createExpense(data: {
  category: ExpenseCategoryDto;
  description: string;
  amountCents: number;
  expenseDate: string;
  note?: string | null;
  createdById?: string;
}): Promise<Expense> {
  return prisma.expense.create({
    data: {
      category: data.category as ExpenseCategory,
      description: data.description,
      amountCents: data.amountCents,
      expenseDate: parseDateOnly(data.expenseDate),
      note: data.note ?? null,
      createdById: data.createdById ?? null,
    },
  });
}

export async function updateExpense(
  id: string,
  data: Partial<{
    category: ExpenseCategoryDto;
    description: string;
    amountCents: number;
    expenseDate: string;
    note: string | null;
  }>,
): Promise<Expense | null> {
  const existing = await prisma.expense.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return null;
  }
  return prisma.expense.update({
    where: { id },
    data: {
      ...(data.category !== undefined ? { category: data.category as ExpenseCategory } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.amountCents !== undefined ? { amountCents: data.amountCents } : {}),
      ...(data.expenseDate !== undefined ? { expenseDate: parseDateOnly(data.expenseDate) } : {}),
      ...(data.note !== undefined ? { note: data.note } : {}),
    },
  });
}

export async function deleteExpense(id: string): Promise<boolean> {
  const result = await prisma.expense.deleteMany({ where: { id } });
  return result.count > 0;
}

/**
 * Duplica gastos fijos (`RENT`, `UTILITIES`, `INTERNET`, `PAYROLL`) del mes
 * anterior al mes destino (`YYYY-MM`), omitiendo duplicados exactos
 * (`category + description + amountCents`) para que sea idempotente.
 */
export async function duplicateFixedExpensesFromPreviousMonth(
  targetMonth: string,
  createdById?: string,
): Promise<Expense[]> {
  const prevMonth = previousMonthKey(targetMonth);
  const prevBounds = monthBounds(prevMonth);
  const targetBounds = monthBounds(targetMonth);

  return prisma.$transaction(async (tx) => {
    const [sourceRows, existingRows] = await Promise.all([
      tx.expense.findMany({
        where: {
          expenseDate: { gte: prevBounds.start, lt: prevBounds.endExclusive },
          category: { in: FIXED_CATEGORIES },
        },
        orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
      }),
      tx.expense.findMany({
        where: {
          expenseDate: { gte: targetBounds.start, lt: targetBounds.endExclusive },
          category: { in: FIXED_CATEGORIES },
        },
        select: { category: true, description: true, amountCents: true },
      }),
    ]);

    const seenKeys = new Set(
      existingRows.map(
        (item) => `${item.category}|${item.description.toLowerCase()}|${item.amountCents}`,
      ),
    );

    const created: Expense[] = [];
    const [targetYear, targetMonthNum] = targetMonth.split("-").map(Number);

    for (const source of sourceRows) {
      const key = `${source.category}|${source.description.toLowerCase()}|${source.amountCents}`;
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);
      const sourceDay = source.expenseDate.getUTCDate();
      const clampedDay = Math.min(sourceDay, targetBounds.daysInMonth);
      const targetDate = new Date(
        Date.UTC(targetYear ?? 1970, (targetMonthNum ?? 1) - 1, clampedDay),
      );

      const row = await tx.expense.create({
        data: {
          category: source.category,
          description: source.description,
          amountCents: source.amountCents,
          expenseDate: targetDate,
          note: source.note ?? `Duplicado de ${prevMonth}`,
          createdById: createdById ?? null,
        },
      });
      created.push(row);
    }

    return created;
  });
}
