import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { Button } from "./Button";

export type ConfirmDialogTone = "primary" | "danger";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (!dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal();
    }

    return () => {
      if (dialog.open && typeof dialog.close === "function") {
        dialog.close();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel();
        }
      }}
      className="dialog-surface m-auto w-full max-w-md overflow-hidden rounded-xl border border-brand-border bg-brand-white p-0 text-brand-ink shadow-2xl"
    >
      <div
        aria-hidden="true"
        className={`h-1.5 w-full ${tone === "danger" ? "bg-brand-red" : "bg-brand-blue"}`}
      />
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="m-0 text-lg font-bold text-brand-ink">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Cerrar"
            disabled={busy}
            onClick={onCancel}
            className="-mr-2 -mt-1 px-1.5 py-1.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        {description && (
          <p id={descriptionId} className="m-0 text-sm text-brand-ink/80">
            {description}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            loading={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
