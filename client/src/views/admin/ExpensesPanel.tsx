import { ChevronDown, Copy, Pencil, Plus, ReceiptText, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseDto,
} from "../../../../shared/contracts";
import { api } from "../../api";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  MoneyInput,
  Skeleton,
  formatCentsToUsdInput,
  parseUsdToCents,
  type BadgeVariant,
} from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { formatMoney, toBusinessDate } from "../../format";

export const EXPENSE_CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; variant: BadgeVariant }
> = {
  RENT: { label: "Alquiler", variant: "dark" },
  UTILITIES: { label: "Energía/Agua", variant: "blue" },
  INTERNET: { label: "Internet", variant: "blue" },
  PAYROLL: { label: "Nómina/Comisiones", variant: "red" },
  TOOLS: { label: "Herramientas", variant: "neutral" },
  SUPPLIES: { label: "Insumos", variant: "neutral" },
  MARKETING: { label: "Publicidad", variant: "blue" },
  OTHER: { label: "Otros", variant: "neutral" },
};

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-brand-control-border bg-brand-white px-3 py-2 text-sm text-brand-ink placeholder:text-brand-ink/60 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-9";

export interface ExpenseDraft {
  category: ExpenseCategory;
  description: string;
  amountCents: number;
}

export interface ExpensesPanelProps {
  /** Mes inicial `YYYY-MM` al navegar desde el dashboard de métricas. */
  initialMonth?: string;
  /** Categoría inicial para prefiltrar el listado de gastos. */
  initialCategory?: ExpenseCategory | "ALL";
  /** Borrador prellenado (p. ej. desde «Registrar en nómina» en Fase B); el admin siempre confirma. */
  initialDraft?: ExpenseDraft | null;
  /** Callback opcional una vez aplicado `initialDraft`. */
  onDraftConsumed?: () => void;
}

