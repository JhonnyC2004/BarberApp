import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UI_LOCALE } from "../../format";
import { Button } from "../../components/ui";
import { FOCUS_RING } from "./metricsFormat";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

const monthTitleFormatter = new Intl.DateTimeFormat(UI_LOCALE, {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

function parseYearMonth(isoDate: string, fallback: string): { year: number; month: number } {
  const source = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : fallback;
  return {
    year: Number(source.slice(0, 4)),
    month: Number(source.slice(5, 7)) - 1,
  };
}

function toIsoDate(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month, day));
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function buildMonthGrid(
  year: number,
  month: number,
): Array<{ date: string; day: number; inMonth: boolean }> {
  const firstDay = new Date(Date.UTC(year, month, 1));
  const leading = (firstDay.getUTCDay() + 6) % 7; // 0 = lunes
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;

  const cells: Array<{ date: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i += 1) {
    const offset = i - leading + 1;
    const d = new Date(Date.UTC(year, month, offset));
    cells.push({
      date: toIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month && d.getUTCFullYear() === year,
    });
  }
  return cells;
}

export interface DatePickerDialogProps {
  open: boolean;
  value: string;
  today: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}

/**
 * Selector visual de calendario en `<dialog>` nativo (estilo Android/iOS):
 * - Cero layout shift en el panel padre.
 * - Botones táctiles >= 44px para móvil.
 * - 100 % CSP-safe (sin `style=` inline).
 */
export function DatePickerDialog({ open, value, today, onSelect, onClose }: DatePickerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [view, setView] = useState(() => parseYearMonth(value, today));

  useEffect(() => {
    if (open) {
      setView(parseYearMonth(value, today));
    }
  }, [open, value, today]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal();
    } else if (!open && dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const rawLabel = monthTitleFormatter.format(new Date(Date.UTC(view.year, view.month, 1)));
  const monthLabel =
    rawLabel.length > 0 ? rawLabel.charAt(0).toLocaleUpperCase(UI_LOCALE) + rawLabel.slice(1) : "";
  const cells = buildMonthGrid(view.year, view.month);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(view.year, view.month + delta, 1));
    setView({ year: next.getUTCFullYear(), month: next.getUTCMonth() });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Seleccionar fecha"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className="dialog-surface m-auto w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-3xl border border-brand-border bg-brand-white p-0 text-brand-ink shadow-2xl"
    >
      <div className="h-1 w-full bg-brand-blue" aria-hidden="true" />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="m-0 text-[11px] font-extrabold uppercase tracking-wider text-brand-blue">
              Elegir fecha
            </p>
            <h4 className="m-0 text-lg font-extrabold tracking-tight text-brand-ink">
              {monthLabel}
            </h4>
          </div>
          <button
            type="button"
            aria-label="Cerrar calendario"
            onClick={onClose}
            className={`tactile-press grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-brand-border bg-brand-surface text-brand-ink hover:border-brand-control-border ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Mes anterior"
            onClick={() => shiftMonth(-1)}
            className={`tactile-press grid size-11 cursor-pointer place-items-center rounded-xl border border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border hover:bg-brand-surface ${FOCUS_RING}`}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <Button
            variant="secondary"
            size="sm"
            shape="xl"
            onClick={() => {
              onSelect(today);
              onClose();
            }}
            className="min-h-11 sm:min-h-9"
          >
            Ir a hoy
          </Button>
          <button
            type="button"
            aria-label="Mes siguiente"
            onClick={() => shiftMonth(1)}
            className={`tactile-press grid size-11 cursor-pointer place-items-center rounded-xl border border-brand-border bg-brand-white text-brand-ink hover:border-brand-control-border hover:bg-brand-surface ${FOCUS_RING}`}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((wd) => (
              <span
                key={wd}
                className="text-[11px] font-bold uppercase tracking-wider text-brand-ink/55"
              >
                {wd}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const isSelected = cell.date === value;
              const isToday = cell.date === today;
              return (
                <button
                  key={cell.date}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${cell.date}${isToday ? " (hoy)" : ""}`}
                  onClick={() => {
                    onSelect(cell.date);
                    onClose();
                  }}
                  className={`tactile-press grid min-h-11 cursor-pointer place-items-center rounded-xl border-0 text-sm tabular-nums ${FOCUS_RING} ${
                    isSelected
                      ? "bg-brand-blue font-extrabold text-brand-white shadow-xs"
                      : isToday
                        ? "bg-brand-blue/10 font-extrabold text-brand-blue-dark ring-1 ring-brand-blue/40"
                        : cell.inMonth
                          ? "bg-transparent font-semibold text-brand-ink hover:bg-brand-surface"
                          : "bg-transparent font-medium text-brand-ink/35 hover:bg-brand-surface"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </dialog>
  );
}
