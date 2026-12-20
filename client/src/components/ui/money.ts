const USD_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Convierte un string en dólares USD (ej. `"8"`, `"8.5"`, `"8.50"`) a centavos
 * enteros sin usar coma flotante. Devuelve `null` si el formato es inválido o no
 * cabe en un entero seguro.
 */
export function parseUsdToCents(raw: string): number | null {
  const trimmed = raw.trim();
  const match = USD_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }

  const wholePart = match[1];
  const fracPart = match[2] ?? "";
  if (wholePart === undefined) {
    return null;
  }

  const whole = Number(wholePart);
  const centsFraction = Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(centsFraction)) {
    return null;
  }

  const total = whole * 100 + centsFraction;
  if (!Number.isSafeInteger(total)) {
    return null;
  }

  return total;
}

/**
 * Formatea centavos enteros a string decimal editable en USD (ej. `850` -> `"8.50"`).
 * Devuelve `""` para valores inválidos o negativos.
 */
export function formatCentsToUsdInput(cents: number): string {
  if (!Number.isInteger(cents) || cents < 0 || !Number.isSafeInteger(cents)) {
    return "";
  }

  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}