export function ExpensesPanel({
  initialMonth,
  initialCategory,
  initialDraft,
  onDraftConsumed,
}: ExpensesPanelProps) {
  const initialDate = toBusinessDate(new Date());
  const [month, setMonth] = useState<string>(() => initialMonth || initialDate.slice(0, 7));
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "ALL">(
    () => initialCategory ?? "ALL",
  );
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [totalAmountCents, setTotalAmountCents] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const formContainerId = useId();
  const [formOpenMobile, setFormOpenMobile] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<ExpenseCategory>("SUPPLIES");
  const [description, setDescription] = useState("");
  const [amountRaw, setAmountRaw] = useState("25.00");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState(initialDate);
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<ExpenseDto | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.adminExpenses({
        month,
        category: categoryFilter === "ALL" ? undefined : categoryFilter,
      });
      setExpenses(response.expenses);
      setTotalAmountCents(response.totalAmountCents);
    } finally {
      setLoading(false);
    }
  }, [month, categoryFilter]);

  useEffect(() => {
    if (initialMonth) {
      setMonth(initialMonth);
    }
  }, [initialMonth]);

  useEffect(() => {
    if (initialCategory !== undefined) {
      setCategoryFilter(initialCategory);
    }
  }, [initialCategory]);

  useEffect(() => {
    if (!initialDraft) {
      return;
    }
    setEditingId(null);
    setCategory(initialDraft.category);
    setDescription(initialDraft.description);
    setAmountRaw(formatCentsToUsdInput(initialDraft.amountCents));
    setAmountError(null);
    setFormOpenMobile(true);
    setNotice({
      kind: "success",
      text: "Borrador de nómina prellenado. Revisa el monto y guarda para confirmar.",
    });
    onDraftConsumed?.();
  }, [initialDraft, onDraftConsumed]);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudieron cargar los gastos"));
    });
  }, [reload]);

  function resetForm() {
    setEditingId(null);
    setCategory("SUPPLIES");
    setDescription("");
    setAmountRaw("25.00");
    setAmountError(null);
    setExpenseDate(toBusinessDate(new Date()));
    setNote("");
  }

  function pick(item: ExpenseDto) {
    setEditingId(item.id);
    setFormOpenMobile(true);
    setCategory(item.category);
    setDescription(item.description);
    setAmountRaw(formatCentsToUsdInput(item.amountCents));
    setAmountError(null);
    setExpenseDate(item.expenseDate);
    setNote(item.note ?? "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedCents = parseUsdToCents(amountRaw);
    if (parsedCents === null || parsedCents <= 0) {
      setAmountError("Ingresa un monto válido mayor a $0,00 (máximo 2 decimales).");
      return;
    }

    setBusy(true);
    setNotice(null);
    setAmountError(null);
    try {
      const payload = {
        category,
        description: description.trim(),
        amountCents: parsedCents,
        expenseDate,
        note: note.trim() || null,
      };
      if (editingId) {
        await api.updateExpense(editingId, payload);
      } else {
        await api.createExpense(payload);
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Gasto guardado correctamente." });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo guardar el gasto"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateMonth() {
    setBusy(true);
    setNotice(null);
    try {
      const response = await api.duplicatePreviousMonthExpenses(month);
      await reload();
      setNotice({
        kind: "success",
        text:
          response.createdCount === 0
            ? "No había gastos fijos nuevos por duplicar del mes anterior."
            : `Se duplicaron ${response.createdCount} gastos fijos del mes anterior.`,
      });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudieron duplicar los gastos"));
    } finally {
      setBusy(false);
    }
  }

  async function executeDelete(item: ExpenseDto) {
    setBusy(true);
    setNotice(null);
    try {
      await api.deleteExpense(item.id);
      setConfirmDelete(null);
      if (editingId === item.id) {
        resetForm();
      }
      await reload();
      setNotice({ kind: "success", text: "Gasto eliminado." });
    } catch (error) {
      setConfirmDelete(null);
      setNotice(noticeFromError(error, "No se pudo eliminar el gasto"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Total del mes + duplicar gastos fijos del mes anterior */}
      <Card
        variant="dark"
        padding="none"
        className="overflow-hidden rounded-2xl shadow-[var(--shadow-card)]"
      >
        <div className="h-1 w-full bg-brand-red" aria-hidden="true" />
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
          <div>
            <p className="m-0 text-xs font-bold uppercase tracking-wider text-brand-white/75">
              {`Total gastos · ${month}`}
            </p>
            <p className="titular m-0 mt-1 text-4xl tabular-nums text-brand-white">
              {formatMoney(totalAmountCents)}
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 pt-1 sm:w-auto">
            <label className="sr-only" htmlFor="expense-month-filter">
              Filtrar por mes
            </label>
            <input
              id="expense-month-filter"
              type="month"
              value={month}
              onChange={(event) => {
                if (event.target.value) {
                  setMonth(event.target.value);
                }
              }}
              className="min-h-11 flex-1 rounded-xl border border-brand-white/25 bg-brand-white/10 px-3 py-2 text-xs font-bold text-brand-white focus:outline-none focus:ring-2 focus:ring-brand-white/40 sm:min-h-9 sm:flex-initial"
            />
            <Button
              variant="secondary"
              size="sm"
              shape="xl"
              loading={busy}
              onClick={() => void handleDuplicateMonth()}
              className="min-h-11 sm:min-h-9"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Duplicar mes anterior
            </Button>
          </div>
        </div>
      </Card>

      {/* Formulario de alta/edición: colapsable en móvil (`< sm`) para mostrar antes el listado */}
      <Card
        padding="none"
        className="space-y-4 rounded-2xl p-3.5 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="sm:hidden">
          <button
            type="button"
            aria-expanded={formOpenMobile || editingId !== null}
            aria-controls={formContainerId}
            onClick={() => setFormOpenMobile((open) => !open)}
            className="tactile-press flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
          >
            <span className="flex items-center gap-2">
              <ReceiptText className="h-5 w-5 text-brand-red" aria-hidden="true" />
              <span className="text-base font-extrabold tracking-tight text-brand-ink">
                {editingId ? "Editar gasto" : "Registrar gasto"}
              </span>
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-surface text-brand-ink/70">
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-150 ${
                  formOpenMobile || editingId !== null ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
          </button>
        </div>

        <div className="hidden items-center gap-2 sm:flex">
          <ReceiptText className="h-5 w-5 text-brand-red" aria-hidden="true" />
          <h3 className="m-0 text-lg font-extrabold tracking-tight text-brand-ink">
            {editingId ? "Editar gasto" : "Registrar gasto"}
          </h3>
        </div>

        <form
          id={formContainerId}
          className={`${
            formOpenMobile || editingId !== null ? "grid" : "hidden sm:grid"
          } gap-3 sm:grid-cols-2 lg:grid-cols-4`}
          onSubmit={(e) => void submit(e)}
        >
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Categoría</span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
              className={INPUT_CLASS}
            >
              {EXPENSE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {EXPENSE_CATEGORY_META[item].label}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-sm font-medium text-brand-ink lg:col-span-2">
            <span>Descripción</span>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ej. Alquiler, planilla energía o máquina Wahl"
              required
              minLength={2}
              maxLength={120}
              className={INPUT_CLASS}
            />
          </label>

          <MoneyInput
            id="expense-amount-usd"
            label="Monto (USD)"
            value={amountRaw}
            error={amountError}
            onChange={(value) => {
              setAmountRaw(value);
              if (amountError) {
                setAmountError(null);
              }
            }}
          />

          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Fecha</span>
            <input
              type="date"
              value={expenseDate}
              onChange={(event) => {
                if (event.target.value) {
                  setExpenseDate(event.target.value);
                }
              }}
              required
              className={INPUT_CLASS}
            />
          </label>

          <label className="grid gap-1 text-sm font-medium text-brand-ink lg:col-span-2">
            <span>Nota (opcional)</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ej. Comprobante o proveedor"
              maxLength={240}
              className={INPUT_CLASS}
            />
          </label>

          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              shape="xl"
              loading={busy}
              className="min-h-11 w-full shadow-[var(--shadow-cta)] sm:min-h-10 sm:w-auto"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {editingId ? "Guardar cambios" : "Guardar gasto"}
            </Button>
            {editingId && (
              <Button
                variant="secondary"
                size="md"
                shape="xl"
                onClick={resetForm}
                className="min-h-11 w-full sm:min-h-10 sm:w-auto"
              >
                Cancelar
              </Button>
            )}
          </div>
        </form>
      </Card>

      {/* Filtros de categoría: una sola fila desplazable en móvil, wrap en escritorio */}
      <div
        className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
        role="group"
        aria-label="Filtrar gastos por categoría"
      >
        <button
          type="button"
          aria-pressed={categoryFilter === "ALL"}
          onClick={() => setCategoryFilter("ALL")}
          className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:min-h-8 ${
            categoryFilter === "ALL"
              ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs"
              : "border-brand-control-border bg-brand-white text-brand-ink/75 hover:border-brand-ink/40 hover:text-brand-ink"
          }`}
        >
          Todas
        </button>
        {EXPENSE_CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={categoryFilter === item}
            onClick={() => setCategoryFilter(item)}
            className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:min-h-8 ${
              categoryFilter === item
                ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs"
                : "border-brand-control-border bg-brand-white text-brand-ink/75 hover:border-brand-ink/40 hover:text-brand-ink"
            }`}
          >
            {EXPENSE_CATEGORY_META[item].label}
          </button>
        ))}
      </div>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && expenses.length === 0 ? (
        <div className="grid gap-3" role="status" aria-live="polite">
          <span className="sr-only">Cargando gastos...</span>
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : expenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
          <p className="m-0 text-sm font-medium text-brand-ink/70">
            No hay gastos registrados para este filtro.
          </p>
        </div>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {expenses.map((item) => {
            const meta = EXPENSE_CATEGORY_META[item.category];
            return (
              <li key={item.id}>
                <Card
                  padding="none"
                  className="rounded-2xl p-3.5 shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5 sm:p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start justify-between gap-2 sm:block">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                          <strong className="text-sm font-extrabold text-brand-ink">
                            {item.description}
                          </strong>
                        </div>
                        <p className="m-0 text-xs tabular-nums text-brand-ink/65">
                          {item.expenseDate}
                          {item.note ? ` · ${item.note}` : ""}
                        </p>
                      </div>
                      <span className="titular shrink-0 text-lg tabular-nums text-brand-red sm:hidden">
                        {formatMoney(item.amountCents)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                      <span className="titular hidden text-xl tabular-nums text-brand-red sm:inline">
                        {formatMoney(item.amountCents)}
                      </span>
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                        <Button
                          variant="secondary"
                          size="sm"
                          shape="xl"
                          disabled={busy}
                          onClick={() => pick(item)}
                          className="min-h-11 sm:min-h-9"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Editar
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          shape="xl"
                          disabled={busy}
                          onClick={() => setConfirmDelete(item)}
                          className="min-h-11 sm:min-h-9"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Eliminar
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title="¿Eliminar este gasto?"
        description={
          confirmDelete
            ? `${confirmDelete.description} (${formatMoney(confirmDelete.amountCents)}). Se actualizarán los totales y la utilidad neta del dashboard.`
            : undefined
        }
        confirmLabel="Sí, eliminar"
        tone="danger"
        busy={busy}
        onConfirm={() => {
          if (confirmDelete) {
            void executeDelete(confirmDelete);
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
