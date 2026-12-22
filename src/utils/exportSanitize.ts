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
