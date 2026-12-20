import { useId } from "react";
import { parseUsdToCents } from "./money";

export interface MoneyInputProps {
  id?: string;
  name?: string;
  label: string;
  value: string;
  onChange: (raw: string, cents: number | null) => void;
  onBlur?: () => void;
  error?: string | null;
  helperText?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

export function MoneyInput({
  id,
  name,
  label,
  value,
  onChange,
  onBlur,
  error,
  helperText,
  placeholder = "0.00",
  required = false,
  disabled = false,
  className = "",
}: MoneyInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const hasMessage = Boolean(error || helperText);

  const inputBorderClass = error
    ? "border-brand-red focus:border-brand-red focus:ring-brand-red/20"
    : "border-brand-border focus:border-brand-blue focus:ring-brand-blue/20";

  return (
    <div className={`grid gap-1.5 ${className}`.trim()}>
      <label htmlFor={inputId} className="block text-sm font-medium text-brand-ink">
        {label}
        {required && (
          <span className="ml-0.5 text-brand-red" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 text-sm font-semibold text-brand-ink/70"
        >
          $
        </span>
        <input
          id={inputId}
          name={name}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          onChange={(event) => {
            const raw = event.target.value;
            onChange(raw, parseUsdToCents(raw));
          }}
          onBlur={onBlur}
          className={`w-full rounded-lg border bg-brand-white py-2 pl-7 pr-14 text-sm text-brand-ink focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-55 ${inputBorderClass}`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3 text-xs font-semibold uppercase tracking-wide text-brand-ink/60"
        >
          USD
        </span>
      </div>
      {error ? (
        <p id={messageId} role="alert" className="m-0 text-xs font-medium text-brand-red-dark">
          {error}
        </p>
      ) : helperText ? (
        <p id={messageId} className="m-0 text-xs text-brand-ink/70">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
