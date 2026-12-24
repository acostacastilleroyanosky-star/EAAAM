/**
 * Utilidades para neutralizar inyección de fórmulas en exportaciones CSV/Excel
 * y escapar contenido HTML en hojas .xls basadas en tablas HTML.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Evita que Excel o LibreOffice interpreten texto del usuario como fórmula.
 * No altera valores numéricos finitos.
 */
export function neutralizeSpreadsheetFormula(value: string | number | null | undefined): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  const str = String(value ?? '');
  if (FORMULA_PREFIX_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escapa una celda para CSV (RFC 4180) y neutraliza fórmulas de hoja de cálculo.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const safe = neutralizeSpreadsheetFormula(value);
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Escapa una celda para tablas HTML exportadas como .xls y neutraliza fórmulas.
 */
export function escapeHtmlExcelCell(value: string | number | null | undefined): string {
  const safe = neutralizeSpreadsheetFormula(value);
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Genera y descarga un archivo CSV UTF-8 (con BOM para Excel)
 * protegiendo todas las celdas contra inyección de fórmulas.
 */
export function downloadSafeCsv(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>
): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = filename.replace(/[^a-zA-Z0-9._\-]/g, '_');
  link.href = url;
  link.download = safeName.endsWith('.csv') ? safeName : `${safeName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
