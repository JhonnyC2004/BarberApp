import { Router, type RequestHandler } from "express";
import type {
  AuthUser,
  DuplicateExpensesResponse,
  ExpenseListResponse,
  ExpenseResponse,
} from "../../shared/contracts.js";
import { requireRole } from "../auth/session.js";
import { ApiError } from "../shared/errors.js";
import { validateBody, validateParams, validateQuery } from "../shared/validation.js";
import {
  createExpense,
  deleteExpense,
  duplicateFixedExpensesFromPreviousMonth,
  listExpenses,
  toExpenseDto,
  updateExpense,
} from "./queries.js";
import {
  createExpenseSchema,
  duplicateExpensesSchema,
  expenseIdParamsSchema,
  expenseListQuerySchema,
  updateExpenseSchema,
  type CreateExpenseInput,
  type DuplicateExpensesInput,
  type ExpenseIdParams,
  type ExpenseListQuery,
  type UpdateExpenseInput,
} from "./schemas.js";

/** Módulo de gastos del local, exclusivo de `ADMIN` (INC-26). */
export function createAdminExpensesRouter(writeGuard: RequestHandler): Router {
  const router = Router();

  router.use(requireRole("ADMIN"));

  router.get("/expenses", validateQuery(expenseListQuerySchema), async (_req, res) => {
    const query = res.locals.query as ExpenseListQuery;
    const rows = await listExpenses({ month: query.month, category: query.category });
    const expenses = rows.map(toExpenseDto);
    const totalAmountCents = expenses.reduce((sum, item) => sum + item.amountCents, 0);
    const body: ExpenseListResponse = { expenses, totalAmountCents };
    res.status(200).json(body);
  });

  router.post("/expenses", writeGuard, validateBody(createExpenseSchema), async (req, res) => {
    const actor = res.locals.user as AuthUser;
    const input = req.body as CreateExpenseInput;
    const created = await createExpense({ ...input, createdById: actor.id });
    const body: ExpenseResponse = { expense: toExpenseDto(created) };
    res.status(201).json(body);
  });

  router.post(
    "/expenses/duplicate-month",
    writeGuard,
    validateBody(duplicateExpensesSchema),
    async (req, res) => {
      const actor = res.locals.user as AuthUser;
      const { targetMonth } = req.body as DuplicateExpensesInput;
      const created = await duplicateFixedExpensesFromPreviousMonth(targetMonth, actor.id);
      const body: DuplicateExpensesResponse = {
        createdCount: created.length,
        expenses: created.map(toExpenseDto),
      };
      res.status(201).json(body);
    },
  );

  router.patch(
    "/expenses/:id",
    writeGuard,
    validateParams(expenseIdParamsSchema),
    validateBody(updateExpenseSchema),
    async (req, res) => {
      const { id } = res.locals.params as ExpenseIdParams;
      const input = req.body as UpdateExpenseInput;
      const updated = await updateExpense(id, input);
      if (!updated) {
        throw new ApiError(404, "NOT_FOUND", "Gasto no encontrado");
      }
      const body: ExpenseResponse = { expense: toExpenseDto(updated) };
      res.status(200).json(body);
    },
  );

  router.delete(
    "/expenses/:id",
    writeGuard,
    validateParams(expenseIdParamsSchema),
    async (_req, res) => {
      const { id } = res.locals.params as ExpenseIdParams;
      const removed = await deleteExpense(id);
      if (!removed) {
        throw new ApiError(404, "NOT_FOUND", "Gasto no encontrado");
      }
      res.status(204).end();
    },
  );

  return router;
}
