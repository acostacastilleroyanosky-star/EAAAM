const DEFAULT_FORMATTER = new Intl.NumberFormat('es-CU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Regla global de formato numérico EAAAM:
 * Todos los números mostrados en pantalla usan separador de miles y dos lugares decimales.
 */
export function formatNumber(
  value: number | null | undefined,
  decimals = 2
): string {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) {
    return DEFAULT_FORMATTER.format(0);
  }
  if (decimals === 2) {
    return DEFAULT_FORMATTER.format(numeric);
  }
  return new Intl.NumberFormat('es-CU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(numeric);
}

export function formatMoney(value: number | null | undefined): string {
  return `$${formatNumber(value, 2)}`;
}
